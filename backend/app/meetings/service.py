import hashlib
import hmac
import re
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

import structlog
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.service import validate_visitor_hash
from app.core.audit import record_audit
from app.core.config import Settings
from app.core.errors import AppError, IntegrationUnavailable
from app.integrations.graph import (
    GraphClient,
    GraphConflict,
    GraphError,
    GraphUnavailable,
    GraphUnknownOutcome,
)
from app.integrations.power_automate import PowerAutomateClient
from app.meetings.availability import BookableSlot, derive_bookable_slots, slot_is_currently_free
from app.meetings.security import (
    create_meeting_confirmation_token,
    meeting_token_hash,
    read_meeting_confirmation_token,
)
from app.models.agent import (
    AgentAction,
    AgentVisitor,
    IntegrationEvent,
    Meeting,
    MeetingRequest,
)
from app.schemas.meetings import (
    MeetingAvailabilityResponse,
    MeetingCancelRequest,
    MeetingConfirmationResponse,
    MeetingRequestCreate,
    MeetingRequestResponse,
    MeetingSlotResponse,
)
from app.workflows.service import execute_workflow

logger = structlog.get_logger(__name__)
_IDEMPOTENCY_KEY = re.compile(r"^[A-Za-z0-9_-]{16,128}$")


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _iso(value: datetime) -> str:
    return value.astimezone(UTC).isoformat()


def _safe_http_url(value: str | None) -> str | None:
    if not value or len(value) > 2_048:
        return None
    parsed = urlparse(value)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        return None
    return value


def _request_matches(request: MeetingRequest, payload: MeetingRequestCreate) -> bool:
    return (
        request.full_name == payload.full_name.strip()
        and request.email == str(payload.email)
        and request.organization == (payload.organization.strip() if payload.organization else None)
        and request.purpose == payload.purpose.strip()
        and request.meeting_type == payload.meeting_type.strip()
        and request.preferred_windows
        == [
            {"start_at": _iso(window.start_at), "end_at": _iso(window.end_at)}
            for window in payload.preferred_windows
        ]
        and request.time_zone == payload.time_zone
        and request.duration_minutes == payload.duration_minutes
        and request.additional_info
        == (payload.additional_info.strip() if payload.additional_info else None)
    )


def _slot_response(slot: BookableSlot) -> MeetingSlotResponse:
    return MeetingSlotResponse(
        slot_id=slot.slot_id,
        start_at=slot.start_at,
        end_at=slot.end_at,
        time_zone=slot.time_zone,
        label=slot.label,
    )


def _stored_slots(request: MeetingRequest) -> list[MeetingSlotResponse]:
    slots: list[MeetingSlotResponse] = []
    for item in request.proposed_slots:
        if not isinstance(item, dict):
            continue
        slot_id = item.get("slot_id")
        start_at = item.get("start_at")
        end_at = item.get("end_at")
        time_zone = item.get("time_zone")
        label = item.get("label")
        if (
            not isinstance(slot_id, str)
            or not isinstance(start_at, str)
            or not isinstance(end_at, str)
            or not isinstance(time_zone, str)
            or not isinstance(label, str)
        ):
            continue
        try:
            slots.append(
                MeetingSlotResponse(
                    slot_id=slot_id,
                    start_at=datetime.fromisoformat(start_at),
                    end_at=datetime.fromisoformat(end_at),
                    time_zone=time_zone,
                    label=label,
                )
            )
        except ValueError:
            continue
    return slots


async def _meeting_visitor(db: AsyncSession, settings: Settings, visitor_hash: str) -> AgentVisitor:
    visitor_hash = validate_visitor_hash(visitor_hash)
    now = _utc_now()
    retention_deadline = now + timedelta(days=settings.meeting_retention_days)
    statement = (
        insert(AgentVisitor)
        .values(
            visitor_hash=visitor_hash,
            consent_at=now,
            retention_expires_at=retention_deadline,
            last_seen_at=now,
        )
        .on_conflict_do_update(
            index_elements=[AgentVisitor.visitor_hash],
            set_={
                "consent_at": now,
                "retention_expires_at": retention_deadline,
                "last_seen_at": now,
            },
        )
    )
    await db.execute(statement)
    visitor = await db.scalar(select(AgentVisitor).where(AgentVisitor.visitor_hash == visitor_hash))
    if visitor is None:
        raise RuntimeError("Visitor persistence failed.")
    return visitor


async def _owned_request(
    db: AsyncSession, request_id: uuid.UUID, visitor_hash: str
) -> MeetingRequest:
    request = await db.scalar(
        select(MeetingRequest)
        .join(AgentVisitor, MeetingRequest.visitor_id == AgentVisitor.id)
        .where(MeetingRequest.id == request_id, AgentVisitor.visitor_hash == visitor_hash)
        .with_for_update(of=MeetingRequest)
    )
    if request is None:
        raise AppError(404, "meeting_request_not_found", "Meeting request not found.")
    return request


def _validate_request_state(request: MeetingRequest) -> None:
    if request.status in {"confirmed", "cancelled"}:
        raise AppError(409, "meeting_request_closed", "This meeting request is already closed.")
    if request.status == "expired" or (
        request.confirmation_expires_at is not None
        and request.confirmation_expires_at <= _utc_now()
    ):
        raise AppError(410, "meeting_confirmation_expired", "Meeting confirmation has expired.")


def _availability_bounds(
    payload: MeetingRequestCreate, settings: Settings
) -> tuple[datetime, datetime] | None:
    now = _utc_now()
    earliest = min(window.start_at for window in payload.preferred_windows)
    latest = max(window.end_at for window in payload.preferred_windows)
    start = max(earliest, now + timedelta(minutes=settings.graph_slot_alignment_minutes))
    end = min(latest, now + timedelta(days=settings.meeting_lookahead_days))
    if end <= start:
        return None
    return start.astimezone(UTC), end.astimezone(UTC)


async def _refresh_availability(
    db: AsyncSession,
    settings: Settings,
    graph: GraphClient,
    request: MeetingRequest,
    visitor_hash: str,
) -> tuple[str, datetime, list[BookableSlot]]:
    _validate_request_state(request)
    payload = MeetingRequestCreate(
        full_name=request.full_name,
        email=request.email,
        organization=request.organization,
        purpose=request.purpose,
        meeting_type=request.meeting_type,
        preferred_windows=request.preferred_windows,
        time_zone=request.time_zone,
        duration_minutes=request.duration_minutes,
        additional_info=request.additional_info,
        consent=True,
    )
    bounds = _availability_bounds(payload, settings)
    slots: list[BookableSlot] = []
    if bounds is not None:
        try:
            view = await graph.get_availability(
                start_at=bounds[0], end_at=bounds[1], time_zone=settings.graph_time_zone
            )
            slots = derive_bookable_slots(
                view,
                [(window.start_at, window.end_at) for window in payload.preferred_windows],
                duration_minutes=request.duration_minutes,
                display_time_zone=request.time_zone,
                request_id=str(request.id),
                settings=settings,
            )
        except GraphConflict as error:
            request.status = "failed"
            request.updated_at = _utc_now()
            await db.commit()
            raise AppError(
                409, "calendar_conflict", "The calendar could not return availability."
            ) from error
        except GraphError as error:
            request.status = "failed"
            request.updated_at = _utc_now()
            await db.commit()
            raise IntegrationUnavailable("meeting_calendar") from error

    token = create_meeting_confirmation_token(request.id, visitor_hash, settings)
    expires_at = _utc_now() + timedelta(minutes=settings.meeting_confirmation_minutes)
    request.proposed_slots = [
        {
            "slot_id": slot.slot_id,
            "start_at": _iso(slot.start_at),
            "end_at": _iso(slot.end_at),
            "time_zone": slot.time_zone,
            "label": slot.label,
        }
        for slot in slots
    ]
    request.confirmation_token_hash = meeting_token_hash(token)
    request.confirmation_expires_at = expires_at
    request.status = "awaiting_confirmation"
    request.updated_at = _utc_now()
    await db.commit()
    return token, expires_at, slots


async def _request_by_scheduling_key(
    db: AsyncSession, scheduling_key: str, visitor_hash: str
) -> MeetingRequest | None:
    return await db.scalar(
        select(MeetingRequest)
        .join(AgentVisitor, MeetingRequest.visitor_id == AgentVisitor.id)
        .where(
            MeetingRequest.scheduling_key == scheduling_key,
            AgentVisitor.visitor_hash == visitor_hash,
        )
        .with_for_update(of=MeetingRequest)
    )


async def request_meeting(
    db: AsyncSession,
    settings: Settings,
    graph: GraphClient,
    visitor_hash: str,
    payload: MeetingRequestCreate,
    idempotency_key: str | None = None,
) -> MeetingRequestResponse:
    visitor_hash = validate_visitor_hash(visitor_hash)
    try:
        ZoneInfo(payload.time_zone)
    except Exception as error:
        raise AppError(422, "invalid_time_zone", "A valid IANA time zone is required.") from error
    key = idempotency_key or secrets.token_urlsafe(24)
    if not _IDEMPOTENCY_KEY.fullmatch(key):
        raise AppError(422, "invalid_idempotency_key", "A valid idempotency key is required.")
    scheduling_key = hashlib.sha256(f"meeting-request:{visitor_hash}:{key}".encode()).hexdigest()

    existing = await _request_by_scheduling_key(db, scheduling_key, visitor_hash)
    if existing is None:
        visitor = await _meeting_visitor(db, settings, visitor_hash)
        now = _utc_now()
        request = MeetingRequest(
            visitor_id=visitor.id,
            full_name=payload.full_name.strip(),
            email=str(payload.email),
            organization=payload.organization.strip() if payload.organization else None,
            purpose=payload.purpose.strip(),
            meeting_type=payload.meeting_type.strip(),
            preferred_windows=[
                {"start_at": _iso(window.start_at), "end_at": _iso(window.end_at)}
                for window in payload.preferred_windows
            ],
            time_zone=payload.time_zone,
            duration_minutes=payload.duration_minutes,
            additional_info=payload.additional_info.strip() if payload.additional_info else None,
            consent_at=now,
            expires_at=now + timedelta(days=settings.meeting_retention_days),
            status="pending",
            scheduling_key=scheduling_key,
        )
        db.add(request)
        try:
            await db.commit()
        except IntegrityError:
            await db.rollback()
            existing = await _request_by_scheduling_key(db, scheduling_key, visitor_hash)
            if existing is None:
                raise
        else:
            await db.refresh(request)
            record_audit(
                db,
                actor_hash=visitor_hash,
                action="meeting.requested",
                resource_type="meeting_request",
                resource_id=str(request.id),
                metadata={"meeting_type": request.meeting_type},
            )
            await db.commit()
            token, expires_at, slots = await _refresh_availability(
                db, settings, graph, request, visitor_hash
            )
            return MeetingRequestResponse(
                request_id=request.id,
                status=request.status,
                confirmation_token=token,
                confirmation_expires_at=expires_at,
                slots=[_slot_response(slot) for slot in slots],
            )

    if existing is None:
        raise RuntimeError("Meeting request persistence failed.")
    if not _request_matches(existing, payload):
        raise AppError(409, "idempotency_key_reused", "This idempotency key was already used.")
    if existing.status in {"confirmed", "cancelled", "expired"}:
        raise AppError(409, "meeting_request_closed", "This meeting request is already closed.")
    token, expires_at, slots = await _refresh_availability(
        db, settings, graph, existing, visitor_hash
    )
    return MeetingRequestResponse(
        request_id=existing.id,
        status=existing.status,
        confirmation_token=token,
        confirmation_expires_at=expires_at,
        slots=[_slot_response(slot) for slot in slots],
    )


async def get_meeting_availability(
    db: AsyncSession,
    settings: Settings,
    graph: GraphClient,
    visitor_hash: str,
    confirmation_token: str,
) -> MeetingAvailabilityResponse:
    token_data = read_meeting_confirmation_token(confirmation_token, settings)
    if token_data is None:
        raise AppError(403, "invalid_meeting_confirmation", "Meeting confirmation is invalid.")
    request_id, token_visitor = token_data
    if not hmac.compare_digest(token_visitor, validate_visitor_hash(visitor_hash)):
        raise AppError(403, "invalid_meeting_confirmation", "Meeting confirmation is invalid.")
    request = await _owned_request(db, request_id, visitor_hash)
    if not hmac.compare_digest(
        request.confirmation_token_hash or "", meeting_token_hash(confirmation_token)
    ):
        raise AppError(403, "invalid_meeting_confirmation", "Meeting confirmation is invalid.")
    token, expires_at, slots = await _refresh_availability(
        db, settings, graph, request, visitor_hash
    )
    return MeetingAvailabilityResponse(
        request_id=request.id,
        confirmation_token=token,
        confirmation_expires_at=expires_at,
        slots=[_slot_response(slot) for slot in slots],
    )


def _action_key(visitor_hash: str, idempotency_key: str) -> str:
    return hashlib.sha256(f"meeting-confirm:{visitor_hash}:{idempotency_key}".encode()).hexdigest()


async def _existing_action(
    db: AsyncSession, visitor_hash: str, idempotency_key: str
) -> AgentAction | None:
    return await db.scalar(
        select(AgentAction)
        .join(MeetingRequest, AgentAction.meeting_request_id == MeetingRequest.id)
        .join(AgentVisitor, MeetingRequest.visitor_id == AgentVisitor.id)
        .where(
            AgentAction.idempotency_key == _action_key(visitor_hash, idempotency_key),
            AgentVisitor.visitor_hash == visitor_hash,
        )
        .with_for_update(of=AgentAction)
    )


async def _confirmed_response(
    db: AsyncSession, request: MeetingRequest
) -> MeetingConfirmationResponse:
    meeting = await db.scalar(
        select(Meeting).where(Meeting.scheduling_key == request.scheduling_key)
    )
    if meeting is None:
        raise AppError(409, "meeting_not_recorded", "The confirmed meeting could not be loaded.")
    return MeetingConfirmationResponse(
        meeting_id=meeting.id,
        status=meeting.status,
        start_at=meeting.start_at,
        end_at=meeting.end_at,
        time_zone=meeting.time_zone,
        join_url=_safe_http_url(meeting.join_url),
        notifications={"visitor": "not_retried", "owner": "not_retried"},
    )


async def _persist_confirmed(
    db: AsyncSession,
    settings: Settings,
    graph: GraphClient,
    request: MeetingRequest,
    action: AgentAction,
    event_id: str,
    join_url: str | None,
    start_at: datetime,
    end_at: datetime,
    power_automate: PowerAutomateClient | None = None,
) -> MeetingConfirmationResponse:
    meeting = await db.scalar(
        select(Meeting).where(Meeting.scheduling_key == request.scheduling_key)
    )
    if meeting is None:
        meeting = Meeting(
            meeting_request_id=request.id,
            graph_event_id=event_id,
            scheduling_key=request.scheduling_key,
            start_at=start_at,
            end_at=end_at,
            time_zone=request.time_zone,
            join_url=join_url,
            status="confirmed",
        )
        db.add(meeting)
    else:
        meeting.graph_event_id = event_id
        meeting.join_url = join_url
        meeting.start_at = start_at
        meeting.end_at = end_at
        meeting.status = "confirmed"
        meeting.updated_at = _utc_now()
    request.status = "confirmed"
    request.updated_at = _utc_now()
    action.status = "confirmed"
    action.metadata_ = {
        **action.metadata_,
        "graph_event_id": event_id,
        "confirmed_at": _utc_now().isoformat(),
    }
    visitor = await db.get(AgentVisitor, request.visitor_id)
    if visitor is not None:
        record_audit(
            db,
            actor_hash=visitor.visitor_hash,
            action="meeting.confirmed",
            resource_type="meeting",
            resource_id=str(meeting.id),
            metadata={"meeting_request_id": str(request.id)},
        )
    await db.commit()
    response = MeetingConfirmationResponse(
        meeting_id=meeting.id,
        status="confirmed",
        start_at=meeting.start_at,
        end_at=meeting.end_at,
        time_zone=meeting.time_zone,
        join_url=_safe_http_url(meeting.join_url),
        notifications={"visitor": "failed", "owner": "not_configured"},
    )
    try:
        response.notifications = await _send_notifications(
            db, settings, graph, request, meeting, response.join_url
        )
    except Exception as error:
        await db.rollback()
        logger.error("meeting_notification_batch_failed", error_type=type(error).__name__)
    if power_automate is not None:
        response.notifications["power_automate"] = await _send_workflow(
            db,
            settings,
            power_automate,
            request,
            meeting,
            response.join_url,
        )
    return response


async def _send_workflow(
    db: AsyncSession,
    settings: Settings,
    client: PowerAutomateClient,
    request: MeetingRequest,
    meeting: Meeting,
    join_url: str | None,
) -> str:
    try:
        execution = await execute_workflow(
            db,
            client,
            workflow_name="meeting.confirmed",
            idempotency_key=f"meeting-confirmed-{request.scheduling_key}",
            payload={
                "event_type": "meeting.confirmed",
                "meeting_id": str(meeting.id),
                "meeting_request_id": str(request.id),
                "start_at": _iso(meeting.start_at),
                "end_at": _iso(meeting.end_at),
                "time_zone": meeting.time_zone,
                "meeting_type": request.meeting_type,
                "visitor": {"full_name": request.full_name, "email": request.email},
                "join_url": join_url,
            },
            max_attempts=settings.power_automate_max_attempts,
        )
    except Exception as error:
        await db.rollback()
        logger.error("meeting_workflow_failed", error_type=type(error).__name__)
        return "failed"
    return execution.status


async def _send_notifications(
    db: AsyncSession,
    settings: Settings,
    graph: GraphClient,
    request: MeetingRequest,
    meeting: Meeting,
    join_url: str | None,
) -> dict[str, str]:
    notifications: dict[str, str] = {}
    time_label = meeting.start_at.astimezone(ZoneInfo(request.time_zone)).strftime(
        "%A, %B %d, %Y at %I:%M %p %Z"
    )
    visitor_body = (
        f"Hello {request.full_name},\n\n"
        f"Your {request.meeting_type.lower()} meeting is confirmed for {time_label}.\n"
        f"Join URL: {join_url or 'The owner will share the joining details.'}\n\n"
        "This confirmation was sent by Oussama Hmoute's portfolio assistant."
    )
    owner_body = (
        f"New portfolio meeting: {request.meeting_type}\n"
        f"Visitor: {request.full_name} <{request.email}>\n"
        f"When: {time_label}\n"
        f"Purpose: {request.purpose}\n"
        f"Join URL: {join_url or 'Not provided by Microsoft Graph.'}"
    )
    recipients = [("visitor", request.email, "Your portfolio meeting is confirmed", visitor_body)]
    if settings.graph_owner_email:
        recipients.append(
            ("owner", settings.graph_owner_email, "New portfolio meeting confirmed", owner_body)
        )
    else:
        notifications["owner"] = "not_configured"
    for role, recipient, subject, body in recipients:
        outcome = "sent"
        try:
            await graph.send_mail(recipient=recipient, subject=subject, body=body)
        except GraphUnknownOutcome:
            outcome = "unknown"
        except GraphError:
            outcome = "failed"
        except Exception as error:
            outcome = "failed"
            logger.error("meeting_notification_failed", role=role, error_type=type(error).__name__)
        notifications[role] = outcome
        db.add(
            IntegrationEvent(
                integration="graph",
                event_type=f"meeting_email_{role}",
                status=outcome,
                reference_id=str(meeting.id),
                metadata_={"recipient_role": role},
            )
        )
        try:
            await db.commit()
        except Exception as error:
            await db.rollback()
            logger.error(
                "meeting_notification_log_failed", role=role, error_type=type(error).__name__
            )
    return notifications


async def confirm_meeting(
    db: AsyncSession,
    settings: Settings,
    graph: GraphClient,
    visitor_hash: str,
    *,
    confirmation_token: str,
    slot_id: str,
    start_at: datetime,
    end_at: datetime,
    idempotency_key: str,
    power_automate: PowerAutomateClient | None = None,
) -> MeetingConfirmationResponse | dict[str, str]:
    visitor_hash = validate_visitor_hash(visitor_hash)
    token_hash = meeting_token_hash(confirmation_token)
    action = await _existing_action(db, visitor_hash, idempotency_key)
    if action is not None:
        if not hmac.compare_digest(action.confirmation_token_hash or "", token_hash):
            raise AppError(403, "invalid_meeting_confirmation", "Meeting confirmation is invalid.")
        if action.meeting_request_id is None:
            raise AppError(409, "invalid_meeting_action", "This meeting action is invalid.")
        request = await _owned_request(db, action.meeting_request_id, visitor_hash)
        if action.status == "confirmed":
            return await _confirmed_response(db, request)
        if action.status not in {"prepared", "unknown"}:
            raise AppError(
                409, "meeting_action_not_retryable", "This meeting action cannot continue."
            )
        metadata = action.metadata_
        try:
            start_at = datetime.fromisoformat(str(metadata["start_at"]))
            end_at = datetime.fromisoformat(str(metadata["end_at"]))
        except (KeyError, ValueError) as error:
            raise AppError(
                409, "invalid_meeting_action", "This meeting action is invalid."
            ) from error
        if action.status == "unknown":
            try:
                event = await graph.find_event_by_transaction_id(
                    transaction_id=request.scheduling_key,
                    start_at=start_at - timedelta(minutes=1),
                    end_at=end_at + timedelta(minutes=1),
                    time_zone=settings.graph_time_zone,
                )
            except GraphError:
                event = None
            if event is None:
                return {
                    "status": "unknown",
                    "message": "The booking outcome is still unknown. Retry with the same key.",
                    "idempotency_key": idempotency_key,
                }
            try:
                return await _persist_confirmed(
                    db,
                    settings,
                    graph,
                    request,
                    action,
                    event.event_id,
                    event.join_url,
                    start_at,
                    end_at,
                    power_automate,
                )
            except Exception as error:
                await db.rollback()
                logger.error(
                    "meeting_reconciliation_persistence_failed", error_type=type(error).__name__
                )
                return {
                    "status": "unknown",
                    "message": "The booking outcome is unknown and will be reconciled safely.",
                    "idempotency_key": idempotency_key,
                }
    else:
        token_data = read_meeting_confirmation_token(confirmation_token, settings)
        if token_data is None:
            raise AppError(403, "invalid_meeting_confirmation", "Meeting confirmation is invalid.")
        request_id, token_visitor = token_data
        if not hmac.compare_digest(token_visitor, visitor_hash):
            raise AppError(403, "invalid_meeting_confirmation", "Meeting confirmation is invalid.")
        request = await _owned_request(db, request_id, visitor_hash)
        if not hmac.compare_digest(request.confirmation_token_hash or "", token_hash):
            raise AppError(403, "invalid_meeting_confirmation", "Meeting confirmation is invalid.")
        if request.confirmation_expires_at is None or request.confirmation_expires_at <= _utc_now():
            raise AppError(410, "meeting_confirmation_expired", "Meeting confirmation has expired.")
        if request.status != "awaiting_confirmation":
            raise AppError(409, "meeting_request_closed", "This meeting request is already closed.")
        selected = next(
            (
                slot
                for slot in _stored_slots(request)
                if slot.slot_id == slot_id and slot.start_at == start_at and slot.end_at == end_at
            ),
            None,
        )
        if selected is None:
            raise AppError(409, "slot_unavailable", "The selected slot is no longer offered.")
        start_at, end_at = selected.start_at, selected.end_at
        action = AgentAction(
            conversation_id=None,
            meeting_request_id=request.id,
            action_type="create_meeting",
            status="prepared",
            confirmation_token_hash=token_hash,
            idempotency_key=_action_key(visitor_hash, idempotency_key),
            metadata_={
                "slot_id": slot_id,
                "start_at": _iso(start_at),
                "end_at": _iso(end_at),
            },
        )
        db.add(action)
        await db.commit()
        await db.refresh(action)

    try:
        existing_event = await graph.find_event_by_transaction_id(
            transaction_id=request.scheduling_key,
            start_at=start_at - timedelta(minutes=1),
            end_at=end_at + timedelta(minutes=1),
            time_zone=settings.graph_time_zone,
        )
        if existing_event is None:
            view = await graph.get_availability(
                start_at=start_at, end_at=end_at, time_zone=settings.graph_time_zone
            )
            if not slot_is_currently_free(view, start_at, end_at):
                action.status = "failed"
                request.status = "awaiting_confirmation"
                await db.commit()
                raise AppError(409, "slot_unavailable", "The selected slot is no longer available.")
            event = await graph.create_event(
                full_name=request.full_name,
                email=request.email,
                purpose=request.purpose,
                meeting_type=request.meeting_type,
                start_at=start_at,
                end_at=end_at,
                time_zone=settings.graph_time_zone,
                scheduling_key=request.scheduling_key,
            )
        else:
            event = existing_event
    except GraphConflict:
        action.status = "failed"
        request.status = "awaiting_confirmation"
        await db.commit()
        raise AppError(
            409, "slot_unavailable", "The selected slot is no longer available."
        ) from None
    except GraphUnavailable:
        action.status = "failed"
        request.status = "awaiting_confirmation"
        await db.commit()
        raise IntegrationUnavailable("meeting_calendar") from None
    except GraphUnknownOutcome:
        action.status = "unknown"
        request.status = "awaiting_confirmation"
        await db.commit()
        return {
            "status": "unknown",
            "message": "The booking outcome is unknown and will be reconciled safely.",
            "idempotency_key": idempotency_key,
        }
    except AppError:
        raise
    except Exception as error:
        action.status = "unknown"
        request.status = "awaiting_confirmation"
        await db.commit()
        logger.error("meeting_confirmation_unknown", error_type=type(error).__name__)
        return {
            "status": "unknown",
            "message": "The booking outcome is unknown and will be reconciled safely.",
            "idempotency_key": idempotency_key,
        }

    try:
        return await _persist_confirmed(
            db,
            settings,
            graph,
            request,
            action,
            event.event_id,
            event.join_url,
            start_at,
            end_at,
            power_automate,
        )
    except Exception as error:
        await db.rollback()
        logger.error("meeting_confirmation_persistence_failed", error_type=type(error).__name__)
        return {
            "status": "unknown",
            "message": "The booking outcome is unknown and will be reconciled safely.",
            "idempotency_key": idempotency_key,
        }


async def cancel_meeting(
    db: AsyncSession,
    settings: Settings,
    graph: GraphClient,
    visitor_hash: str,
    meeting_id: uuid.UUID,
    payload: MeetingCancelRequest,
) -> dict[str, str]:
    visitor_hash = validate_visitor_hash(visitor_hash)
    meeting = await db.scalar(
        select(Meeting)
        .join(MeetingRequest, Meeting.meeting_request_id == MeetingRequest.id)
        .join(AgentVisitor, MeetingRequest.visitor_id == AgentVisitor.id)
        .where(Meeting.id == meeting_id, AgentVisitor.visitor_hash == visitor_hash)
        .with_for_update(of=Meeting)
    )
    if meeting is None:
        raise AppError(404, "meeting_not_found", "Meeting not found.")
    if meeting.status == "cancelled":
        return {
            "meeting_id": str(meeting.id),
            "status": "cancelled",
            "message": "Already cancelled.",
        }
    if not meeting.graph_event_id:
        raise AppError(
            409, "meeting_not_cancellable", "This meeting has no calendar event to cancel."
        )
    try:
        await graph.cancel_event(meeting.graph_event_id)
    except GraphUnknownOutcome:
        meeting.status = "unknown"
        meeting.updated_at = _utc_now()
        await db.commit()
        return {
            "meeting_id": str(meeting.id),
            "status": "unknown",
            "message": "Cancellation outcome is unknown and will be reconciled safely.",
        }
    except GraphUnavailable as error:
        raise IntegrationUnavailable("meeting_calendar") from error
    meeting.status = "cancelled"
    meeting.updated_at = _utc_now()
    request = await db.get(MeetingRequest, meeting.meeting_request_id)
    if request is not None:
        request.status = "cancelled"
        request.updated_at = _utc_now()
    db.add(
        AgentAction(
            conversation_id=None,
            meeting_request_id=meeting.meeting_request_id,
            action_type="cancel_meeting",
            status="confirmed",
            idempotency_key=hashlib.sha256(
                f"meeting-cancel:{meeting.id}:{secrets.token_urlsafe(16)}".encode()
            ).hexdigest(),
            metadata_={"reason": payload.reason or ""},
        )
    )
    record_audit(
        db,
        actor_hash=visitor_hash,
        action="meeting.cancelled",
        resource_type="meeting",
        resource_id=str(meeting.id),
    )
    await db.commit()
    return {
        "meeting_id": str(meeting.id),
        "status": "cancelled",
        "message": "The meeting was cancelled.",
    }
