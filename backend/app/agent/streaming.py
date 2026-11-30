import re
from collections.abc import AsyncIterable, AsyncIterator, Mapping
from urllib.parse import urlparse

from agent_framework import AgentResponse, AgentResponseUpdate

from app.agent.events import AgentEvent
from app.agent.tools.knowledge import KNOWLEDGE_TOOL_NAME


def _safe_http_url(value: object) -> str | None:
    if not isinstance(value, str) or len(value) > 2_048:
        return None
    parsed = urlparse(value)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        return None
    if parsed.username or parsed.password:
        return None
    return value


def _safe_citation(result: object) -> dict[str, object] | None:
    if not isinstance(result, Mapping):
        return None
    label = result.get("citation")
    title = result.get("title")
    source_key = result.get("source_key")
    chunk_index = result.get("chunk_index")
    if not isinstance(label, str) or not re.fullmatch(r"K[1-9][0-9]*", label):
        return None
    if not isinstance(title, str) or not title.strip() or len(title) > 300:
        return None
    if not isinstance(source_key, str) or not source_key.strip() or len(source_key) > 300:
        return None
    if not isinstance(chunk_index, int) or chunk_index < 0:
        return None
    return {
        "label": label,
        "title": " ".join(title.split())[:300],
        "url": _safe_http_url(result.get("url")),
        "source_key": source_key,
        "chunk_index": chunk_index,
    }


async def process_agent_stream(
    stream: AsyncIterable[AgentResponseUpdate | AgentResponse],
    *,
    allowed_tool_names: set[str],
    max_tool_calls: int,
) -> AsyncIterator[AgentEvent]:
    text_parts: list[str] = []
    tool_calls = 0
    tool_names: dict[str, str] = {}
    denied_calls: set[str] = set()
    citations: dict[tuple[str, int], dict[str, object]] = {}

    async for item in stream:
        if isinstance(item, AgentResponse):
            if not text_parts and item.text:
                text_parts.append(item.text)
                yield AgentEvent("message_delta", {"text": item.text})
            yield AgentEvent(
                "message_end",
                {
                    "finish_reason": str(item.finish_reason) if item.finish_reason else None,
                    "citations": list(citations.values()),
                },
            )
            continue

        for content in item.contents:
            if content.type == "text" and content.text:
                text_parts.append(content.text)
                yield AgentEvent("message_delta", {"text": content.text})
                continue

            if content.type == "function_call":
                name = content.name or "unknown"
                if name not in allowed_tool_names:
                    if content.call_id:
                        denied_calls.add(content.call_id)
                    yield AgentEvent(
                        "tool_denied",
                        {"tool_call_id": content.call_id, "name": name, "reason": "not_allowed"},
                    )
                    continue
                if tool_calls >= max_tool_calls:
                    if content.call_id:
                        denied_calls.add(content.call_id)
                    yield AgentEvent(
                        "tool_denied",
                        {"tool_call_id": content.call_id, "name": name, "reason": "limit_reached"},
                    )
                    continue
                tool_calls += 1
                if content.call_id:
                    tool_names[content.call_id] = name
                yield AgentEvent(
                    "tool_start",
                    {"tool_call_id": content.call_id, "name": name},
                )
                continue

            if content.type == "function_result":
                call_id = content.call_id or ""
                if call_id in denied_calls:
                    denied_calls.discard(call_id)
                    continue
                if tool_names.get(call_id) == KNOWLEDGE_TOOL_NAME:
                    results = content.result
                    if isinstance(results, Mapping):
                        result_items = results.get("results")
                    elif isinstance(results, list):
                        result_items = results
                    else:
                        result_items = []
                    if isinstance(result_items, list):
                        for result_item in result_items:
                            citation = _safe_citation(result_item)
                            if citation is not None:
                                source_key = str(citation["source_key"])
                                chunk_index_value = citation["chunk_index"]
                                if isinstance(chunk_index_value, int):
                                    citations[(source_key, chunk_index_value)] = citation
                yield AgentEvent(
                    "tool_end",
                    {
                        "tool_call_id": content.call_id,
                        "status": "failed" if content.exception else "succeeded",
                    },
                )
