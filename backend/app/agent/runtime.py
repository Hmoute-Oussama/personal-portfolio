from collections.abc import AsyncIterator
from typing import Protocol

from agent_framework import (
    Agent,
    AgentResponse,
    AgentResponseUpdate,
    AgentSession,
    InMemoryHistoryProvider,
)
from agent_framework_foundry import FoundryChatClient
from azure.identity.aio import ClientSecretCredential

from app.agent.authorization import ToolAuthorizationMiddleware
from app.agent.context import agent_db, agent_visitor_hash
from app.agent.prompts import get_instructions
from app.agent.tools.knowledge import build_portfolio_search_tool
from app.agent.tools.meeting import build_meeting_tools
from app.agent.tools.portfolio import PortfolioCatalog
from app.agent.tools.portfolio_tools import build_portfolio_tools
from app.core.config import Settings
from app.core.errors import IntegrationUnavailable
from app.integrations.graph import GraphClient
from app.knowledge.embeddings import AzureEmbeddingClient


class AgentEngine(Protocol):
    allowed_tool_names: frozenset[str]

    def run(
        self, message: str, *, session: AgentSession
    ) -> AsyncIterator[AgentResponseUpdate | AgentResponse]: ...


class FoundryAgentEngine:
    allowed_tool_names: frozenset[str] = frozenset()

    def __init__(
        self,
        settings: Settings,
        graph_client: GraphClient | None = None,
    ) -> None:
        if not settings.agent_configured:
            raise IntegrationUnavailable("agent")
        tenant_id = settings.azure_tenant_id
        client_id = settings.azure_client_id
        client_secret = settings.azure_client_secret
        if not tenant_id or not client_id or not client_secret:
            raise IntegrationUnavailable("agent")
        self._credential = ClientSecretCredential(
            tenant_id=tenant_id,
            client_id=client_id,
            client_secret=client_secret.get_secret_value(),
        )
        self._client = FoundryChatClient(
            project_endpoint=settings.foundry_project_endpoint,
            model=settings.foundry_model,
            credential=self._credential,
            timeout=settings.agent_timeout_seconds,
        )
        self._embeddings: AzureEmbeddingClient | None = None
        catalog = PortfolioCatalog(settings.portfolio_snapshot_path)
        tools = build_portfolio_tools(settings, catalog)

        if settings.qdrant_url and settings.embeddings_configured:
            self._embeddings = AzureEmbeddingClient(settings)
            tools.append(build_portfolio_search_tool(settings, self._embeddings))

        # Add meeting booking tools when Graph is configured.
        # They read db and visitor_hash from context variables set per-request.
        if graph_client is not None:
            async def _db_factory():  # type: ignore[return]
                return agent_db.get()

            async def _vh_provider():  # type: ignore[return]
                return agent_visitor_hash.get()

            meeting_tools = build_meeting_tools(settings, graph_client, _db_factory, _vh_provider)
            tools.extend(meeting_tools)

        self.allowed_tool_names = frozenset(tool.name for tool in tools)
        self._max_tool_calls = settings.agent_max_tool_calls
        self._agent = Agent(
            client=self._client,
            instructions=get_instructions(settings),
            name="portfolio_assistant",
            tools=tools or None,
            context_providers=[InMemoryHistoryProvider(skip_excluded=True)],
        )

    async def run(
        self, message: str, *, session: AgentSession
    ) -> AsyncIterator[AgentResponseUpdate | AgentResponse]:
        stream = self._agent.run(
            message,
            stream=True,
            session=session,
            middleware=[
                ToolAuthorizationMiddleware(self.allowed_tool_names, self._max_tool_calls)
            ],
        )
        try:
            async for update in stream:
                yield update
            yield await stream.get_final_response()
        finally:
            await stream.close()

    async def close(self) -> None:
        await self._agent.close()
        if self._embeddings is not None:
            await self._embeddings.close()
        await self._credential.close()
