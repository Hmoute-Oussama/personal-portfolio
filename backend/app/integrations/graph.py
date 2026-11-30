import asyncio
import time
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from urllib.parse import quote
from zoneinfo import ZoneInfo

import httpx
from azure.identity.aio import ClientSecretCredential

from app.core.config import Settings
from app.meetings.availability import AvailabilityView

_GRAPH_SCOPE = "https://graph.microsoft.com/.default"


class GraphError(Exception):
    pass


class GraphUnavailable(GraphError):
    pass


class GraphConflict(GraphError):
    pass


class GraphUnknownOutcome(GraphError):
    pass


@dataclass(frozen=True)
class GraphEventResult:
    event_id: str
    join_url: str | None
    web_link: str | None


class GraphClient:
    def __init__(self, settings: Settings) -> None:
        if not settings.graph_configured:
            raise GraphUnavailable("Microsoft Graph is not configured.")
        if (
            settings.graph_tenant_id is None
            or settings.graph_client_id is None
            or settings.graph_client_secret is None
        ):
            raise GraphUnavailable("Microsoft Graph credentials are incomplete.")
        self._settings = settings
        self._credential = ClientSecretCredential(
            tenant_id=settings.graph_tenant_id,
            client_id=settings.graph_client_id,
            client_secret=settings.graph_client_secret.get_secret_value(),
        )
        self._client = httpx.AsyncClient(
            base_url="https://graph.microsoft.com/v1.0",
            timeout=settings.graph_timeout_seconds,
            follow_redirects=False,
        )
        self._token_lock = asyncio.Lock()
        self._access_token: str | None = None
        self._access_token_expires_at = 0.0

    async def _get_token(self) -> str:
        async with self._token_lock:
            if self._access_token and time.time() < self._access_token_expires_at - 60:
                return self._access_token
            token = await self._credential.get_token(_GRAPH_SCOPE)
            self._access_token = token.token
            self._access_token_expires_at = float(token.expires_on)
            return self._access_token

    async def _request(
        self,
        method: str,
        path: str,
        *,
        mutating: bool = False,
        allow_not_found: bool = False,
        **kwargs: Any,
    ) -> httpx.Response:
        try:
            token = await self._get_token()
        except Exception as error:
            raise GraphUnavailable("Microsoft Graph authentication is unavailable.") from error
        try:
            supplied_headers = kwargs.pop("headers", {})
            response = await self._client.request(
                method,
                path,
                headers={"Authorization": f"Bearer {token}", **supplied_headers},
                **kwargs,
            )
        except httpx.HTTPError as error:
            if mutating:
                raise GraphUnknownOutcome("The Graph mutation outcome is unknown.") from error
            raise GraphUnavailable("Microsoft Graph is unavailable.") from error
        if response.status_code == 409:
            raise GraphConflict("The requested calendar operation conflicts with existing data.")
        if response.status_code == 404 and allow_not_found:
            return response
        if response.status_code >= 400:
            if mutating and response.status_code in {408, 429, 500, 502, 503, 504}:
                raise GraphUnknownOutcome("The Graph mutation outcome is unknown.")
            raise GraphUnavailable("Microsoft Graph rejected the request.")
        return response

    @staticmethod
    def _json(response: httpx.Response) -> object:
        try:
            return response.json()
        except ValueError as error:
            raise GraphUnavailable("Microsoft Graph returned an invalid response.") from error

    @property
    def _owner_path(self) -> str:
        return f"/users/{quote(self._settings.graph_owner_user_id or '', safe='')}"

    @staticmethod
    def _graph_time(value: datetime, time_zone: str) -> str:
        return value.astimezone(ZoneInfo(time_zone)).strftime("%Y-%m-%dT%H:%M:%S")

    async def get_availability(
        self, *, start_at: datetime, end_at: datetime, time_zone: str
    ) -> AvailabilityView:
        owner = self._settings.graph_owner_user_id
        if not owner:
            raise GraphUnavailable("The Graph calendar owner is not configured.")
        response = await self._request(
            "POST",
            f"{self._owner_path}/calendar/getSchedule",
            json={
                "schedules": [owner],
                "startTime": {
                    "dateTime": self._graph_time(start_at, time_zone),
                    "timeZone": time_zone,
                },
                "endTime": {
                    "dateTime": self._graph_time(end_at, time_zone),
                    "timeZone": time_zone,
                },
                "availabilityViewInterval": self._settings.graph_slot_minutes,
            },
        )
        payload = self._json(response)
        if not isinstance(payload, Mapping):
            raise GraphUnavailable("Microsoft Graph returned an invalid schedule.")
        values = payload.get("value")
        if not isinstance(values, list) or not values or not isinstance(values[0], Mapping):
            raise GraphUnavailable("Microsoft Graph returned no schedule.")
        schedule = values[0]
        if schedule.get("error"):
            raise GraphUnavailable("Microsoft Graph could not read the calendar schedule.")
        items = schedule.get("scheduleItems")
        if not isinstance(items, list):
            raise GraphUnavailable("Microsoft Graph returned no availability view.")
        code_parts: list[str] = []
        for item in items:
            if isinstance(item, Mapping) and isinstance(item.get("availabilityView"), str):
                code_parts.append(item["availabilityView"])
        if not code_parts:
            raise GraphUnavailable("Microsoft Graph returned no availability codes.")
        return AvailabilityView(
            start_at=start_at.astimezone(UTC),
            end_at=end_at.astimezone(UTC),
            time_zone=time_zone,
            interval_minutes=self._settings.graph_slot_minutes,
            codes="".join(code_parts),
        )

    async def create_event(
        self,
        *,
        full_name: str,
        email: str,
        purpose: str,
        meeting_type: str,
        start_at: datetime,
        end_at: datetime,
        time_zone: str,
        scheduling_key: str,
    ) -> GraphEventResult:
        response = await self._request(
            "POST",
            f"{self._owner_path}/events",
            mutating=True,
            json={
                "subject": f"Portfolio meeting — {meeting_type} — {full_name}",
                "start": {
                    "dateTime": self._graph_time(start_at, time_zone),
                    "timeZone": time_zone,
                },
                "end": {
                    "dateTime": self._graph_time(end_at, time_zone),
                    "timeZone": time_zone,
                },
                "isOnlineMeeting": True,
                "onlineMeetingProvider": "teamsForBusiness",
                "attendees": [
                    {
                        "emailAddress": {"address": email, "name": full_name},
                        "type": "required",
                    }
                ],
                "body": {
                    "contentType": "Text",
                    "content": f"Meeting type: {meeting_type}\nPurpose: {purpose}",
                },
                "transactionId": scheduling_key,
            },
        )
        try:
            payload = self._json(response)
        except GraphUnavailable as error:
            raise GraphUnknownOutcome("The Graph mutation returned an invalid response.") from error
        result = self._event_result(payload)
        if result is None:
            raise GraphUnknownOutcome("Graph created an event without a usable identifier.")
        return result

    @staticmethod
    def _event_result(payload: object) -> GraphEventResult | None:
        if not isinstance(payload, Mapping):
            return None
        event_id = payload.get("id")
        if not isinstance(event_id, str) or not event_id:
            return None
        online_meeting = payload.get("onlineMeeting")
        join_url = online_meeting.get("joinUrl") if isinstance(online_meeting, Mapping) else None
        web_link = payload.get("webLink")
        return GraphEventResult(
            event_id=event_id,
            join_url=join_url if isinstance(join_url, str) else None,
            web_link=web_link if isinstance(web_link, str) else None,
        )

    async def find_event_by_transaction_id(
        self,
        *,
        transaction_id: str,
        start_at: datetime,
        end_at: datetime,
        time_zone: str,
    ) -> GraphEventResult | None:
        start = self._graph_time(start_at, "UTC")
        end = self._graph_time(end_at, "UTC")
        response = await self._request(
            "GET",
            f"{self._owner_path}/calendarView",
            params={
                "startDateTime": start,
                "endDateTime": end,
                "$select": "id,transactionId,onlineMeeting,webLink",
                "$top": "50",
            },
            headers={"Prefer": 'outlook.timezone="UTC"'},
        )
        payload = self._json(response)
        if not isinstance(payload, Mapping) or not isinstance(payload.get("value"), list):
            raise GraphUnavailable("Microsoft Graph returned an invalid calendar view.")
        for item in payload["value"]:
            if isinstance(item, Mapping) and item.get("transactionId") == transaction_id:
                return self._event_result(item)
        return None

    async def get_event(self, event_id: str) -> GraphEventResult | None:
        response = await self._request(
            "GET",
            f"{self._owner_path}/events/{quote(event_id, safe='')}",
            params={"$select": "id,onlineMeeting,webLink"},
            allow_not_found=True,
        )
        if response.status_code == 404:
            return None
        return self._event_result(self._json(response))

    async def update_event(
        self,
        event_id: str,
        *,
        start_at: datetime,
        end_at: datetime,
        time_zone: str,
    ) -> GraphEventResult:
        response = await self._request(
            "PATCH",
            f"{self._owner_path}/events/{quote(event_id, safe='')}",
            mutating=True,
            json={
                "start": {
                    "dateTime": self._graph_time(start_at, time_zone),
                    "timeZone": time_zone,
                },
                "end": {
                    "dateTime": self._graph_time(end_at, time_zone),
                    "timeZone": time_zone,
                },
            },
        )
        try:
            payload = self._json(response)
        except GraphUnavailable as error:
            raise GraphUnknownOutcome("The Graph mutation returned an invalid response.") from error
        result = self._event_result(payload)
        if result is None:
            raise GraphUnknownOutcome("Graph updated an event without a usable identifier.")
        return result

    async def cancel_event(self, event_id: str) -> bool:
        response = await self._request(
            "DELETE",
            f"{self._owner_path}/events/{quote(event_id, safe='')}",
            mutating=True,
            allow_not_found=True,
        )
        return response.status_code != 404

    async def send_mail(self, *, recipient: str, subject: str, body: str) -> None:
        await self._request(
            "POST",
            f"{self._owner_path}/sendMail",
            mutating=True,
            json={
                "message": {
                    "subject": subject,
                    "body": {"contentType": "Text", "content": body},
                    "toRecipients": [{"emailAddress": {"address": recipient}}],
                },
                "saveToSent": False,
            },
        )

    async def close(self) -> None:
        await self._client.aclose()
        await self._credential.close()
