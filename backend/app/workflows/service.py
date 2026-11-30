import hashlib
import json
import re
import uuid
from datetime import UTC, datetime
from typing import Any, Literal

import structlog
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.integrations.power_automate import (
    PowerAutomateClient,
    PowerAutomateUnknownOutcome,
)
from app.models.agent import IntegrationEvent, WorkflowExecution

logger = structlog.get_logger(__name__)
_WORKFLOW_NAME = re.compile(r"^[a-z][a-z0-9_.-]{2,99}$")
_IDEMPOTENCY_KEY = re.compile(r"^[A-Za-z0-9_-]{16,128}$")


def workflow_storage_key(workflow_name: str, idempotency_key: str) -> str:
    return hashlib.sha256(f"{workflow_name}:{idempotency_key}".encode()).hexdigest()


def _validate_dispatch(workflow_name: str, idempotency_key: str, payload: dict[str, Any]) -> None:
    if not _WORKFLOW_NAME.fullmatch(workflow_name):
        raise AppError(422, "invalid_workflow", "A valid workflow name is required.")
    if not _IDEMPOTENCY_KEY.fullmatch(idempotency_key):
        raise AppError(422, "invalid_idempotency_key", "A valid idempotency key is required.")
    try:
        encoded = json.dumps(payload, allow_nan=False, separators=(",", ":"))
    except (TypeError, ValueError) as error:
        raise AppError(
            422, "invalid_workflow_payload", "The workflow payload is invalid."
        ) from error
    if len(encoded.encode()) > 16_384:
        raise AppError(422, "workflow_payload_too_large", "The workflow payload is too large.")


async def _execution_by_key(db: AsyncSession, storage_key: str) -> WorkflowExecution | None:
    return await db.scalar(
        select(WorkflowExecution)
        .where(WorkflowExecution.idempotency_key == storage_key)
        .with_for_update(of=WorkflowExecution)
    )


async def execute_workflow(
    db: AsyncSession,
    client: PowerAutomateClient,
    *,
    workflow_name: str,
    idempotency_key: str,
    payload: dict[str, Any],
    max_attempts: int,
) -> WorkflowExecution:
    _validate_dispatch(workflow_name, idempotency_key, payload)
    storage_key = workflow_storage_key(workflow_name, idempotency_key)
    execution = await _execution_by_key(db, storage_key)
    if execution is None:
        execution = WorkflowExecution(
            workflow_name=workflow_name,
            idempotency_key=storage_key,
            status="pending",
            attempt_count=0,
        )
        db.add(execution)
        try:
            await db.commit()
        except IntegrityError:
            await db.rollback()
            execution = await _execution_by_key(db, storage_key)
            if execution is None:
                raise
        else:
            await db.refresh(execution)
    if execution is None:
        raise RuntimeError("Workflow persistence failed.")
    if execution.status in {"accepted", "unknown"}:
        return execution
    if execution.status == "failed" and execution.attempt_count >= max_attempts:
        return execution

    now = datetime.now(UTC)
    execution.attempt_count += 1
    execution.last_attempt_at = now
    execution.updated_at = now
    execution.status = "pending"
    await db.commit()
    try:
        delivery = await client.trigger(
            payload,
            workflow_name=workflow_name,
            idempotency_key=idempotency_key,
            execution_id=execution.id,
        )
    except PowerAutomateUnknownOutcome:
        execution.status = "unknown"
        execution.updated_at = datetime.now(UTC)
        await db.commit()
        logger.warning(
            "workflow_trigger_unknown",
            workflow_name=workflow_name,
            execution_id=str(execution.id),
            error_type="PowerAutomateUnknownOutcome",
        )
        return execution
    except Exception as error:
        execution.status = "failed"
        execution.updated_at = datetime.now(UTC)
        await db.commit()
        logger.warning(
            "workflow_trigger_failed",
            workflow_name=workflow_name,
            execution_id=str(execution.id),
            error_type=type(error).__name__,
        )
        return execution

    execution.status = "accepted"
    execution.response_code = delivery.status_code
    execution.attempt_count += delivery.attempt_count - 1
    execution.updated_at = datetime.now(UTC)
    await db.commit()
    return execution


async def record_workflow_callback(
    db: AsyncSession,
    *,
    execution_id: uuid.UUID,
    workflow_name: str,
    idempotency_key: str,
    status: Literal["accepted", "failed", "unknown"],
    response_code: int | None,
) -> WorkflowExecution:
    if not _IDEMPOTENCY_KEY.fullmatch(idempotency_key):
        raise AppError(422, "invalid_idempotency_key", "A valid idempotency key is required.")
    execution = await db.scalar(
        select(WorkflowExecution)
        .where(WorkflowExecution.id == execution_id)
        .with_for_update(of=WorkflowExecution)
    )
    expected_key = workflow_storage_key(workflow_name, idempotency_key)
    if execution is None or execution.idempotency_key != expected_key:
        raise AppError(404, "workflow_not_found", "Workflow execution not found.")
    execution.status = status
    execution.response_code = response_code
    execution.updated_at = datetime.now(UTC)
    db.add(
        IntegrationEvent(
            integration="power_automate",
            event_type="workflow_callback",
            status=status,
            reference_id=str(execution.id),
            metadata_={"workflow_name": workflow_name, "response_code": response_code},
        )
    )
    await db.commit()
    return execution
