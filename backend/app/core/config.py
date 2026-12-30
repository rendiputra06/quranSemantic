"""Application configuration loaded from environment variables."""
from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Repo root: backend/app/core/config.py -> parents[3]
REPO_ROOT = Path(__file__).resolve().parents[3]
BACKEND_DIR = Path(__file__).resolve().parents[2]


def _resolve_data_dir() -> Path:
    env_dir = os.environ.get("DATA_DIR")
    if env_dir:
        return Path(env_dir).resolve()
    backend_data = BACKEND_DIR / "data"
    if backend_data.exists():
        return backend_data
    return REPO_ROOT / "data"


DATA_DIR = _resolve_data_dir()
DEFAULT_DB_PATH = DATA_DIR / "semantic.db"
DEV_DEFAULT_SECRET = "dev-only-insecure-change-in-production-32bytes-minimum"


class Settings(BaseSettings):
    """Typed application settings validated at startup."""

    model_config = SettingsConfigDict(
        env_file=(str(REPO_ROOT / ".env"), str(BACKEND_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "QuranSemantic"
    environment: Literal["development", "production", "test"] = "development"
    api_v1_prefix: str = "/api/v1"

    secret_key: str = DEV_DEFAULT_SECRET
    access_token_expire_minutes: int = 60
    access_cookie_name: str = "access_token"
    csrf_cookie_name: str = "csrf_token"
    csrf_header_name: str = "X-CSRF-Token"

    database_url: str = f"sqlite:///{DEFAULT_DB_PATH}"

    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    cookie_secure: bool | None = None

    rate_limit_enabled: bool = True
    login_rate_limit: str = "10/60"
    search_rate_limit: str = "60/60"

    @field_validator("secret_key")
    @classmethod
    def validate_secret_length(cls, value: str) -> str:
        if len(value) < 32:
            raise ValueError("SECRET_KEY minimal harus 32 karakter.")
        return value

    @model_validator(mode="after")
    def validate_production_defaults(self) -> "Settings":
        if self.environment == "production" and self.secret_key == DEV_DEFAULT_SECRET:
            raise ValueError(
                "SECRET_KEY wajib diisi dengan nilai acak yang aman di mode production."
            )
        if self.cookie_secure is None:
            self.cookie_secure = self.environment == "production"
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def resolved_database_url(self) -> str:
        if self.database_url.startswith("sqlite:///./"):
            relative = self.database_url.removeprefix("sqlite:///./")
            return f"sqlite:///{(REPO_ROOT / relative).resolve()}"
        return self.database_url

    @staticmethod
    def parse_rate_limit(spec: str) -> tuple[int, int]:
        parts = spec.split("/")
        if len(parts) != 2:
            raise ValueError(f"Format rate limit tidak valid: {spec}")
        return int(parts[0]), int(parts[1])


@lru_cache
def get_settings() -> Settings:
    return Settings()

