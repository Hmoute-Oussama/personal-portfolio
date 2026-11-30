from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.api.deps import require_internal_token
from app.core.config import Settings
from app.core.security import create_session_token, read_session_token, sign_value, verify_value
from app.main import create_app


def test_liveness_and_unconfigured_readiness() -> None:
    settings = Settings(environment="test")
    with TestClient(create_app(settings)) as client:
        live = client.get("/health/live")
        ready = client.get("/health/ready")
    assert live.status_code == 200
    assert live.json() == {"status": "ok"}
    assert ready.status_code == 503
    assert ready.json()["components"]["database"]["status"] == "unconfigured"


def test_integration_status_never_returns_secrets() -> None:
    settings = Settings(
        environment="test",
        foundry_project_endpoint="https://example.invalid/project",
        foundry_model="deployment",
        azure_tenant_id="tenant",
        azure_client_id="client",
        azure_client_secret=SecretStr("secret"),
        agent_session_secret=SecretStr("session-secret"),
    )
    with TestClient(create_app(settings)) as client:
        response = client.get("/api/integrations/status")
    assert response.status_code == 200
    assert response.json()["agent"]["configured"] is True
    assert "secret" not in response.text.lower()


def test_internal_token_is_required() -> None:
    settings = Settings(environment="test", internal_token=SecretStr("correct-token"))
    app = FastAPI()
    app.state.settings = settings

    @app.get("/protected", dependencies=[Depends(require_internal_token)])
    def protected() -> dict[str, bool]:
        return {"ok": True}

    with TestClient(app) as client:
        assert client.get("/protected").status_code == 401
        assert (
            client.get("/protected", headers={"Authorization": "Bearer wrong"}).status_code == 401
        )
        assert (
            client.get("/protected", headers={"Authorization": "Bearer correct-token"}).status_code
            == 200
        )


def test_metrics_require_service_auth_and_expose_safe_operational_series() -> None:
    settings = Settings(environment="test", internal_token=SecretStr("correct-token"))
    with TestClient(create_app(settings)) as client:
        assert client.get("/internal/metrics").status_code == 401
        response = client.get(
            "/internal/metrics",
            headers={"Authorization": "Bearer correct-token"},
        )
    assert response.status_code == 200
    assert "portfolio_http_requests_total" in response.text
    assert "portfolio_active_agent_streams" in response.text
    assert "DATABASE_URL" not in response.text


def test_signed_session_round_trip_and_tamper_rejection() -> None:
    settings = Settings(environment="test", agent_session_secret=SecretStr("session-secret"))
    token = create_session_token("session-id", settings)
    assert read_session_token(token, settings) == "session-id"
    assert read_session_token(f"{token}x", settings) is None


def test_expired_session_is_rejected() -> None:
    settings = Settings(
        environment="test",
        agent_session_secret=SecretStr("session-secret"),
        session_duration_seconds=-1,
    )
    token = create_session_token("session-id", settings)
    assert read_session_token(token, settings) is None


def test_generic_signed_value_round_trip() -> None:
    signed = sign_value("payload", "secret")
    assert verify_value(signed, "secret") == "payload"
    assert verify_value(signed, "other-secret") is None


def test_meeting_routes_require_service_auth_and_fail_closed_without_graph() -> None:
    settings = Settings(environment="test", internal_token=SecretStr("correct-token"))
    payload = {
        "full_name": "Test Visitor",
        "email": "visitor@example.com",
        "purpose": "Discuss a possible engineering collaboration.",
        "meeting_type": "Introductory call",
        "preferred_windows": [
            {
                "start_at": "2026-12-07T09:00:00Z",
                "end_at": "2026-12-07T12:00:00Z",
            }
        ],
        "time_zone": "UTC",
        "duration_minutes": 30,
        "consent": True,
    }
    with TestClient(create_app(settings)) as client:
        assert client.post("/api/meetings/request", json=payload).status_code == 401
        response = client.post(
            "/api/meetings/request",
            json=payload,
            headers={
                "Authorization": "Bearer correct-token",
                "X-Visitor-Hash": "a" * 64,
            },
        )
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "integration_unavailable"
