#!/usr/bin/env python3
"""Fetch and clean Indonesian Islamic training corpora (Paket Penuh) into `data/training_corpus/`.

Sources (strictly excluding QA evaluation datasets to prevent data leakage):
  1. `01_hadis_9_imam.txt`       — GitHub `edi-mj/hadits-dataset` (CSV translations)
  2. `02_tafsir_pembanding.txt`  — Hugging Face `nazimali/quran` (Indonesian Jalalayn / Quraish Shihab)
  3. `03_artikel_keislaman.txt`  — Hugging Face `ramadita/indo-islamic-article` (train split sample)

Writes `data/training_corpus/sources_metadata.json` for full reproducibility & attribution.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import csv
import html
import io
import json
import random
import re
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
if (SCRIPT_DIR.parents[1] / "data").is_dir():
    DATA_DIR = SCRIPT_DIR.parents[1] / "data"
else:
    DATA_DIR = SCRIPT_DIR.parent / "data"

OUT_DIR = DATA_DIR / "training_corpus"

HTML_TAG_RE = re.compile(r"<[^>]+>")
URL_RE = re.compile(r"https?://\S+|www\.\S+", re.IGNORECASE)
EMAIL_RE = re.compile(r"\S+@\S+\.\S+")
FOOTNOTE_RE = re.compile(r"\[\d+\]")
MULTISPACE_RE = re.compile(r"\s+")
ARABIC_RE = re.compile(r"[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]+")

USER_AGENT = "QuranSemantic-CorpusFetcher/2.0 (Academic Research)"


def _http_get_bytes(url: str, timeout: int = 120) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def _http_get_json(url: str, timeout: int = 60) -> Any:
    return json.loads(_http_get_bytes(url, timeout=timeout).decode("utf-8"))


def _clean_text(raw: str) -> str:
    if not raw:
        return ""
    text = html.unescape(str(raw))
    text = HTML_TAG_RE.sub(" ", text)
    text = URL_RE.sub(" ", text)
    text = EMAIL_RE.sub(" ", text)
    text = FOOTNOTE_RE.sub(" ", text)
    text = ARABIC_RE.sub(" ", text)
    text = MULTISPACE_RE.sub(" ", text).strip()
    return text


def _write_atomic(out_path: Path, lines: list[str]) -> dict[str, Any]:
    tmp = out_path.with_suffix(".tmp")
    content = "\n".join(lines) + ("\n" if lines else "")
    tmp.write_text(content, encoding="utf-8")
    tmp.replace(out_path)
    return {
        "file": out_path.name,
        "lines": len(lines),
        "chars": len(content),
        "size_bytes": out_path.stat().st_size,
    }


def _find_csv_files_github(api_url: str, out: list[dict[str, str]]) -> None:
    entries = _http_get_json(api_url)
    if not isinstance(entries, list):
        return
    for item in entries:
        if item.get("type") == "file" and str(item.get("name", "")).lower().endswith(".csv"):
            dl = item.get("download_url")
            if dl:
                out.append({"name": item["name"], "url": dl})
        elif item.get("type") == "dir" and item.get("url"):
            _find_csv_files_github(item["url"], out)


def fetch_hadith_corpus(out_dir: Path) -> dict[str, Any]:
    print("[1/3] Fetching hadith translations from edi-mj/hadits-dataset...")
    csv_files: list[dict[str, str]] = []
    _find_csv_files_github(
        "https://api.github.com/repos/edi-mj/hadits-dataset/contents",
        csv_files,
    )
    if not csv_files:
        raise RuntimeError("Tidak ditemukan file CSV di repositori edi-mj/hadits-dataset.")

    seen: set[str] = set()
    lines: list[str] = []
    books_meta: list[dict[str, Any]] = []

    for entry in sorted(csv_files, key=lambda x: x["name"]):
        raw = _http_get_bytes(entry["url"], timeout=180).decode("utf-8-sig", errors="ignore")
        first_line = raw.splitlines()[0] if raw else ""
        delim = ";" if first_line.count(";") >= first_line.count(",") else ","
        reader = csv.DictReader(io.StringIO(raw), delimiter=delim)
        fieldnames = reader.fieldnames or []
        target_col = None
        for cand in ("terjemahan", "translation", "id", "indo", "text"):
            for fn in fieldnames:
                if fn and fn.strip().lower() == cand:
                    target_col = fn
                    break
            if target_col:
                break
        if target_col is None and fieldnames:
            target_col = fieldnames[-1]

        book_count = 0
        for row in reader:
            txt = _clean_text(row.get(target_col, "")) if target_col else ""
            if len(txt) < 25:
                continue
            key = txt[:160].lower()
            if key in seen:
                continue
            seen.add(key)
            lines.append(txt)
            book_count += 1
        print(f"  - {entry['name']} (delim='{delim}', col={target_col}): {book_count:,} hadis bersih", flush=True)
        books_meta.append({"file": entry["name"], "delimiter": delim, "column": target_col, "rows": book_count})

    stats = _write_atomic(out_dir / "01_hadis_9_imam.txt", lines)
    return {
        "source": "github:edi-mj/hadits-dataset",
        "url": "https://github.com/edi-mj/hadits-dataset",
        "books": books_meta,
        **stats,
    }


def _download_parquet_table(url: str):
    import pyarrow.parquet as pq

    data = _http_get_bytes(url, timeout=180)
    return pq.read_table(io.BytesIO(data))


def _get_hf_parquet_urls(dataset_id: str, split: str = "train") -> list[str]:
    info = _http_get_json(f"https://huggingface.co/api/datasets/{dataset_id}/parquet")
    urls: list[str] = []
    if isinstance(info, dict):
        for cfg_val in info.values():
            if isinstance(cfg_val, dict):
                split_urls = cfg_val.get(split) or []
                if isinstance(split_urls, list):
                    urls.extend(str(u) for u in split_urls)
                if urls:
                    break
    return urls


def fetch_comparative_tafsir(out_dir: Path) -> dict[str, Any]:
    print(f"[2/3] Fetching comparative Indonesian tafsir/translations from nazimali/quran...", flush=True)
    urls = _get_hf_parquet_urls("nazimali/quran", split="train")
    if not urls:
        raise RuntimeError("Tidak ditemukan URL parquet untuk nazimali/quran.")
    print(f"  - Downloading {len(urls)} parquet shard(s) in parallel (8 workers)...", flush=True)

    id_cols_used: list[str] = []
    seen: set[str] = set()
    lines: list[str] = []

    def _fetch_one(url: str) -> tuple[list[str], list[str]]:
        table = _download_parquet_table(url)
        all_cols = list(table.column_names)
        preferred = [
            c for c in all_cols
            if ("-id-" in c.lower() or c.lower().endswith("-id") or c.lower().startswith("id_"))
            and "kemenag" not in c.lower()
            and "indonesian" not in c.lower()
        ]
        if not preferred:
            preferred = [
                c for c in all_cols
                if any(k in c.lower() for k in ("jalalayn", "muntakhab", "shihab"))
            ]
        if not preferred:
            return [], []
        data_dict = table.select(preferred).to_pydict()
        texts: list[str] = []
        for col in preferred:
            for val in data_dict[col]:
                if val:
                    texts.append(str(val))
        return preferred, texts

    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(_fetch_one, u) for u in urls]
        for idx, fut in enumerate(as_completed(futures), start=1):
            cols, texts = fut.result()
            for c in cols:
                if c not in id_cols_used:
                    id_cols_used.append(c)
            for raw in texts:
                txt = _clean_text(raw)
                if len(txt) < 25:
                    continue
                key = txt[:160].lower()
                if key in seen:
                    continue
                seen.add(key)
                lines.append(txt)
            if idx % 25 == 0 or idx == len(urls):
                print(f"  - Progress: {idx}/{len(urls)} shards ({len(lines):,} unique lines)", flush=True)

    if not lines:
        print("  - WARN: no comparative Indonesian columns found in nazimali/quran", flush=True)
    stats = _write_atomic(out_dir / "02_tafsir_pembanding.txt", lines)
    print(f"  - Saved {stats['lines']:,} lines ({stats['size_bytes']/1024/1024:.2f} MB), cols={id_cols_used}", flush=True)
    return {
        "source": "huggingface:nazimali/quran",
        "url": "https://huggingface.co/datasets/nazimali/quran",
        "columns_used": id_cols_used,
        **stats,
    }


def fetch_islamic_articles(out_dir: Path, *, max_articles: int = 20000, seed: int = 42) -> dict[str, Any]:
    print(f"[3/3] Fetching up to {max_articles:,} Indonesian Islamic articles from ramadita/indo-islamic-article...", flush=True)
    urls = _get_hf_parquet_urls("ramadita/indo-islamic-article", split="train")
    if not urls:
        raise RuntimeError("Tidak ditemukan URL parquet untuk ramadita/indo-islamic-article.")

    candidates: list[str] = []
    seen: set[str] = set()
    cols_used: list[str] = []

    for idx, url in enumerate(urls):
        table = _download_parquet_table(url)
        all_cols = list(table.column_names)
        print(f"  - Parquet shard {idx + 1}/{len(urls)} rows={table.num_rows:,} cols={all_cols}", flush=True)

        title_col = next((c for c in all_cols if c.lower() in ("title", "judul")), None)
        body_col = next(
            (c for c in all_cols if c.lower() in ("content", "text", "article", "isi", "body")),
            None,
        )
        if body_col is None:
            # Fallback to longest string column
            string_cols = [c for c in all_cols if c.lower() not in ("url", "link", "id")]
            body_col = string_cols[-1] if string_cols else all_cols[0]

        pick_cols = [c for c in (title_col, body_col) if c]
        if not cols_used:
            cols_used = pick_cols
        data = table.select(pick_cols).to_pydict()
        titles = data.get(title_col, [None] * table.num_rows) if title_col else [None] * table.num_rows
        bodies = data[body_col]

        for t_raw, b_raw in zip(titles, bodies):
            body = _clean_text(str(b_raw)) if b_raw else ""
            if len(body) < 100 or len(body) > 15000:
                continue
            title = _clean_text(str(t_raw)) if t_raw else ""
            combined = f"{title}. {body}" if title else body
            key = combined[:160].lower()
            if key in seen:
                continue
            seen.add(key)
            candidates.append(combined)

    rng = random.Random(seed)
    if len(candidates) > max_articles:
        sampled = rng.sample(candidates, max_articles)
    else:
        sampled = candidates

    stats = _write_atomic(out_dir / "03_artikel_keislaman.txt", sampled)
    print(f"  - Sampled {stats['lines']:,} / {len(candidates):,} clean articles ({stats['size_bytes']/1024/1024:.2f} MB)")
    return {
        "source": "huggingface:ramadita/indo-islamic-article",
        "url": "https://huggingface.co/datasets/ramadita/indo-islamic-article",
        "split": "train",
        "columns_used": cols_used,
        "total_clean_candidates": len(candidates),
        "max_articles": max_articles,
        "seed": seed,
        **stats,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch Paket Penuh Indonesian Islamic training corpus.")
    parser.add_argument("--max-articles", type=int, default=20000)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--skip-hadith", action="store_true")
    parser.add_argument("--skip-tafsir", action="store_true")
    parser.add_argument("--skip-articles", action="store_true")
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    metadata: dict[str, Any] = {
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "sources": {},
    }

    errors: list[str] = []
    if not args.skip_hadith:
        try:
            metadata["sources"]["hadith"] = fetch_hadith_corpus(OUT_DIR)
        except Exception as exc:
            msg = f"hadith fetch failed: {exc}"
            print(f"ERROR: {msg}", file=sys.stderr)
            errors.append(msg)

    if not args.skip_tafsir:
        try:
            metadata["sources"]["tafsir_pembanding"] = fetch_comparative_tafsir(OUT_DIR)
        except Exception as exc:
            msg = f"tafsir fetch failed: {exc}"
            print(f"ERROR: {msg}", file=sys.stderr)
            errors.append(msg)

    if not args.skip_articles:
        try:
            metadata["sources"]["artikel_keislaman"] = fetch_islamic_articles(
                OUT_DIR, max_articles=args.max_articles, seed=args.seed
            )
        except Exception as exc:
            msg = f"articles fetch failed: {exc}"
            print(f"ERROR: {msg}", file=sys.stderr)
            errors.append(msg)

    meta_path = OUT_DIR / "sources_metadata.json"
    meta_path.write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"OK metadata saved: {meta_path}")
    if errors:
        print(f"Completed with {len(errors)} error(s): {errors}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()

