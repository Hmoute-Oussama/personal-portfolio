import json
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any, cast
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import db_session
from app.core.config import Settings
from app.integrations import power_automate as power_automate_module
from app.integrations.power_automate import (
    PowerAutomateClient,
    PowerAutomateUnavailable,
    PowerAutomateUnknownOutcome,
)
from app.main import create_app
from app.meetings.service import _persist_confirmed
from app.models.agent import AgentAction, Meeting, MeetingRequest, WorkflowExecution
from app.workflows.service import execute_workflow, workflow_storage_key


class FakeSession:
    def __init__(self, results: list[Any] | None = None) -> None:
        self.results = list(results or [])
        self.added: list[Any] = []
        self.commits = 0
        self.rollbacks = 0

    async def scalar(self, _statement: object) -> Any:
        return self.results.pop(0)

    async def get(self, _model: object, _ident: object) -> Any:
        return None

    def add(self, value: Any) -> None:
        if isinstance(value, WorkflowExecution) and value.id is None:
            value.id = uuid.uuid4()
        if isinstance(value, Meeting) and value.id is None:
            value.id = uuid.uuid4()
        self.added.append(value)

    async def commit(self) -> None:
        self.commits += 1

    async def rollback(self) -> None:
        self.rollbacks += 1

    async def refresh(self, _value: object) -> None:
        return None


class FakeFlowClient:
    def __init__(self, error: Exception | None = None) -> None:
        self.calls = 0
        self.error = error
        self.payload: dict[str, Any] = {}

    async def trigger(
        self,
        payload: dict[str, Any],
        *,
        workflow_name: str,
        idempotency_key: str,
        execution_id: uuid.UUID,
    ) -> Any:
        from app.integrations.power_automate import PowerAutomateDelivery

        self.calls += 1
        self.payload = {
            **payload,
            "workflow_name": workflow_name,
            "idempotency_key": idempotency_key,
            "execution_id": str(execution_id),
        }
        if self.error is not None:
            raise self.error
        return PowerAutomateDelivery(202, 1)


def _settings(**overrides: Any) -> Settings:
    values: dict[str, Any] = {
        "_env_file": None,
        "environment": "test",
        "power_automate_webhook_url": SecretStr("https://example.invalid/trigger?sig=secret"),
    }
    values.update(overrides)
    return Settings(**values)


@pytest.mark.asyncio
async def test_sas_trigger_sends_stable_idempotency_metadata() -> None:
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(202)

    settings = _settings()
    client = PowerAutomateClient(settings, httpx.MockTransport(handler))
    try:
        delivery = await client.trigger(
            {"event_type": "meeting.confirmed"},
            workflow_name="meeting.confirmed",
            idempotency_key="a" * 32,
            execution_id=uuid.uuid4(),
        )
    finally:
        await client.close()
    assert delivery.status_code == 202
    assert delivery.attempt_count == 1
    assert requests[0].headers["Idempotency-Key"] == "a" * 32
    assert "Authorization" not in requests[0].headers
    body = json.loads(requests[0].content)
    assert body["idempotency_key"] == "a" * 32
    assert body["workflow_name"] == "meeting.confirmed"
    assert "sig=secret" in str(requests[0].url)
    assert "sig=secret" not in body


@pytest.mark.asyncio
async def test_trigger_retries_retryable_status_with_same_key() -> None:
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(503 if len(requests) == 1 else 202)

    client = PowerAutomateClient(_settings(), httpx.MockTransport(handler))
    try:
        delivery = await client.trigger(
            {},
            workflow_name="meeting.confirmed",
            idempotency_key="b" * 32,
            execution_id=uuid.uuid4(),
        )
    finally:
        await client.close()
    assert delivery.attempt_count == 2
    assert len(requests) == 2
    assert requests[0].headers["Idempotency-Key"] == requests[1].headers["Idempotency-Key"]
    assert requests[0].content == requests[1].content


@pytest.mark.asyncio
async def test_trigger_timeout_is_unknown_and_not_blindly_retried() -> None:
    calls = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        raise httpx.ReadTimeout("timeout")

    client = PowerAutomateClient(
        _settings(power_automate_max_attempts=3), httpx.MockTransport(handler)
    )
    try:
        with pytest.raises(PowerAutomateUnknownOutcome):
            await client.trigger(
                {},
                workflow_name="meeting.confirmed",
                idempotency_key="c" * 32,
                execution_id=uuid.uuid4(),
            )
    finally:
        await client.close()
    assert calls == 1


@pytest.mark.asyncio
async def test_entra_trigger_uses_flow_service_audience(monkeypatch: pytest.MonkeyPatch) -> None:
    scopes: list[str] = []
    token = secrets.token_urlsafe(24)

    class FakeCredential:
        def __init__(self, **_kwargs: Any) -> None:
            pass

        async def get_token(self, scope: str) -> Any:
            scopes.append(scope)
            return SimpleNamespace(token=token, expires_on=9_999_999_999)

        async def close(self) -> None:
            return None

    monkeypatch.setattr(power_automate_module, "ClientSecretCredential", FakeCredential)

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["Authorization"] == f"Bearer {token}"
        return httpx.Response(200)

    settings = _settings(
        power_automate_auth_mode="entra",
        azure_tenant_id="tenant",
        azure_client_id="client",
        azure_client_secret=SecretStr("secret"),
    )
    client = PowerAutomateClient(settings, httpx.MockTransport(handler))
    try:
        await client.trigger(
            {},
            workflow_name="meeting.confirmed",
            idempotency_key="d" * 32,
            execution_id=uuid.uuid4(),
        )
    finally:
        await client.close()
    assert scopes == ["https://service.flow.microsoft.com/.default"]


@pytest.mark.asyncio
async def test_unconfigured_and_insecure_trigger_urls_fail_closed() -> None:
    with pytest.raises(PowerAutomateUnavailable):
        PowerAutomateClient(_settings(power_automate_webhook_url=None))
    with pytest.raises(PowerAutomateUnavailable):
        PowerAutomateClient(
            _settings(power_automate_webhook_url=SecretStr("http://example.invalid/trigger"))
        )


@pytest.mark.asyncio
async def test_workflow_execution_persists_acceptance_and_skips_replay() -> None:
    session = FakeSession([None])
    flow = FakeFlowClient()
    execution = await execute_workflow(
        cast(AsyncSession, session),
        cast(PowerAutomateClient, flow),
        workflow_name="meeting.confirmed",
        idempotency_key="e" * 32,
        payload={"meeting_id": str(uuid.uuid4())},
        max_attempts=2,
    )
    assert execution.status == "accepted"
    assert execution.response_code == 202
    assert execution.idempotency_key == workflow_storage_key("meeting.confirmed", "e" * 32)
    assert flow.payload["execution_id"] == str(execution.id)

    replay_session = FakeSession([execution])
    replay = await execute_workflow(
        cast(AsyncSession, replay_session),
        cast(PowerAutomateClient, flow),
        workflow_name="meeting.confirmed",
        idempotency_key="e" * 32,
        payload={"meeting_id": str(uuid.uuid4())},
        max_attempts=2,
    )
    assert replay is execution
    assert flow.calls == 1
    assert replay_session.commits == 0


@pytest.mark.asyncio
async def test_workflow_timeout_is_persisted_as_unknown() -> None:
    session = FakeSession([None])
    flow = FakeFlowClient(PowerAutomateUnknownOutcome("timeout"))
    execution = await execute_workflow(
        cast(AsyncSession, session),
        cast(PowerAutomateClient, flow),
        workflow_name="meeting.confirmed",
        idempotency_key="f" * 32,
        payload={},
        max_attempts=2,
    )
    assert execution.status == "unknown"
    assert execution.attempt_count == 1


@pytest.mark.asyncio
async def test_confirmed_meeting_reports_workflow_failure_without_rollback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    request = MeetingRequest(
        id=uuid.uuid4(),
        visitor_id=uuid.uuid4(),
        full_name="Test Visitor",
        email="visitor@example.com",
        purpose="Discuss a project.",
        meeting_type="Introductory call",
        preferred_windows=[],
        proposed_slots=[],
        time_zone="UTC",
        duration_minutes=30,
        consent_at=datetime.now(UTC),
        expires_at=datetime.now(UTC) + timedelta(days=365),
        status="awaiting_confirmation",
        scheduling_key="1" * 64,
    )
    action = AgentAction(action_type="create_meeting", status="prepared", metadata_={})
    session = FakeSession([None])
    workflow = AsyncMock(
        return_value=WorkflowExecution(
            workflow_name="meeting.confirmed",
            idempotency_key="2" * 64,
            status="failed",
        )
    )
    monkeypatch.setattr("app.meetings.service.execute_workflow", workflow)
    graph = AsyncMock()
    settings = _settings(graph_owner_email=None)
    response = await _persist_confirmed(
        cast(AsyncSession, session),
        settings,
        graph,
        request,
        action,
        "event-id",
        None,
        datetime.now(UTC),
        datetime.now(UTC),
        cast(PowerAutomateClient, FakeFlowClient()),
    )
    assert response.status == "confirmed"
    assert response.notifications["power_automate"] == "failed"
    assert request.status == "confirmed"
    assert action.status == "confirmed"
    assert workflow.await_count == 1


def test_workflow_callback_requires_service_auth_and_matching_key() -> None:
    settings = _settings(internal_token=SecretStr("correct-token"))
    execution = WorkflowExecution(
        id=uuid.uuid4(),
        workflow_name="meeting.confirmed",
        idempotency_key=workflow_storage_key("meeting.confirmed", "a" * 32),
        status="accepted",
    )
    session = FakeSession([execution])
    app = create_app(settings)

    async def fake_db() -> Any:
        yield cast(AsyncSession, session)

    app.dependency_overrides[db_session] = fake_db
    payload = {
        "execution_id": str(execution.id),
        "workflow_name": "meeting.confirmed",
        "idempotency_key": "a" * 32,
        "status": "failed",
        "response_code": 500,
    }
    with TestClient(app) as client:
        assert (
            client.post("/api/integrations/power-automate/events", json=payload).status_code == 401
        )
        response = client.post(
            "/api/integrations/power-automate/events",
            json=payload,
            headers={"Authorization": "Bearer correct-token"},
        )
    assert response.status_code == 200
    assert execution.status == "failed"
    assert execution.response_code == 500


def test_workflow_callback_is_unavailable_when_unconfigured() -> None:
    app = create_app(
        _settings(
            internal_token=SecretStr("correct-token"),
            power_automate_webhook_url=None,
        )
    )
    with TestClient(app) as client:
        response = client.post(
            "/api/integrations/power-automate/events",
            json={
                "execution_id": str(uuid.uuid4()),
                "workflow_name": "meeting.confirmed",
                "idempotency_key": "a" * 32,
                "status": "accepted",
            },
            headers={"Authorization": "Bearer correct-token"},
        )
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "integration_unavailable"
