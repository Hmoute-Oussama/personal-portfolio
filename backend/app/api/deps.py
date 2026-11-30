import asyncio
import secrets
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.runtime import AgentEngine
from app.agent.service import validate_visitor_hash
from app.core.config import Settings
from app.core.errors import AppError, IntegrationUnavailable
from app.core.metrics import ACTIVE_AGENT_STREAMS
from app.core.rate_limit import enforce_rate_limit
from app.database.engine import get_session
from app.integrations.graph import GraphClient
from app.integrations.power_automate import PowerAutomateClient


async def db_session(request: Request) -> AsyncIterator[AsyncSession]:
    settings: Settings = request.app.state.settings
    async for session in get_session(settings):
        yield session


async def require_internal_token(
    request: Request,
    authorization: str | None = Header(default=None),
) -> None:
    settings: Settings = request.app.state.settings
    expected = settings.internal_token.get_secret_value() if settings.internal_token else None
    if not expected or not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Service authentication is required.")
    supplied = authorization.removeprefix("Bearer ")
    if not secrets.compare_digest(supplied, expected):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Service authentication is required.")


def get_request_id(request: Request) -> str:
    return getattr(request.state, "request_id", "")


def get_agent_engine(request: Request) -> AgentEngine:
    engine: AgentEngine | None = getattr(request.app.state, "agent_engine", None)
    if engine is None:
        raise IntegrationUnavailable("agent")
    return engine


def get_graph_client(request: Request) -> GraphClient:
    client: GraphClient | None = getattr(request.app.state, "graph_client", None)
    if client is None:
        raise IntegrationUnavailable("meeting_calendar")
    return client


def get_optional_power_automate_client(
    request: Request,
) -> PowerAutomateClient | None:
    client: PowerAutomateClient | None = getattr(request.app.state, "power_automate_client", None)
    return client


def require_power_automate(request: Request) -> None:
    settings: Settings = request.app.state.settings
    if not settings.power_automate_configured:
        raise IntegrationUnavailable("power_automate")


async def require_visitor_hash(
    request: Request,
    x_visitor_hash: str | None = Header(default=None),
    db: AsyncSession = Depends(db_session),
) -> str:
    visitor_hash = validate_visitor_hash(x_visitor_hash)
    settings: Settings = request.app.state.settings
    if settings.database_url:
        await enforce_rate_limit(
            db,
            scope="visitor",
            identity=visitor_hash,
            limit=settings.rate_limit_visitor_requests,
            window_seconds=settings.rate_limit_window_seconds,
        )
    return visitor_hash


@asynccontextmanager
async def stream_slot(request: Request) -> AsyncIterator[None]:
    semaphore: asyncio.Semaphore = request.app.state.agent_stream_semaphore
    try:
        await asyncio.wait_for(semaphore.acquire(), timeout=5)
    except TimeoutError as error:
        raise AppError(
            503, "agent_busy", "The assistant is busy. Please try again shortly."
        ) from error
    ACTIVE_AGENT_STREAMS.inc()
    try:
        yield
    finally:
        ACTIVE_AGENT_STREAMS.dec()
        semaphore.release()
