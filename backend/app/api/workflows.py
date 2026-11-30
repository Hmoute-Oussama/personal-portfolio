from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import db_session, require_internal_token, require_power_automate
from app.schemas.workflows import WorkflowCallbackRequest, WorkflowCallbackResponse
from app.workflows.service import record_workflow_callback

router = APIRouter(
    prefix="/api/integrations/power-automate",
    tags=["workflows"],
    dependencies=[Depends(require_internal_token), Depends(require_power_automate)],
)


@router.post("/events", response_model=WorkflowCallbackResponse)
async def receive_workflow_callback(
    payload: WorkflowCallbackRequest,
    db: AsyncSession = Depends(db_session),
) -> WorkflowCallbackResponse:
    execution = await record_workflow_callback(
        db,
        execution_id=payload.execution_id,
        workflow_name=payload.workflow_name,
        idempotency_key=payload.idempotency_key,
        status=payload.status,
        response_code=payload.response_code,
    )
    return WorkflowCallbackResponse(
        execution_id=execution.id,
        status=execution.status,
    )
