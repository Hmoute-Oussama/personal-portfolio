import hashlib
from datetime import UTC, datetime

import structlog
from sqlalchemy import exists, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.service import validate_visitor_hash
from app.core.audit import erasure_actor_hash, record_audit
from app.core.errors import AppError, IntegrationUnavailable
from app.integrations.graph import GraphClient, GraphError, GraphUnknownOutcome
from app.models.agent import AgentConversation, AgentVisitor, Meeting, MeetingRequest

logger = structlog.get_logger(__name__)
_RETENTION_ACTOR = hashlib.sha256(b"portfolio-retention-service").hexdigest()


async def _cancel_external_event(graph: GraphClient | None, meeting: Meeting) -> bool:
    if not meeting.graph_event_id:
        return True
    if graph is None:
        return False
    try:
        await graph.cancel_event(meeting.graph_event_id)
    except GraphUnknownOutcome:
        return False
    except GraphError as error:
        raise IntegrationUnavailable("meeting_calendar") from error
    return True


async def erase_visitor(
    db: AsyncSession,
    graph: GraphClient | None,
    visitor_hash: str,
) -> None:
    visitor_hash = validate_visitor_hash(visitor_hash)
    visitor = await db.scalar(
        select(AgentVisitor)
        .where(AgentVisitor.visitor_hash == visitor_hash)
        .with_for_update(of=AgentVisitor)
    )
    if visitor is None:
        raise AppError(404, "visitor_not_found", "Visitor data was not found.")
    meetings = (
        await db.scalars(
            select(Meeting)
            .join(MeetingRequest, Meeting.meeting_request_id == MeetingRequest.id)
            .where(
                MeetingRequest.visitor_id == visitor.id,
                Meeting.status != "cancelled",
                Meeting.graph_event_id.is_not(None),
            )
            .with_for_update(of=Meeting, skip_locked=True)
        )
    ).all()
    for meeting in meetings:
        if not await _cancel_external_event(graph, meeting):
            raise AppError(
                409,
                "erasure_not_safe",
                "Calendar cancellation must be verified before visitor data can be erased.",
            )
    visitor_id = visitor.id
    await db.delete(visitor)
    record_audit(
        db,
        actor_hash=erasure_actor_hash(visitor_hash),
        action="visitor.erased",
        resource_type="visitor",
        resource_id=str(visitor_id),
    )
    await db.commit()


async def purge_expired_data(db: AsyncSession, graph: GraphClient | None = None) -> dict[str, int]:
    now = datetime.now(UTC)
    conversations = (
        await db.scalars(
            select(AgentConversation)
            .where(AgentConversation.expires_at <= now)
            .with_for_update(skip_locked=True)
        )
    ).all()
    conversation_count = 0
    for conversation in conversations:
        await db.delete(conversation)
        record_audit(
            db,
            actor_hash=_RETENTION_ACTOR,
            actor_type="service",
            action="conversation.retention_purged",
            resource_type="conversation",
            resource_id=str(conversation.id),
        )
        conversation_count += 1

    requests = (
        await db.scalars(
            select(MeetingRequest)
            .where(MeetingRequest.expires_at <= now)
            .with_for_update(skip_locked=True)
        )
    ).all()
    request_count = 0
    for request in requests:
        meeting = await db.scalar(
            select(Meeting)
            .where(Meeting.meeting_request_id == request.id)
            .with_for_update(of=Meeting, skip_locked=True)
        )
        if meeting is not None and meeting.status != "cancelled":
            if not await _cancel_external_event(graph, meeting):
                logger.warning("retention_calendar_cancel_pending", meeting_id=str(meeting.id))
                continue
        request_id = request.id
        await db.delete(request)
        record_audit(
            db,
            actor_hash=_RETENTION_ACTOR,
            actor_type="service",
            action="meeting_request.retention_purged",
            resource_type="meeting_request",
            resource_id=str(request_id),
        )
        request_count += 1

    expired_visitors = (
        await db.scalars(
            select(AgentVisitor)
            .where(
                AgentVisitor.retention_expires_at <= now,
                ~exists().where(AgentConversation.visitor_id == AgentVisitor.id),
                ~exists().where(MeetingRequest.visitor_id == AgentVisitor.id),
            )
            .with_for_update(of=AgentVisitor, skip_locked=True)
        )
    ).all()
    visitor_count = 0
    for visitor in expired_visitors:
        visitor_id = visitor.id
        await db.delete(visitor)
        record_audit(
            db,
            actor_hash=_RETENTION_ACTOR,
            actor_type="service",
            action="visitor.retention_purged",
            resource_type="visitor",
            resource_id=str(visitor_id),
        )
        visitor_count += 1
    await db.commit()
    return {
        "conversations": conversation_count,
        "meeting_requests": request_count,
        "visitors": visitor_count,
    }
