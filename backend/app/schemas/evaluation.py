"""Pydantic schemas for Evaluation V1 queries, ground truth, XLSX import, and runs."""
from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

EvalMethodType = Literal[
    "lexical",
    "word2vec",
    "fasttext",
    "glove",
    "ensemble",
    "ontology_word2vec",
    "ontology_fasttext",
    "ontology_glove",
    "ontology_ensemble",
]

ALL_EVAL_METHODS: tuple[EvalMethodType, ...] = (
    "lexical",
    "word2vec",
    "fasttext",
    "glove",
    "ensemble",
    "ontology_word2vec",
    "ontology_fasttext",
    "ontology_glove",
    "ontology_ensemble",
)


class EvaluationQueryCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(..., min_length=1, max_length=255)


class EvaluationQueryUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(..., min_length=1, max_length=255)


class EvaluationQueryOut(BaseModel):
    id: int
    text: str
    created_at: datetime
    relevant_count: int
    last_evaluated_at: datetime | None = None


class RelevantVerseCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    verse_ref: str = Field(..., min_length=3, max_length=24)


class RelevantVerseItem(BaseModel):
    id: int
    verse_ref: str
    surah_number: int | None = None
    surah_name_latin: str | None = None
    verse_number: int | None = None
    arabic_text: str | None = None
    translation_id: str | None = None


class RelevantVersesPageOut(BaseModel):
    query_id: int
    total: int
    offset: int
    limit: int
    refs: list[str]
    items: list[RelevantVerseItem]


class RelevantVersesImportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    refs: list[str] = Field(..., min_length=1, max_length=2000)


class RelevantVersesImportResponse(BaseModel):
    existing_before: int
    inserted: int
    duplicates: int
    invalid_format: int
    not_found_in_quran: int
    total_after: int


class XlsxSheetPreview(BaseModel):
    name: str
    verses: list[str]
    duplicates: int
    total_cells: int
    valid_format: int


class XlsxParseResponse(BaseModel):
    filename: str
    sheets: list[XlsxSheetPreview]


class VerseBatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    refs: list[str] = Field(..., max_length=50)


class VerseBatchItem(BaseModel):
    verse_ref: str
    surah_number: int
    surah_name_arabic: str
    surah_name_latin: str
    verse_number: int
    arabic_text: str
    translation_id: str


class EvaluationRunRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    selected_methods: list[EvalMethodType] = Field(
        default_factory=lambda: list(ALL_EVAL_METHODS)
    )
    result_limit: int = Field(default=0, ge=0, le=500)
    threshold_per_model: dict[str, float] | None = None
    save_results: bool = True

    @field_validator("threshold_per_model")
    @classmethod
    def validate_thresholds(
        cls, value: dict[str, float] | None
    ) -> dict[str, float] | None:
        if value is None:
            return None
        allowed = {"word2vec", "fasttext", "glove", "ensemble"}
        cleaned: dict[str, float] = {}
        for key, raw in value.items():
            if key not in allowed:
                raise ValueError(f"Model threshold tidak dikenal: {key}")
            val = float(raw)
            if not (0.05 <= val <= 0.95):
                raise ValueError(
                    f"Threshold {key} harus berada di antara 0.05 dan 0.95."
                )
            cleaned[key] = round(val, 4)
        return cleaned


class EvaluationMethodResult(BaseModel):
    method: str
    label: str
    error: str | None = None
    threshold_used: float | None = None
    result_limit: int | None = None
    true_positive: int = 0
    false_positive: int = 0
    false_negative: int = 0
    precision: float = 0.0
    recall: float = 0.0
    f1: float = 0.0
    exec_time_ms: float = 0.0
    total_relevant: int = 0
    total_found: int = 0
    tp_verses: list[str] = Field(default_factory=list)
    fp_verses: list[str] = Field(default_factory=list)
    fn_verses: list[str] = Field(default_factory=list)
    found_verses: list[str] = Field(default_factory=list)
    expanded_queries: list[str] | None = None


class EvaluationRunSummary(BaseModel):
    best_method: str | None = None
    best_label: str | None = None
    best_f1: float | None = None
    avg_precision: float | None = None
    avg_recall: float | None = None
    avg_f1: float | None = None
    methods_succeeded: int = 0
    methods_failed: int = 0


class EvaluationRunResponse(BaseModel):
    query_id: int
    query_text: str
    total_relevant: int
    saved: bool
    summary: EvaluationRunSummary
    results: list[EvaluationMethodResult]


class SavedEvaluationResultOut(BaseModel):
    id: int
    method: str
    label: str
    threshold_used: float | None
    result_limit: int | None
    true_positive: int
    false_positive: int
    false_negative: int
    precision: float
    recall: float
    f1: float
    exec_time_ms: float
    total_relevant: int
    total_found: int
    evaluated_at: datetime


class EvaluationLogOut(BaseModel):
    id: int
    method: str
    old_f1: float | None
    new_f1: float
    changed_at: datetime


# --- V3 / V4 / V5 Advanced Evaluation & Custom Rules ---

EnsembleMethodMode = Literal["weighted", "voting", "meta", "all"]
AdvancedEvalMethodType = Literal[
    "lexical", "word2vec", "fasttext", "glove", "ensemble"
]
SweepModelType = Literal["word2vec", "fasttext", "glove", "ensemble"]


class EnsembleConfigIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    method: EnsembleMethodMode = "weighted"
    w2v_weight: float = Field(default=1.0, ge=0.0, le=2.0)
    ft_weight: float = Field(default=1.0, ge=0.0, le=2.0)
    glove_weight: float = Field(default=1.0, ge=0.0, le=2.0)
    w2v_threshold: float = Field(default=0.35, ge=0.05, le=0.95)
    ft_threshold: float = Field(default=0.35, ge=0.05, le=0.95)
    glove_threshold: float = Field(default=0.55, ge=0.05, le=0.95)
    voting_bonus: float = Field(default=0.05, ge=0.0, le=0.5)
    use_voting_filter: bool = False


class EvaluationAdvancedRunRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    selected_methods: list[AdvancedEvalMethodType] = Field(
        default_factory=lambda: ["lexical", "word2vec", "fasttext", "glove", "ensemble"]
    )
    result_limit: int = Field(default=0, ge=0, le=500)
    threshold_per_model: dict[str, float] | None = None
    ensemble_config: EnsembleConfigIn = Field(default_factory=EnsembleConfigIn)
    save_results: bool = True
    apply_custom_override: bool = False

    @field_validator("threshold_per_model")
    @classmethod
    def validate_thresholds(
        cls, value: dict[str, float] | None
    ) -> dict[str, float] | None:
        if value is None:
            return None
        allowed = {"word2vec", "fasttext", "glove", "ensemble"}
        cleaned: dict[str, float] = {}
        for key, raw in value.items():
            if key not in allowed:
                raise ValueError(f"Model threshold tidak dikenal: {key}")
            val = float(raw)
            if not (0.05 <= val <= 0.95):
                raise ValueError(
                    f"Threshold {key} harus berada di antara 0.05 dan 0.95."
                )
            cleaned[key] = round(val, 4)
        return cleaned


class EvaluationAdvancedMethodResult(EvaluationMethodResult):
    accuracy: float = 0.0
    is_custom_override: bool = False
    ensemble_strategy: str | None = None


class EnsembleAnalysisOut(BaseModel):
    best_precision_label: str
    best_precision: float
    best_recall_label: str
    best_recall: float
    best_f1_label: str
    best_f1: float
    fastest_label: str
    fastest_ms: float


class EvaluationAdvancedRunResponse(BaseModel):
    query_id: int
    query_text: str
    total_relevant: int
    saved: bool
    is_overridden: bool = False
    summary: EvaluationRunSummary
    ensemble_analysis: EnsembleAnalysisOut | None = None
    results: list[EvaluationAdvancedMethodResult]


class ThresholdSweepRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    model: SweepModelType = "ensemble"
    thresholds: list[float] = Field(
        default_factory=lambda: [0.25, 0.35, 0.45, 0.55, 0.65, 0.75],
        min_length=2,
        max_length=12,
    )
    result_limit: int = Field(default=0, ge=0, le=500)

    @field_validator("thresholds")
    @classmethod
    def validate_sweep_values(cls, values: list[float]) -> list[float]:
        cleaned: list[float] = []
        for raw in values:
            val = float(raw)
            if not (0.05 <= val <= 0.95):
                raise ValueError("Setiap threshold harus berada di antara 0.05 dan 0.95.")
            cleaned.append(round(val, 4))
        return sorted(set(cleaned))


class ThresholdSweepPoint(BaseModel):
    threshold: float
    true_positive: int
    false_positive: int
    false_negative: int
    precision: float
    recall: float
    f1: float
    accuracy: float
    total_found: int


class ThresholdSweepResponse(BaseModel):
    query_id: int
    query_text: str
    model: SweepModelType
    total_relevant: int
    exec_time_ms: float
    error: str | None = None
    points: list[ThresholdSweepPoint]


class CustomRuleCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    topic: str = Field(..., min_length=1, max_length=255)
    w2v_threshold: float = Field(..., ge=0.0, le=1.0)
    ft_threshold: float = Field(..., ge=0.0, le=1.0)
    glove_threshold: float = Field(..., ge=0.0, le=1.0)
    precision: float = Field(..., ge=0.0, le=1.0)
    recall: float = Field(..., ge=0.0, le=1.0)
    f1_score: float = Field(..., ge=0.0, le=1.0)
    tp: int = Field(..., ge=0)
    fp: int = Field(..., ge=0)
    fn: int = Field(..., ge=0)
    notes: str | None = Field(default=None, max_length=255)


class CustomRuleUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    topic: str | None = Field(default=None, min_length=1, max_length=255)
    w2v_threshold: float | None = Field(default=None, ge=0.0, le=1.0)
    ft_threshold: float | None = Field(default=None, ge=0.0, le=1.0)
    glove_threshold: float | None = Field(default=None, ge=0.0, le=1.0)
    precision: float | None = Field(default=None, ge=0.0, le=1.0)
    recall: float | None = Field(default=None, ge=0.0, le=1.0)
    f1_score: float | None = Field(default=None, ge=0.0, le=1.0)
    tp: int | None = Field(default=None, ge=0)
    fp: int | None = Field(default=None, ge=0)
    fn: int | None = Field(default=None, ge=0)
    notes: str | None = Field(default=None, max_length=255)


class CustomRuleOut(BaseModel):
    id: int
    topic: str
    w2v_threshold: float
    ft_threshold: float
    glove_threshold: float
    precision: float
    recall: float
    f1_score: float
    tp: int
    fp: int
    fn: int
    notes: str | None
    updated_at: datetime


class CustomRuleBulkImportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    rules: list[CustomRuleCreate] = Field(..., min_length=1, max_length=500)


class CustomRuleBulkImportResponse(BaseModel):
    inserted: int
    updated: int
    total: int

