"""Thread-safe zero-pickle semantic embedding registry backed by NumPy `.npz` artifacts."""
from __future__ import annotations

import json
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

from app.core.config import DATA_DIR
from app.services.text_preprocessing import tokenize_id, word_and_subword_features

VECTORS_DIR: Path = DATA_DIR / "vectors"

BASE_MODEL_IDS: tuple[str, ...] = ("word2vec", "fasttext", "glove")
MODEL_DEFAULTS: dict[str, dict[str, str]] = {
    "word2vec": {
        "name": "Word2Vec (PPMI-SVD)",
        "description": "Vektor semantik berbasis konteks lokal (window=5) dengan shifted PPMI dan Truncated SVD.",
    },
    "fasttext": {
        "name": "FastText (Subword 3-5gram)",
        "description": "Representasi sub-kata karakter 3-5 gram dengan TF-IDF + SVD, mampu menangani variasi imbuhan & kata OOV.",
    },
    "glove": {
        "name": "GloVe (Co-occurrence SVD)",
        "description": "Global Vectors berbasis matriks co-occurrence berbobot logaritmik (window=10, distance decay).",
    },
}


@dataclass(frozen=True)
class LoadedSemanticModel:
    model_id: str
    name: str
    description: str
    source: str
    dimension: int
    vocab: list[str]
    vocab_to_idx: dict[str, int]
    ngram_min: int
    ngram_max: int
    verse_count: int
    built_at: str | None
    feature_vectors: np.ndarray  # float32 (V, D)
    feature_weights: np.ndarray  # float32 (V,)
    verse_ids: np.ndarray        # int32 (N,)
    verse_vectors: np.ndarray    # float32 (N, D), L2-normalized rows
    verse_id_to_row: dict[int, int]
    source_file: str | None = None


def _l2_normalize_vec(vec: np.ndarray) -> np.ndarray | None:
    norm = float(np.linalg.norm(vec))
    if norm <= 1e-12:
        return None
    return (vec / norm).astype(np.float32)


class SemanticModelRegistry:
    """Singleton read-only registry loading strictly allowlisted `.npz` arrays (`allow_pickle=False`)."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._models: dict[str, LoadedSemanticModel] = {}
        self._initialized = False

    def _load_one(self, model_id: str) -> LoadedSemanticModel | None:
        if model_id not in BASE_MODEL_IDS:
            return None
        npz_path = VECTORS_DIR / f"{model_id}.npz"
        meta_path = VECTORS_DIR / f"{model_id}.meta.json"
        if not npz_path.is_file() or not meta_path.is_file():
            return None

        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        with np.load(npz_path, allow_pickle=False) as archive:
            feature_vectors = np.asarray(archive["feature_vectors"], dtype=np.float32)
            feature_weights = np.asarray(archive["feature_weights"], dtype=np.float32)
            verse_ids = np.asarray(archive["verse_ids"], dtype=np.int32)
            verse_vectors = np.asarray(archive["verse_vectors"], dtype=np.float32)

        vocab = [str(item) for item in meta.get("vocab", [])]
        vocab_to_idx = {tok: i for i, tok in enumerate(vocab)}

        return LoadedSemanticModel(
            model_id=model_id,
            name=str(meta.get("name") or MODEL_DEFAULTS[model_id]["name"]),
            description=str(meta.get("description") or MODEL_DEFAULTS[model_id]["description"]),
            source=str(meta.get("source") or "corpus_svd"),
            source_file=(str(meta["source_file"]) if meta.get("source_file") else None),
            dimension=int(meta.get("dimension") or feature_vectors.shape[1]),
            vocab=vocab,
            vocab_to_idx=vocab_to_idx,
            ngram_min=int(meta.get("ngram_min", 0)),
            ngram_max=int(meta.get("ngram_max", 0)),
            verse_count=int(verse_ids.shape[0]),
            built_at=meta.get("built_at"),
            feature_vectors=feature_vectors,
            feature_weights=feature_weights,
            verse_ids=verse_ids,
            verse_vectors=verse_vectors,
            verse_id_to_row={int(vid): idx for idx, vid in enumerate(verse_ids.tolist())},
        )

    def ensure_loaded(self) -> None:
        if self._initialized:
            return
        with self._lock:
            if self._initialized:
                return
            self._load_all_unlocked()

    def _load_all_unlocked(self) -> None:
        loaded: dict[str, LoadedSemanticModel] = {}
        for model_id in BASE_MODEL_IDS:
            model = self._load_one(model_id)
            if model is not None:
                loaded[model_id] = model
        self._models = loaded
        self._initialized = True

    def reload(self) -> list[dict[str, Any]]:
        with self._lock:
            self._initialized = False
            self._load_all_unlocked()
            return self.get_models_status()

    def get_model(self, model_id: str) -> LoadedSemanticModel | None:
        self.ensure_loaded()
        with self._lock:
            return self._models.get(model_id)

    def get_models_status(self) -> list[dict[str, Any]]:
        self.ensure_loaded()
        statuses: list[dict[str, Any]] = []
        with self._lock:
            for model_id in BASE_MODEL_IDS:
                model = self._models.get(model_id)
                npz_path = VECTORS_DIR / f"{model_id}.npz"
                file_size = npz_path.stat().st_size if npz_path.is_file() else 0
                if model:
                    statuses.append(
                        {
                            "id": model_id,
                            "name": model.name,
                            "description": model.description,
                            "source": model.source,
                            "source_file": model.source_file,
                            "ready": True,
                            "dimension": model.dimension,
                            "vocab_size": len(model.vocab),
                            "verse_count": model.verse_count,
                            "file_size_bytes": file_size,
                            "built_at": model.built_at,
                        }
                    )
                else:
                    statuses.append(
                        {
                            "id": model_id,
                            "name": MODEL_DEFAULTS[model_id]["name"],
                            "description": MODEL_DEFAULTS[model_id]["description"],
                            "source": "unknown",
                            "source_file": None,
                            "ready": False,
                            "dimension": 0,
                            "vocab_size": 0,
                            "verse_count": 0,
                            "file_size_bytes": file_size,
                            "built_at": None,
                        }
                    )
        return statuses

    def encode_single_token(self, model_id: str, token: str) -> np.ndarray | None:
        """Encode one normalized token into an L2-normalized vector (OOV-capable for FastText)."""
        vec, matched, _ = self.encode_tokens(model_id, [token])
        return vec if matched else None

    def encode_tokens(
        self,
        model_id: str,
        tokens: list[str],
        token_weights: dict[str, float] | None = None,
    ) -> tuple[np.ndarray | None, list[str], list[str]]:
        """Encode tokens with optional per-token weights into an L2-normalized vector."""
        model = self.get_model(model_id)
        if model is None:
            raise LookupError(
                f"Model semantik '{model_id}' belum tersedia. Jalankan scripts/build_semantic_vectors.py."
            )
        if not tokens:
            return None, [], []

        matched_tokens: list[str] = []
        oov_tokens: list[str] = []
        weights_map = token_weights or {}

        if model_id == "fasttext" and model.ngram_min > 0:
            feat_weights: dict[int, float] = {}
            for tok in tokens:
                w = float(weights_map.get(tok, 1.0))
                if w <= 0.0:
                    continue
                feats = word_and_subword_features(tok, min_n=model.ngram_min, max_n=model.ngram_max)
                hit_any = False
                for feat in feats:
                    idx = model.vocab_to_idx.get(feat)
                    if idx is not None:
                        feat_weights[idx] = feat_weights.get(idx, 0.0) + w
                        hit_any = True
                if hit_any:
                    matched_tokens.append(tok)
                else:
                    oov_tokens.append(tok)

            if not feat_weights:
                return None, matched_tokens, oov_tokens
            idxs = np.fromiter(feat_weights.keys(), dtype=np.int32, count=len(feat_weights))
            tfs = np.fromiter(feat_weights.values(), dtype=np.float32, count=len(feat_weights))
            vec_w = (1.0 + np.log(np.maximum(tfs, 1e-6))) * model.feature_weights[idxs]
            raw_vec = vec_w @ model.feature_vectors[idxs]
            return _l2_normalize_vec(raw_vec), matched_tokens, oov_tokens

        vectors: list[np.ndarray] = []
        scalars: list[float] = []
        for tok in tokens:
            w = float(weights_map.get(tok, 1.0))
            if w <= 0.0:
                continue
            idx = model.vocab_to_idx.get(tok)
            if idx is not None:
                vectors.append(model.feature_vectors[idx])
                scalars.append(w)
                matched_tokens.append(tok)
            else:
                oov_tokens.append(tok)

        if not vectors:
            return None, matched_tokens, oov_tokens
        total_w = sum(scalars)
        if total_w <= 1e-12:
            return None, matched_tokens, oov_tokens
        weighted = np.zeros_like(vectors[0], dtype=np.float32)
        for v, s in zip(vectors, scalars):
            weighted += v * s
        return _l2_normalize_vec(weighted / total_w), matched_tokens, oov_tokens

    def score_with_vector(
        self, model_id: str, query_vec: np.ndarray
    ) -> tuple[np.ndarray, np.ndarray]:
        """Compute vectorized cosine similarities against all verses for a pre-encoded vector."""
        model = self.get_model(model_id)
        if model is None:
            raise LookupError(f"Model semantik '{model_id}' belum tersedia.")
        scores = (model.verse_vectors @ query_vec.astype(np.float32)).astype(np.float32)
        np.clip(scores, 0.0, 1.0, out=scores)
        return model.verse_ids, scores

    def get_verse_vector_by_id(self, model_id: str, verse_id: int) -> np.ndarray | None:
        model = self.get_model(model_id)
        if model is None:
            return None
        row_idx = model.verse_id_to_row.get(int(verse_id))
        if row_idx is None:
            return None
        return model.verse_vectors[row_idx]

    def find_nearest_neighbors(
        self, model_id: str, word: str, top_k: int = 10
    ) -> list[tuple[str, float]]:
        """Find top-K readable nearest neighbor words via vectorized dot product."""
        model = self.get_model(model_id)
        if model is None:
            raise LookupError(f"Model semantik '{model_id}' belum tersedia.")
        cleaned = word.strip().lower()
        if not cleaned:
            return []

        q_vec = self.encode_single_token(model_id, cleaned)
        if q_vec is None:
            return []

        sims = (model.feature_vectors @ q_vec).astype(np.float32)
        order = np.argsort(sims)[::-1]
        neighbors: list[tuple[str, float]] = []
        for idx in order.tolist():
            candidate = model.vocab[idx]
            # Skip subword boundary n-grams (e.g., "<sab", "bar>")
            if candidate.startswith("<") or candidate.endswith(">") or len(candidate) < 2:
                continue
            if candidate == cleaned:
                continue
            score = float(sims[idx])
            if score <= 0.0:
                break
            neighbors.append((candidate, round(score, 4)))
            if len(neighbors) >= top_k:
                break
        return neighbors

    def score_query(
        self, model_id: str, query: str
    ) -> tuple[np.ndarray, np.ndarray, list[str], list[str]]:
        """Score all indexed verses against `query` using vectorized cosine similarity.

        Returns `(verse_ids, scores_float32, matched_tokens, oov_tokens)`.
        """
        model = self.get_model(model_id)
        if model is None:
            raise LookupError(
                f"Model semantik '{model_id}' belum tersedia. Jalankan scripts/build_semantic_vectors.py."
            )

        tokens = tokenize_id(query)
        query_vec, matched_tokens, oov_tokens = self.encode_tokens(model_id, tokens)
        if query_vec is None:
            return (
                model.verse_ids,
                np.zeros(model.verse_count, dtype=np.float32),
                matched_tokens,
                oov_tokens,
            )
        verse_ids, scores = self.score_with_vector(model_id, query_vec)
        return verse_ids, scores, matched_tokens, oov_tokens


semantic_registry = SemanticModelRegistry()

