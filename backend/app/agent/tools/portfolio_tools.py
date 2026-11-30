import re
from collections.abc import Mapping
from urllib.parse import urlparse

import httpx
import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from app.agent.tools.portfolio import PortfolioCatalog
from app.core.config import Settings

logger = structlog.get_logger(__name__)


class ProjectSlugQuery(BaseModel):
    project_slug: str = Field(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$", max_length=100)


def _github_unavailable() -> dict[str, object]:
    return {
        "available": False,
        "message": (
            "Live GitHub metadata is temporarily unavailable. Do not guess repository statistics."
        ),
    }


async def _github_repository(
    settings: Settings, catalog: PortfolioCatalog, project_slug: str
) -> dict[str, object]:
    project = catalog.project(project_slug)
    if project is None:
        return {"available": False, "message": "No canonical portfolio project has that slug."}
    repository_url = project.get("repositoryUrl")
    if not isinstance(repository_url, str):
        return {"available": False, "message": "That project has no verified GitHub repository."}
    parsed = urlparse(repository_url)
    if parsed.scheme != "https" or parsed.hostname != "github.com":
        return {"available": False, "message": "That project has no valid GitHub repository URL."}
    parts = [part for part in parsed.path.split("/") if part]
    if len(parts) != 2:
        return {"available": False, "message": "That project has no valid GitHub repository URL."}
    owner, repository = parts
    repository = repository.removesuffix(".git")
    if not re.fullmatch(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,38}[A-Za-z0-9])?", owner):
        return {"available": False, "message": "That project has no valid GitHub repository URL."}
    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,100}", repository) or repository in {".", ".."}:
        return {"available": False, "message": "That project has no valid GitHub repository URL."}

    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "oussama-portfolio-agent",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    if settings.github_token:
        headers["Authorization"] = f"Bearer {settings.github_token.get_secret_value()}"
    try:
        async with httpx.AsyncClient(
            timeout=settings.github_timeout_seconds,
            follow_redirects=False,
        ) as client:
            response = await client.get(
                f"https://api.github.com/repos/{owner}/{repository}",
                headers=headers,
            )
            response.raise_for_status()
            payload = response.json()
    except (httpx.HTTPError, ValueError) as error:
        logger.warning(
            "github_metadata_unavailable",
            project_slug=project_slug,
            error_type=type(error).__name__,
        )
        return _github_unavailable()
    if not isinstance(payload, Mapping):
        return _github_unavailable()

    topics = payload.get("topics")
    return {
        "available": True,
        "source": "github_api",
        "repository": {
            "full_name": payload.get("full_name"),
            "description": payload.get("description"),
            "html_url": payload.get("html_url"),
            "homepage": payload.get("homepage"),
            "language": payload.get("language"),
            "stargazers_count": payload.get("stargazers_count"),
            "forks_count": payload.get("forks_count"),
            "open_issues_count": payload.get("open_issues_count"),
            "topics": [topic for topic in topics if isinstance(topic, str)][:20]
            if isinstance(topics, list)
            else [],
            "updated_at": payload.get("updated_at"),
            "pushed_at": payload.get("pushed_at"),
            "archived": payload.get("archived"),
        },
        "message": "These are live public GitHub metadata, not portfolio benchmark claims.",
    }


def build_portfolio_tools(settings: Settings, catalog: PortfolioCatalog) -> list[FunctionTool]:
    async def get_profile() -> dict[str, object]:
        return {"source": "canonical_portfolio_snapshot", "profile": catalog.profile()}

    async def get_education() -> dict[str, object]:
        return {"source": "canonical_portfolio_snapshot", "education": catalog.education()}

    async def get_experience() -> dict[str, object]:
        return {"source": "canonical_portfolio_snapshot", "experience": catalog.experience()}

    async def get_certifications() -> dict[str, object]:
        return {
            "source": "canonical_portfolio_snapshot",
            "certifications": catalog.certifications(),
        }

    async def get_skills() -> dict[str, object]:
        return {"source": "canonical_portfolio_snapshot", "skills": catalog.skills()}

    async def list_projects() -> dict[str, object]:
        projects = catalog.projects()
        return {
            "source": "canonical_portfolio_snapshot",
            "count": len(projects),
            "projects": projects,
        }

    async def get_project(project_slug: str) -> dict[str, object]:
        project = catalog.project(project_slug)
        if project is None:
            return {
                "found": False,
                "message": "No verified portfolio project has that slug. Do not invent one.",
            }
        return {"found": True, "source": "canonical_portfolio_snapshot", "project": project}

    async def get_github_repository(project_slug: str) -> dict[str, object]:
        return await _github_repository(settings, catalog, project_slug)

    return [
        FunctionTool(
            name="get_portfolio_profile",
            description="Get verified public profile and introductory facts about Oussama Hmoute.",
            func=get_profile,
        ),
        FunctionTool(
            name="get_portfolio_education",
            description="Get verified education entries from the portfolio.",
            func=get_education,
        ),
        FunctionTool(
            name="get_portfolio_experience",
            description="Get verified work or internship experience from the portfolio.",
            func=get_experience,
        ),
        FunctionTool(
            name="get_portfolio_certifications",
            description="Get verified certifications and issuers from the portfolio.",
            func=get_certifications,
        ),
        FunctionTool(
            name="get_portfolio_skills",
            description="Get the verified skills and technology groups listed in the portfolio.",
            func=get_skills,
        ),
        FunctionTool(
            name="list_portfolio_projects",
            description="List verified portfolio projects with summaries, stacks, and links.",
            func=list_projects,
        ),
        FunctionTool(
            name="get_portfolio_project",
            description="Get detailed verified facts for one portfolio project by its exact slug.",
            func=get_project,
            input_model=ProjectSlugQuery,
        ),
        FunctionTool(
            name="get_portfolio_github_repository",
            description=(
                "Get live public GitHub metadata for a canonical portfolio project by exact slug. "
                "Never use this to fetch arbitrary repositories."
            ),
            func=get_github_repository,
            input_model=ProjectSlugQuery,
        ),
    ]
