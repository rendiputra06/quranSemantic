"""Reusable zero-pickle semantic embedding builder (corpus SVD or pretrained .vec/.txt)."""
from __future__ import annotations

import json
from collections import Counter, defaultdict
from collections.abc import Callable
from datetime import datetime, timezone
from pathlib import Path

from typing import Any

import numpy as np
from scipy import sparse
from scipy.sparse.linalg import svds
from sqlalchemy import select

from app.core.config import DATA_DIR
from app.core.database import SessionLocal
from app.models.quran import Verse
from app.repositories import stopword_repo
from app.services import semantic_registry as sem_reg
from app.services.text_preprocessing import tokenize_id, word_and_subword_features

DIM = 128
VALID_TARGETS = ("all", "word2vec", "fasttext", "glove")
VALID_SOURCES = ("auto", "pretrained", "controlled", "corpus")
PRETRAINED_DIR: Path = DATA_DIR / "pretrained"
CONTROLLED_DIR: Path = DATA_DIR / "controlled"
TRAINING_CORPUS_DIR: Path = DATA_DIR / "training_corpus"
ProgressCallback = Callable[[str, int], None]

_PRETRAINED_SUBDIRS: dict[str, tuple[str, tuple[str, ...]]] = {
    "word2vec": ("idwiki_word2vec", ("idwiki_word2vec_200_new_lower.vec", "idwiki_word2vec_200_new_lower.txt")),
    "fasttext": ("fasttext", ("fasttext_model.vec", "fasttext_model.txt")),
    "glove": ("glove", ("alquran_vectors.txt", "alquran_vectors.vec")),
}

_CONTROLLED_FILES: dict[str, str] = {
    "word2vec": "word2vec.vec",
    "fasttext": "fasttext.vec",
    "glove": "glove.txt",
}

_PRETRAINED_LABELS: dict[str, tuple[str, str]] = {
    "word2vec": (
        "Word2Vec (Pretrained)",
        "Vektor pretrained eksternal yang dikonversi aman ke format numerik NumPy (.npz).",
    ),
    "fasttext": (
        "FastText (Pretrained)",
        "Vektor pretrained FastText (termasuk token sub-kata korpus Al-Quran) dalam format aman (.npz).",
    ),
    "glove": (
        "GloVe (Pretrained)",
        "Vektor pretrained GloVe format teks yang dimuat aman tanpa pickle (.npz).",
    ),
}

_CONTROLLED_LABELS: dict[str, tuple[str, str]] = {
    "word2vec": (
        "Word2Vec (Terkontrol Neural)",
        "Model neural Word2Vec skip-gram yang dilatih pada korpus & spesifikasi identik (Skenario B).",
    ),
    "fasttext": (
        "FastText (Terkontrol Neural)",
        "Model neural FastText sub-kata 3-5 gram yang dilatih pada korpus & spesifikasi identik (Skenario B).",
    ),
    "glove": (
        "GloVe (Terkontrol Neural)",
        "Model GloVe co-occurrence berbobot yang dilatih pada korpus & spesifikasi identik (Skenario B).",
    ),
}


def _emit(cb: ProgressCallback | None, step: str, percent: int) -> None:
    if cb is not None:
        cb(step, percent)


def _l2_normalize_rows(matrix: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    norms = np.where(norms == 0.0, 1.0, norms)
    return (matrix / norms).astype(np.float32)


def _compute_svd_embeddings(matrix: sparse.csr_matrix, dim: int) -> np.ndarray:
    k = min(dim, min(matrix.shape) - 2)
    if k < 2:
        raise ValueError(f"Matriks terlalu kecil untuk SVD: {matrix.shape}")
    u, s, _ = svds(matrix.astype(np.float64), k=k)
    order = np.argsort(s)[::-1]
    u = u[:, order]
    s = np.maximum(s[order], 0.0)
    emb = u * np.sqrt(s)[np.newaxis, :]
    return _l2_normalize_rows(emb)


def _mean_pool_verses(
    verse_tokens: list[list[str]],
    vocab_to_idx: dict[str, int],
    word_vectors: np.ndarray,
    dim: int,
) -> np.ndarray:
    out = np.zeros((len(verse_tokens), dim), dtype=np.float32)
    for i, tokens in enumerate(verse_tokens):
        idxs = [vocab_to_idx[t] for t in tokens if t in vocab_to_idx]
        if idxs:
            out[i] = word_vectors[idxs].mean(axis=0)
    return _l2_normalize_rows(out)


def find_pretrained_text_file(model_id: str) -> Path | None:
    """Find a safe text vector file (.vec/.txt) inside the allowlisted pretrained folder."""
    entry = _PRETRAINED_SUBDIRS.get(model_id)
    if not entry:
        return None
    subdir_name, preferred_names = entry
    subdir = PRETRAINED_DIR / subdir_name
    if not subdir.is_dir():
        return None

    for name in preferred_names:
        candidate = subdir / name
        if candidate.is_file():
            return candidate

    for pattern in ("*.vec", "*.txt"):
        for candidate in sorted(subdir.glob(pattern)):
            if candidate.is_file() and candidate.name.upper() != "README.TXT":
                return candidate
    return None


def find_legacy_gensim_model(model_id: str) -> Path | None:
    """Check if an unconverted legacy Gensim `.model` file exists in the pretrained folder."""
    entry = _PRETRAINED_SUBDIRS.get(model_id)
    if not entry:
        return None
    subdir = PRETRAINED_DIR / entry[0]
    if not subdir.is_dir():
        return None
    for candidate in sorted(subdir.glob("*.model")):
        if candidate.is_file():
            return candidate
    return None


def find_controlled_text_file(model_id: str) -> Path | None:
    """Find a Scenario B controlled vector file inside `data/controlled/`."""
    filename = _CONTROLLED_FILES.get(model_id)
    if not filename:
        return None
    candidate = CONTROLLED_DIR / filename
    return candidate if candidate.is_file() else None


def get_controlled_manifest() -> dict[str, Any] | None:
    manifest_path = CONTROLLED_DIR / "manifest.json"
    if not manifest_path.is_file():
        return None
    try:
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except (OSError, ValueError):
        return None


def get_training_corpus_files() -> list[dict[str, Any]]:
    if not TRAINING_CORPUS_DIR.is_dir():
        return []
    files: list[dict[str, Any]] = []
    for path in sorted(TRAINING_CORPUS_DIR.glob("*.txt")):
        if path.is_file() and path.name.upper() != "README.TXT":
            files.append({"filename": path.name, "size_bytes": path.stat().st_size})
    return files


def get_pretrained_sources_status() -> list[dict[str, Any]]:
    """Inspect allowlisted pretrained & controlled directories and active `.npz` sources."""
    items: list[dict[str, Any]] = []
    for model_id in ("word2vec", "fasttext", "glove"):
        subdir_name = _PRETRAINED_SUBDIRS[model_id][0]
        vec_path = find_pretrained_text_file(model_id)
        legacy_path = find_legacy_gensim_model(model_id)
        ctrl_path = find_controlled_text_file(model_id)
        loaded = sem_reg.semantic_registry.get_model(model_id)
        items.append(
            {
                "model_id": model_id,
                "subdir": f"data/pretrained/{subdir_name}",
                "text_vector_file": vec_path.name if vec_path else None,
                "text_vector_size_bytes": vec_path.stat().st_size if vec_path else 0,
                "text_vector_mtime": (
                    datetime.fromtimestamp(vec_path.stat().st_mtime, tz=timezone.utc).isoformat()
                    if vec_path
                    else None
                ),
                "legacy_model_file": legacy_path.name if legacy_path else None,
                "legacy_model_size_bytes": legacy_path.stat().st_size if legacy_path else 0,
                "pretrained_ready": vec_path is not None,
                "controlled_file": ctrl_path.name if ctrl_path else None,
                "controlled_size_bytes": ctrl_path.stat().st_size if ctrl_path else 0,
                "controlled_mtime": (
                    datetime.fromtimestamp(ctrl_path.stat().st_mtime, tz=timezone.utc).isoformat()
                    if ctrl_path
                    else None
                ),
                "controlled_ready": ctrl_path is not None,
                "auto_will_use": "pretrained" if vec_path is not None else "corpus_svd",
                "active_source": loaded.source if loaded else "none",
                "active_source_file": loaded.source_file if loaded else None,
            }
        )
    return items


def _load_text_vectors(path: Path, max_vocab: int = 150000) -> tuple[list[str], np.ndarray]:
    """Safely parse word2vec `.vec` (optional header) or GloVe `.txt` vectors into float32 arrays."""
    vocab: list[str] = []
    vectors: list[np.ndarray] = []
    expected_dim: int | None = None
    seen: set[str] = set()

    with path.open("r", encoding="utf-8", errors="ignore") as handle:
        for line_no, raw_line in enumerate(handle):
            line = raw_line.strip()
            if not line:
                continue
            parts = line.split()
            # Optional word2vec text header on first non-empty line: "<vocab_count> <dim>"
            if (
                line_no == 0
                and len(parts) == 2
                and parts[0].isdigit()
                and parts[1].isdigit()
            ):
                expected_dim = int(parts[1])
                continue

            if len(parts) < 3:
                continue

            word = parts[0].lower()
            coord_strs = parts[1:]
            if expected_dim is None:
                expected_dim = len(coord_strs)
            elif len(coord_strs) != expected_dim:
                continue

            if word in seen:
                continue
            try:
                vec = np.array([float(x) for x in coord_strs], dtype=np.float32)
            except ValueError:
                continue
            if not np.all(np.isfinite(vec)):
                continue

            seen.add(word)
            vocab.append(word)
            vectors.append(vec)
            if len(vocab) >= max_vocab:
                break

    if not vocab or expected_dim is None:
        raise ValueError(f"Tidak ada vektor valid yang ditemukan di {path.name}.")

    matrix = _l2_normalize_rows(np.vstack(vectors))
    return vocab, matrix


def _save_model(
    model_id: str,
    name: str,
    description: str,
    vocab: list[str],
    feature_vectors: np.ndarray,
    feature_weights: np.ndarray,
    verse_ids: np.ndarray,
    verse_vectors: np.ndarray,
    ngram_min: int = 0,
    ngram_max: int = 0,
    source: str = "corpus_svd",
    source_file: str | None = None,
) -> None:
    vectors_dir = sem_reg.VECTORS_DIR
    vectors_dir.mkdir(parents=True, exist_ok=True)
    npz_path = vectors_dir / f"{model_id}.npz"
    meta_path = vectors_dir / f"{model_id}.meta.json"

    tmp_npz = vectors_dir / f"{model_id}.tmp.npz"
    tmp_meta = vectors_dir / f"{model_id}.tmp.json"
    np.savez_compressed(
        tmp_npz,
        feature_vectors=feature_vectors.astype(np.float32),
        feature_weights=feature_weights.astype(np.float32),
        verse_ids=verse_ids.astype(np.int32),
        verse_vectors=verse_vectors.astype(np.float32),
    )
    meta = {
        "model_id": model_id,
        "name": name,
        "description": description,
        "source": source,
        "source_file": source_file,
        "dimension": int(feature_vectors.shape[1]),
        "vocab": vocab,
        "ngram_min": ngram_min,
        "ngram_max": ngram_max,
        "verse_count": int(verse_ids.shape[0]),
        "built_at": datetime.now(timezone.utc).isoformat(),
    }
    tmp_meta.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")

    tmp_npz.replace(npz_path)
    tmp_meta.replace(meta_path)


def _build_from_pretrained_text(
    model_id: str,
    vec_path: Path,
    verse_tokens: list[list[str]],
    verse_ids: np.ndarray,
    *,
    source_kind: str = "pretrained",
) -> None:
    vocab, word_vectors = _load_text_vectors(vec_path)
    vocab_to_idx = {w: i for i, w in enumerate(vocab)}
    dim = word_vectors.shape[1]
    verse_vectors = _mean_pool_verses(verse_tokens, vocab_to_idx, word_vectors, dim)
    feature_weights = np.ones(len(vocab), dtype=np.float32)
    labels = _CONTROLLED_LABELS if source_kind == "controlled" else _PRETRAINED_LABELS
    name, description = labels[model_id]

    _save_model(
        model_id=model_id,
        name=name,
        description=description,
        vocab=vocab,
        feature_vectors=word_vectors,
        feature_weights=feature_weights,
        verse_ids=verse_ids,
        verse_vectors=verse_vectors,
        ngram_min=0,
        ngram_max=0,
        source=source_kind,
        source_file=vec_path.name,
    )


def _build_cooccurrence(
    docs: list[list[str]],
    vocab_to_idx: dict[str, int],
    *,
    window_size: int,
    distance_decay: bool,
) -> sparse.csr_matrix:
    v = len(vocab_to_idx)
    counts: dict[tuple[int, int], float] = defaultdict(float)

    for tokens in docs:
        ids = [vocab_to_idx[t] for t in tokens if t in vocab_to_idx]
        n = len(ids)
        for i, wi in enumerate(ids):
            end = min(n, i + window_size + 1)
            for j in range(i + 1, end):
                wj = ids[j]
                if wi == wj:
                    continue
                weight = (1.0 / (j - i)) if distance_decay else 1.0
                counts[(wi, wj)] += weight
                counts[(wj, wi)] += weight

    rows = np.fromiter((k[0] for k in counts.keys()), dtype=np.int32, count=len(counts))
    cols = np.fromiter((k[1] for k in counts.keys()), dtype=np.int32, count=len(counts))
    vals = np.fromiter(counts.values(), dtype=np.float32, count=len(counts))
    return sparse.csr_matrix((vals, (rows, cols)), shape=(v, v))


def _build_word2vec_ppmi_svd(
    corpus_docs: list[list[str]],
    verse_tokens: list[list[str]],
    verse_ids: np.ndarray,
    vocab: list[str],
    vocab_to_idx: dict[str, int],
) -> None:
    cooc = _build_cooccurrence(
        corpus_docs, vocab_to_idx, window_size=5, distance_decay=False
    )
    total = float(cooc.sum())
    row_sums = np.asarray(cooc.sum(axis=1)).ravel()
    col_sums = np.asarray(cooc.sum(axis=0)).ravel()

    coo = cooc.tocoo()
    denom = row_sums[coo.row] * col_sums[coo.col]
    valid = (denom > 0) & (coo.data > 0)
    pmi = np.log((coo.data[valid] * total) / denom[valid]) - np.log(1.5)
    ppmi_vals = np.maximum(pmi, 0.0)
    keep = ppmi_vals > 0

    ppmi = sparse.csr_matrix(
        (ppmi_vals[keep], (coo.row[valid][keep], coo.col[valid][keep])),
        shape=cooc.shape,
    )
    word_vectors = _compute_svd_embeddings(ppmi, DIM)
    verse_vectors = _mean_pool_verses(
        verse_tokens, vocab_to_idx, word_vectors, word_vectors.shape[1]
    )
    feature_weights = np.ones(len(vocab), dtype=np.float32)

    _save_model(
        model_id="word2vec",
        name="Word2Vec (PPMI-SVD)",
        description="Vektor semantik berbasis konteks lokal (window=5) dengan shifted PPMI dan Truncated SVD.",
        vocab=vocab,
        feature_vectors=word_vectors,
        feature_weights=feature_weights,
        verse_ids=verse_ids,
        verse_vectors=verse_vectors,
        source="corpus_svd",
    )


def _build_glove_weighted_svd(
    corpus_docs: list[list[str]],
    verse_tokens: list[list[str]],
    verse_ids: np.ndarray,
    vocab: list[str],
    vocab_to_idx: dict[str, int],
) -> None:
    cooc = _build_cooccurrence(
        corpus_docs, vocab_to_idx, window_size=10, distance_decay=True
    )
    x_max = 100.0
    alpha = 0.75
    data = cooc.data.astype(np.float64)
    weighted_data = np.minimum(1.0, (data / x_max) ** alpha) * np.log1p(data)
    glove_mat = sparse.csr_matrix(
        (weighted_data.astype(np.float32), cooc.indices, cooc.indptr),
        shape=cooc.shape,
    )
    word_vectors = _compute_svd_embeddings(glove_mat, DIM)
    verse_vectors = _mean_pool_verses(
        verse_tokens, vocab_to_idx, word_vectors, word_vectors.shape[1]
    )
    feature_weights = np.ones(len(vocab), dtype=np.float32)

    _save_model(
        model_id="glove",
        name="GloVe (Co-occurrence SVD)",
        description="Global Vectors berbasis matriks co-occurrence berbobot logaritmik (window=10, distance decay).",
        vocab=vocab,
        feature_vectors=word_vectors,
        feature_weights=feature_weights,
        verse_ids=verse_ids,
        verse_vectors=verse_vectors,
        source="corpus_svd",
    )


def _build_fasttext_subword_svd(
    verse_tokens: list[list[str]],
    verse_ids: np.ndarray,
    min_df: int = 2,
    max_features: int = 25000,
    ngram_min: int = 3,
    ngram_max: int = 5,
) -> None:
    df_counter: Counter[str] = Counter()
    doc_features: list[Counter[str]] = []

    for tokens in verse_tokens:
        feats: Counter[str] = Counter()
        for tok in tokens:
            for f in word_and_subword_features(tok, min_n=ngram_min, max_n=ngram_max):
                feats[f] += 1
        doc_features.append(feats)
        for f in feats.keys():
            df_counter[f] += 1

    eligible = [(f, c) for f, c in df_counter.items() if c >= min_df]
    eligible.sort(key=lambda item: (-item[1], item[0]))
    eligible = eligible[:max_features]

    vocab = [f for f, _ in eligible]
    vocab_to_idx = {f: i for i, f in enumerate(vocab)}
    n_docs = len(verse_tokens)
    n_feats = len(vocab)

    idf = np.empty(n_feats, dtype=np.float32)
    for i, (_, df) in enumerate(eligible):
        idf[i] = float(np.log((1.0 + n_docs) / (1.0 + df)) + 1.0)

    rows: list[int] = []
    cols: list[int] = []
    vals: list[float] = []
    for doc_idx, feats in enumerate(doc_features):
        for f, tf in feats.items():
            fi = vocab_to_idx.get(f)
            if fi is None:
                continue
            rows.append(doc_idx)
            cols.append(fi)
            vals.append((1.0 + float(np.log(tf))) * float(idf[fi]))

    tfidf = sparse.csr_matrix(
        (
            np.array(vals, dtype=np.float32),
            (np.array(rows, dtype=np.int32), np.array(cols, dtype=np.int32)),
        ),
        shape=(n_docs, n_feats),
    )

    k = min(DIM, min(tfidf.shape) - 2)
    u, s, vt = svds(tfidf.astype(np.float64), k=k)
    order = np.argsort(s)[::-1]
    u = u[:, order]
    s = np.maximum(s[order], 0.0)
    vt = vt[order, :]

    verse_vectors = _l2_normalize_rows(u * s[np.newaxis, :])
    feature_vectors = vt.T.astype(np.float32)

    _save_model(
        model_id="fasttext",
        name="FastText (Subword 3-5gram)",
        description="Representasi sub-kata karakter 3-5 gram dengan TF-IDF + SVD, mampu menangani variasi imbuhan & kata OOV.",
        vocab=vocab,
        feature_vectors=feature_vectors,
        feature_weights=idf,
        verse_ids=verse_ids,
        verse_vectors=verse_vectors,
        ngram_min=ngram_min,
        ngram_max=ngram_max,
        source="corpus_svd",
    )


def build_models(
    target: str = "all",
    source: str = "auto",
    on_progress: ProgressCallback | None = None,
) -> list[str]:
    """Train or ingest pretrained text vectors and save atomically as zero-pickle `.npz`."""
    if target not in VALID_TARGETS:
        raise ValueError(f"Target build tidak valid: {target}")
    if source not in VALID_SOURCES:
        raise ValueError(f"Source build tidak valid: {source}")

    targets = ["word2vec", "glove", "fasttext"] if target == "all" else [target]
    _emit(on_progress, "Memuat korpus ayat & Tafsir Kemenag dari SQLite...", 10)

    with SessionLocal() as db:
        stopword_repo.sync_stopwords_from_db(db)
        rows = db.scalars(
            select(Verse).order_by(Verse.surah_number.asc(), Verse.verse_number.asc())
        ).all()

    if not rows:
        raise RuntimeError("Database ayat kosong. Jalankan seed_quran.py terlebih dahulu.")

    verse_ids = np.array([r.id for r in rows], dtype=np.int32)
    verse_tokens = [tokenize_id(r.translation_id) for r in rows]

    # Decide which models use pretrained/controlled text vectors vs corpus SVD
    text_sources: dict[str, tuple[Path, str]] = {}
    corpus_targets: list[str] = []
    for model_id in targets:
        if source == "controlled":
            ctrl_path = find_controlled_text_file(model_id)
            if ctrl_path is None:
                raise FileNotFoundError(
                    f"Berkas Skenario B untuk '{model_id}' tidak ditemukan di data/controlled/. "
                    f"Jalankan ./backend/scripts/train_controlled_models_docker.sh terlebih dahulu."
                )
            text_sources[model_id] = (ctrl_path, "controlled")
            continue
        if source in ("auto", "pretrained"):
            vec_path = find_pretrained_text_file(model_id)
            if vec_path is not None:
                text_sources[model_id] = (vec_path, "pretrained")
                continue
            if source == "pretrained":
                legacy = find_legacy_gensim_model(model_id)
                if legacy is not None:
                    raise FileNotFoundError(
                        f"Ditemukan file Gensim '{legacy.name}' tetapi belum dikonversi ke .vec. "
                        f"Jalankan ./backend/scripts/convert_legacy_models_docker.sh terlebih dahulu."
                    )
                subdir = _PRETRAINED_SUBDIRS[model_id][0]
                raise FileNotFoundError(
                    f"File vektor teks pretrained untuk '{model_id}' tidak ditemukan di data/pretrained/{subdir}/."
                )
        corpus_targets.append(model_id)

    corpus_docs: list[list[str]] = list(verse_tokens)
    vocab: list[str] = []
    vocab_to_idx: dict[str, int] = {}
    if "word2vec" in corpus_targets or "glove" in corpus_targets:
        _emit(on_progress, "Membangun kosakata dari terjemahan & tafsir...", 20)
        for r in rows:
            if r.tafsir_kemenag:
                tokens = tokenize_id(r.tafsir_kemenag[:4000])
                if tokens:
                    corpus_docs.append(tokens)
        word_counts: Counter[str] = Counter()
        for doc in corpus_docs:
            word_counts.update(doc)
        vocab = [w for w, c in word_counts.most_common(15000) if c >= 2]
        vocab_to_idx = {w: i for i, w in enumerate(vocab)}

    built: list[str] = []
    step_span = 70 // len(targets)
    base_pct = 25

    for idx, model_id in enumerate(targets):
        entry = text_sources.get(model_id)
        if entry is not None:
            vec_path, kind = entry
            label_kind = "terkontrol neural" if kind == "controlled" else "pretrained"
            _emit(
                on_progress,
                f"Mengonversi vektor {label_kind} {model_id} ({vec_path.name}) ke .npz...",
                base_pct + idx * step_span,
            )
            _build_from_pretrained_text(
                model_id, vec_path, verse_tokens, verse_ids, source_kind=kind
            )
        else:
            _emit(
                on_progress,
                f"Melatih model {model_id} dari korpus (128-d SVD)...",
                base_pct + idx * step_span,
            )
            if model_id == "word2vec":
                _build_word2vec_ppmi_svd(corpus_docs, verse_tokens, verse_ids, vocab, vocab_to_idx)
            elif model_id == "glove":
                _build_glove_weighted_svd(corpus_docs, verse_tokens, verse_ids, vocab, vocab_to_idx)
            elif model_id == "fasttext":
                _build_fasttext_subword_svd(verse_tokens, verse_ids)
        built.append(model_id)

    _emit(on_progress, "Menyimpan selesai & memuat ulang registry...", 96)
    return built
