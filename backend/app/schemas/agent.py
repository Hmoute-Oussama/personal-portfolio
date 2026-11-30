from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ConversationCreateRequest(BaseModel):
    consent: Literal[True]


class MessageCreateRequest(BaseModel):
    content: str = Field(min_length=1, max_length=4_000)


class MessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    role: str
    content: str
    citations: list[dict[str, object]]
    created_at: datetime


class ConversationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    status: str
    created_at: datetime
    expires_at: datetime


class ConversationDetailResponse(ConversationResponse):
    messages: list[MessageResponse]
