#!/usr/bin/env python3
"""Offline converter: legacy Gensim `.model` files -> safe plain-text `.vec` format.

Intended to run in an isolated Python 3.11/3.12 environment with `gensim==4.3.3`
(for example via `./backend/scripts/convert_legacy_models_docker.sh`), so the
main FastAPI server stays strictly zero-pickle on Python 3.14.
"""
from __future__ import annotations

import re
import sqlite3
from pathlib import Path

from gensim.models import FastText, KeyedVectors, Word2Vec

SCRIPT_DIR = Path(__file__).resolve().parent
# Works both on host (backend/scripts -> parents[2]) and in Docker (/app/scripts -> parents[1])
if (SCRIPT_DIR.parents[1] / "data").is_dir():
    DATA_DIR = SCRIPT_DIR.parents[1] / "data"
else:
    DATA_DIR = SCRIPT_DIR.parent / "data"

PRETRAINED_DIR = DATA_DIR / "pretrained"
DB_PATH = DATA_DIR / "semantic.db"
TOKEN_RE = re.compile(r"[a-z]{2,}")


def _collect_quran_tokens(db_path: Path) -> set[str]:
    if not db_path.is_file():
        return set()
    tokens: set[str] = set()
    conn = sqlite3.connect(str(db_path))
    try:
        for (translation,) in conn.execute("SELECT translation_id FROM verses"):
            if translation:
                tokens.update(TOKEN_RE.findall(translation.lower()))
    finally:
        conn.close()
    return tokens


def _save_kv_to_vec(kv: KeyedVectors, out_path: Path, extra_tokens: list[tuple[str, object]] | None = None) -> None:
    keys = list(kv.index_to_key)
    dim = kv.vector_size
    total = len(keys) + (len(extra_tokens) if extra_tokens else 0)
    tmp_path = out_path.with_suffix(".tmp.vec")

    with tmp_path.open("w", encoding="utf-8") as fh:
        fh.write(f"{total} {dim}\n")
        for word in keys:
            safe_word = str(word).strip().replace(" ", "_")
            if not safe_word:
                continue
            vec_str = " ".join(f"{float(x):.6f}" for x in kv[word])
            fh.write(f"{safe_word} {vec_str}\n")
        if extra_tokens:
            for word, vec in extra_tokens:
                vec_str = " ".join(f"{float(x):.6f}" for x in vec)
                fh.write(f"{word} {vec_str}\n")

    tmp_path.replace(out_path)
    print(f"OK tersimpan: {out_path} ({total} kata, {dim}-d)")


def convert_word2vec() -> None:
    src = PRETRAINED_DIR / "idwiki_word2vec" / "idwiki_word2vec_200_new_lower.model"
    dst = PRETRAINED_DIR / "idwiki_word2vec" / "idwiki_word2vec_200_new_lower.vec"
    if not src.is_file():
        print(f"SKIP word2vec: {src} tidak ditemukan.")
        return

    print(f"Membaca Word2Vec dari {src}...")
    try:
        kv = KeyedVectors.load(str(src))
        if hasattr(kv, "wv"):
            kv = kv.wv
    except Exception:
        model = Word2Vec.load(str(src))
        kv = model.wv
    _save_kv_to_vec(kv, dst)


def convert_fasttext() -> None:
    src = PRETRAINED_DIR / "fasttext" / "fasttext_model.model"
    dst = PRETRAINED_DIR / "fasttext" / "fasttext_model.vec"
    if not src.is_file():
        print(f"SKIP fasttext: {src} tidak ditemukan.")
        return

    print(f"Membaca FastText dari {src}...")
    ft = FastText.load(str(src))
    kv = ft.wv
    known = {str(w).lower() for w in kv.index_to_key}

    # Resolve any missing Quran vocabulary tokens using FastText subword vectors
    extra: list[tuple[str, object]] = []
    quran_tokens = _collect_quran_tokens(DB_PATH)
    for tok in sorted(quran_tokens):
        if tok not in known:
            try:
                extra.append((tok, kv[tok]))
            except Exception:
                continue

    if extra:
        print(f"Menambahkan {len(extra)} vektor sub-kata OOV dari korpus Al-Quran...")
    _save_kv_to_vec(kv, dst, extra_tokens=extra)


def check_glove() -> None:
    src = PRETRAINED_DIR / "glove" / "alquran_vectors.txt"
    if src.is_file():
        print(f"OK glove: {src} sudah berformat teks, tidak perlu konversi.")
    else:
        print(f"SKIP glove: {src} tidak ditemukan.")


def main() -> None:
    convert_word2vec()
    convert_fasttext()
    check_glove()
    print("Konversi selesai. Lanjutkan dengan scripts/build_semantic_vectors.py --target all --source auto")


if __name__ == "__main__":
    main()

