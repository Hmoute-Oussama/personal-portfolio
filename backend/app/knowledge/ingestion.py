import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.knowledge.embeddings import EmbeddingClient
from app.knowledge.models import (
    KnowledgeChunk,
    KnowledgeDocument,
    chunk_text,
    clean_text,
    content_hash,
    document_fingerprint,
)
from app.knowledge.qdrant import delete_stale_source_points, upsert_chunks
from app.models.agent import KnowledgeSource


def build_chunks(document: KnowledgeDocument) -> list[KnowledgeChunk]:
    cleaned = clean_text(document.content)
    digest = content_hash(cleaned)
    return [
        KnowledgeChunk(
            point_id=str(uuid.uuid5(uuid.NAMESPACE_URL, f"{document.source_key}:{index}")),
            source_key=document.source_key,
            source_type=document.source_type,
            title=document.title,
            content=chunk,
            url=document.url,
            visibility=document.visibility,
            content_hash=digest,
            chunk_index=index,
        )
        for index, chunk in enumerate(chunk_text(cleaned))
    ]


async def ingest_documents(
    db: AsyncSession,
    settings: Settings,
    embeddings: EmbeddingClient,
    documents: Sequence[KnowledgeDocument],
    *,
    force: bool = False,
) -> list[KnowledgeSource]:
    sources: list[KnowledgeSource] = []
    for document in documents:
        digest = document_fingerprint(document)
        source = await db.scalar(
            select(KnowledgeSource).where(KnowledgeSource.source_key == document.source_key)
        )
        if (
            not force
            and source is not None
            and source.content_hash == digest
            and source.status == "ingested"
        ):
            sources.append(source)
            continue

        if source is None:
            source = KnowledgeSource(
                source_key=document.source_key,
                source_type=document.source_type,
                title=document.title,
                url=document.url,
                visibility=document.visibility,
                content_hash=digest,
                status="pending",
                chunk_count=0,
            )
            db.add(source)
        else:
            source.source_type = document.source_type
            source.title = document.title
            source.url = document.url
            source.visibility = document.visibility
            source.content_hash = digest
            source.status = "pending"
            source.chunk_count = 0
            source.updated_at = datetime.now(UTC)
        await db.commit()
        await db.refresh(source)

        try:
            chunks = build_chunks(document)
            vectors = await embeddings.embed_texts([chunk.content for chunk in chunks])
            await upsert_chunks(settings, chunks, vectors)
            await delete_stale_source_points(settings, document.source_key, keep_count=len(chunks))
            source.status = "ingested"
            source.chunk_count = len(chunks)
            source.updated_at = datetime.now(UTC)
            await db.commit()
            await db.refresh(source)
        except Exception:
            source.status = "failed"
            source.updated_at = datetime.now(UTC)
            await db.commit()
            raise
        sources.append(source)
    return sources
