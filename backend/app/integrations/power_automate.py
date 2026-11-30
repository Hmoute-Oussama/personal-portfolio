import asyncio
import re
import time
import uuid
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse

import httpx
from azure.identity.aio import ClientSecretCredential

from app.core.config import Settings

_WORKFLOW_NAME = re.compile(r"^[a-z][a-z0-9_.-]{2,99}$")
_IDEMPOTENCY_KEY = re.compile(r"^[A-Za-z0-9_-]{16,128}$")
_RETRYABLE_STATUS = {408, 429, 500, 502, 503, 504}


class PowerAutomateError(Exception):
    pass


class PowerAutomateUnavailable(PowerAutomateError):
    pass


class PowerAutomateUnknownOutcome(PowerAutomateError):
    pass


@dataclass(frozen=True)
class PowerAutomateDelivery:
    status_code: int
    attempt_count: int


class PowerAutomateClient:
    def __init__(
        self,
        settings: Settings,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        if not settings.power_automate_configured:
            raise PowerAutomateUnavailable("Power Automate is not configured.")
        webhook_url = settings.power_automate_webhook_url
        if webhook_url is None:
            raise PowerAutomateUnavailable("Power Automate is not configured.")
        url = webhook_url.get_secret_value()
        parsed = urlparse(url)
        if (
            parsed.scheme != "https"
            or not parsed.hostname
            or parsed.username
            or parsed.password
            or len(url) > 16_384
        ):
            raise PowerAutomateUnavailable("The Power Automate trigger URL is invalid.")
        self._url = url
        self._settings = settings
        self._credential: ClientSecretCredential | None = None
        if settings.power_automate_auth_mode == "entra":
            if (
                settings.azure_tenant_id is None
                or settings.azure_client_id is None
                or settings.azure_client_secret is None
            ):
                raise PowerAutomateUnavailable("Power Automate credentials are incomplete.")
            self._credential = ClientSecretCredential(
                tenant_id=settings.azure_tenant_id,
                client_id=settings.azure_client_id,
                client_secret=settings.azure_client_secret.get_secret_value(),
            )
        self._client = httpx.AsyncClient(
            timeout=settings.power_automate_timeout_seconds,
            follow_redirects=False,
            trust_env=False,
            transport=transport,
        )
        self._token_lock = asyncio.Lock()
        self._access_token: str | None = None
        self._access_token_expires_at = 0.0

    async def _get_token(self) -> str:
        if self._credential is None:
            raise PowerAutomateUnavailable("Power Automate OAuth is not configured.")
        async with self._token_lock:
            if self._access_token and time.time() < self._access_token_expires_at - 60:
                return self._access_token
            try:
                token = await self._credential.get_token(
                    f"{self._settings.power_automate_audience.rstrip('/')}/.default"
                )
            except Exception as error:
                raise PowerAutomateUnavailable(
                    "Power Automate authentication is unavailable."
                ) from error
            self._access_token = token.token
            self._access_token_expires_at = float(token.expires_on)
            return self._access_token

    async def trigger(
        self,
        payload: dict[str, Any],
        *,
        workflow_name: str,
        idempotency_key: str,
        execution_id: uuid.UUID,
    ) -> PowerAutomateDelivery:
        if not _WORKFLOW_NAME.fullmatch(workflow_name):
            raise PowerAutomateUnavailable("The workflow name is invalid.")
        if not _IDEMPOTENCY_KEY.fullmatch(idempotency_key):
            raise PowerAutomateUnavailable("The workflow idempotency key is invalid.")
        headers = {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotency_key,
            "X-Workflow-Execution-Id": str(execution_id),
        }
        if self._credential is not None:
            headers["Authorization"] = f"Bearer {await self._get_token()}"
        body = {
            **payload,
            "workflow_name": workflow_name,
            "idempotency_key": idempotency_key,
            "execution_id": str(execution_id),
        }
        for attempt in range(1, self._settings.power_automate_max_attempts + 1):
            try:
                response = await self._client.post(self._url, headers=headers, json=body)
            except httpx.TimeoutException as error:
                raise PowerAutomateUnknownOutcome(
                    "The Power Automate trigger outcome is unknown."
                ) from error
            except httpx.HTTPError as error:
                if attempt < self._settings.power_automate_max_attempts:
                    await asyncio.sleep(0.2 * attempt)
                    continue
                raise PowerAutomateUnavailable("Power Automate is unavailable.") from error
            if 200 <= response.status_code < 300:
                return PowerAutomateDelivery(response.status_code, attempt)
            if response.status_code in _RETRYABLE_STATUS:
                if attempt < self._settings.power_automate_max_attempts:
                    await asyncio.sleep(0.2 * attempt)
                    continue
                raise PowerAutomateUnknownOutcome("The Power Automate trigger outcome is unknown.")
            raise PowerAutomateUnavailable("Power Automate rejected the trigger request.")
        raise PowerAutomateUnknownOutcome("The Power Automate trigger outcome is unknown.")

    async def close(self) -> None:
        await self._client.aclose()
        if self._credential is not None:
            await self._credential.close()
