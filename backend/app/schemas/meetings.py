from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator


class PreferredWindow(BaseModel):
    start_at: datetime
    end_at: datetime

    @field_validator("start_at", "end_at")
    @classmethod
    def require_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("Meeting times must include a timezone offset.")
        return value

    @model_validator(mode="after")
    def validate_interval(self) -> "PreferredWindow":
        if self.end_at <= self.start_at:
            raise ValueError("A preferred window must end after it starts.")
        return self


class MeetingRequestCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    organization: str | None = Field(default=None, max_length=160)
    purpose: str = Field(min_length=10, max_length=2_000)
    meeting_type: str = Field(min_length=2, max_length=80)
    preferred_windows: list[PreferredWindow] = Field(min_length=1, max_length=3)
    time_zone: str = Field(min_length=1, max_length=64)
    duration_minutes: int = Field(ge=15, le=120, multiple_of=15)
    additional_info: str | None = Field(default=None, max_length=2_000)
    consent: Literal[True]


class MeetingConfirmRequest(BaseModel):
    confirmation_token: str = Field(min_length=20, max_length=4_096)
    slot_id: str = Field(pattern=r"^[a-f0-9]{16}$")
    start_at: datetime
    end_at: datetime
    idempotency_key: str = Field(pattern=r"^[A-Za-z0-9_-]{16,128}$")
    consent: Literal[True]

    @field_validator("start_at", "end_at")
    @classmethod
    def require_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("Meeting times must include a timezone offset.")
        return value

    @model_validator(mode="after")
    def validate_interval(self) -> "MeetingConfirmRequest":
        if self.end_at <= self.start_at:
            raise ValueError("A confirmed slot must end after it starts.")
        return self


class MeetingCancelRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=500)


class MeetingSlotResponse(BaseModel):
    slot_id: str
    start_at: datetime
    end_at: datetime
    time_zone: str
    label: str


class MeetingRequestResponse(BaseModel):
    request_id: UUID
    status: str
    confirmation_token: str
    confirmation_expires_at: datetime
    slots: list[MeetingSlotResponse]


class MeetingAvailabilityResponse(BaseModel):
    request_id: UUID
    confirmation_token: str
    confirmation_expires_at: datetime
    slots: list[MeetingSlotResponse]


class MeetingConfirmationResponse(BaseModel):
    meeting_id: UUID
    status: str
    start_at: datetime
    end_at: datetime
    time_zone: str
    join_url: str | None
    notifications: dict[str, str]


class MeetingUnknownResponse(BaseModel):
    status: Literal["unknown"] = "unknown"
    message: str
    idempotency_key: str


class MeetingCancellationResponse(BaseModel):
    meeting_id: UUID
    status: Literal["cancelled", "unknown"]
    message: str
