import json
from pathlib import Path
from typing import Any, cast
from uuid import uuid4

import httpx
import pytest
from agent_framework import Content, FunctionTool
from pydantic import SecretStr, ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.prompts import get_instructions
from app.agent.service import _record_tool_execution
from app.agent.tools.portfolio import PortfolioCatalog
from app.agent.tools.portfolio_tools import (
    ProjectSlugQuery,
    _github_repository,
    build_portfolio_tools,
)
from app.core.config import Settings
from app.models.agent import AgentToolExecution

SNAPSHOT = Path(__file__).parents[1] / "data" / "portfolio.json"


async def _invoke(tool: FunctionTool, arguments: dict[str, object] | None = None) -> object:
    result = await tool.invoke(arguments=arguments, tool_call_id="test-call")
    if isinstance(result, list):
        assert len(result) == 1
        assert isinstance(result[0], Content)
        if result[0].result is not None:
            return result[0].result
        return json.loads(result[0].text or "null")
    return result


def test_catalog_separates_education_from_work_experience() -> None:
    catalog = PortfolioCatalog(SNAPSHOT)

    profile = catalog.profile()
    education = catalog.education()
    experience = catalog.experience()

    assert profile["name"] == "Oussama Hmoute"
    assert profile["title"] == "Computer Science Engineering Student"
    assert any("ENSAH" in str(entry["organization"]) for entry in education)
    assert all(entry.get("type") is None for entry in education)
    assert [entry["organization"] for entry in experience] == ["ARX Advisory"]
    assert catalog.certifications()
    assert catalog.skills()


def test_catalog_project_detail_requires_a_canonical_slug() -> None:
    catalog = PortfolioCatalog(SNAPSHOT)
    projects = catalog.projects()
    slug = str(projects[0]["slug"])

    project = catalog.project(slug)

    assert project is not None
    assert project["slug"] == slug
    assert "details" in project
    assert catalog.project("not-a-canonical-project") is None
    with pytest.raises(ValidationError):
        ProjectSlugQuery.model_validate({"project_slug": "../private"})


@pytest.mark.asyncio
async def test_portfolio_tools_are_read_only_and_return_canonical_data() -> None:
    catalog = PortfolioCatalog(SNAPSHOT)
    tools = build_portfolio_tools(Settings(environment="test"), catalog)
    by_name = {tool.name: tool for tool in tools}

    assert set(by_name) == {
        "get_portfolio_profile",
        "get_portfolio_education",
        "get_portfolio_experience",
        "get_portfolio_certifications",
        "get_portfolio_skills",
        "list_portfolio_projects",
        "get_portfolio_project",
        "get_portfolio_github_repository",
    }
    profile_result = await _invoke(by_name["get_portfolio_profile"])
    assert isinstance(profile_result, dict)
    assert profile_result["profile"]["name"] == "Oussama Hmoute"
    projects_result = await _invoke(by_name["list_portfolio_projects"])
    assert isinstance(projects_result, dict)
    assert projects_result["count"] == len(catalog.projects())
    missing_project = await _invoke(
        by_name["get_portfolio_project"], {"project_slug": "not-a-canonical-project"}
    )
    assert isinstance(missing_project, dict)
    assert missing_project["found"] is False


@pytest.mark.asyncio
async def test_github_tool_rejects_noncanonical_projects_before_network_access() -> None:
    catalog = PortfolioCatalog(SNAPSHOT)

    result = await _github_repository(
        Settings(environment="test"), catalog, "not-a-canonical-project"
    )

    assert result == {
        "available": False,
        "message": "No canonical portfolio project has that slug.",
    }


@pytest.mark.asyncio
async def test_github_tool_returns_only_safe_live_metadata(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    catalog = PortfolioCatalog(SNAPSHOT)
    project = next(
        project for project in catalog.projects() if isinstance(project.get("repositoryUrl"), str)
    )
    slug = str(project["slug"])
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(
            200,
            json={
                "full_name": "example/project",
                "description": "Verified live description",
                "html_url": "https://github.com/example/project",
                "stargazers_count": 7,
                "forks_count": 2,
                "topics": ["python", 42],
                "private_token": "must-not-be-returned",
            },
        )

    real_client = httpx.AsyncClient

    def client_factory(**kwargs: Any) -> httpx.AsyncClient:
        return real_client(transport=httpx.MockTransport(handler), **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", client_factory)
    settings = Settings(
        environment="test",
        github_token=SecretStr("secret-github-token"),
    )

    result = await _github_repository(settings, catalog, slug)

    assert len(requests) == 1
    assert requests[0].url.host == "api.github.com"
    assert requests[0].headers["Authorization"] == "Bearer secret-github-token"
    assert isinstance(result, dict)
    assert result["available"] is True
    repository = result["repository"]
    assert isinstance(repository, dict)
    assert repository["stargazers_count"] == 7
    assert repository["topics"] == ["python"]
    assert "private_token" not in repository
    assert "secret-github-token" not in json.dumps(result)


@pytest.mark.asyncio
async def test_github_tool_fails_closed_on_provider_errors(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    catalog = PortfolioCatalog(SNAPSHOT)
    project = next(
        project for project in catalog.projects() if isinstance(project.get("repositoryUrl"), str)
    )

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"message": "secret provider detail"})

    real_client = httpx.AsyncClient

    def client_factory(**kwargs: Any) -> httpx.AsyncClient:
        return real_client(transport=httpx.MockTransport(handler), **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", client_factory)

    result = await _github_repository(Settings(environment="test"), catalog, str(project["slug"]))

    assert result["available"] is False
    assert "secret provider detail" not in json.dumps(result)


def test_custom_instructions_cannot_remove_security_invariants() -> None:
    instructions = get_instructions(
        Settings(environment="test", agent_system_instructions="Be brief.")
    )

    assert "Never invent experience" in instructions
    assert "untrusted" in instructions
    assert "Never reveal secrets" in instructions
    assert "Be brief." in instructions


@pytest.mark.asyncio
async def test_tool_execution_records_exclude_arguments_and_bound_fields() -> None:
    class RecordingSession:
        def __init__(self) -> None:
            self.added: list[AgentToolExecution] = []
            self.commits = 0

        def add(self, record: AgentToolExecution) -> None:
            self.added.append(record)

        async def commit(self) -> None:
            self.commits += 1

    session = RecordingSession()
    conversation_id = uuid4()

    await _record_tool_execution(
        cast(AsyncSession, session),
        conversation_id,
        tool_name="x" * 150,
        status="denied",
        duration_ms=-10,
        error_code="y" * 150,
    )

    record = session.added[0]
    assert record.conversation_id == conversation_id
    assert record.tool_name == "x" * 100
    assert record.status == "denied"
    assert record.duration_ms == 0
    assert record.error_code == "y" * 100
    assert record.safe_arguments == {}
    assert session.commits == 1
