import hashlib
from datetime import UTC, datetime, timedelta

from sqlalchemy import case
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.models.agent import AgentRateLimit


def rate_storage_key(scope: str, identity: str) -> str:
    return hashlib.sha256(f"{scope}:{identity}".encode()).hexdigest()


async def enforce_rate_limit(
    db: AsyncSession,
    *,
    scope: str,
    identity: str,
    limit: int,
    window_seconds: int,
) -> None:
    now = datetime.now(UTC)
    window_start = now - timedelta(seconds=now.timestamp() % window_seconds)
    statement = (
        insert(AgentRateLimit)
        .values(key=rate_storage_key(scope, identity), window_start=window_start, count=1)
        .on_conflict_do_update(
            index_elements=[AgentRateLimit.key],
            set_={
                "count": case(
                    (AgentRateLimit.window_start == window_start, AgentRateLimit.count + 1),
                    else_=1,
                ),
                "window_start": window_start,
            },
        )
        .returning(AgentRateLimit.count)
    )
    count = await db.scalar(statement)
    await db.commit()
    if count is not None and count > limit:
        raise AppError(429, "rate_limited", "Too many requests. Please try again shortly.")
