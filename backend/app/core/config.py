from datetime import time
from functools import lru_cache
from pathlib import Path
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", case_sensitive=False)

    environment: Literal["development", "test", "production"] = "development"
    app_url: str = "http://localhost:3000"
    log_level: str = "INFO"
    internal_token: SecretStr | None = None
    agent_session_secret: SecretStr | None = None
    session_cookie_name: str = "agent_session"
    session_duration_seconds: int = 60 * 60 * 12
    conversation_retention_days: int = 30
    meeting_retention_days: int = 365
    meeting_confirmation_minutes: int = Field(default=30, ge=5, le=120)
    meeting_lookahead_days: int = Field(default=60, ge=1, le=365)
    meeting_max_slots: int = Field(default=20, ge=1, le=100)
    max_request_bytes: int = 32_768
    max_message_characters: int = 4_000
    max_response_characters: int = Field(default=24_000, ge=1_000, le=100_000)
    max_history_messages: int = 20
    agent_timeout_seconds: int = 45
    agent_max_tool_calls: int = 8
    agent_max_concurrent_streams: int = Field(default=8, ge=1, le=100)
    rate_limit_window_seconds: int = Field(default=60, ge=1, le=3_600)
    rate_limit_ip_requests: int = Field(default=120, ge=1, le=10_000)
    rate_limit_visitor_requests: int = Field(default=60, ge=1, le=1_000)
    agent_system_instructions: str | None = None
    portfolio_snapshot_path: Path = Path("data/portfolio.json")
    github_token: SecretStr | None = None
    github_timeout_seconds: int = Field(default=10, ge=1, le=60)

    database_url: SecretStr | None = None
    database_ca_cert: str | None = None
    database_pool_size: int = 10
    database_max_overflow: int = 5

    qdrant_url: str | None = None
    qdrant_api_key: SecretStr | None = None
    qdrant_collection: str = "portfolio_knowledge"
    qdrant_timeout_seconds: int = 10
    knowledge_result_limit: int = Field(default=6, ge=1, le=20)
    knowledge_min_score: float = Field(default=0.0, ge=-1.0, le=1.0)

    foundry_project_endpoint: str | None = None
    foundry_model: str | None = None
    foundry_embedding_endpoint: str | None = None
    foundry_embedding_deployment: str | None = None
    embedding_vector_size: int = Field(default=1536, ge=1, le=8192)
    azure_tenant_id: str | None = None
    azure_client_id: str | None = None
    azure_client_secret: SecretStr | None = None

    graph_tenant_id: str | None = None
    graph_client_id: str | None = None
    graph_client_secret: SecretStr | None = None
    graph_owner_user_id: str | None = None
    graph_owner_email: str | None = None
    graph_time_zone: str = "Africa/Casablanca"
    graph_working_hours_start: str = "09:00"
    graph_working_hours_end: str = "18:00"
    graph_working_days: str = "0,1,2,3,4"
    graph_slot_minutes: int = Field(default=30, ge=15, le=120)
    graph_slot_alignment_minutes: int = Field(default=15, ge=5, le=60)
    graph_timeout_seconds: int = Field(default=15, ge=1, le=120)

    power_automate_webhook_url: SecretStr | None = None
    power_automate_auth_mode: Literal["sas", "entra"] = "sas"
    power_automate_audience: str = "https://service.flow.microsoft.com/"
    power_automate_timeout_seconds: int = Field(default=25, ge=1, le=100)
    power_automate_max_attempts: int = Field(default=2, ge=1, le=3)

    @field_validator("graph_time_zone")
    @classmethod
    def validate_graph_time_zone(cls, value: str) -> str:
        ZoneInfo(value)
        return value

    @field_validator("graph_working_days")
    @classmethod
    def validate_graph_working_days(cls, value: str) -> str:
        days = {part.strip() for part in value.split(",") if part.strip()}
        if not days or any(day not in {"0", "1", "2", "3", "4", "5", "6"} for day in days):
            raise ValueError("GRAPH_WORKING_DAYS must contain comma-separated values from 0 to 6.")
        return ",".join(sorted(days))

    @field_validator("graph_working_hours_start", "graph_working_hours_end")
    @classmethod
    def validate_graph_working_hours(cls, value: str) -> str:
        time.fromisoformat(value)
        return value

    @model_validator(mode="after")
    def validate_graph_working_interval(self) -> "Settings":
        if time.fromisoformat(self.graph_working_hours_start) >= time.fromisoformat(
            self.graph_working_hours_end
        ):
            raise ValueError("GRAPH_WORKING_HOURS_START must be before GRAPH_WORKING_HOURS_END.")
        return self

    @field_validator("power_automate_audience")
    @classmethod
    def validate_power_automate_audience(cls, value: str) -> str:
        if not value.startswith("https://") or value.endswith("/.default"):
            raise ValueError("POWER_AUTOMATE_AUDIENCE must be an HTTPS audience URL.")
        return value

    @model_validator(mode="after")
    def validate_production_configuration(self) -> "Settings":
        if self.environment != "production":
            return self
        if not self.database_url:
            raise ValueError("DATABASE_URL is required in production.")
        if not self.internal_token or len(self.internal_token.get_secret_value()) < 32:
            raise ValueError(
                "AGENT_INTERNAL_TOKEN must contain at least 32 characters in production."
            )
        if (
            self.foundry_project_endpoint
            or self.foundry_model
            or self.azure_client_id
            or self.azure_client_secret
        ) and (
            not self.agent_session_secret or len(self.agent_session_secret.get_secret_value()) < 32
        ):
            raise ValueError(
                "AGENT_SESSION_SECRET must contain at least 32 characters in production."
            )
        from sqlalchemy.engine import make_url

        database_password = make_url(self.database_url.get_secret_value()).password
        if database_password and len(database_password) < 16:
            raise ValueError(
                "The production database password must contain at least 16 characters."
            )
        if not self.app_url.startswith("https://"):
            raise ValueError("APP_URL must use HTTPS in production.")
        return self

    @property
    def agent_configured(self) -> bool:
        return bool(
            self.foundry_project_endpoint
            and self.foundry_model
            and self.azure_tenant_id
            and self.azure_client_id
            and self.azure_client_secret
            and self.agent_session_secret
        )

    @property
    def embeddings_configured(self) -> bool:
        return bool(
            self.foundry_embedding_endpoint
            and self.foundry_embedding_deployment
            and self.azure_tenant_id
            and self.azure_client_id
            and self.azure_client_secret
        )

    @property
    def graph_configured(self) -> bool:
        return bool(
            self.graph_tenant_id
            and self.graph_client_id
            and self.graph_client_secret
            and self.graph_owner_user_id
        )

    @property
    def power_automate_configured(self) -> bool:
        if not self.power_automate_webhook_url:
            return False
        if self.power_automate_auth_mode == "sas":
            return True
        return bool(self.azure_tenant_id and self.azure_client_id and self.azure_client_secret)


@lru_cache
def get_settings() -> Settings:
    return Settings()
