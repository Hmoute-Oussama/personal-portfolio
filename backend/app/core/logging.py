import logging
import re
from collections.abc import Mapping
from typing import Any

import structlog
from structlog.types import EventDict, Processor

from app.core.config import Settings

SENSITIVE_KEYS = {
    "authorization",
    "cookie",
    "password",
    "secret",
    "token",
    "access_token",
    "refresh_token",
    "api_key",
    "client_secret",
    "webhook_url",
    "email",
    "message",
    "content",
    "confirmation_token",
    "x-visitor-hash",
}
SECRET_PATTERN = re.compile(r"(?i)(bearer\s+\S+|sbp_[A-Za-z0-9_-]+|sig=[^&\s]+)")


def redact_value(value: Any, *, depth: int = 0) -> Any:
    if depth > 8:
        return "[truncated]"
    if isinstance(value, Mapping):
        return {
            str(key): "[redacted]"
            if str(key).lower() in SENSITIVE_KEYS
            else redact_value(item, depth=depth + 1)
            for key, item in value.items()
        }
    if isinstance(value, list | tuple | set):
        return [redact_value(item, depth=depth + 1) for item in value]
    if isinstance(value, str):
        return SECRET_PATTERN.sub("[redacted]", value)[:4_000]
    return value


def redact_sensitive_data(_: Any, __: str, event_dict: EventDict) -> EventDict:
    for key in list(event_dict):
        event_dict[key] = (
            "[redacted]" if key.lower() in SENSITIVE_KEYS else redact_value(event_dict[key])
        )
    return event_dict


def configure_logging(settings: Settings) -> None:
    processors: list[Processor] = [
        structlog.contextvars.merge_contextvars,
        structlog.processors.add_log_level,
        structlog.processors.TimeStamper(fmt="iso", utc=True),
        redact_sensitive_data,
        structlog.processors.StackInfoRenderer(),
        structlog.processors.format_exc_info,
    ]
    if settings.environment == "development":
        processors.append(structlog.dev.ConsoleRenderer())
    else:
        processors.append(structlog.processors.JSONRenderer())

    structlog.configure(
        processors=processors,
        wrapper_class=structlog.make_filtering_bound_logger(
            getattr(logging, settings.log_level.upper(), logging.INFO)
        ),
        logger_factory=structlog.PrintLoggerFactory(),
        cache_logger_on_first_use=True,
    )


def safe_metadata(values: dict[str, Any]) -> dict[str, Any]:
    return {
        key: "[redacted]" if key.lower() in SENSITIVE_KEYS else redact_value(value)
        for key, value in values.items()
    }
