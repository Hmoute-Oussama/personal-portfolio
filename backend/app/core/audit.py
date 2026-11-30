import hashlib
from typing import Literal

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import safe_metadata
from app.models.agent import AuditRecord


def record_audit(
    db: AsyncSession,
    *,
    actor_hash: str,
    action: str,
    resource_type: str,
    resource_id: str | None = None,
    metadata: dict[str, object] | None = None,
    actor_type: Literal["visitor", "admin", "service"] = "visitor",
) -> None:
    db.add(
        AuditRecord(
            actor_type=actor_type,
            actor_hash=actor_hash,
            action=action[:100],
            resource_type=resource_type[:80],
            resource_id=resource_id[:255] if resource_id else None,
            metadata_=safe_metadata(metadata or {}),
        )
    )


def erasure_actor_hash(visitor_hash: str) -> str:
    return hashlib.sha256(f"erased-visitor:{visitor_hash}".encode()).hexdigest()
