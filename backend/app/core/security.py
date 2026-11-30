import base64
import binascii
import hashlib
import hmac
import json
import secrets
import time
from typing import Any

from fastapi import HTTPException, Request, status

from app.core.config import Settings


def _encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def _decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def sign_value(value: str, secret: str) -> str:
    signature = hmac.new(secret.encode("utf-8"), value.encode("utf-8"), hashlib.sha256).digest()
    return f"{value}.{_encode(signature)}"


def verify_value(value: str | None, secret: str) -> str | None:
    if not value or "." not in value:
        return None
    payload, supplied = value.rsplit(".", 1)
    expected = _encode(
        hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).digest()
    )
    if not secrets.compare_digest(supplied, expected):
        return None
    return payload


def create_session_token(session_id: str, settings: Settings) -> str:
    if not settings.agent_session_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Agent sessions are not configured.",
        )
    payload = _encode(
        json.dumps(
            {"sid": session_id, "exp": int(time.time()) + settings.session_duration_seconds},
            separators=(",", ":"),
        ).encode("utf-8")
    )
    return sign_value(payload, settings.agent_session_secret.get_secret_value())


def read_session_token(token: str | None, settings: Settings) -> str | None:
    if not token or not settings.agent_session_secret:
        return None
    payload = verify_value(token, settings.agent_session_secret.get_secret_value())
    if not payload:
        return None
    try:
        parsed: dict[str, Any] = json.loads(_decode(payload))
    except (binascii.Error, ValueError, json.JSONDecodeError):
        return None
    session_id = parsed.get("sid")
    expires_at = parsed.get("exp")
    if not isinstance(session_id, str) or not isinstance(expires_at, (int, float)):
        return None
    if expires_at <= time.time():
        return None
    return session_id


def get_session_token(request: Request, settings: Settings) -> str | None:
    cookie = request.headers.get("cookie", "")
    prefix = f"{settings.session_cookie_name}="
    for part in cookie.split(";"):
        candidate = part.strip()
        if candidate.startswith(prefix):
            return candidate[len(prefix) :]
    return None


def hash_identifier(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def generate_opaque_token() -> str:
    return secrets.token_urlsafe(32)
