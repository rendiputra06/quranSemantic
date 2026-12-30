"""Lexical, semantic, and model combination search schemas."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

SearchMode = Literal["all_words", "any_word", "exact_phrase", "regex"]
SemanticModelType = Literal["word2vec", "fasttext", "glove", "ensemble"]
ComboType = Literal["w2v_ft", "w2v_glove", "ft_glove", "ensemble3"]


class LexicalSearchRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=120)
    mode: SearchMode = "all_words"
    surah_number: int | None = Field(default=None, ge=1, le=114)
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=50)

    @field_validator("query")
    @classmethod
    def strip_query(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Kata kunci pencarian tidak boleh kosong.")
        return cleaned


class LexicalSearchHit(BaseModel):
    id: int
    surah_number: int
    surah_name_arabic: str
    surah_name_latin: str
    surah_meaning_id: str
    verse_number: int
    arabic_text: str
    translation_id: str
    match_mode: SearchMode


class LexicalSearchResponse(BaseModel):
    query: str
    mode: SearchMode
    surah_filter: int | None
    page: int
    page_size: int
    total: int
    total_pages: int
    duration_ms: float
    matched_terms: list[str]
    regex_pattern: str | None = None
    items: list[LexicalSearchHit]


class SemanticModelInfo(BaseModel):
    id: SemanticModelType
    name: str
    description: str
    source: str = "corpus_svd"
    ready: bool
    dimension: int
    vocab_size: int
    verse_count: int
    file_size_bytes: int = 0
    built_at: str | None = None


class PublicSearchDefaults(BaseModel):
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


class IndividualScores(BaseModel):
    word2vec: float | None = None
    fasttext: float | None = None
    glove: float | None = None


class SemanticSearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query: str = Field(..., min_length=1, max_length=200)
    model: SemanticModelType = "word2vec"
    threshold: float | None = Field(default=0.35, ge=0.0, le=1.0)
    surah_number: int | None = Field(default=None, ge=1, le=114)
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=50)

    @field_validator("query")
    @classmethod
    def strip_semantic_query(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Kata kunci pencarian tidak boleh kosong.")
        return cleaned


class SemanticSearchHit(BaseModel):
    id: int
    surah_number: int
    surah_name_arabic: str
    surah_name_latin: str
    surah_meaning_id: str
    verse_number: int
    arabic_text: str
    translation_id: str
    similarity: float
    individual_scores: IndividualScores | None = None
    model_count: int = 1


class SemanticSearchResponse(BaseModel):
    query: str
    model: SemanticModelType
    effective_threshold: float
    adaptive_threshold: bool
    surah_filter: int | None
    page: int
    page_size: int
    total: int
    total_pages: int
    duration_ms: float
    tokens: list[str]
    oov_tokens: list[str]
    items: list[SemanticSearchHit]


class CombinationSearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query: str = Field(..., min_length=1, max_length=200)
    combo: ComboType = "w2v_ft"
    threshold: float | None = Field(default=0.35, ge=0.0, le=1.0)
    require_both: bool = True
    use_voting_filter: bool = True
    voting_bonus: float = Field(default=0.05, ge=0.0, le=0.3)
    weight_a: float = Field(default=1.0, ge=0.0, le=3.0)
    weight_b: float = Field(default=1.0, ge=0.0, le=3.0)
    w2v_weight: float = Field(default=1.0, ge=0.0, le=3.0)
    ft_weight: float = Field(default=1.0, ge=0.0, le=3.0)
    glove_weight: float = Field(default=1.0, ge=0.0, le=3.0)
    surah_number: int | None = Field(default=None, ge=1, le=114)
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=50)

    @field_validator("query")
    @classmethod
    def strip_combo_query(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Kata kunci pencarian tidak boleh kosong.")
        return cleaned


class ModelComboSummary(BaseModel):
    model_id: str
    model_name: str
    total_hits: int
    avg_score: float
    top_refs: list[str]


class CombinationSearchResponse(BaseModel):
    query: str
    combo: ComboType
    combo_label: str
    effective_threshold: float
    adaptive_threshold: bool
    surah_filter: int | None
    page: int
    page_size: int
    total: int
    total_pages: int
    overlap_count: int
    duration_ms: float
    tokens: list[str]
    model_summaries: list[ModelComboSummary]
    items: list[SemanticSearchHit]
