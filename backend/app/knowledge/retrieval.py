from app.core.config import Settings
from app.knowledge.embeddings import EmbeddingClient
from app.knowledge.models import RetrievedChunk
from app.knowledge.qdrant import search_public_chunks


async def retrieve_public_knowledge(
    settings: Settings,
    embeddings: EmbeddingClient,
    query: str,
    *,
    limit: int = 6,
    min_score: float = 0.0,
) -> list[RetrievedChunk]:
    normalized_query = query.strip()
    if not normalized_query:
        return []
    vectors = await embeddings.embed_texts([normalized_query])
    chunks = await search_public_chunks(settings, vectors[0], limit=limit)
    return [chunk for chunk in chunks if chunk.score >= min_score]


def format_knowledge_context(chunks: list[RetrievedChunk]) -> str:
    lines: list[str] = []
    for index, chunk in enumerate(chunks, start=1):
        citation = f"[K{index}]"
        source = f" ({chunk.url})" if chunk.url else ""
        lines.append(f"{citation} {chunk.title}{source}\n{chunk.content}")
    return "\n\n".join(lines)
