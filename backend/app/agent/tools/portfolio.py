import json
from collections.abc import Mapping
from pathlib import Path
from typing import Any


class PortfolioCatalog:
    def __init__(self, path: Path) -> None:
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, Mapping):
            raise ValueError("Portfolio snapshot must contain a JSON object.")
        self._data: Mapping[str, Any] = data

    def _records(self, key: str) -> list[Mapping[str, Any]]:
        value = self._data.get(key)
        if not isinstance(value, list):
            return []
        return [item for item in value if isinstance(item, Mapping)]

    @staticmethod
    def _pick(record: Mapping[str, Any], keys: tuple[str, ...]) -> dict[str, object]:
        return {key: record[key] for key in keys if key in record}

    def profile(self) -> dict[str, object]:
        return self._pick(
            self._data,
            (
                "name",
                "title",
                "positioning",
                "introduction",
                "location",
                "email",
                "githubUrl",
                "linkedinUrl",
                "leetcode",
                "interests",
                "learningInterests",
                "about",
                "principles",
                "currentlyBuilding",
            ),
        )

    def education(self) -> list[dict[str, object]]:
        return [
            self._pick(
                entry,
                (
                    "id",
                    "title",
                    "organization",
                    "location",
                    "startDate",
                    "endDate",
                    "dateLabel",
                    "summary",
                    "url",
                    "highlights",
                ),
            )
            for entry in self._records("experience")
            if entry.get("type") == "education"
        ]

    def experience(self) -> list[dict[str, object]]:
        return [
            self._pick(
                entry,
                (
                    "id",
                    "title",
                    "organization",
                    "location",
                    "startDate",
                    "endDate",
                    "dateLabel",
                    "summary",
                    "url",
                    "highlights",
                ),
            )
            for entry in self._records("experience")
            if entry.get("type") == "work"
        ]

    def certifications(self) -> list[dict[str, object]]:
        return [
            self._pick(group, ("issuer", "credentials"))
            for group in self._records("certifications")
        ]

    def skills(self) -> list[dict[str, object]]:
        return [self._pick(group, ("label", "items")) for group in self._records("skills")]

    def projects(self) -> list[dict[str, object]]:
        return [
            self._pick(
                project,
                (
                    "slug",
                    "name",
                    "category",
                    "summary",
                    "stack",
                    "repositoryUrl",
                    "liveUrl",
                ),
            )
            for project in self._records("projects")
        ]

    def project(self, slug: str) -> dict[str, object] | None:
        for project in self._records("projects"):
            if project.get("slug") == slug:
                return self._pick(
                    project,
                    (
                        "slug",
                        "name",
                        "category",
                        "summary",
                        "problem",
                        "scopeNote",
                        "stack",
                        "details",
                        "flow",
                        "repositoryUrl",
                        "liveUrl",
                    ),
                )
        return None
