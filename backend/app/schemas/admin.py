"""Admin dashboard, user management, and audit log schemas."""
from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.search import ComboType, SemanticModelInfo, SemanticModelType


class FtsStatus(BaseModel):
    total_verses: int
    indexed_verses: int
    total_surahs: int
    healthy: bool


class RecentSearchItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    query: str
    mode: str
    surah_filter: int | None
    result_count: int
    duration_ms: float
    created_at: datetime


class AuditLogItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    actor_id: int | None
    actor_username: str
    action: str
    target_type: str | None
    target_id: str | None
    details_json: str | None
    ip_address: str
    created_at: datetime


class DashboardStats(BaseModel):
    surah_count: int
    verse_count: int
    user_count: int
    active_user_count: int
    total_searches: int
    fts_status: FtsStatus
    semantic_models: list[SemanticModelInfo] = Field(default_factory=list)
    recent_searches: list[RecentSearchItem]
    recent_audit_logs: list[AuditLogItem]


class RebuildIndexResponse(BaseModel):
    indexed_verses: int
    total_verses: int
    duration_ms: float


class CreateUserRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=64, pattern=r"^[a-zA-Z0-9_.-]+$")
    email: str = Field(..., min_length=5, max_length=255)
    full_name: str = Field(default="", max_length=120)
    role: Literal["admin", "user"] = "user"
    password: str = Field(..., min_length=10, max_length=128)

    @field_validator("email")
    @classmethod
    def validate_email_simple(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if "@" not in cleaned or "." not in cleaned.split("@")[-1]:
            raise ValueError("Format email tidak valid.")
        return cleaned


class UpdateUserRequest(BaseModel):
    full_name: str | None = Field(default=None, max_length=120)
    role: Literal["admin", "user"] | None = None
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=10, max_length=128)


class AuditLogPage(BaseModel):
    items: list[AuditLogItem]
    page: int
    page_size: int
    total: int
    total_pages: int


class SearchSettingsOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    default_semantic_model: SemanticModelType
    threshold_word2vec: float
    threshold_fasttext: float
    threshold_glove: float
    threshold_ensemble: float
    use_adaptive_threshold: bool
    combo_default: ComboType
    combo_weight_w2v: float
    combo_weight_ft: float
    combo_weight_glove: float
    combo_voting_bonus: float
    combo_require_both: bool
    combo_use_voting_filter: bool
    default_page_size: int
    max_page_size: int
    max_regex_length: int
    max_regex_scan_seconds: float
    updated_at: datetime
    updated_by_id: int | None = None


class SearchSettingsUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    default_semantic_model: SemanticModelType
    threshold_word2vec: float = Field(..., ge=0.0, le=1.0)
    threshold_fasttext: float = Field(..., ge=0.0, le=1.0)
    threshold_glove: float = Field(..., ge=0.0, le=1.0)
    threshold_ensemble: float = Field(..., ge=0.0, le=1.0)
    use_adaptive_threshold: bool
    combo_default: ComboType
    combo_weight_w2v: float = Field(..., ge=0.0, le=3.0)
    combo_weight_ft: float = Field(..., ge=0.0, le=3.0)
    combo_weight_glove: float = Field(..., ge=0.0, le=3.0)
    combo_voting_bonus: float = Field(..., ge=0.0, le=0.3)
    combo_require_both: bool
    combo_use_voting_filter: bool
    default_page_size: int = Field(..., ge=5, le=50)
    max_page_size: int = Field(..., ge=10, le=50)
    max_regex_length: int = Field(..., ge=20, le=120)
    max_regex_scan_seconds: float = Field(..., ge=0.2, le=3.0)

    @model_validator(mode="after")
    def validate_page_size_bounds(self) -> "SearchSettingsUpdateRequest":
        if self.default_page_size > self.max_page_size:
            raise ValueError("default_page_size tidak boleh melebihi max_page_size.")
        return self


ModelBuildTarget = Literal["all", "word2vec", "fasttext", "glove"]


class ModelBuildRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target: ModelBuildTarget = "all"


class ModelBuildJobStatus(BaseModel):
    status: Literal["idle", "running", "succeeded", "failed"]
    target: str | None = None
    step: str = ""
    progress_percent: int = 0
    started_at: str | None = None
    finished_at: str | None = None
    built_models: list[str] = Field(default_factory=list)
    error: str | None = None
    requested_by: str | None = None


class ModelsOverviewResponse(BaseModel):
    fts_status: FtsStatus
    semantic_models: list[SemanticModelInfo]
    build_job: ModelBuildJobStatus


class TestBenchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query: str = Field(..., min_length=1, max_length=120)

    @field_validator("query")
    @classmethod
    def strip_query(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Kata kunci uji tidak boleh kosong.")
        return cleaned


class TestBenchTopHit(BaseModel):
    ref: str
    surah_number: int
    verse_number: int
    surah_name_latin: str
    score: float | None = None


class TestBenchEngineResult(BaseModel):
    engine_id: str
    engine_name: str
    ready: bool
    total_hits: int
    duration_ms: float
    threshold_used: float | None = None
    top_hits: list[TestBenchTopHit] = Field(default_factory=list)
    error: str | None = None


class TestBenchResponse(BaseModel):
    query: str
    engines: list[TestBenchEngineResult]

