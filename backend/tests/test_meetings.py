import asyncio
import json
import secrets
import time
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, cast

import httpx
import pytest
from pydantic import SecretStr, ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError, IntegrationUnavailable
from app.core.security import sign_value
from app.integrations.graph import (
    GraphClient,
    GraphConflict,
    GraphEventResult,
    GraphUnavailable,
    GraphUnknownOutcome,
)
from app.meetings.availability import (
    AvailabilityView,
    derive_bookable_slots,
    slot_is_currently_free,
)
from app.meetings.security import (
    create_meeting_confirmation_token,
    meeting_token_hash,
    read_meeting_confirmation_token,
)
from app.meetings.service import cancel_meeting, confirm_meeting, request_meeting
from app.models.agent import AgentAction, Meeting, MeetingRequest
from app.schemas.meetings import (
    MeetingCancelRequest,
    MeetingConfirmationResponse,
    MeetingConfirmRequest,
    MeetingRequestCreate,
)


@pytest.fixture
def settings() -> Settings:
    return Settings(
        _env_file=None,
        environment="test",
        agent_session_secret=SecretStr("test-secret-with-at-least-32-characters"),
        graph_tenant_id="tenant",
        graph_client_id="client",
        graph_client_secret=SecretStr("client-secret"),
        graph_owner_user_id="owner-id",
        graph_owner_email="owner@example.com",
        graph_time_zone="UTC",
        graph_working_hours_start="09:00",
        graph_working_hours_end="18:00",
        graph_working_days="0,1,2,3,4",
        graph_slot_minutes=30,
        graph_slot_alignment_minutes=30,
        meeting_confirmation_minutes=30,
        meeting_lookahead_days=60,
    )


def _future_monday() -> datetime:
    now = datetime.now(UTC)
    days_ahead = (7 - now.weekday()) % 7 or 7
    return (now + timedelta(days=days_ahead)).replace(hour=9, minute=0, second=0, microsecond=0)


def _payload() -> MeetingRequestCreate:
    start = _future_monday()
    return MeetingRequestCreate(
        full_name="Test Visitor",
        email="visitor@example.com",
        organization="Example",
        purpose="Discuss a possible engineering collaboration.",
        meeting_type="Introductory call",
        preferred_windows=[{"start_at": start, "end_at": start + timedelta(hours=3)}],
        time_zone="UTC",
        duration_minutes=30,
        additional_info=None,
        consent=True,
    )


def _request(settings: Settings, visitor_hash: str) -> tuple[MeetingRequest, str, list[Any]]:
    payload = _payload()
    request = MeetingRequest(
        id=uuid.uuid4(),
        visitor_id=uuid.uuid4(),
        full_name=payload.full_name,
        email=str(payload.email),
        organization=payload.organization,
        purpose=payload.purpose,
        meeting_type=payload.meeting_type,
        preferred_windows=[
            {"start_at": window.start_at.isoformat(), "end_at": window.end_at.isoformat()}
            for window in payload.preferred_windows
        ],
        time_zone="UTC",
        duration_minutes=30,
        additional_info=None,
        consent_at=datetime.now(UTC),
        expires_at=datetime.now(UTC) + timedelta(days=365),
        status="awaiting_confirmation",
        scheduling_key=uuid.uuid4().hex + uuid.uuid4().hex,
    )
    view = AvailabilityView(
        start_at=payload.preferred_windows[0].start_at,
        end_at=payload.preferred_windows[0].end_at,
        time_zone="UTC",
        interval_minutes=30,
        codes="000000",
    )
    slots = derive_bookable_slots(
        view,
        [(window.start_at, window.end_at) for window in payload.preferred_windows],
        duration_minutes=30,
        display_time_zone="UTC",
        request_id=str(request.id),
        settings=settings,
    )
    request.proposed_slots = [
        {
            "slot_id": slot.slot_id,
            "start_at": slot.start_at.isoformat(),
            "end_at": slot.end_at.isoformat(),
            "time_zone": slot.time_zone,
            "label": slot.label,
        }
        for slot in slots
    ]
    token = create_meeting_confirmation_token(request.id, visitor_hash, settings)
    request.confirmation_token_hash = meeting_token_hash(token)
    request.confirmation_expires_at = datetime.now(UTC) + timedelta(minutes=30)
    return request, token, slots


class FakeSession:
    def __init__(self, results: list[Any]) -> None:
        self.results = list(results)
        self.added: list[Any] = []
        self.commits = 0
        self.rollbacks = 0
        self.get_result: Any = None

    async def scalar(self, _statement: object) -> Any:
        return self.results.pop(0)

    async def execute(self, _statement: object) -> None:
        return None

    def add(self, value: Any) -> None:
        if isinstance(value, Meeting) and value.id is None:
            value.id = uuid.uuid4()
        self.added.append(value)

    async def commit(self) -> None:
        self.commits += 1

    async def rollback(self) -> None:
        self.rollbacks += 1

    async def refresh(self, _value: object) -> None:
        return None

    async def get(self, _model: type[object], _id: object) -> Any:
        return self.get_result


class FakeGraph:
    def __init__(self) -> None:
        self.create_calls = 0
        self.find_calls = 0
        self.mail_calls = 0
        self.availability_calls = 0
        self.cancel_calls = 0
        self.create_error: Exception | None = None
        self.mail_error: Exception | None = None
        self.cancel_error: Exception | None = None
        self.found_event: GraphEventResult | None = None
        self.codes = "000000"

    async def find_event_by_transaction_id(self, **_kwargs: object) -> GraphEventResult | None:
        self.find_calls += 1
        return self.found_event

    async def get_availability(self, **_kwargs: object) -> AvailabilityView:
        self.availability_calls += 1
        return AvailabilityView(
            start_at=_future_monday(),
            end_at=_future_monday() + timedelta(hours=3),
            time_zone="UTC",
            interval_minutes=30,
            codes=self.codes,
        )

    async def create_event(self, **kwargs: object) -> GraphEventResult:
        self.create_calls += 1
        assert kwargs["scheduling_key"]
        if self.create_error is not None:
            raise self.create_error
        return GraphEventResult("event-id", "https://teams.microsoft.com/join", None)

    async def send_mail(self, **_kwargs: object) -> None:
        self.mail_calls += 1
        if self.mail_error is not None:
            raise self.mail_error

    async def cancel_event(self, _event_id: str) -> bool:
        self.cancel_calls += 1
        if self.cancel_error is not None:
            raise self.cancel_error
        return True


def _session(results: list[Any]) -> AsyncSession:
    return cast(AsyncSession, FakeSession(results))


def test_confirmation_token_is_purpose_bound_and_visitor_scoped(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    request_id = uuid.uuid4()
    visitor_hash = "a" * 64
    token = create_meeting_confirmation_token(request_id, visitor_hash, settings)
    assert read_meeting_confirmation_token(token, settings) == (request_id, visitor_hash)
    assert read_meeting_confirmation_token(f"{token}tampered", settings) is None
    assert (
        read_meeting_confirmation_token(
            sign_value("%%%", "test-secret-with-at-least-32-characters"), settings
        )
        is None
    )

    future = time.time() + 3_601
    monkeypatch.setattr("app.meetings.security.time.time", lambda: future)
    assert read_meeting_confirmation_token(token, settings) is None


def test_slot_derivation_respects_working_hours_and_busy_codes(settings: Settings) -> None:
    view = AvailabilityView(
        start_at=datetime(2026, 12, 7, 8, 0, tzinfo=UTC),
        end_at=datetime(2026, 12, 7, 12, 0, tzinfo=UTC),
        time_zone="UTC",
        interval_minutes=30,
        codes="001100000000",
    )
    slots = derive_bookable_slots(
        view,
        [
            (
                datetime(2026, 12, 7, 8, 0, tzinfo=UTC),
                datetime(2026, 12, 7, 12, 0, tzinfo=UTC),
            )
        ],
        duration_minutes=30,
        display_time_zone="UTC",
        request_id="request",
        settings=settings,
    )
    assert [slot.start_at.strftime("%H:%M") for slot in slots] == [
        "10:00",
        "10:30",
        "11:00",
        "11:30",
    ]
    assert slot_is_currently_free(
        view, datetime(2026, 12, 7, 10, 0, tzinfo=UTC), datetime(2026, 12, 7, 10, 30, tzinfo=UTC)
    )
    assert not slot_is_currently_free(
        view, datetime(2026, 12, 7, 9, 0, tzinfo=UTC), datetime(2026, 12, 7, 9, 30, tzinfo=UTC)
    )


def test_meeting_contracts_reject_naive_times_and_missing_consent() -> None:
    with pytest.raises(ValidationError):
        MeetingConfirmRequest(
            confirmation_token="x" * 32,
            slot_id="a" * 16,
            start_at=datetime(2026, 12, 7, 9, 0),
            end_at=datetime(2026, 12, 7, 9, 30),
            idempotency_key="a" * 32,
            consent=True,
        )
    data = _payload().model_dump()
    data["consent"] = False
    with pytest.raises(ValidationError):
        MeetingRequestCreate(**data)


@pytest.mark.asyncio
async def test_confirmation_creates_once_and_replay_does_not_repeat_side_effects(
    settings: Settings,
) -> None:
    visitor_hash = "a" * 64
    request, token, slots = _request(settings, visitor_hash)
    slot = slots[0]
    graph = FakeGraph()
    db = FakeSession([None, request, None])
    payload = {
        "confirmation_token": token,
        "slot_id": slot.slot_id,
        "start_at": slot.start_at,
        "end_at": slot.end_at,
        "idempotency_key": "b" * 32,
    }

    response = await confirm_meeting(
        cast(AsyncSession, db), settings, cast(GraphClient, graph), visitor_hash, **payload
    )
    assert isinstance(response, MeetingConfirmationResponse)
    assert response.status == "confirmed"
    assert response.notifications == {"visitor": "sent", "owner": "sent"}
    assert graph.create_calls == 1
    assert graph.mail_calls == 2
    action = next(item for item in db.added if isinstance(item, AgentAction))
    meeting = next(item for item in db.added if isinstance(item, Meeting))
    assert action.status == "confirmed"
    assert request.status == "confirmed"

    replay_db = FakeSession([action, request, meeting])
    replay = await confirm_meeting(
        cast(AsyncSession, replay_db),
        settings,
        cast(GraphClient, graph),
        visitor_hash,
        **payload,
    )
    assert isinstance(replay, MeetingConfirmationResponse)
    assert replay.meeting_id == meeting.id
    assert replay.notifications == {"visitor": "not_retried", "owner": "not_retried"}
    assert graph.create_calls == 1
    assert graph.mail_calls == 2


@pytest.mark.asyncio
async def test_unknown_outcome_is_reconciled_without_duplicate_create(settings: Settings) -> None:
    visitor_hash = "a" * 64
    request, token, slots = _request(settings, visitor_hash)
    slot = slots[0]
    graph = FakeGraph()
    graph.create_error = GraphUnknownOutcome("timeout")
    db = FakeSession([None, request])
    payload = {
        "confirmation_token": token,
        "slot_id": slot.slot_id,
        "start_at": slot.start_at,
        "end_at": slot.end_at,
        "idempotency_key": "b" * 32,
    }

    unknown = await confirm_meeting(
        cast(AsyncSession, db), settings, cast(GraphClient, graph), visitor_hash, **payload
    )
    assert unknown["status"] == "unknown"
    action = next(item for item in db.added if isinstance(item, AgentAction))
    assert action.status == "unknown"
    assert graph.create_calls == 1

    graph.found_event = GraphEventResult("event-id", "https://teams.microsoft.com/join", None)
    replay_db = FakeSession([action, request, None])
    reconciled = await confirm_meeting(
        cast(AsyncSession, replay_db),
        settings,
        cast(GraphClient, graph),
        visitor_hash,
        **payload,
    )
    assert isinstance(reconciled, MeetingConfirmationResponse)
    assert reconciled.status == "confirmed"
    assert graph.create_calls == 1
    assert graph.find_calls == 2


@pytest.mark.asyncio
async def test_stale_slot_is_rechecked_before_external_mutation(settings: Settings) -> None:
    visitor_hash = "a" * 64
    request, token, slots = _request(settings, visitor_hash)
    slot = slots[0]
    graph = FakeGraph()
    graph.codes = "111111"
    db = FakeSession([None, request])

    with pytest.raises(AppError) as captured:
        await confirm_meeting(
            cast(AsyncSession, db),
            settings,
            cast(GraphClient, graph),
            visitor_hash,
            confirmation_token=token,
            slot_id=slot.slot_id,
            start_at=slot.start_at,
            end_at=slot.end_at,
            idempotency_key="b" * 32,
        )
    assert captured.value.status_code == 409
    assert graph.create_calls == 0
    action = next(item for item in db.added if isinstance(item, AgentAction))
    assert action.status == "failed"


@pytest.mark.asyncio
async def test_email_failure_does_not_undo_confirmed_meeting(settings: Settings) -> None:
    visitor_hash = "a" * 64
    request, token, slots = _request(settings, visitor_hash)
    slot = slots[0]
    graph = FakeGraph()
    graph.mail_error = GraphUnavailable("mail denied")
    db = FakeSession([None, request, None])

    response = await confirm_meeting(
        cast(AsyncSession, db),
        settings,
        cast(GraphClient, graph),
        visitor_hash,
        confirmation_token=token,
        slot_id=slot.slot_id,
        start_at=slot.start_at,
        end_at=slot.end_at,
        idempotency_key="b" * 32,
    )
    assert isinstance(response, MeetingConfirmationResponse)
    assert response.status == "confirmed"
    assert response.notifications == {"visitor": "failed", "owner": "failed"}
    assert request.status == "confirmed"


@pytest.mark.asyncio
async def test_confirmation_token_cannot_be_used_by_another_visitor(settings: Settings) -> None:
    visitor_hash = "a" * 64
    request, token, slots = _request(settings, visitor_hash)
    slot = slots[0]
    db = FakeSession([None])
    with pytest.raises(AppError) as captured:
        await confirm_meeting(
            cast(AsyncSession, db),
            settings,
            cast(GraphClient, FakeGraph()),
            "b" * 64,
            confirmation_token=token,
            slot_id=slot.slot_id,
            start_at=slot.start_at,
            end_at=slot.end_at,
            idempotency_key="b" * 32,
        )
    assert captured.value.status_code == 403


@pytest.mark.asyncio
async def test_request_graph_failure_is_sanitized_and_persisted(settings: Settings) -> None:
    visitor_hash = "a" * 64
    visitor = type("Visitor", (), {"id": uuid.uuid4()})()
    graph = FakeGraph()
    graph.get_availability = cast(
        Any, lambda **_kwargs: (_ for _ in ()).throw(GraphUnavailable("secret detail"))
    )
    db = FakeSession([None, visitor])

    with pytest.raises(IntegrationUnavailable) as captured:
        await request_meeting(
            cast(AsyncSession, db),
            settings,
            cast(GraphClient, graph),
            visitor_hash,
            _payload(),
            "c" * 32,
        )
    assert captured.value.status_code == 503
    assert "secret detail" not in captured.value.message
    request = next(item for item in db.added if isinstance(item, MeetingRequest))
    assert request.status == "failed"


def _meeting(request: MeetingRequest) -> Meeting:
    return Meeting(
        id=uuid.uuid4(),
        meeting_request_id=request.id,
        graph_event_id="event-id",
        scheduling_key=request.scheduling_key,
        start_at=datetime.now(UTC) + timedelta(days=1),
        end_at=datetime.now(UTC) + timedelta(days=1, minutes=30),
        time_zone="UTC",
        join_url="https://teams.microsoft.com/join",
        status="confirmed",
    )


@pytest.mark.asyncio
async def test_cancellation_updates_local_state_after_graph_delete(settings: Settings) -> None:
    visitor_hash = "a" * 64
    request, _token, _slots = _request(settings, visitor_hash)
    request.status = "confirmed"
    meeting = _meeting(request)
    graph = FakeGraph()
    db = FakeSession([meeting])
    db.get_result = request

    response = await cancel_meeting(
        cast(AsyncSession, db),
        settings,
        cast(GraphClient, graph),
        visitor_hash,
        meeting.id,
        MeetingCancelRequest(reason="Schedule changed"),
    )
    assert response["status"] == "cancelled"
    assert meeting.status == "cancelled"
    assert request.status == "cancelled"
    assert graph.cancel_calls == 1
    action = next(item for item in db.added if isinstance(item, AgentAction))
    assert action.action_type == "cancel_meeting"


@pytest.mark.asyncio
async def test_cancellation_timeout_is_reported_as_unknown(settings: Settings) -> None:
    visitor_hash = "a" * 64
    request, _token, _slots = _request(settings, visitor_hash)
    request.status = "confirmed"
    meeting = _meeting(request)
    graph = FakeGraph()
    graph.cancel_error = GraphUnknownOutcome("timeout")
    db = FakeSession([meeting])

    response = await cancel_meeting(
        cast(AsyncSession, db),
        settings,
        cast(GraphClient, graph),
        visitor_hash,
        meeting.id,
        MeetingCancelRequest(),
    )
    assert response["status"] == "unknown"
    assert meeting.status == "unknown"
    assert graph.cancel_calls == 1


def _graph_client(settings: Settings, handler: Any) -> GraphClient:
    client = GraphClient.__new__(GraphClient)
    client._settings = settings
    client._client = httpx.AsyncClient(
        base_url="https://graph.microsoft.com/v1.0",
        transport=httpx.MockTransport(handler),
    )
    client._access_token = secrets.token_urlsafe(24)
    client._access_token_expires_at = time.time() + 3_600
    client._token_lock = asyncio.Lock()
    return client


@pytest.mark.asyncio
async def test_graph_adapter_uses_get_schedule_and_stable_transaction_id(
    settings: Settings,
) -> None:
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.url.path.endswith("/calendar/getSchedule"):
            return httpx.Response(
                200,
                json={
                    "value": [
                        {
                            "scheduleId": "owner-id",
                            "availabilityView": "000000",
                            "scheduleItems": [{"status": "free", "availabilityView": "000000"}],
                        }
                    ]
                },
            )
        return httpx.Response(
            201,
            json={
                "id": "event-id",
                "onlineMeeting": {"joinUrl": "https://teams.microsoft.com/join"},
                "webLink": "https://outlook.office.com/event",
            },
        )

    client = _graph_client(settings, handler)
    view = await client.get_availability(
        start_at=datetime(2026, 12, 7, 9, 0, tzinfo=UTC),
        end_at=datetime(2026, 12, 7, 11, 0, tzinfo=UTC),
        time_zone="UTC",
    )
    assert view.codes == "000000"
    event = await client.create_event(
        full_name="Test Visitor",
        email="visitor@example.com",
        purpose="Discuss a project",
        meeting_type="Introductory call",
        start_at=datetime(2026, 12, 7, 9, 0, tzinfo=UTC),
        end_at=datetime(2026, 12, 7, 9, 30, tzinfo=UTC),
        time_zone="UTC",
        scheduling_key="stable-key",
    )
    assert event.event_id == "event-id"
    assert requests[0].url.path.endswith("/calendar/getSchedule")
    create_body = json.loads(requests[1].content)
    assert create_body["transactionId"] == "stable-key"
    assert create_body["isOnlineMeeting"] is True
    await client._client.aclose()


@pytest.mark.asyncio
async def test_graph_mutation_timeout_is_unknown_and_conflict_is_explicit(
    settings: Settings,
) -> None:
    def timeout_handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("timeout")

    client = _graph_client(settings, timeout_handler)
    with pytest.raises(GraphUnknownOutcome):
        await client.create_event(
            full_name="Test Visitor",
            email="visitor@example.com",
            purpose="Discuss a project",
            meeting_type="Introductory call",
            start_at=datetime(2026, 12, 7, 9, 0, tzinfo=UTC),
            end_at=datetime(2026, 12, 7, 9, 30, tzinfo=UTC),
            time_zone="UTC",
            scheduling_key="stable-key",
        )
    await client._client.aclose()

    conflict_client = _graph_client(settings, lambda _request: httpx.Response(409))
    with pytest.raises(GraphConflict):
        await conflict_client.cancel_event("event-id")
    await conflict_client._client.aclose()
