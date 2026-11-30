from uuid import UUID

from fastapi import APIRouter, Depends, Header, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    db_session,
    get_graph_client,
    get_optional_power_automate_client,
    require_internal_token,
    require_visitor_hash,
)
from app.integrations.graph import GraphClient
from app.integrations.power_automate import PowerAutomateClient
from app.meetings.service import (
    cancel_meeting,
    confirm_meeting,
    get_meeting_availability,
    request_meeting,
)
from app.schemas.meetings import (
    MeetingAvailabilityResponse,
    MeetingCancellationResponse,
    MeetingCancelRequest,
    MeetingConfirmationResponse,
    MeetingConfirmRequest,
    MeetingRequestCreate,
    MeetingRequestResponse,
    MeetingUnknownResponse,
)

router = APIRouter(
    prefix="/api/meetings",
    tags=["meetings"],
    dependencies=[Depends(require_internal_token)],
)


@router.post("/request", response_model=MeetingRequestResponse, status_code=201)
async def create_meeting_request(
    payload: MeetingRequestCreate,
    request: Request,
    graph: GraphClient = Depends(get_graph_client),
    db: AsyncSession = Depends(db_session),
    visitor_hash: str = Depends(require_visitor_hash),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
) -> MeetingRequestResponse:
    return await request_meeting(
        db,
        request.app.state.settings,
        graph,
        visitor_hash,
        payload,
        idempotency_key,
    )


@router.get("/availability", response_model=MeetingAvailabilityResponse)
async def read_meeting_availability(
    request: Request,
    graph: GraphClient = Depends(get_graph_client),
    db: AsyncSession = Depends(db_session),
    visitor_hash: str = Depends(require_visitor_hash),
    confirmation_token: str = Header(alias="X-Meeting-Confirmation"),
) -> MeetingAvailabilityResponse:
    return await get_meeting_availability(
        db, request.app.state.settings, graph, visitor_hash, confirmation_token
    )


@router.post(
    "/confirm",
    response_model=MeetingConfirmationResponse | MeetingUnknownResponse,
)
async def confirm_meeting_request(
    payload: MeetingConfirmRequest,
    request: Request,
    graph: GraphClient = Depends(get_graph_client),
    power_automate: PowerAutomateClient | None = Depends(get_optional_power_automate_client),
    db: AsyncSession = Depends(db_session),
    visitor_hash: str = Depends(require_visitor_hash),
) -> MeetingConfirmationResponse | dict[str, str]:
    return await confirm_meeting(
        db,
        request.app.state.settings,
        graph,
        visitor_hash,
        confirmation_token=payload.confirmation_token,
        slot_id=payload.slot_id,
        start_at=payload.start_at,
        end_at=payload.end_at,
        idempotency_key=payload.idempotency_key,
        power_automate=power_automate,
    )


@router.post(
    "/{meeting_id}/cancel",
    response_model=MeetingCancellationResponse,
)
async def cancel_meeting_request(
    meeting_id: UUID,
    payload: MeetingCancelRequest,
    request: Request,
    graph: GraphClient = Depends(get_graph_client),
    db: AsyncSession = Depends(db_session),
    visitor_hash: str = Depends(require_visitor_hash),
) -> dict[str, str]:
    return await cancel_meeting(
        db, request.app.state.settings, graph, visitor_hash, meeting_id, payload
    )
