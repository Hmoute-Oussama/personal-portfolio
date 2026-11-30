from collections.abc import Sequence

from qdrant_client import AsyncQdrantClient, models

from app.core.config import Settings
from app.knowledge.models import KnowledgeChunk, RetrievedChunk

_client: AsyncQdrantClient | None = None


def get_qdrant_client(settings: Settings) -> AsyncQdrantClient:
    global _client
    if _client is None:
        if not settings.qdrant_url:
            raise RuntimeError("QDRANT_URL is not configured.")
        _client = AsyncQdrantClient(
            url=settings.qdrant_url,
            api_key=settings.qdrant_api_key.get_secret_value() if settings.qdrant_api_key else None,
            timeout=settings.qdrant_timeout_seconds,
        )
    return _client


async def ensure_collection(settings: Settings) -> None:
    client = get_qdrant_client(settings)
    if await client.collection_exists(settings.qdrant_collection):
        info = await client.get_collection(settings.qdrant_collection)
        vectors = info.config.params.vectors
        vector_config = vectors.get("text") if isinstance(vectors, dict) else vectors
        if vector_config is None:
            raise RuntimeError("Qdrant collection is missing the named text vector.")
        if vector_config.size != settings.embedding_vector_size:
            raise RuntimeError(
                "Qdrant vector size does not match EMBEDDING_VECTOR_SIZE. "
                "Create a new collection or migrate the existing one."
            )
        return
    await client.create_collection(
        collection_name=settings.qdrant_collection,
        vectors_config={
            "text": models.VectorParams(
                size=settings.embedding_vector_size,
                distance=models.Distance.COSINE,
            )
        },
        on_disk_payload=True,
    )


async def check_qdrant(settings: Settings) -> bool:
    client = get_qdrant_client(settings)
    await client.get_collections()
    return True


async def close_qdrant() -> None:
    global _client
    if _client is not None:
        await _client.close()
    _client = None


async def upsert_chunks(
    settings: Settings, chunks: Sequence[KnowledgeChunk], vectors: Sequence[Sequence[float]]
) -> None:
    if len(chunks) != len(vectors):
        raise ValueError("Chunk and vector counts must match.")
    client = get_qdrant_client(settings)
    points = [
        models.PointStruct(
            id=chunk.point_id,
            vector={"text": list(vector)},
            payload={
                "source_key": chunk.source_key,
                "source_type": chunk.source_type,
                "title": chunk.title,
                "content": chunk.content,
                "url": chunk.url,
                "visibility": chunk.visibility,
                "content_hash": chunk.content_hash,
                "chunk_index": chunk.chunk_index,
            },
        )
        for chunk, vector in zip(chunks, vectors, strict=True)
    ]
    if points:
        await client.upsert(
            collection_name=settings.qdrant_collection,
            points=points,
            wait=True,
        )


async def delete_source_points(settings: Settings, source_key: str) -> None:
    client = get_qdrant_client(settings)
    await client.delete(
        collection_name=settings.qdrant_collection,
        points_selector=models.FilterSelector(
            filter=models.Filter(
                must=[
                    models.FieldCondition(
                        key="source_key", match=models.MatchValue(value=source_key)
                    )
                ]
            )
        ),
        wait=True,
    )


async def delete_stale_source_points(
    settings: Settings, source_key: str, *, keep_count: int
) -> None:
    client = get_qdrant_client(settings)
    await client.delete(
        collection_name=settings.qdrant_collection,
        points_selector=models.FilterSelector(
            filter=models.Filter(
                must=[
                    models.FieldCondition(
                        key="source_key", match=models.MatchValue(value=source_key)
                    ),
                    models.FieldCondition(key="chunk_index", range=models.Range(gte=keep_count)),
                ]
            )
        ),
        wait=True,
    )


async def search_public_chunks(
    settings: Settings, query_vector: Sequence[float], *, limit: int = 6
) -> list[RetrievedChunk]:
    client = get_qdrant_client(settings)
    response = await client.query_points(
        collection_name=settings.qdrant_collection,
        query=list(query_vector),
        using="text",
        query_filter=models.Filter(
            must=[models.FieldCondition(key="visibility", match=models.MatchValue(value="public"))]
        ),
        limit=limit,
        with_payload=True,
    )
    chunks: list[RetrievedChunk] = []
    for point in response.points:
        payload = point.payload or {}
        source_key = payload.get("source_key")
        content = payload.get("content")
        if not isinstance(source_key, str) or not isinstance(content, str):
            continue
        url = payload.get("url")
        title = payload.get("title")
        source_type = payload.get("source_type")
        chunk_index = payload.get("chunk_index")
        chunks.append(
            RetrievedChunk(
                point_id=str(point.id),
                source_key=source_key,
                source_type=source_type if isinstance(source_type, str) else "unknown",
                title=title if isinstance(title, str) else source_key,
                content=content,
                url=url if isinstance(url, str) else None,
                score=float(point.score or 0.0),
                chunk_index=chunk_index if isinstance(chunk_index, int) else 0,
            )
        )
    return chunks
