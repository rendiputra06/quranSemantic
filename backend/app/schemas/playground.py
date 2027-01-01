"""Pydantic v2 schemas for the hardened Public Semantic Playground API."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

BaseModelType = Literal["word2vec", "fasttext", "glove"]
PlaygroundModelType = Literal["word2vec", "fasttext", "glove", "multiview"]
MultiViewAggregation = Literal["score_fusion", "rank_fusion", "concatenation"]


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
    aggregation_method: MultiViewAggregation = "score_fusion"
    token_weights: dict[str, float] = Field(default_factory=dict)
    model_weights: dict[str, float] = Field(default_factory=dict)
    voting_bonus: float = Field(default=0.05, ge=0.0, le=0.3)
    limit: int = Field(default=30, ge=1, le=200)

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
    aggregation_method: MultiViewAggregation | None = None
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


class ModelInspectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    word: str = Field(..., min_length=1, max_length=60)
    model_left: PlaygroundModelType = "word2vec"
    model_right: PlaygroundModelType = "fasttext"
    top_k: int = Field(default=10, ge=5, le=25)
    top_verses: int = Field(default=5, ge=0, le=10)

    @field_validator("word")
    @classmethod
    def strip_word(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Kata tidak boleh kosong.")
        return cleaned


class ViewSegment(BaseModel):
    model_id: str
    label: str
    start_dim: int
    end_dim: int
    dimension: int
    found: bool


class VectorStats(BaseModel):
    dimension: int
    l2_norm: float
    min_val: float
    max_val: float
    mean_val: float
    std_val: float
    positive_count: int
    negative_count: int
    near_zero_count: int


class InspectorSimilarWord(BaseModel):
    word: str
    similarity: float
    source_models: list[str] = Field(default_factory=list)


class InspectorVerseHit(BaseModel):
    id: int
    ref: str
    surah_number: int
    surah_name_latin: str
    verse_number: int
    translation_id: str
    similarity: float


class ModelInspectSide(BaseModel):
    model_id: PlaygroundModelType
    model_name: str
    source: str
    vocab_size: int
    ready: bool
    found: bool
    match_type: Literal["exact", "subword", "phrase", "multiview", "oov"]
    oov_reason: str | None = None
    matched_tokens: list[str] = Field(default_factory=list)
    oov_tokens: list[str] = Field(default_factory=list)
    active_views: list[str] = Field(default_factory=list)
    oov_views: list[str] = Field(default_factory=list)
    view_segments: list[ViewSegment] = Field(default_factory=list)
    vector: VectorSummary | None = None
    stats: VectorStats | None = None
    similar_words: list[InspectorSimilarWord] = Field(default_factory=list)
    top_verses: list[InspectorVerseHit] = Field(default_factory=list)


class SharedNeighborItem(BaseModel):
    word: str
    similarity_left: float
    similarity_right: float
    rank_left: int
    rank_right: int
    score_diff: float


class ModelComparisonSummary(BaseModel):
    shared_similar_words: list[SharedNeighborItem]
    left_only_words: list[str]
    right_only_words: list[str]
    neighbor_jaccard: float
    neighbor_overlap_count: int
    neighbor_union_count: int
    shared_verse_refs: list[str]
    verse_jaccard: float
    same_dimension: bool
    dimension_left: int
    dimension_right: int


class ModelInspectResponse(BaseModel):
    word: str
    normalized_tokens: list[str]
    duration_ms: float
    left: ModelInspectSide
    right: ModelInspectSide
    comparison: ModelComparisonSummary


class WorkedExampleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query: str = Field(..., min_length=1, max_length=200)
    surah_number: int = Field(default=2, ge=1, le=114)
    verse_number: int = Field(default=238, ge=1, le=286)
    aggregation_method: MultiViewAggregation = "score_fusion"
    model_weights: dict[str, float] = Field(default_factory=dict)
    voting_bonus: float = Field(default=0.05, ge=0.0, le=0.3)
    threshold: float = Field(default=0.50, ge=0.0, le=1.0)

    @field_validator("query")
    @classmethod
    def strip_query(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Kueri tidak boleh kosong.")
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


class WorkedTokenVector(BaseModel):
    token: str
    is_oov: bool
    values_preview: list[float]


class WorkedDimRow(BaseModel):
    dimension: int
    query_val: float
    verse_val: float
    product: float


class WorkedModelTrace(BaseModel):
    model_id: BaseModelType
    label: str
    source: str
    dimension: int
    ready: bool
    query_tokens: list[WorkedTokenVector]
    verse_tokens: list[WorkedTokenVector]
    verse_valid_token_count: int
    verse_oov_token_count: int
    verse_mean_preview: list[float]
    verse_raw_magnitude: float
    query_vector: VectorSummary | None = None
    verse_vector: VectorSummary | None = None
    dot_product: float | None = None
    query_norm: float | None = None
    verse_norm: float | None = None
    raw_cosine: float | None = None
    cosine_similarity: float | None = None
    rank_in_corpus: int | None = None
    passes_threshold: bool = False
    sample_dims: list[WorkedDimRow] = Field(default_factory=list)
    top_contributions: list[TopDimContribution] = Field(default_factory=list)


class WorkedAggregationTrace(BaseModel):
    method: MultiViewAggregation
    weights: dict[str, float]
    voting_bonus: float
    strong_model_count: int
    voting_applied: bool
    formula_label: str
    formula_substituted: str
    final_score: float
    threshold: float
    is_relevant: bool


class WorkedExampleResponse(BaseModel):
    query: str
    query_preprocessing: PreprocessingTrace
    verse_id: int
    ref: str
    surah_number: int
    surah_name_latin: str
    surah_name_arabic: str
    verse_number: int
    arabic_text: str
    translation_id: str
    verse_preprocessing: PreprocessingTrace
    models: list[WorkedModelTrace]
    aggregation: WorkedAggregationTrace

