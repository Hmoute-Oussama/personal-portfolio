import base64
import binascii
import json
import time
from uuid import UUID

from app.core.config import Settings
from app.core.security import hash_identifier, sign_value, verify_value


def _encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def _decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def create_meeting_confirmation_token(
    request_id: UUID, visitor_hash: str, settings: Settings
) -> str:
    if not settings.agent_session_secret:
        raise RuntimeError("Meeting confirmations are not configured.")
    payload = _encode(
        json.dumps(
            {
                "rid": str(request_id),
                "vid": visitor_hash,
                "purpose": "meeting_confirmation",
                "exp": int(time.time()) + settings.meeting_confirmation_minutes * 60,
            },
            separators=(",", ":"),
        ).encode("utf-8")
    )
    return sign_value(payload, settings.agent_session_secret.get_secret_value())


def read_meeting_confirmation_token(
    token: str | None, settings: Settings
) -> tuple[UUID, str] | None:
    if not token or not settings.agent_session_secret:
        return None
    payload = verify_value(token, settings.agent_session_secret.get_secret_value())
    if not payload:
        return None
    try:
        parsed = json.loads(_decode(payload))
    except (binascii.Error, ValueError, json.JSONDecodeError):
        return None
    if not isinstance(parsed, dict) or parsed.get("purpose") != "meeting_confirmation":
        return None
    request_id = parsed.get("rid")
    visitor_hash = parsed.get("vid")
    expires_at = parsed.get("exp")
    if not isinstance(request_id, str) or not isinstance(visitor_hash, str):
        return None
    if not isinstance(expires_at, (int, float)) or expires_at <= time.time():
        return None
    try:
        return UUID(request_id), visitor_hash
    except ValueError:
        return None


def meeting_token_hash(token: str) -> str:
    return hash_identifier(token)
