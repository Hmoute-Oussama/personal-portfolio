import uuid
from typing import Literal

from pydantic import BaseModel, Field


class WorkflowCallbackRequest(BaseModel):
    execution_id: uuid.UUID
    workflow_name: str = Field(min_length=3, max_length=100, pattern=r"^[a-z][a-z0-9_.-]{2,99}$")
    idempotency_key: str = Field(min_length=16, max_length=128, pattern=r"^[A-Za-z0-9_-]{16,128}$")
    status: Literal["accepted", "failed", "unknown"]
    response_code: int | None = Field(default=None, ge=100, le=599)


class WorkflowCallbackResponse(BaseModel):
    execution_id: uuid.UUID
    status: Literal["accepted", "failed", "unknown"]
    recorded: bool = True
