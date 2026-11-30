import asyncio

import structlog

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.database.engine import check_database, close_database, get_session
from app.integrations.graph import GraphClient
from app.privacy.service import purge_expired_data


async def run() -> None:
    settings = get_settings()
    configure_logging(settings)
    if not settings.database_url:
        raise RuntimeError("DATABASE_URL is required for retention cleanup.")
    graph = GraphClient(settings) if settings.graph_configured else None
    try:
        await check_database(settings)
        async for db in get_session(settings):
            result = await purge_expired_data(db, graph)
        structlog.get_logger(__name__).info("retention_cleanup_completed", **result)
    finally:
        if graph is not None:
            await graph.close()
        await close_database()


if __name__ == "__main__":
    asyncio.run(run())
