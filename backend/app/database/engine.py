import ssl
from collections.abc import AsyncIterator
from pathlib import Path

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.sql import text

from app.core.config import Settings

_engine: AsyncEngine | None = None
_session_factory: async_sessionmaker[AsyncSession] | None = None


def _ssl_context(settings: Settings, host: str, sslmode: str | None) -> ssl.SSLContext | None:
    if host in {"localhost", "127.0.0.1", "postgres", "db"} and sslmode in {None, "disable"}:
        return None
    ca_cert = settings.database_ca_cert
    if not ca_cert and host.endswith(".pooler.supabase.com"):
        ca_cert = str(Path(__file__).parents[2] / "certs" / "supabase-pooler-root-2021.crt")
    context = ssl.create_default_context(cafile=ca_cert)
    context.check_hostname = True
    context.verify_mode = ssl.CERT_REQUIRED
    return context


def get_engine(settings: Settings) -> AsyncEngine:
    global _engine
    if _engine is not None:
        return _engine
    database_url = settings.database_url.get_secret_value() if settings.database_url else None
    if not database_url:
        raise RuntimeError("DATABASE_URL is not configured.")

    from sqlalchemy.engine import make_url

    url = make_url(database_url)
    if url.drivername in {"postgres", "postgresql"}:
        url = url.set(drivername="postgresql+asyncpg")
    query = dict(url.query)
    raw_sslmode = query.pop("sslmode", None)
    query.pop("uselibpqcompat", None)
    sslmode = raw_sslmode[0] if isinstance(raw_sslmode, tuple) else raw_sslmode
    url = url.set(query=query)
    host = url.host or ""
    context = _ssl_context(settings, host, sslmode)
    connect_args: dict[str, object] = {
        "timeout": 5,
        "server_settings": {
            "application_name": "portfolio-agent",
            "statement_timeout": "5000",
        },
    }
    if host.endswith(".pooler.supabase.com"):
        connect_args["statement_cache_size"] = 0
    if context is not None:
        connect_args["ssl"] = context

    _engine = create_async_engine(
        url,
        pool_size=settings.database_pool_size,
        max_overflow=settings.database_max_overflow,
        pool_timeout=5,
        pool_pre_ping=True,
        connect_args=connect_args,
    )
    return _engine


def get_session_factory(settings: Settings) -> async_sessionmaker[AsyncSession]:
    global _session_factory
    if _session_factory is None:
        _session_factory = async_sessionmaker(
            get_engine(settings), expire_on_commit=False, autoflush=False
        )
    return _session_factory


async def get_session(settings: Settings) -> AsyncIterator[AsyncSession]:
    factory = get_session_factory(settings)
    async with factory() as session:
        yield session


async def check_database(settings: Settings) -> bool:
    engine = get_engine(settings)
    async with engine.connect() as connection:
        await connection.execute(text("SELECT 1"))
    return True


async def close_database() -> None:
    global _engine, _session_factory
    if _engine is not None:
        await _engine.dispose()
    _engine = None
    _session_factory = None
