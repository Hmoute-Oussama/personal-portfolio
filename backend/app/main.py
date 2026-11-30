import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.agent.runtime import FoundryAgentEngine
from app.api.agent import router as agent_router
from app.api.health import router as health_router
from app.api.meetings import router as meetings_router
from app.api.workflows import router as workflows_router
from app.core.config import Settings, get_settings
from app.core.errors import register_error_handlers
from app.core.logging import configure_logging
from app.core.middleware import register_middleware
from app.database.engine import check_database, close_database
from app.integrations.graph import GraphClient
from app.integrations.power_automate import PowerAutomateClient
from app.knowledge.qdrant import close_qdrant, ensure_collection


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings: Settings = app.state.settings
    configure_logging(settings)
    app.state.agent_engine = None
    app.state.graph_client = None
    app.state.power_automate_client = None
    try:
        if settings.database_url:
            await check_database(settings)
        if settings.qdrant_url:
            await ensure_collection(settings)
        if settings.agent_configured:
            app.state.agent_engine = FoundryAgentEngine(settings)
        if settings.graph_configured:
            app.state.graph_client = GraphClient(settings)
        if settings.power_automate_configured:
            app.state.power_automate_client = PowerAutomateClient(settings)
        yield
    finally:
        engine = getattr(app.state, "agent_engine", None)
        if engine is not None:
            await engine.close()
        graph_client = getattr(app.state, "graph_client", None)
        if graph_client is not None:
            await graph_client.close()
        power_automate_client = getattr(app.state, "power_automate_client", None)
        if power_automate_client is not None:
            await power_automate_client.close()
        await close_qdrant()
        await close_database()


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    docs_enabled = settings.environment != "production"
    app = FastAPI(
        title="Oussama Hmoute Portfolio Agent API",
        version="0.1.0",
        lifespan=lifespan,
        docs_url="/docs" if docs_enabled else None,
        redoc_url=None,
        openapi_url="/openapi.json" if docs_enabled else None,
    )
    app.state.settings = settings
    app.state.agent_stream_semaphore = asyncio.Semaphore(settings.agent_max_concurrent_streams)
    app.state.conversation_locks = tuple(asyncio.Lock() for _ in range(64))
    register_middleware(app, settings)
    register_error_handlers(app)
    app.include_router(health_router)
    app.include_router(agent_router)
    app.include_router(meetings_router)
    app.include_router(workflows_router)

    @app.get("/", include_in_schema=False)
    async def service_root() -> dict[str, str]:
        return {"service": "portfolio-agent", "status": "running"}

    return app


app = create_app()
