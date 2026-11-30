"""
Per-request context variables for the agent tools.

These are set by the service layer before each agent run and read by tools
that need database access or the visitor identity.
"""

from contextvars import ContextVar
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from sqlalchemy.ext.asyncio import AsyncSession

# Set to the active AsyncSession for the current agent run
agent_db: ContextVar["AsyncSession | None"] = ContextVar("agent_db", default=None)

# Set to the visitor_hash string for the current agent run
agent_visitor_hash: ContextVar[str] = ContextVar("agent_visitor_hash", default="")
