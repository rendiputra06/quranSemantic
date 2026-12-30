"""Pydantic v2 schemas for the hardened Public Semantic Playground API."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

BaseModelType = Literal["word2vec", "fasttext", "glove"]
PlaygroundModelType = Literal["word2vec", "fasttext", "glove", "ensemble"]
EnsembleAggregation = Literal["score_fusion", "rank_fusion", "concatenation"]


class PreprocessingTrace(BaseModel):
    raw: str
    lowercased: str
    tokens_all: list[str]
    filtered_tokens: list[str]
    stopwords_removed: list[str]


class VectorSummary(BaseModel):
    dimensions: int
    magnitude: float
    values_preview: list[float]
    values_full: list[float]


class PcaPoint(BaseModel):
    label: str
    x: float
    y: float
    type: Literal["query", "verse"]
    similarity: float | None = None
    surah_number: int | None = None
    verse_number: int | None = None


class PlaygroundSimulateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query: str = Field(..., min_length=1, max_length=200)
    model: PlaygroundModelType = "word2vec"
    aggregation_method: EnsembleAggregation = "score_fusion"
    token_weights: dict[str, float] = Field(default_factory=dict)
    model_weights: dict[str, float] = Field(default_factory=dict)
    voting_bonus: float = Field(default=0.05, ge=0.0, le=0.3)
    limit: int = Field(default=30, ge=1, le=50)

    @field_validator("query")
    @classmethod
    def strip_query(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Kueri simulasi tidak boleh kosong.")
        return cleaned

    @field_validator("token_weights")
    @classmethod
    def validate_token_weights(cls, value: dict[str, float]) -> dict[str, float]:
        if len(value) > 20:
            raise ValueError("Maksimal 20 bobot token.")
        cleaned: dict[str, float] = {}
        for k, v in value.items():
            if not (0.0 <= float(v) <= 5.0):
                raise ValueError("Bobot token harus antara 0.0 dan 5.0.")
            cleaned[k.strip().lower()[:60]] = float(v)
        return cleaned

    @field_validator("model_weights")
    @classmethod
    def validate_model_weights(cls, value: dict[str, float]) -> dict[str, float]:
        allowed = {"word2vec", "fasttext", "glove"}
        cleaned: dict[str, float] = {}
        for k, v in value.items():
            if k not in allowed:
                raise ValueError(f"Model bobot tidak valid: {k}")
            if not (0.0 <= float(v) <= 5.0):
                raise ValueError("Bobot model harus antara 0.0 dan 5.0.")
            cleaned[k] = float(v)
        return cleaned


class PlaygroundIndividualScores(BaseModel):
    word2vec: float | None = None
    fasttext: float | None = None
    glove: float | None = None


class PlaygroundResultItem(BaseModel):
    id: int
    ref: str
    surah_number: int
    surah_name_latin: str
    surah_name_arabic: str
    verse_number: int
    arabic_text: str
    translation_id: str
    similarity: float
    individual_scores: PlaygroundIndividualScores | None = None
    model_count: int = 1


class PlaygroundSimulateResponse(BaseModel):
    query: str
    model: PlaygroundModelType
    aggregation_method: EnsembleAggregation | None = None
    duration_ms: float
    preprocessing: PreprocessingTrace
    matched_tokens: list[str]
    oov_tokens: list[str]
    query_vector: VectorSummary
    sub_vectors: dict[str, VectorSummary | None] | None = None
    pca_points: list[PcaPoint]
    results: list[PlaygroundResultItem]


class NeighborItem(BaseModel):
    word: str
    similarity: float


class NeighborsResponse(BaseModel):
    word: str
    model: PlaygroundModelType
    neighbors: list[NeighborItem]


class IndexingSimulateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    surah_number: int = Field(default=1, ge=1, le=114)
    model: BaseModelType = "word2vec"
    offset: int = Field(default=0, ge=0)
    limit: int = Field(default=15, ge=1, le=30)


class IndexingArtifactPreview(BaseModel):
    artifact_file: str
    dtype: str
    bytes_per_verse: int
    source: str
    storage_format: str


class IndexingVerseItem(BaseModel):
    id: int
    ref: str
    verse_number: int
    arabic_text: str
    translation_id: str
    preprocessing: PreprocessingTrace
    matched_tokens: list[str]
    oov_tokens: list[str]
    vector: VectorSummary
    artifact: IndexingArtifactPreview


class IndexingSimulateResponse(BaseModel):
    surah_number: int
    surah_name_latin: str
    surah_name_arabic: str
    total_ayah: int
    offset: int
    limit: int
    model: BaseModelType
    dimension: int
    items: list[IndexingVerseItem]


class VectorExplorerItem(BaseModel):
    id: int
    ref: str
    surah_number: int
    surah_name_latin: str
    verse_number: int
    arabic_text: str
    translation_id: str
    vector_preview: list[float]
    dimension: int
    similarity: float | None = None


class VectorExplorerResponse(BaseModel):
    model: PlaygroundModelType
    dimension: int
    page: int
    page_size: int
    total_verses: int
    total_pages: int
    match_word: str | None = None
    word_vector: VectorSummary | None = None
    items: list[VectorExplorerItem]


class TokenVectorDetail(BaseModel):
    token: str
    is_oov: bool
    preview: list[float]


class TopDimContribution(BaseModel):
    dimension: int
    query_val: float
    verse_val: float
    product: float


class VectorDetailResponse(BaseModel):
    id: int
    ref: str
    surah_number: int
    surah_name_latin: str
    surah_name_arabic: str
    verse_number: int
    arabic_text: str
    translation_id: str
    model: PlaygroundModelType
    preprocessing: PreprocessingTrace
    token_details: list[TokenVectorDetail]
    verse_vector: VectorSummary
    match_word: str | None = None
    word_vector: VectorSummary | None = None
    cosine_similarity: float | None = None
    element_wise_product: list[float] | None = None
    top_contributions: list[TopDimContribution] = Field(default_factory=list)

