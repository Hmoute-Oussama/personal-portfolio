import asyncio
from collections.abc import AsyncIterator
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.events import AgentEvent
from app.agent.runtime import AgentEngine
from app.agent.service import (
    create_conversation,
    delete_conversation,
    get_conversation,
    list_messages,
    stream_conversation_message,
)
from app.api.deps import (
    db_session,
    get_agent_engine,
    require_internal_token,
    require_visitor_hash,
    stream_slot,
)
from app.privacy.service import erase_visitor
from app.schemas.agent import (
    ConversationCreateRequest,
    ConversationDetailResponse,
    ConversationResponse,
    MessageCreateRequest,
    MessageResponse,
)

router = APIRouter(
    prefix="/api/agent", tags=["agent"], dependencies=[Depends(require_internal_token)]
)


@router.get("/health")
async def agent_health(request: Request) -> dict[str, object]:
    settings = request.app.state.settings
    return {
        "agent": {"configured": settings.agent_configured},
        "microsoft_graph": {"configured": settings.graph_configured},
    }


@router.post("/sessions", response_model=ConversationResponse, status_code=201)
async def start_conversation(
    request: Request,
    payload: ConversationCreateRequest,
    db: AsyncSession = Depends(db_session),
    visitor_hash: str = Depends(require_visitor_hash),
) -> ConversationResponse:
    settings = request.app.state.settings
    conversation = await create_conversation(db, settings, visitor_hash)
    return ConversationResponse.model_validate(conversation)


@router.get("/sessions/{conversation_id}", response_model=ConversationDetailResponse)
async def read_conversation(
    conversation_id: UUID,
    db: AsyncSession = Depends(db_session),
    visitor_hash: str = Depends(require_visitor_hash),
) -> ConversationDetailResponse:
    conversation = await get_conversation(db, conversation_id, visitor_hash)
    messages = await list_messages(db, conversation.id)
    return ConversationDetailResponse(
        id=conversation.id,
        status=conversation.status,
        created_at=conversation.created_at,
        expires_at=conversation.expires_at,
        messages=[MessageResponse.model_validate(message) for message in messages],
    )


@router.delete("/sessions/{conversation_id}", status_code=204)
async def remove_conversation(
    conversation_id: UUID,
    db: AsyncSession = Depends(db_session),
    visitor_hash: str = Depends(require_visitor_hash),
) -> Response:
    await delete_conversation(db, conversation_id, visitor_hash)
    return Response(status_code=204)


@router.delete("/visitor", status_code=204)
async def remove_visitor_data(
    request: Request,
    db: AsyncSession = Depends(db_session),
    visitor_hash: str = Depends(require_visitor_hash),
) -> Response:
    await erase_visitor(db, getattr(request.app.state, "graph_client", None), visitor_hash)
    return Response(status_code=204)


@router.post("/sessions/{conversation_id}/messages")
async def send_message(
    conversation_id: UUID,
    payload: MessageCreateRequest,
    request: Request,
    db: AsyncSession = Depends(db_session),
    visitor_hash: str = Depends(require_visitor_hash),
    engine: AgentEngine = Depends(get_agent_engine),
    _stream_slot: None = Depends(stream_slot),
) -> StreamingResponse:
    settings = request.app.state.settings
    lock = request.app.state.conversation_locks[conversation_id.int % 64]

    async def events() -> AsyncIterator[str]:
        acquired = False
        try:
            try:
                await asyncio.wait_for(lock.acquire(), timeout=5)
                acquired = True
            except TimeoutError:
                yield AgentEvent(
                    "error",
                    {
                        "code": "conversation_busy",
                        "message": "This conversation is processing another message.",
                    },
                ).encode()
                return
            async for event in stream_conversation_message(
                db,
                settings,
                engine,
                conversation_id,
                visitor_hash,
                payload.content,
            ):
                yield event.encode()
        except Exception as error:
            request_id = getattr(request.state, "request_id", "")
            yield AgentEvent(
                "error",
                {
                    "code": "stream_interrupted",
                    "message": "The response stream was interrupted.",
                    "request_id": request_id,
                },
            ).encode()
            raise error
        finally:
            if acquired:
                lock.release()

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-store",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
