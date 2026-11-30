import base64
import json
from pathlib import Path
from urllib.parse import urlparse

import httpx
from pypdf import PdfReader

from app.knowledge.models import KnowledgeDocument, Visibility, clean_text


def load_file_document(
    path: Path,
    *,
    source_key: str | None = None,
    title: str | None = None,
    url: str | None = None,
    visibility: Visibility = "private",
) -> KnowledgeDocument:
    suffix = path.suffix.lower()
    if suffix in {".md", ".markdown", ".txt", ".text"}:
        content = path.read_text(encoding="utf-8")
        source_type = "markdown" if suffix in {".md", ".markdown"} else "text"
    elif suffix == ".json":
        data = json.loads(path.read_text(encoding="utf-8"))
        content = json.dumps(data, ensure_ascii=False, indent=2)
        source_type = "json"
    elif suffix == ".pdf":
        reader = PdfReader(str(path))
        content = "\n\n".join(page.extract_text() or "" for page in reader.pages)
        source_type = "pdf"
    else:
        raise ValueError(f"Unsupported knowledge source type: {path.suffix}")
    return KnowledgeDocument(
        source_key=source_key or f"file:{path.as_posix()}",
        source_type=source_type,
        title=title or path.stem,
        content=clean_text(content),
        url=url,
        visibility=visibility,
    )


async def load_github_readme(repository_url: str) -> KnowledgeDocument:
    parsed = urlparse(repository_url)
    if parsed.scheme != "https" or parsed.hostname != "github.com":
        raise ValueError("Only public GitHub repository URLs are supported.")
    parts = [part for part in parsed.path.split("/") if part]
    if len(parts) != 2:
        raise ValueError("GitHub URL must identify one repository.")
    owner, repository = parts
    repository = repository.removesuffix(".git")
    api_url = f"https://api.github.com/repos/{owner}/{repository}/readme"
    async with httpx.AsyncClient(timeout=15, follow_redirects=True) as client:
        response = await client.get(
            api_url,
            headers={
                "Accept": "application/vnd.github+json",
                "User-Agent": "oussama-portfolio-knowledge-ingestion",
            },
        )
        response.raise_for_status()
        payload = response.json()
    encoded = payload.get("content")
    if not isinstance(encoded, str):
        raise ValueError("GitHub README response did not include content.")
    content = base64.b64decode(encoded).decode("utf-8", errors="replace")
    return KnowledgeDocument(
        source_key=f"github:{owner}/{repository}:readme",
        source_type="github_readme",
        title=f"{owner}/{repository} README",
        content=clean_text(content),
        url=f"https://github.com/{owner}/{repository}",
        visibility="public",
    )
