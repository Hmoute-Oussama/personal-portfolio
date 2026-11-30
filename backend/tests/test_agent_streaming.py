import asyncio
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from agent_framework import AgentResponse, AgentResponseUpdate, AgentSession, Content, Message
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.agent.events import AgentEvent
from app.agent.runtime import FoundryAgentEngine
from app.agent.service import stream_conversation_message, trim_session_history
from app.agent.streaming import process_agent_stream
from app.api.agent import send_message
from app.core.config import Settings
from app.core.errors import IntegrationUnavailable
from app.main import create_app
from app.schemas.agent import MessageCreateRequest


@pytest.mark.asyncio
async def test_stream_filters_reasoning_errors_and_raw_tool_payloads() -> None:
    updates: list[AgentResponseUpdate | AgentResponse] = [
        AgentResponseUpdate(
            contents=[
                Content.from_text("Verified answer."),
                Content(type="text_reasoning", text="private reasoning"),
            ]
        ),
        AgentResponseUpdate(
            contents=[
                Content(
                    type="function_call",
                    call_id="call-1",
                    name="search_portfolio",
                    arguments='{"token":"secret-token"}',
                ),
                Content(
                    type="function_result",
                    call_id="call-1",
                    result={"token": "secret-token"},
                ),
                Content(type="error", message="secret-token"),
            ]
        ),
        AgentResponse(messages=[Message("assistant", ["Verified answer."])]),
    ]

    async def stream() -> AsyncIterator[AgentResponseUpdate | AgentResponse]:
        for update in updates:
            yield update

    events = [
        event
        async for event in process_agent_stream(
            stream(), allowed_tool_names={"search_portfolio"}, max_tool_calls=2
        )
    ]
    encoded = "\n".join(event.encode() for event in events)

    assert [event.type for event in events] == [
        "message_delta",
        "tool_start",
        "tool_end",
        "message_end",
    ]
    assert "Verified answer." in encoded
    assert "private reasoning" not in encoded
    assert "secret-token" not in encoded
    assert "arguments" not in encoded
    assert "result" not in encoded


@pytest.mark.asyncio
async def test_stream_denies_unknown_and_excess_tool_calls() -> None:
    updates = [
        AgentResponseUpdate(
            contents=[
                Content(type="function_call", call_id="call-1", name="shell", arguments="{}"),
                Content(type="function_call", call_id="call-2", name="search", arguments="{}"),
                Content(type="function_call", call_id="call-3", name="search", arguments="{}"),
            ]
        )
    ]

    async def stream() -> AsyncIterator[AgentResponseUpdate | AgentResponse]:
        yield updates[0]

    events = [
        event
        async for event in process_agent_stream(
            stream(), allowed_tool_names={"search"}, max_tool_calls=1
        )
    ]

    assert [event.type for event in events] == ["tool_denied", "tool_start", "tool_denied"]
    assert events[0].data["reason"] == "not_allowed"
    assert events[2].data["reason"] == "limit_reached"


def test_session_history_is_bounded_and_serializable() -> None:
    session = AgentSession(session_id="session-1")
    session.state["in_memory"] = {"messages": ["one", "two", "three", "four"]}

    trim_session_history(session, 2)
    restored = AgentSession.from_dict(session.to_dict())

    assert restored.session_id == "session-1"
    assert restored.state["in_memory"]["messages"] == ["three", "four"]


def test_agent_runtime_fails_closed_without_configuration() -> None:
    with pytest.raises(IntegrationUnavailable):
        FoundryAgentEngine(Settings(environment="test"))


@pytest.mark.asyncio
async def test_agent_runtime_registers_knowledge_tool_when_rag_is_configured() -> None:
    settings = Settings(
        environment="test",
        foundry_project_endpoint="https://example.invalid/project",
        foundry_model="deployment",
        foundry_embedding_endpoint="https://example.invalid",
        foundry_embedding_deployment="embedding-deployment",
        azure_tenant_id="tenant",
        azure_client_id="client",
        azure_client_secret=SecretStr("secret"),
        agent_session_secret=SecretStr("session-secret"),
        qdrant_url="http://localhost:6333",
    )
    engine = FoundryAgentEngine(settings)
    try:
        assert "search_portfolio_knowledge" in engine.allowed_tool_names
        assert "get_portfolio_profile" in engine.allowed_tool_names
        assert "get_portfolio_project" in engine.allowed_tool_names
        assert "get_portfolio_github_repository" in engine.allowed_tool_names
    finally:
        await engine.close()


def test_agent_routes_require_internal_service_auth() -> None:
    settings = Settings(environment="test", internal_token=SecretStr("internal-token"))
    with TestClient(create_app(settings)) as client:
        response = client.post("/api/agent/sessions", json={"consent": True})
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_stream_emits_only_safe_knowledge_citations() -> None:
    updates: list[AgentResponseUpdate | AgentResponse] = [
        AgentResponseUpdate(
            contents=[
                Content(
                    type="function_call",
                    call_id="knowledge-1",
                    name="search_portfolio_knowledge",
                    arguments='{"query":"education"}',
                )
            ]
        ),
        AgentResponseUpdate(
            contents=[
                Content(
                    type="function_result",
                    call_id="knowledge-1",
                    result={
                        "results": [
                            {
                                "citation": "K1",
                                "title": "Verified\nProfile",
                                "source_key": "portfolio:profile",
                                "content": "secret retrieved body",
                                "url": "javascript:alert(1)",
                                "score": 0.9,
                                "chunk_index": 0,
                            }
                        ]
                    },
                )
            ]
        ),
        AgentResponse(messages=[Message("assistant", ["Verified answer [K1]."])]),
    ]

    async def stream() -> AsyncIterator[AgentResponseUpdate | AgentResponse]:
        for update in updates:
            yield update

    events = [
        event
        async for event in process_agent_stream(
            stream(),
            allowed_tool_names={"search_portfolio_knowledge"},
            max_tool_calls=2,
        )
    ]
    encoded = "\n".join(event.encode() for event in events)
    message_end = next(event for event in events if event.type == "message_end")

    assert message_end.data["citations"] == [
        {
            "label": "K1",
            "title": "Verified Profile",
            "url": None,
            "source_key": "portfolio:profile",
            "chunk_index": 0,
        }
    ]
    assert "secret retrieved body" not in encoded
    assert "javascript:" not in encoded


@pytest.mark.asyncio
async def test_response_character_cap_stops_stream_and_skips_assistant_persistence() -> None:
    conversation = SimpleNamespace(
        id=uuid.uuid4(),
        expires_at=datetime.now(UTC) + timedelta(days=1),
        session_state=None,
    )

    class FakeDb:
        def __init__(self) -> None:
            self.added: list[object] = []
            self.commits = 0

        async def scalar(self, _statement: object) -> object:
            return conversation

        def add(self, value: object) -> None:
            self.added.append(value)

        async def commit(self) -> None:
            self.commits += 1

        async def refresh(self, _value: object) -> None:
            return None

    class FakeEngine:
        allowed_tool_names = frozenset()

        def run(self, *_args: object, **_kwargs: object) -> AsyncIterator[object]:
            async def stream() -> AsyncIterator[object]:
                yield AgentResponseUpdate(contents=[Content.from_text("x" * 1_500)])

            return stream()

    db = FakeDb()
    events = [
        event
        async for event in stream_conversation_message(
            db,  # type: ignore[arg-type]
            Settings(environment="test", max_response_characters=1_000),
            FakeEngine(),  # type: ignore[arg-type]
            conversation.id,
            "a" * 64,
            "hello",
        )
    ]

    assert [event.type for event in events] == ["message_start", "error"]
    assert events[-1].data["code"] == "response_too_large"
    assert len(db.added) == 1
    assert db.commits == 1


@pytest.mark.asyncio
async def test_conversation_lock_serializes_same_conversation_streams(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    started = asyncio.Event()
    release = asyncio.Event()
    active = 0
    max_active = 0

    async def fake_stream(*_args: object, **_kwargs: object) -> AsyncIterator[AgentEvent]:
        nonlocal active, max_active
        active += 1
        max_active = max(max_active, active)
        started.set()
        await release.wait()
        active -= 1
        yield AgentEvent("done", {"message_id": str(uuid.uuid4())})

    monkeypatch.setattr("app.api.agent.stream_conversation_message", fake_stream)
    request = SimpleNamespace(
        app=SimpleNamespace(
            state=SimpleNamespace(
                settings=Settings(environment="test"),
                conversation_locks=tuple(asyncio.Lock() for _ in range(64)),
            )
        ),
        state=SimpleNamespace(request_id="request-1"),
    )
    conversation_id = uuid.uuid4()
    payload = MessageCreateRequest(content="hello")
    responses = [
        await send_message(
            conversation_id,
            payload,
            request,  # type: ignore[arg-type]
            object(),  # type: ignore[arg-type]
            "a" * 64,
            object(),  # type: ignore[arg-type]
            None,
        )
        for _ in range(2)
    ]

    async def collect(response: object) -> list[bytes]:
        return [chunk async for chunk in response.body_iterator]  # type: ignore[attr-defined]

    first = asyncio.create_task(collect(responses[0]))
    await started.wait()
    second = asyncio.create_task(collect(responses[1]))
    await asyncio.sleep(0)
    assert active == 1
    assert not second.done()

    release.set()
    await asyncio.gather(first, second)
    assert max_active == 1
