import asyncio
import re
import time
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import structlog
from agent_framework import AgentSession
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.context import agent_db, agent_visitor_hash
from app.agent.events import AgentEvent
from app.agent.runtime import AgentEngine
from app.agent.streaming import process_agent_stream
from app.core.audit import record_audit
from app.core.config import Settings
from app.core.errors import AppError
from app.models.agent import AgentConversation, AgentMessage, AgentToolExecution, AgentVisitor

logger = structlog.get_logger(__name__)
_VISITOR_HASH = re.compile(r"^[0-9a-f]{64}$")


def validate_visitor_hash(value: str | None) -> str:
    if value is None or not _VISITOR_HASH.fullmatch(value):
        raise AppError(400, "invalid_visitor", "A valid visitor identifier is required.")
    return value


async def create_conversation(
    db: AsyncSession, settings: Settings, visitor_hash: str
) -> AgentConversation:
    visitor_hash = validate_visitor_hash(visitor_hash)
    now = datetime.now(UTC)
    retention_deadline = now + timedelta(days=settings.conversation_retention_days)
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

    conversation = AgentConversation(
        visitor_id=visitor.id,
        status="active",
        expires_at=retention_deadline,
        session_state=AgentSession().to_dict(),
    )
    db.add(conversation)
    record_audit(
        db,
        actor_hash=visitor_hash,
        action="conversation.created",
        resource_type="conversation",
        resource_id=str(conversation.id),
        metadata={"retention_days": settings.conversation_retention_days},
    )
    await db.commit()
    await db.refresh(conversation)
    return conversation


async def get_conversation(
    db: AsyncSession,
    conversation_id: uuid.UUID,
    visitor_hash: str,
    *,
    for_update: bool = False,
    allow_expired: bool = False,
) -> AgentConversation:
    visitor_hash = validate_visitor_hash(visitor_hash)
    statement = (
        select(AgentConversation)
        .join(AgentVisitor, AgentConversation.visitor_id == AgentVisitor.id)
        .where(
            AgentConversation.id == conversation_id,
            AgentVisitor.visitor_hash == visitor_hash,
            AgentConversation.status != "deleted",
        )
    )
    if for_update:
        statement = statement.with_for_update(of=AgentConversation)
    conversation = await db.scalar(statement)
    if conversation is None:
        raise AppError(404, "conversation_not_found", "Conversation not found.")
    if not allow_expired and conversation.expires_at <= datetime.now(UTC):
        raise AppError(410, "conversation_expired", "Conversation has expired.")
    return conversation


async def list_messages(
    db: AsyncSession, conversation_id: uuid.UUID, *, limit: int = 50
) -> list[AgentMessage]:
    result = await db.scalars(
        select(AgentMessage)
        .where(AgentMessage.conversation_id == conversation_id)
        .order_by(AgentMessage.created_at.desc())
        .limit(limit)
    )
    return list(reversed(list(result.all())))


async def delete_conversation(
    db: AsyncSession, conversation_id: uuid.UUID, visitor_hash: str
) -> None:
    conversation = await get_conversation(
        db, conversation_id, visitor_hash, for_update=True, allow_expired=True
    )
    conversation_id_value = str(conversation.id)
    await db.delete(conversation)
    record_audit(
        db,
        actor_hash=visitor_hash,
        action="conversation.deleted",
        resource_type="conversation",
        resource_id=conversation_id_value,
    )
    await db.commit()


def restore_session(conversation: AgentConversation) -> AgentSession:
    if conversation.session_state:
        return AgentSession.from_dict(dict(conversation.session_state))
    return AgentSession(session_id=str(conversation.id))


def trim_session_history(session: AgentSession, max_messages: int) -> None:
    history = session.state.get("in_memory")
    if not isinstance(history, dict):
        return
    messages = history.get("messages")
    if isinstance(messages, list) and len(messages) > max_messages:
        history["messages"] = messages[-max_messages:]


async def _record_tool_execution(
    db: AsyncSession,
    conversation_id: uuid.UUID,
    *,
    tool_name: str,
    status: str,
    duration_ms: int,
    error_code: str | None = None,
) -> None:
    db.add(
        AgentToolExecution(
            conversation_id=conversation_id,
            tool_name=tool_name[:100],
            status=status,
            duration_ms=max(duration_ms, 0),
            safe_arguments={},
            error_code=error_code[:100] if error_code else None,
        )
    )
    try:
        await db.commit()
    except Exception as error:
        await db.rollback()
        logger.error(
            "agent_tool_execution_persistence_failed",
            conversation_id=str(conversation_id),
            error_type=type(error).__name__,
        )


async def stream_conversation_message(
    db: AsyncSession,
    settings: Settings,
    engine: AgentEngine,
    conversation_id: uuid.UUID,
    visitor_hash: str,
    content: str,
) -> AsyncIterator[AgentEvent]:
    content = content.strip()
    if not content:
        raise AppError(422, "invalid_message", "Message content is required.")
    if len(content) > settings.max_message_characters:
        raise AppError(422, "message_too_long", "Message content is too long.")

    conversation = await get_conversation(db, conversation_id, visitor_hash, for_update=True)
    db.add(
        AgentMessage(
            conversation_id=conversation.id,
            role="user",
            content=content,
            citations=[],
            metadata_={},
        )
    )
    await db.commit()

    session = restore_session(conversation)
    # Inject per-request context so meeting tools can access the DB and visitor identity
    agent_db.set(db)
    agent_visitor_hash.set(visitor_hash)
    text_parts: list[str] = []
    response_characters = 0
    citations: list[dict[str, object]] = []
    finish_reason: str | None = None
    tool_starts: dict[str, tuple[str, float]] = {}
    yield AgentEvent("message_start", {"role": "assistant"})

    try:
        async with asyncio.timeout(settings.agent_timeout_seconds):
            async for event in process_agent_stream(
                engine.run(content, session=session),
                allowed_tool_names=set(engine.allowed_tool_names),
                max_tool_calls=settings.agent_max_tool_calls,
            ):
                if event.type == "tool_start":
                    call_id = str(event.data.get("tool_call_id") or "")
                    tool_starts[call_id] = (
                        str(event.data.get("name") or "unknown"),
                        time.monotonic(),
                    )
                elif event.type == "tool_denied":
                    await _record_tool_execution(
                        db,
                        conversation.id,
                        tool_name=str(event.data.get("name") or "unknown"),
                        status="denied",
                        duration_ms=0,
                        error_code=str(event.data.get("reason") or "denied"),
                    )
                elif event.type == "tool_end":
                    call_id = str(event.data.get("tool_call_id") or "")
                    started = tool_starts.pop(call_id, None)
                    if started is not None:
                        tool_name, started_at = started
                        await _record_tool_execution(
                            db,
                            conversation.id,
                            tool_name=tool_name,
                            status=str(event.data.get("status") or "failed"),
                            duration_ms=int((time.monotonic() - started_at) * 1_000),
                        )
                elif event.type == "message_delta":
                    delta = str(event.data["text"])
                    text_parts.append(delta)
                    response_characters += len(delta)
                    if response_characters > settings.max_response_characters:
                        yield AgentEvent(
                            "error",
                            {
                                "code": "response_too_large",
                                "message": "The assistant response exceeded the safe limit.",
                            },
                        )
                        return
                elif event.type == "message_end":
                    finish_reason = (
                        str(event.data["finish_reason"])
                        if event.data["finish_reason"] is not None
                        else None
                    )
                    raw_citations = event.data.get("citations")
                    if isinstance(raw_citations, list):
                        citations = [
                            citation for citation in raw_citations if isinstance(citation, dict)
                        ]
                yield event
    except TimeoutError:
        logger.error("agent_stream_timeout", conversation_id=str(conversation.id))
        yield AgentEvent(
            "error",
            {"code": "agent_timeout", "message": "The assistant took too long to respond."},
        )
        return
    except Exception as error:
        logger.error(
            "agent_stream_failed",
            conversation_id=str(conversation.id),
            error_type=type(error).__name__,
        )
        yield AgentEvent(
            "error",
            {
                "code": "agent_unavailable",
                "message": "The assistant could not complete this response safely.",
            },
        )
        return

    assistant_text = "".join(text_parts).strip()
    if not assistant_text:
        yield AgentEvent(
            "error",
            {"code": "empty_response", "message": "The assistant returned an empty response."},
        )
        return

    assistant_message = AgentMessage(
        conversation_id=conversation.id,
        role="assistant",
        content=assistant_text,
        citations=citations,
        metadata_={"finish_reason": finish_reason} if finish_reason else {},
    )
    db.add(assistant_message)
    trim_session_history(session, settings.max_history_messages)
    conversation.session_state = session.to_dict()
    conversation.updated_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(assistant_message)
    yield AgentEvent("done", {"message_id": str(assistant_message.id)})
