import argparse
import asyncio
from pathlib import Path

from sqlalchemy import delete, select

from app.core.config import Settings, get_settings
from app.database.engine import close_database, get_session_factory
from app.knowledge.embeddings import AzureEmbeddingClient
from app.knowledge.ingestion import ingest_documents
from app.knowledge.loaders import load_file_document, load_github_readme
from app.knowledge.models import KnowledgeDocument
from app.knowledge.qdrant import close_qdrant, delete_source_points, ensure_collection
from app.knowledge.snapshot import load_portfolio_documents
from app.models.agent import KnowledgeSource


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Manage verified portfolio knowledge.")
    subparsers = parser.add_subparsers(dest="command", required=True)
    snapshot = subparsers.add_parser("snapshot", help="Ingest the canonical portfolio snapshot.")
    snapshot.add_argument("--path", type=Path, default=Path("data/portfolio.json"))
    snapshot.add_argument("--force", action="store_true")
    files = subparsers.add_parser("files", help="Ingest Markdown, text, JSON, or PDF files.")
    files.add_argument("paths", nargs="+", type=Path)
    files.add_argument("--public", action="store_true")
    files.add_argument("--force", action="store_true")
    github = subparsers.add_parser("github", help="Ingest a public GitHub README.")
    github.add_argument("repository_url")
    github.add_argument("--force", action="store_true")
    subparsers.add_parser("list", help="List ingested source metadata without content or secrets.")
    delete_parser = subparsers.add_parser("delete", help="Delete a source and its vector points.")
    delete_parser.add_argument("source_key")
    return parser


async def _list_sources(settings: Settings) -> None:
    factory = get_session_factory(settings)
    async with factory() as db:
        sources = await db.scalars(select(KnowledgeSource).order_by(KnowledgeSource.source_key))
        for source in sources.all():
            print(
                f"{source.source_key}\t{source.source_type}\t{source.visibility}\t"
                f"{source.status}\t{source.chunk_count}"
            )


async def _delete_source(settings: Settings, source_key: str) -> None:
    await delete_source_points(settings, source_key)
    factory = get_session_factory(settings)
    async with factory() as db:
        await db.execute(delete(KnowledgeSource).where(KnowledgeSource.source_key == source_key))
        await db.commit()
    print(f"Deleted knowledge source {source_key}.")


async def _run(args: argparse.Namespace) -> None:
    settings = get_settings()
    if args.command == "list":
        try:
            await _list_sources(settings)
        finally:
            await close_database()
        return
    if args.command == "delete":
        try:
            await _delete_source(settings, args.source_key)
        finally:
            await close_qdrant()
            await close_database()
        return

    documents: list[KnowledgeDocument]
    if args.command == "snapshot":
        documents = load_portfolio_documents(args.path, portfolio_url=settings.app_url)
    elif args.command == "files":
        documents = [
            load_file_document(
                path,
                visibility="public" if args.public else "private",
            )
            for path in args.paths
        ]
    else:
        documents = [await load_github_readme(args.repository_url)]

    await ensure_collection(settings)
    embeddings = AzureEmbeddingClient(settings)
    try:
        factory = get_session_factory(settings)
        async with factory() as db:
            sources = await ingest_documents(db, settings, embeddings, documents, force=args.force)
        chunk_count = sum(source.chunk_count for source in sources)
        print(f"Ingested {len(sources)} knowledge sources and {chunk_count} chunks.")
    finally:
        await embeddings.close()
        await close_qdrant()
        await close_database()


def main() -> None:
    asyncio.run(_run(_parser().parse_args()))


if __name__ == "__main__":
    main()
