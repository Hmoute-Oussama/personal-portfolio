from fastapi import APIRouter, Depends, Request, Response
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from sqlalchemy.exc import SQLAlchemyError

from app.api.deps import require_internal_token
from app.core.config import Settings
from app.database.engine import check_database
from app.knowledge.qdrant import check_qdrant

router = APIRouter(tags=["health"])


@router.get("/health/live")
async def liveness() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/health/ready")
async def readiness(request: Request, response: Response) -> dict[str, object]:
    settings: Settings = request.app.state.settings
    components: dict[str, object] = {}
    ready = True

    if settings.database_url:
        try:
            await check_database(settings)
            components["database"] = {"status": "ready"}
        except (SQLAlchemyError, OSError, RuntimeError):
            components["database"] = {"status": "unavailable"}
            ready = False
    else:
        components["database"] = {"status": "unconfigured"}
        ready = False

    if settings.qdrant_url:
        try:
            await check_qdrant(settings)
            components["qdrant"] = {"status": "ready"}
        except Exception as error:
            components["qdrant"] = {"status": "unavailable", "error_type": type(error).__name__}
            ready = False
    else:
        components["qdrant"] = {"status": "unconfigured"}
        ready = False

    response.status_code = 200 if ready else 503
    return {"status": "ready" if ready else "degraded", "components": components}


@router.get("/internal/metrics", dependencies=[Depends(require_internal_token)])
async def metrics() -> Response:
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)


@router.get("/api/integrations/status")
async def integration_status(request: Request) -> dict[str, object]:
    settings: Settings = request.app.state.settings
    return {
        "agent": {"configured": settings.agent_configured},
        "embeddings": {"configured": settings.embeddings_configured},
        "microsoft_graph": {"configured": settings.graph_configured},
        "power_automate": {"configured": settings.power_automate_configured},
        "database": {"configured": bool(settings.database_url)},
        "qdrant": {"configured": bool(settings.qdrant_url)},
    }
