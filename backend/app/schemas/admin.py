"""Admin dashboard, user management, and audit log schemas."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.search import ComboType, SemanticModelInfo, SemanticModelType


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
    semantic_models: list[SemanticModelInfo] = Field(default_factory=list)
    recent_searches: list[RecentSearchItem]
    recent_audit_logs: list[AuditLogItem]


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
    threshold_multiview: float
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
    updated_at: datetime
    updated_by_id: int | None = None


class SearchSettingsUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    default_semantic_model: SemanticModelType
    threshold_word2vec: float = Field(..., ge=0.0, le=1.0)
    threshold_fasttext: float = Field(..., ge=0.0, le=1.0)
    threshold_glove: float = Field(..., ge=0.0, le=1.0)
    threshold_multiview: float = Field(..., ge=0.0, le=1.0)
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

    @model_validator(mode="after")
    def validate_page_size_bounds(self) -> "SearchSettingsUpdateRequest":
        if self.default_page_size > self.max_page_size:
            raise ValueError("default_page_size tidak boleh melebihi max_page_size.")
        return self


ModelBuildTarget = Literal["all", "word2vec", "fasttext", "glove"]
ModelBuildSource = Literal["auto", "pretrained", "controlled", "corpus"]


class ModelBuildRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target: ModelBuildTarget = "all"
    source: ModelBuildSource = "auto"


class ModelBuildJobStatus(BaseModel):
    status: Literal["idle", "running", "succeeded", "failed"]
    target: str | None = None
    source: str | None = None
    step: str = ""
    progress_percent: int = 0
    started_at: str | None = None
    finished_at: str | None = None
    built_models: list[str] = Field(default_factory=list)
    error: str | None = None
    requested_by: str | None = None


class PretrainedSourceInfo(BaseModel):
    model_id: str
    subdir: str
    text_vector_file: str | None = None
    text_vector_size_bytes: int = 0
    text_vector_mtime: str | None = None
    legacy_model_file: str | None = None
    legacy_model_size_bytes: int = 0
    pretrained_ready: bool
    controlled_file: str | None = None
    controlled_size_bytes: int = 0
    controlled_mtime: str | None = None
    controlled_ready: bool = False
    auto_will_use: Literal["pretrained", "corpus_svd"]
    active_source: str
    active_source_file: str | None = None


class TrainingCorpusFileInfo(BaseModel):
    filename: str
    size_bytes: int


class ControlledManifestOut(BaseModel):
    trained_at: str | None = None
    dimension: int
    window: int
    min_count: int
    epochs: int
    glove_epochs: int = 0
    seed: int
    stopwords_count: int = 0
    keep_orang: bool = True
    total_sentences: int
    total_tokens: int
    vocab_size: int
    corpus_sources: list[dict[str, Any]] = Field(default_factory=list)
    models: dict[str, Any] = Field(default_factory=dict)


class ModelsOverviewResponse(BaseModel):
    semantic_models: list[SemanticModelInfo]
    build_job: ModelBuildJobStatus
    pretrained_sources: list[PretrainedSourceInfo] = Field(default_factory=list)
    controlled_manifest: ControlledManifestOut | None = None
    training_corpus_files: list[TrainingCorpusFileInfo] = Field(default_factory=list)
    stopwords_updated_at: datetime | None = None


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
    matched_tokens: list[str] = Field(default_factory=list)
    oov_tokens: list[str] = Field(default_factory=list)
    top_hits: list[TestBenchTopHit] = Field(default_factory=list)
    error: str | None = None


class TestBenchResponse(BaseModel):
    query: str
    engines: list[TestBenchEngineResult]


# --- Admin Research: Evaluation Dataset & Benchmark Report ---


class AdminEvalMethodScore(BaseModel):
    method: str
    label: str
    precision: float
    recall: float
    f1: float
    true_positive: int
    false_positive: int
    false_negative: int
    threshold_used: float | None = None
    exec_time_ms: float = 0.0
    evaluated_at: datetime | None = None


class AdminEvalDatasetItem(BaseModel):
    id: int
    text: str
    relevant_count: int
    relevant_refs: list[str] = Field(default_factory=list)
    last_evaluated_at: datetime | None = None
    latest_scores: dict[str, AdminEvalMethodScore] = Field(default_factory=dict)
    best_method: str | None = None
    best_f1: float | None = None


class AdminEvalDatasetOverview(BaseModel):
    total_queries: int
    total_relevant_verses: int
    total_custom_rules: int
    queries: list[AdminEvalDatasetItem] = Field(default_factory=list)


class BenchmarkMethodAggregate(BaseModel):
    method: str
    label: str
    queries_evaluated: int
    avg_precision: float
    avg_recall: float
    avg_f1: float
    avg_exec_time_ms: float
    total_tp: int
    total_fp: int
    total_fn: int
    best_query_count: int


class BenchmarkReportResponse(BaseModel):
    generated_at: datetime
    settings_snapshot: SearchSettingsOut
    models_snapshot: list[SemanticModelInfo] = Field(default_factory=list)
    query_count: int
    evaluated_query_count: int
    method_aggregates: list[BenchmarkMethodAggregate] = Field(default_factory=list)
    per_query: list[AdminEvalDatasetItem] = Field(default_factory=list)


class BenchmarkRunAllRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    save_results: bool = True
    result_limit: int = Field(default=0, ge=0, le=500)


# --- Admin Research: Search Analytics & OOV Coverage ---


class TopQueryStat(BaseModel):
    query: str
    count: int
    avg_results: float
    avg_duration_ms: float
    zero_hit_count: int
    last_searched_at: datetime | None = None


class ModeBreakdownStat(BaseModel):
    mode: str
    count: int
    avg_results: float
    avg_duration_ms: float
    zero_hit_count: int


class OovTokenCount(BaseModel):
    token: str
    count: int


class ModelCoverageStat(BaseModel):
    model_id: str
    model_name: str
    source: str
    ready: bool
    dimension: int
    vocab_size: int
    corpus_token_coverage: float
    corpus_unique_coverage: float
    covered_unique_tokens: int
    total_unique_tokens: int
    top_corpus_oov: list[OovTokenCount] = Field(default_factory=list)
    top_query_oov: list[OovTokenCount] = Field(default_factory=list)


class AdminAnalyticsResponse(BaseModel):
    total_searches: int
    unique_queries: int
    zero_hit_searches: int
    avg_duration_ms: float
    top_queries: list[TopQueryStat] = Field(default_factory=list)
    zero_hit_queries: list[TopQueryStat] = Field(default_factory=list)
    mode_breakdown: list[ModeBreakdownStat] = Field(default_factory=list)
    corpus_total_tokens: int
    corpus_unique_tokens: int
    model_coverage: list[ModelCoverageStat] = Field(default_factory=list)


# --- Admin Research: Stopwords Management & Tokenization Preview ---


class StopwordsConfigOut(BaseModel):
    words: list[str]
    total_count: int
    default_count: int
    added_from_default: list[str] = Field(default_factory=list)
    removed_from_default: list[str] = Field(default_factory=list)
    keep_orang: bool
    updated_at: datetime
    updated_by_id: int | None = None


class StopwordsUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    words: list[str] = Field(..., max_length=2000)
    keep_orang: bool = True

    @field_validator("words")
    @classmethod
    def validate_words(cls, value: list[str]) -> list[str]:
        import re

        pattern = re.compile(r"^[a-z]{2,40}$")
        cleaned: set[str] = set()
        for raw in value:
            tok = str(raw).strip().lower()
            if not tok:
                continue
            if not pattern.fullmatch(tok):
                raise ValueError(
                    f"Stopword '{raw}' tidak valid. Gunakan huruf kecil a-z (2-40 karakter)."
                )
            cleaned.add(tok)
        return sorted(cleaned)


class TokenizePreviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str = Field(..., min_length=1, max_length=1000)
    use_custom_words: list[str] | None = Field(default=None, max_length=2000)
    keep_orang: bool | None = None


class TokenModelStatus(BaseModel):
    token: str
    word2vec: bool
    fasttext: bool
    glove: bool


class TokenizePreviewResponse(BaseModel):
    raw_tokens: list[str] = Field(default_factory=list)
    removed_stopwords: list[str] = Field(default_factory=list)
    final_tokens: list[str] = Field(default_factory=list)
    token_coverage: list[TokenModelStatus] = Field(default_factory=list)


