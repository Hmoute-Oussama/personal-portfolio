"""
Meeting booking tools for the portfolio AI agent.

The agent calls these tools to check availability and create bookings through
natural conversation. They delegate to the existing meetings service and
Microsoft Graph integration — no duplicate logic.
"""

from __future__ import annotations

import secrets
from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError, IntegrationUnavailable
from app.integrations.graph import GraphClient, GraphError
from app.meetings.availability import derive_bookable_slots
from app.meetings.service import (
    _meeting_visitor,       # noqa: PLC2701 — shared helper
    _refresh_availability,  # noqa: PLC2701
    confirm_meeting,
    request_meeting,
)
from app.schemas.meetings import MeetingRequestCreate, PreferredWindow

logger = structlog.get_logger(__name__)

BOOKING_TOOL_NAMES = frozenset(
    [
        "check_meeting_availability",
        "create_meeting_booking",
    ]
)


# ---------------------------------------------------------------------------
# Input models
# ---------------------------------------------------------------------------


class CheckAvailabilityInput(BaseModel):
    duration_minutes: int = Field(default=30, ge=15, le=120, multiple_of=15)
    window_start: str = Field(
        description="ISO 8601 datetime for start of search window, e.g. '2026-12-08T09:00:00+01:00'",
    )
    window_end: str = Field(
        description="ISO 8601 datetime for end of search window.",
    )
    time_zone: str = Field(
        default="UTC",
        max_length=64,
        description="Visitor's IANA timezone, e.g. 'America/New_York'.",
    )


class CreateBookingInput(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    purpose: str = Field(min_length=5, max_length=2_000)
    meeting_type: str = Field(default="Introductory call", min_length=2, max_length=80)
    duration_minutes: int = Field(default=30, ge=15, le=120, multiple_of=15)
    slot_id: str = Field(pattern=r"^[a-f0-9]{16}$")
    start_at: str = Field(description="ISO 8601 start time of the chosen slot.")
    end_at: str = Field(description="ISO 8601 end time of the chosen slot.")
    time_zone: str = Field(default="UTC", max_length=64)
    organization: str | None = Field(default=None, max_length=160)
    additional_info: str | None = Field(default=None, max_length=2_000)
    # Internal — injected by the tool factory, not by the model
    confirmation_token: str = Field(default="", min_length=0, max_length=4_096)
    idempotency_key: str = Field(default="", max_length=128)


# ---------------------------------------------------------------------------
# Tool implementations
# ---------------------------------------------------------------------------


async def _check_availability(
    duration_minutes: int,
    window_start: str,
    window_end: str,
    time_zone: str,
    *,
    db: AsyncSession,
    settings: Settings,
    graph: GraphClient,
    visitor_hash: str,
) -> dict[str, Any]:
    """Return available meeting slots from the owner's real calendar."""
    # Validate timezone
    try:
        ZoneInfo(time_zone)
    except ZoneInfoNotFoundError:
        time_zone = settings.graph_time_zone

    # Parse and clamp window
    try:
        ws = datetime.fromisoformat(window_start)
        we = datetime.fromisoformat(window_end)
    except ValueError:
        return {
            "available": False,
            "error": "Invalid date format. Use ISO 8601 with timezone offset.",
            "slots": [],
        }

    if ws.tzinfo is None:
        ws = ws.replace(tzinfo=ZoneInfo(time_zone))
    if we.tzinfo is None:
        we = we.replace(tzinfo=ZoneInfo(time_zone))

    now = datetime.now(UTC)
    ws = max(ws, now + timedelta(hours=1))
    we = min(we, now + timedelta(days=settings.meeting_lookahead_days))
    if we <= ws:
        return {
            "available": False,
            "message": "The requested window is outside the booking horizon.",
            "slots": [],
        }

    try:
        view = await graph.get_availability(
            start_at=ws.astimezone(UTC),
            end_at=we.astimezone(UTC),
            time_zone=settings.graph_time_zone,
        )
    except GraphError as err:
        logger.warning("check_availability_graph_error", error_type=type(err).__name__)
        return {
            "available": False,
            "error": "Calendar availability is temporarily unavailable. Please try again.",
            "slots": [],
        }

    # We use a temporary request_id — the real one is created when the visitor confirms
    temp_request_id = secrets.token_hex(16)
    slots = derive_bookable_slots(
        view,
        [(ws.astimezone(UTC), we.astimezone(UTC))],
        duration_minutes=duration_minutes,
        display_time_zone=time_zone,
        request_id=temp_request_id,
        settings=settings,
    )

    if not slots:
        return {
            "available": False,
            "message": "No available slots were found in that window. Try a wider or different window.",
            "slots": [],
        }

    return {
        "available": True,
        "slots": [
            {
                "slot_id": slot.slot_id,
                "start_at": slot.start_at.isoformat(),
                "end_at": slot.end_at.isoformat(),
                "time_zone": slot.time_zone,
                "label": slot.label,
            }
            for slot in slots
        ],
        "note": (
            "These slots are from the live calendar. Present them to the visitor and ask which "
            "one they prefer. After they confirm, call create_meeting_booking with that slot_id."
        ),
    }


async def _create_booking(
    full_name: str,
    email: str,
    purpose: str,
    meeting_type: str,
    duration_minutes: int,
    slot_id: str,
    start_at: str,
    end_at: str,
    time_zone: str,
    organization: str | None,
    additional_info: str | None,
    *,
    db: AsyncSession,
    settings: Settings,
    graph: GraphClient,
    visitor_hash: str,
) -> dict[str, Any]:
    """
    Create a confirmed meeting on the calendar after the visitor explicitly confirms.
    Returns meeting details and notification outcomes.
    """
    # Validate timezone
    try:
        ZoneInfo(time_zone)
    except ZoneInfoNotFoundError:
        time_zone = settings.graph_time_zone

    try:
        start = datetime.fromisoformat(start_at)
        end = datetime.fromisoformat(end_at)
    except ValueError:
        return {
            "success": False,
            "error": "Invalid date format for the selected slot.",
        }

    if start.tzinfo is None:
        start = start.replace(tzinfo=UTC)
    if end.tzinfo is None:
        end = end.replace(tzinfo=UTC)

    # Build a preferred window that covers the requested slot (±15 min)
    buffer = timedelta(minutes=15)
    window = PreferredWindow(start_at=start - buffer, end_at=end + buffer)

    payload = MeetingRequestCreate(
        full_name=full_name,
        email=email,  # type: ignore[arg-type]
        organization=organization,
        purpose=purpose,
        meeting_type=meeting_type,
        preferred_windows=[window],
        time_zone=time_zone,
        duration_minutes=duration_minutes,
        additional_info=additional_info,
        consent=True,
    )

    idempotency_key = secrets.token_urlsafe(24)

    try:
        # Step 1: Create the meeting request and get back a confirmation token + slots
        request_response = await request_meeting(
            db, settings, graph, visitor_hash, payload, idempotency_key
        )
    except (AppError, IntegrationUnavailable) as err:
        msg = err.message if isinstance(err, AppError) else "Calendar service is unavailable."
        logger.warning("agent_booking_request_failed", error=msg)
        return {"success": False, "error": msg}
    except Exception as err:
        logger.error("agent_booking_request_unexpected", error_type=type(err).__name__)
        return {"success": False, "error": "Failed to initiate booking. Please try again."}

    # Find the matching slot (best effort — slots are recalculated, slot_id may differ)
    matched_slot = None
    if request_response.slots:
        # Try exact slot_id match first
        matched_slot = next(
            (s for s in request_response.slots if s.slot_id == slot_id), None
        )
        # Fall back to closest time match
        if matched_slot is None:
            matched_slot = min(
                request_response.slots,
                key=lambda s: abs((s.start_at - start).total_seconds()),
            )

    if matched_slot is None:
        return {
            "success": False,
            "error": (
                "The selected slot is no longer available. "
                "Please check availability again and choose a different time."
            ),
        }

    # Step 2: Confirm with the matched slot
    confirm_idempotency = secrets.token_urlsafe(24)
    try:
        result = await confirm_meeting(
            db,
            settings,
            graph,
            visitor_hash,
            confirmation_token=request_response.confirmation_token,
            slot_id=matched_slot.slot_id,
            start_at=matched_slot.start_at,
            end_at=matched_slot.end_at,
            idempotency_key=confirm_idempotency,
        )
    except AppError as err:
        logger.warning("agent_booking_confirm_failed", error=err.message)
        return {"success": False, "error": err.message}
    except IntegrationUnavailable:
        return {
            "success": False,
            "error": "Calendar service is temporarily unavailable. Please try again.",
        }
    except Exception as err:
        logger.error("agent_booking_confirm_unexpected", error_type=type(err).__name__)
        return {
            "success": False,
            "error": "An unexpected error occurred. The booking may or may not have been created.",
        }

    # Handle unknown outcome
    if isinstance(result, dict) and result.get("status") == "unknown":
        return {
            "success": False,
            "outcome": "unknown",
            "message": str(result.get("message", "The booking outcome is uncertain.")),
            "note": "Do not claim the meeting is confirmed. Tell the visitor to retry in a moment.",
        }

    return {
        "success": True,
        "meeting_id": str(result.meeting_id),
        "status": result.status,
        "start_at": result.start_at.isoformat(),
        "end_at": result.end_at.isoformat(),
        "time_zone": result.time_zone,
        "join_url": result.join_url,
        "notifications": result.notifications,
        "note": (
            "Meeting confirmed and calendar event created. "
            f"Confirmation email sent to {email}. "
            "Tell the visitor the meeting is confirmed and share the join URL if available."
        ),
    }


# ---------------------------------------------------------------------------
# Tool factory
# ---------------------------------------------------------------------------


def build_meeting_tools(
    settings: Settings,
    graph: GraphClient,
    db_factory: Any,  # Callable that returns AsyncSession for use in tool closures
    visitor_hash_provider: Any,  # Callable that returns visitor_hash
) -> list[FunctionTool]:
    """
    Build the meeting booking FunctionTools.

    db_factory and visitor_hash_provider are callables so the tools can be
    constructed at startup but resolve fresh DB sessions and visitor context
    at call time.
    """

    async def check_availability(
        duration_minutes: int = 30,
        window_start: str = "",
        window_end: str = "",
        time_zone: str = "UTC",
    ) -> dict[str, Any]:
        db = await db_factory()
        vh = await visitor_hash_provider()
        return await _check_availability(
            duration_minutes,
            window_start,
            window_end,
            time_zone,
            db=db,
            settings=settings,
            graph=graph,
            visitor_hash=vh,
        )

    async def create_booking(
        full_name: str,
        email: str,
        purpose: str,
        slot_id: str,
        start_at: str,
        end_at: str,
        time_zone: str,
        meeting_type: str = "Introductory call",
        duration_minutes: int = 30,
        organization: str | None = None,
        additional_info: str | None = None,
    ) -> dict[str, Any]:
        db = await db_factory()
        vh = await visitor_hash_provider()
        return await _create_booking(
            full_name,
            email,
            purpose,
            meeting_type,
            duration_minutes,
            slot_id,
            start_at,
            end_at,
            time_zone,
            organization,
            additional_info,
            db=db,
            settings=settings,
            graph=graph,
            visitor_hash=vh,
        )

    return [
        FunctionTool(
            name="check_meeting_availability",
            description=(
                "Check Oussama's real calendar availability and return bookable time slots. "
                "Call this when a visitor wants to schedule a meeting and you have collected "
                "their preferred date/time range. Never invent or guess available times."
            ),
            func=check_availability,
            input_model=CheckAvailabilityInput,
        ),
        FunctionTool(
            name="create_meeting_booking",
            description=(
                "Create a confirmed calendar event after the visitor has explicitly confirmed "
                "all meeting details. Only call this after the visitor says YES to the booking "
                "summary. Never call this speculatively. "
                "Required: full_name, email, purpose, slot_id, start_at, end_at, time_zone."
            ),
            func=create_booking,
            input_model=CreateBookingInput,
        ),
    ]
