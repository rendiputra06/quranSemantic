#!/usr/bin/env python3
"""Train controlled, spec-matched Word2Vec, FastText, and GloVe embeddings (Scenario B / Option 3).

Reads:
  - SQLite `verses` (translation_id + tafsir_kemenag)
  - Optional UTF-8 `*.txt` files placed in `data/training_corpus/`
  - Active stopwords & `keep_orang` from SQLite `stopword_config` (fallback to defaults)

Writes atomically to `data/controlled/`:
  - `word2vec.vec`  (Word2Vec text format)
  - `fasttext.vec`  (Word2Vec text format + subword-encoded Quran translation tokens)
  - `glove.txt`     (GloVe plain-text format: `<word> <v1> ... <vd>`)
  - `manifest.json` (hyperparameters, corpus sources, token counts, timings)

Supports `--only {all,w2v_ft,glove}` so Word2Vec/FastText can run inside Python 3.11 Docker
with `gensim==4.3.3` while GloVe uses the fast C99 OpenMP trainer on host when `gcc` is present.
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import sqlite3
import subprocess
import tempfile
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
from scipy import sparse

SCRIPT_DIR = Path(__file__).resolve().parent
if (SCRIPT_DIR.parents[1] / "data").is_dir():
    DATA_DIR = SCRIPT_DIR.parents[1] / "data"
else:
    DATA_DIR = SCRIPT_DIR.parent / "data"

DB_PATH = DATA_DIR / "semantic.db"
TRAINING_CORPUS_DIR = DATA_DIR / "training_corpus"
CONTROLLED_DIR = DATA_DIR / "controlled"
GLOVE_C_SRC = SCRIPT_DIR / "glove_adagrad.c"

SENTENCE_SPLIT_RE = re.compile(r"[.!?\n]+")
LATIN_TOKEN_RE = re.compile(r"[a-z]{2,}")

DEFAULT_STOPWORDS_ID: frozenset[str] = frozenset(
    {
        "yang", "dan", "di", "ini", "itu", "dengan", "untuk", "pada", "tidak", "adalah",
        "dari", "dalam", "akan", "ke", "juga", "saya", "kamu", "dia", "mereka", "kami",
        "kita", "ada", "oleh", "atau", "sebagai", "tetapi", "bisa", "dapat", "sudah", "belum",
        "yaitu", "jika", "maka", "tentang", "seperti", "hanya", "karena", "secara", "menjadi",
        "telah", "bahwa", "lebih", "sangat", "tersebut", "hingga", "harus", "bagi", "namun",
        "ya", "apabila", "ketika", "sesungguhnya", "wahai", "hai", "kepada", "atas",
        "merupakan", "ia", "nya", "lah", "kah", "pun", "bila", "agar", "supaya", "setelah",
        "sebelum", "sementara", "antara", "serta", "maupun", "bahkan", "tidaklah", "bukan",
        "bukankah", "ialah", "yakni", "lain", "semua", "setiap", "seorang", "suatu", "beberapa",
        "lagi", "masih", "pernah", "selalu", "terus", "pula", "saja", "demi", "kecuali",
        "melainkan", "sedangkan", "padahal", "kini", "nanti", "lalu", "kemudian", "begitu",
        "demikian", "sini", "sana", "situ", "mana", "apa", "siapa", "mengapa", "bagaimana",
        "berapa", "kapan", "tiada", "tak", "tanpa", "sama", "sendiri", "diri", "orang",
    }
)


def _load_active_stopwords(db_path: Path) -> tuple[frozenset[str], bool]:
    if not db_path.is_file():
        return DEFAULT_STOPWORDS_ID, True
    conn = sqlite3.connect(str(db_path))
    try:
        row = conn.execute(
            "SELECT words_json, keep_orang FROM stopword_config WHERE id = 1"
        ).fetchone()
        if not row:
            return DEFAULT_STOPWORDS_ID, True
        raw_words = json.loads(row[0])
        if not isinstance(raw_words, list):
            return DEFAULT_STOPWORDS_ID, True
        words = frozenset(
            str(w).strip().lower() for w in raw_words if str(w).strip()
        )
        return words, bool(row[1])
    except sqlite3.Error:
        return DEFAULT_STOPWORDS_ID, True
    finally:
        conn.close()


def _tokenize(
    text: str, stopwords: frozenset[str], keep_orang: bool
) -> list[str]:
    if not text:
        return []
    tokens = LATIN_TOKEN_RE.findall(text.lower())
    out: list[str] = []
    for tok in tokens:
        if keep_orang and tok == "orang":
            out.append(tok)
        elif tok not in stopwords:
            out.append(tok)
    return out


def _build_corpus(
    db_path: Path,
    extra_dir: Path,
    stopwords: frozenset[str],
    keep_orang: bool,
) -> tuple[list[list[str]], set[str], list[dict[str, Any]]]:
    if not db_path.is_file():
        raise FileNotFoundError(f"Database SQLite tidak ditemukan: {db_path}")

    sentences: list[list[str]] = []
    quran_trans_tokens: set[str] = set()
    sources: list[dict[str, Any]] = []

    conn = sqlite3.connect(str(db_path))
    try:
        rows = conn.execute(
            "SELECT translation_id, tafsir_kemenag FROM verses "
            "ORDER BY surah_number ASC, verse_number ASC"
        ).fetchall()
    finally:
        conn.close()

    trans_sent = 0
    trans_tok = 0
    tafsir_sent = 0
    tafsir_tok = 0

    for translation, tafsir in rows:
        t_tokens = _tokenize(translation or "", stopwords, keep_orang)
        quran_trans_tokens.update(t_tokens)
        if len(t_tokens) >= 2:
            sentences.append(t_tokens)
            trans_sent += 1
            trans_tok += len(t_tokens)

        if tafsir:
            for chunk in SENTENCE_SPLIT_RE.split(tafsir):
                s_tokens = _tokenize(chunk, stopwords, keep_orang)
                if len(s_tokens) >= 2:
                    sentences.append(s_tokens)
                    tafsir_sent += 1
                    tafsir_tok += len(s_tokens)

    sources.append(
        {"name": "sqlite:verses.translation_id", "sentences": trans_sent, "tokens": trans_tok}
    )
    sources.append(
        {"name": "sqlite:verses.tafsir_kemenag", "sentences": tafsir_sent, "tokens": tafsir_tok}
    )

    if extra_dir.is_dir():
        for path in sorted(extra_dir.glob("*.txt")):
            if not path.is_file() or path.name.upper() == "README.TXT":
                continue
            ext_sent = 0
            ext_tok = 0
            with path.open("r", encoding="utf-8", errors="ignore") as fh:
                for line in fh:
                    for chunk in SENTENCE_SPLIT_RE.split(line):
                        s_tokens = _tokenize(chunk, stopwords, keep_orang)
                        if len(s_tokens) >= 2:
                            sentences.append(s_tokens)
                            ext_sent += 1
                            ext_tok += len(s_tokens)
            if ext_sent > 0:
                sources.append(
                    {
                        "name": f"training_corpus:{path.name}",
                        "sentences": ext_sent,
                        "tokens": ext_tok,
                    }
                )

    return sentences, quran_trans_tokens, sources


def _write_vec_file(
    out_path: Path,
    keys: list[str],
    get_vec,
    dim: int,
    *,
    write_header: bool = True,
) -> int:
    tmp_path = out_path.with_suffix(".tmp")
    with tmp_path.open("w", encoding="utf-8") as fh:
        if write_header:
            fh.write(f"{len(keys)} {dim}\n")
        for word in keys:
            vec = get_vec(word)
            coords = " ".join(f"{float(x):.6f}" for x in vec)
            fh.write(f"{word} {coords}\n")
    tmp_path.replace(out_path)
    return out_path.stat().st_size


def _train_word2vec(
    sentences: list[list[str]],
    out_path: Path,
    *,
    dim: int,
    window: int,
    min_count: int,
    epochs: int,
    seed: int,
    workers: int,
) -> dict[str, Any]:
    from gensim.models import Word2Vec

    t0 = time.perf_counter()
    print(f"[Word2Vec] Training dim={dim} window={window} min_count={min_count} epochs={epochs}...")
    model = Word2Vec(
        sentences=sentences,
        vector_size=dim,
        window=window,
        min_count=min_count,
        sg=1,
        workers=workers,
        seed=seed,
        epochs=epochs,
    )
    keys = list(model.wv.index_to_key)
    size_bytes = _write_vec_file(out_path, keys, lambda w: model.wv[w], dim, write_header=True)
    dur = round(time.perf_counter() - t0, 2)
    print(f"[Word2Vec] Done in {dur}s -> {out_path.name} ({len(keys):,} words, {size_bytes/1024/1024:.2f} MB)")
    return {
        "file": out_path.name,
        "vocab_size": len(keys),
        "dimension": dim,
        "duration_sec": dur,
        "size_bytes": size_bytes,
    }


def _train_fasttext(
    sentences: list[list[str]],
    quran_trans_tokens: set[str],
    out_path: Path,
    *,
    dim: int,
    window: int,
    min_count: int,
    epochs: int,
    seed: int,
    workers: int,
) -> dict[str, Any]:
    from gensim.models import FastText

    t0 = time.perf_counter()
    print(f"[FastText] Training dim={dim} window={window} min_count={min_count} epochs={epochs}...")
    model = FastText(
        sentences=sentences,
        vector_size=dim,
        window=window,
        min_count=min_count,
        min_n=3,
        max_n=5,
        sg=1,
        workers=workers,
        seed=seed,
        epochs=epochs,
    )
    base_keys = list(model.wv.index_to_key)
    known = set(base_keys)
    extra_keys = sorted(tok for tok in quran_trans_tokens if tok not in known)
    all_keys = base_keys + extra_keys
    size_bytes = _write_vec_file(out_path, all_keys, lambda w: model.wv[w], dim, write_header=True)
    dur = round(time.perf_counter() - t0, 2)
    print(
        f"[FastText] Done in {dur}s -> {out_path.name} "
        f"({len(all_keys):,} words incl. {len(extra_keys):,} subword Quran tokens, {size_bytes/1024/1024:.2f} MB)"
    )
    return {
        "file": out_path.name,
        "vocab_size": len(all_keys),
        "core_vocab_size": len(base_keys),
        "subword_quran_tokens": len(extra_keys),
        "dimension": dim,
        "duration_sec": dur,
        "size_bytes": size_bytes,
    }


def _build_sparse_cooccurrence(
    sentences: list[list[str]],
    w2i: dict[str, int],
    *,
    window: int,
    chunk_size: int = 25000,
) -> sparse.coo_matrix:
    """Memory-bounded chunked sparse co-occurrence builder."""
    v_size = len(w2i)
    acc = sparse.csr_matrix((v_size, v_size), dtype=np.float32)
    counts: dict[tuple[int, int], float] = defaultdict(float)

    for s_idx, sent in enumerate(sentences, start=1):
        ids = [w2i[w] for w in sent if w in w2i]
        n = len(ids)
        for i in range(n):
            wi = ids[i]
            end = min(n, i + window + 1)
            for j in range(i + 1, end):
                wj = ids[j]
                if wi == wj:
                    continue
                val = 1.0 / (j - i)
                counts[(wi, wj)] += val
                counts[(wj, wi)] += val

        if s_idx % chunk_size == 0 and counts:
            rows = np.fromiter((k[0] for k in counts.keys()), dtype=np.int32, count=len(counts))
            cols = np.fromiter((k[1] for k in counts.keys()), dtype=np.int32, count=len(counts))
            vals = np.fromiter(counts.values(), dtype=np.float32, count=len(counts))
            acc = acc + sparse.csr_matrix((vals, (rows, cols)), shape=(v_size, v_size))
            counts.clear()

    if counts:
        rows = np.fromiter((k[0] for k in counts.keys()), dtype=np.int32, count=len(counts))
        cols = np.fromiter((k[1] for k in counts.keys()), dtype=np.int32, count=len(counts))
        vals = np.fromiter(counts.values(), dtype=np.float32, count=len(counts))
        acc = acc + sparse.csr_matrix((vals, (rows, cols)), shape=(v_size, v_size))
        counts.clear()

    acc.sum_duplicates()
    return acc.tocoo()


def _train_glove(
    sentences: list[list[str]],
    out_path: Path,
    *,
    dim: int,
    window: int,
    min_count: int,
    epochs: int,
    seed: int,
    x_max: float = 100.0,
    alpha: float = 0.75,
    lr: float = 0.05,
    batch_size: int = 32768,
) -> dict[str, Any]:
    """Train GloVe embeddings using chunked sparse co-occurrence + C99 OpenMP (or NumPy fallback)."""
    t0 = time.perf_counter()
    print(f"[GloVe] Building chunked sparse co-occurrence (window={window}, min_count={min_count})...")
    counts: Counter[str] = Counter()
    for sent in sentences:
        counts.update(sent)

    vocab_items = [(w, c) for w, c in counts.items() if c >= min_count]
    vocab_items.sort(key=lambda kv: (-kv[1], kv[0]))
    vocab = [w for w, _ in vocab_items]
    w2i = {w: i for i, w in enumerate(vocab)}
    v_size = len(vocab)

    coo = _build_sparse_cooccurrence(sentences, w2i, window=window)
    i_idx = np.ascontiguousarray(coo.row, dtype=np.int32)
    j_idx = np.ascontiguousarray(coo.col, dtype=np.int32)
    x_vals = np.ascontiguousarray(coo.data, dtype=np.float32)
    n_pairs = int(x_vals.shape[0])
    del coo
    print(f"[GloVe] Co-occurrence pairs: {n_pairs:,} across {v_size:,} words (built in {time.perf_counter() - t0:.1f}s).")

    gcc_bin = shutil.which("gcc")
    trainer_mode = "numpy"
    if gcc_bin and GLOVE_C_SRC.is_file():
        print(f"[GloVe] Compiling C99 OpenMP trainer with {gcc_bin}...")
        with tempfile.TemporaryDirectory(prefix="glove_build_") as tmpdir:
            tmp_p = Path(tmpdir)
            exe_path = tmp_p / "glove_adagrad"
            subprocess.run(
                [gcc_bin, "-O3", "-fopenmp", "-std=c99", str(GLOVE_C_SRC), "-lm", "-o", str(exe_path)],
                check=True,
            )
            pi = tmp_p / "i.bin"
            pj = tmp_p / "j.bin"
            px = tmp_p / "x.bin"
            pout = tmp_p / "out.bin"
            i_idx.tofile(pi)
            j_idx.tofile(pj)
            x_vals.tofile(px)
            print(f"[GloVe-C] Running {epochs} AdaGrad epochs (dim={dim}, seed={seed})...")
            subprocess.run(
                [
                    str(exe_path),
                    str(pi), str(pj), str(px), str(pout),
                    str(v_size), str(n_pairs), str(dim), str(epochs), str(seed),
                    str(lr), str(x_max), str(alpha),
                ],
                check=True,
            )
            combined = np.fromfile(pout, dtype=np.float32).reshape(v_size, dim)
            trainer_mode = "c_openmp"
    else:
        print(f"[GloVe] Running {epochs} vectorized NumPy AdaGrad epochs...")
        log_x = np.log(x_vals)
        weights = np.minimum(1.0, (x_vals / x_max) ** alpha).astype(np.float32)

        rng = np.random.default_rng(seed)
        scale = 0.5 / dim
        w_main = rng.uniform(-scale, scale, size=(v_size, dim)).astype(np.float32)
        w_ctx = rng.uniform(-scale, scale, size=(v_size, dim)).astype(np.float32)
        b_main = rng.uniform(-scale, scale, size=v_size).astype(np.float32)
        b_ctx = rng.uniform(-scale, scale, size=v_size).astype(np.float32)

        gradsq_wm = np.ones((v_size, dim), dtype=np.float32)
        gradsq_wc = np.ones((v_size, dim), dtype=np.float32)
        gradsq_bm = np.ones(v_size, dtype=np.float32)
        gradsq_bc = np.ones(v_size, dtype=np.float32)

        order = np.arange(n_pairs, dtype=np.int32)
        for ep in range(epochs):
            rng.shuffle(order)
            ep_loss = 0.0
            for start in range(0, n_pairs, batch_size):
                b = order[start : start + batch_size]
                bi = i_idx[b]
                bj = j_idx[b]
                bx = log_x[b]
                bw = weights[b]

                wi = w_main[bi]
                wj = w_ctx[bj]
                diff = np.sum(wi * wj, axis=1) + b_main[bi] + b_ctx[bj] - bx
                fdiff = bw * diff
                ep_loss += float(np.sum(0.5 * fdiff * diff))

                fdiff_col = fdiff[:, np.newaxis]
                g_wi = np.clip(fdiff_col * wj, -10.0, 10.0)
                g_wj = np.clip(fdiff_col * wi, -10.0, 10.0)
                fb = np.clip(fdiff, -10.0, 10.0)

                w_main[bi] -= (lr / np.sqrt(gradsq_wm[bi])) * g_wi
                w_ctx[bj] -= (lr / np.sqrt(gradsq_wc[bj])) * g_wj
                b_main[bi] -= (lr / np.sqrt(gradsq_bm[bi])) * fb
                b_ctx[bj] -= (lr / np.sqrt(gradsq_bc[bj])) * fb

                gradsq_wm[bi] += g_wi * g_wi
                gradsq_wc[bj] += g_wj * g_wj
                gradsq_bm[bi] += fb * fb
                gradsq_bc[bj] += fb * fb

            if (ep + 1) % 5 == 0 or ep == 0 or ep == epochs - 1:
                print(f"[GloVe] Epoch {ep + 1}/{epochs} avg_loss={ep_loss / max(1, n_pairs):.6f}")
        combined = w_main + w_ctx

    size_bytes = _write_vec_file(
        out_path,
        vocab,
        lambda w: combined[w2i[w]],
        dim,
        write_header=False,
    )
    dur = round(time.perf_counter() - t0, 2)
    print(
        f"[GloVe] Done in {dur}s ({trainer_mode}) -> {out_path.name} "
        f"({len(vocab):,} words, {size_bytes/1024/1024:.2f} MB)"
    )
    return {
        "file": out_path.name,
        "vocab_size": len(vocab),
        "cooccurrence_pairs": n_pairs,
        "trainer": trainer_mode,
        "dimension": dim,
        "duration_sec": dur,
        "size_bytes": size_bytes,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Train controlled Scenario B embeddings.")
    parser.add_argument("--only", choices=["all", "w2v_ft", "glove"], default="all")
    parser.add_argument("--dim", type=int, default=200)
    parser.add_argument("--window", type=int, default=5)
    parser.add_argument("--min-count", type=int, default=5)
    parser.add_argument("--epochs", type=int, default=15)
    parser.add_argument("--glove-epochs", type=int, default=20)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()

    CONTROLLED_DIR.mkdir(parents=True, exist_ok=True)
    stopwords, keep_orang = _load_active_stopwords(DB_PATH)
    print(f"Active stopwords loaded: {len(stopwords)} words (keep_orang={keep_orang})")

    sentences, quran_trans_tokens, sources = _build_corpus(
        DB_PATH, TRAINING_CORPUS_DIR, stopwords, keep_orang
    )
    total_sentences = len(sentences)
    total_tokens = sum(len(s) for s in sentences)
    token_counts: Counter[str] = Counter()
    for s in sentences:
        token_counts.update(s)
    vocab_size = sum(1 for c in token_counts.values() if c >= args.min_count)

    print(
        f"Unified corpus ready: {total_sentences:,} sentences, {total_tokens:,} tokens, "
        f"{vocab_size:,} vocab (min_count>={args.min_count})"
    )
    for src in sources:
        print(f"  - {src['name']}: {src['sentences']:,} sentences, {src['tokens']:,} tokens")

    manifest_path = CONTROLLED_DIR / "manifest.json"
    existing_models: dict[str, Any] = {}
    if args.only != "all" and manifest_path.is_file():
        try:
            old_m = json.loads(manifest_path.read_text(encoding="utf-8"))
            if isinstance(old_m.get("models"), dict) and old_m.get("total_tokens") == total_tokens:
                existing_models = dict(old_m["models"])
        except (OSError, ValueError):
            existing_models = {}

    if args.only in ("all", "w2v_ft"):
        existing_models["word2vec"] = _train_word2vec(
            sentences,
            CONTROLLED_DIR / "word2vec.vec",
            dim=args.dim,
            window=args.window,
            min_count=args.min_count,
            epochs=args.epochs,
            seed=args.seed,
            workers=args.workers,
        )
        existing_models["fasttext"] = _train_fasttext(
            sentences,
            quran_trans_tokens,
            CONTROLLED_DIR / "fasttext.vec",
            dim=args.dim,
            window=args.window,
            min_count=args.min_count,
            epochs=args.epochs,
            seed=args.seed,
            workers=args.workers,
        )

    if args.only in ("all", "glove"):
        existing_models["glove"] = _train_glove(
            sentences,
            CONTROLLED_DIR / "glove.txt",
            dim=args.dim,
            window=args.window,
            min_count=args.min_count,
            epochs=args.glove_epochs,
            seed=args.seed,
        )

    manifest = {
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dimension": args.dim,
        "window": args.window,
        "min_count": args.min_count,
        "epochs": args.epochs,
        "glove_epochs": args.glove_epochs,
        "seed": args.seed,
        "stopwords_count": len(stopwords),
        "keep_orang": keep_orang,
        "total_sentences": total_sentences,
        "total_tokens": total_tokens,
        "vocab_size": vocab_size,
        "corpus_sources": sources,
        "models": existing_models,
    }
    tmp_manifest = CONTROLLED_DIR / "manifest.tmp.json"
    tmp_manifest.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    tmp_manifest.replace(manifest_path)
    print(f"OK manifest saved: {manifest_path}")


if __name__ == "__main__":
    main()
