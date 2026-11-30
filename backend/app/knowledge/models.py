import hashlib
import re
import unicodedata
from dataclasses import dataclass
from typing import Literal

Visibility = Literal["public", "private"]


@dataclass(frozen=True)
class KnowledgeDocument:
    source_key: str
    source_type: str
    title: str
    content: str
    url: str | None = None
    visibility: Visibility = "public"


@dataclass(frozen=True)
class KnowledgeChunk:
    point_id: str
    source_key: str
    source_type: str
    title: str
    content: str
    url: str | None
    visibility: Visibility
    content_hash: str
    chunk_index: int


@dataclass(frozen=True)
class RetrievedChunk:
    point_id: str
    source_key: str
    source_type: str
    title: str
    content: str
    url: str | None
    score: float
    chunk_index: int


def clean_text(value: str) -> str:
    normalized = unicodedata.normalize("NFKC", value).replace("\x00", "")
    normalized = re.sub(r"[ \t]+", " ", normalized)
    normalized = re.sub(r"\n{3,}", "\n\n", normalized)
    return normalized.strip()


def content_hash(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def document_fingerprint(document: KnowledgeDocument) -> str:
    metadata = "\0".join(
        [
            document.source_type,
            document.title,
            document.url or "",
            document.visibility,
        ]
    )
    return content_hash(f"{clean_text(document.content)}\0{metadata}")


def chunk_text(text: str, *, max_characters: int = 1_200, overlap: int = 150) -> list[str]:
    if max_characters <= overlap:
        raise ValueError("max_characters must be greater than overlap")
    text = clean_text(text)
    if not text:
        return []
    if len(text) <= max_characters:
        return [text]

    chunks: list[str] = []
    start = 0
    while start < len(text):
        end = min(start + max_characters, len(text))
        if end < len(text):
            boundary = text.rfind("\n", start + overlap, end)
            if boundary == -1:
                boundary = text.rfind(". ", start + overlap, end)
            if boundary == -1:
                boundary = text.rfind(" ", start + overlap, end)
            if boundary > start + overlap:
                end = boundary + 1
        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end == len(text):
            break
        start = max(end - overlap, start + 1)
    return chunks
