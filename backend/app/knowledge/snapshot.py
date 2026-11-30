import json
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from app.knowledge.models import KnowledgeDocument


def _text(value: object) -> str:
    return value.strip() if isinstance(value, str) else ""


def _lines(values: object) -> list[str]:
    if not isinstance(values, list):
        return []
    return [item.strip() for item in values if isinstance(item, str) and item.strip()]


def _mapping(value: object) -> Mapping[str, Any]:
    return value if isinstance(value, Mapping) else {}


def _project_document(project: Mapping[str, Any], portfolio_url: str | None) -> KnowledgeDocument:
    slug = _text(project.get("slug")) or "project"
    name = _text(project.get("name")) or slug
    parts = [f"# {name}"]
    for label, key in (
        ("Category", "category"),
        ("Summary", "summary"),
        ("Problem", "problem"),
        ("Scope note", "scopeNote"),
    ):
        value = _text(project.get(key))
        if value:
            parts.append(f"{label}: {value}")
    stack = _lines(project.get("stack"))
    if stack:
        parts.append(f"Technology stack: {', '.join(stack)}")
    details = project.get("details")
    if isinstance(details, list):
        for detail_value in details:
            detail = _mapping(detail_value)
            title = _text(detail.get("title"))
            body = _text(detail.get("body"))
            if title or body:
                parts.append(f"## {title}\n{body}".strip())
            bullets = _lines(detail.get("bullets"))
            if bullets:
                parts.append("\n".join(f"- {bullet}" for bullet in bullets))
    flow = _lines(project.get("flow"))
    if flow:
        parts.append("Flow: " + " → ".join(flow))
    repository_url = _text(project.get("repositoryUrl"))
    live_url = _text(project.get("liveUrl"))
    if repository_url:
        parts.append(f"Repository: {repository_url}")
    if live_url:
        parts.append(f"Live URL: {live_url}")
    return KnowledgeDocument(
        source_key=f"portfolio:project:{slug}",
        source_type="portfolio_project",
        title=name,
        content="\n\n".join(parts),
        url=live_url or repository_url or portfolio_url,
    )


def documents_from_portfolio(
    data: Mapping[str, Any], *, portfolio_url: str | None = None
) -> list[KnowledgeDocument]:
    name = _text(data.get("name")) or "Oussama Hmoute"
    profile_parts = [f"# {name}"]
    for label, key in (
        ("Professional profile", "title"),
        ("Positioning", "positioning"),
        ("Introduction", "introduction"),
        ("Location", "location"),
        ("Email", "email"),
        ("GitHub", "githubUrl"),
        ("LinkedIn", "linkedinUrl"),
        ("LeetCode", "leetcode"),
    ):
        value = data.get(key)
        if key == "leetcode":
            leetcode = _mapping(value)
            value = f"{_text(leetcode.get('value'))} {_text(leetcode.get('label'))}".strip()
        text = _text(value)
        if text:
            profile_parts.append(f"{label}: {text}")
    for label, key in (("Interests", "interests"), ("Learning interests", "learningInterests")):
        values = _lines(data.get(key))
        if values:
            profile_parts.append(f"{label}: {', '.join(values)}")
    about = _lines(data.get("about"))
    if about:
        profile_parts.append("## About\n" + "\n\n".join(about))
    principles = _lines(data.get("principles"))
    if principles:
        profile_parts.append(
            "## Engineering principles\n" + "\n".join(f"- {item}" for item in principles)
        )

    documents = [
        KnowledgeDocument(
            source_key="portfolio:profile",
            source_type="portfolio_profile",
            title=f"{name} — profile",
            content="\n\n".join(profile_parts),
            url=portfolio_url,
        )
    ]

    skills = data.get("skills")
    if isinstance(skills, list):
        for group_value in skills:
            group = _mapping(group_value)
            label = _text(group.get("label"))
            items = _lines(group.get("items"))
            if label and items:
                documents.append(
                    KnowledgeDocument(
                        source_key=f"portfolio:skills:{label.lower().replace(' ', '-')}",
                        source_type="portfolio_skills",
                        title=f"{name} — {label}",
                        content=f"# {label}\n\n" + "\n".join(f"- {item}" for item in items),
                        url=portfolio_url,
                    )
                )

    projects = data.get("projects")
    if isinstance(projects, list):
        for project_value in projects:
            project = _mapping(project_value)
            if project:
                documents.append(_project_document(project, portfolio_url))

    experience = data.get("experience")
    if isinstance(experience, list):
        for entry_value in experience:
            entry = _mapping(entry_value)
            entry_id = _text(entry.get("id"))
            title = _text(entry.get("title"))
            organization = _text(entry.get("organization"))
            if not entry_id or not title:
                continue
            parts = [f"# {title}", f"Organization: {organization}"]
            for label, key in (
                ("Type", "type"),
                ("Location", "location"),
                ("Start date", "startDate"),
                ("End date", "endDate"),
                ("Date label", "dateLabel"),
                ("Summary", "summary"),
                ("URL", "url"),
            ):
                text = _text(entry.get(key))
                if text:
                    parts.append(f"{label}: {text}")
            highlights = _lines(entry.get("highlights"))
            if highlights:
                parts.append("\n".join(f"- {item}" for item in highlights))
            documents.append(
                KnowledgeDocument(
                    source_key=f"portfolio:experience:{entry_id}",
                    source_type="portfolio_experience",
                    title=f"{name} — {title}",
                    content="\n\n".join(parts),
                    url=_text(entry.get("url")) or portfolio_url,
                )
            )

    certifications = data.get("certifications")
    if isinstance(certifications, list):
        for group_value in certifications:
            group = _mapping(group_value)
            issuer = _text(group.get("issuer"))
            credentials = group.get("credentials")
            if not issuer or not isinstance(credentials, list):
                continue
            parts = [f"# Certifications — {issuer}"]
            for credential_value in credentials:
                credential = _mapping(credential_value)
                title = _text(credential.get("title"))
                if not title:
                    continue
                parts.append(f"## {title}")
                for label, key in (
                    ("Issued", "issued"),
                    ("Credential ID", "credentialId"),
                    ("URL", "url"),
                ):
                    text = _text(credential.get(key))
                    if text:
                        parts.append(f"{label}: {text}")
            documents.append(
                KnowledgeDocument(
                    source_key=f"portfolio:certifications:{issuer.lower().replace(' ', '-')}",
                    source_type="portfolio_certifications",
                    title=f"{name} — {issuer} certifications",
                    content="\n\n".join(parts),
                    url=portfolio_url,
                )
            )

    publication = _mapping(data.get("publication"))
    publication_title = _text(publication.get("title"))
    if publication_title:
        parts = [f"# {publication_title}"]
        for label, key in (
            ("Topic", "topic"),
            ("Authors", "authors"),
            ("Venue", "venue"),
            ("Year", "year"),
            ("URL", "url"),
        ):
            value = publication.get(key)
            text = ", ".join(_lines(value)) if key == "authors" else _text(value)
            if text:
                parts.append(f"{label}: {text}")
        documents.append(
            KnowledgeDocument(
                source_key="portfolio:publication",
                source_type="portfolio_publication",
                title=publication_title,
                content="\n\n".join(parts),
                url=_text(publication.get("url")) or portfolio_url,
            )
        )

    current = _mapping(data.get("currentlyBuilding"))
    if current:
        parts = ["# Currently building"]
        for label, key in (
            ("Project", "project"),
            ("Focus", "focus"),
            ("Learning", "learning"),
            ("Objective", "objective"),
        ):
            text = _text(current.get(key))
            if text:
                parts.append(f"{label}: {text}")
        documents.append(
            KnowledgeDocument(
                source_key="portfolio:currently-building",
                source_type="portfolio_current_work",
                title=f"{name} — currently building",
                content="\n\n".join(parts),
                url=portfolio_url,
            )
        )

    return [document for document in documents if document.content.strip()]


def load_portfolio_documents(
    path: Path, *, portfolio_url: str | None = None
) -> list[KnowledgeDocument]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, Mapping):
        raise ValueError("Portfolio snapshot must contain a JSON object.")
    return documents_from_portfolio(data, portfolio_url=portfolio_url)
