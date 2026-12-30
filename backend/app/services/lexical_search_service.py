"""Hardened lexical search service backed by SQLite FTS5 and ReDoS-guarded regex."""
from __future__ import annotations

import math
import re
import time

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import hash_ip
from app.repositories import audit_repo, quran_repo, settings_repo
from app.schemas.search import (
    LexicalSearchHit,
    LexicalSearchRequest,
    LexicalSearchResponse,
)

# Extract clean word tokens (Latin + Arabic + digits) so FTS5 operators cannot be injected
_TOKEN_RE = re.compile(r"[\w\u0600-\u06FF]+", re.UNICODE)

# Basic static ReDoS guards before compiling user-supplied regex
_MAX_REGEX_LENGTH = 80
_NESTED_QUANTIFIER_RE = re.compile(r"\([^)]*[+*][^)]*\)\s*[+*?{]")
_BACKREF_RE = re.compile(r"\\[1-9]")
_LOOKBEHIND_RE = re.compile(r"\(\?<[=!]")


def _extract_tokens(raw_query: str) -> list[str]:
    return [tok for tok in _TOKEN_RE.findall(raw_query) if tok]


def _escape_fts_phrase(phrase: str) -> str:
    return phrase.replace('"', '""')


def _build_fts_query(raw_query: str, mode: str) -> tuple[str, list[str]]:
    tokens = _extract_tokens(raw_query)
    if not tokens:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kata kunci tidak mengandung karakter yang dapat dicari.",
        )

    if mode == "exact_phrase":
        phrase = " ".join(tokens)
        return f'"{_escape_fts_phrase(phrase)}"', [phrase]
    if mode == "any_word":
        unique_tokens = list(dict.fromkeys(tokens))
        return " OR ".join(f'"{_escape_fts_phrase(tok)}"' for tok in unique_tokens), unique_tokens
    # Default: all_words (implicit AND)
    unique_tokens = list(dict.fromkeys(tokens))
    return " ".join(f'"{_escape_fts_phrase(tok)}"' for tok in unique_tokens), unique_tokens


def _compile_safe_regex(raw_pattern: str, max_length: int = _MAX_REGEX_LENGTH) -> re.Pattern[str]:
    if len(raw_pattern) > max_length:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Pola regex maksimal {max_length} karakter.",
        )
    if (
        _NESTED_QUANTIFIER_RE.search(raw_pattern)
        or _BACKREF_RE.search(raw_pattern)
        or _LOOKBEHIND_RE.search(raw_pattern)
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pola regex ditolak karena berpotensi tidak aman (ReDoS guard).",
        )
    try:
        return re.compile(raw_pattern, re.IGNORECASE)
    except re.error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Sintaks regex tidak valid.",
        )


def execute_lexical_search(
    db: Session,
    payload: LexicalSearchRequest,
    *,
    user_id: int | None,
    client_ip: str,
) -> LexicalSearchResponse:
    started = time.perf_counter()
    cfg = settings_repo.get_or_create_search_settings(db)
    if payload.page_size > cfg.max_page_size:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Jumlah hasil per halaman maksimal {cfg.max_page_size}.",
        )

    matched_terms: list[str] = []
    regex_pattern: str | None = None

    if payload.mode == "regex":
        compiled = _compile_safe_regex(payload.query, max_length=cfg.max_regex_length)
        regex_pattern = payload.query
        try:
            raw_items, total = quran_repo.search_regex(
                db,
                compiled,
                surah_number=payload.surah_number,
                page=payload.page,
                page_size=payload.page_size,
                max_scan_seconds=cfg.max_regex_scan_seconds,
            )
        except TimeoutError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(exc),
            )
    else:
        fts_query, matched_terms = _build_fts_query(payload.query, payload.mode)
        raw_items, total = quran_repo.search_fts(
            db,
            fts_query=fts_query,
            surah_number=payload.surah_number,
            page=payload.page,
            page_size=payload.page_size,
        )

    duration_ms = round((time.perf_counter() - started) * 1000, 2)
    total_pages = math.ceil(total / payload.page_size) if total > 0 else 1

    # Log analytics without exposing raw client IP
    audit_repo.record_search_log(
        db,
        query=payload.query,
        mode=payload.mode,
        surah_filter=payload.surah_number,
        result_count=total,
        duration_ms=duration_ms,
        user_id=user_id,
        ip_hash=hash_ip(client_ip),
    )

    items = [
        LexicalSearchHit(**row, match_mode=payload.mode)
        for row in raw_items
    ]
    return LexicalSearchResponse(
        query=payload.query,
        mode=payload.mode,
        surah_filter=payload.surah_number,
        page=payload.page,
        page_size=payload.page_size,
        total=total,
        total_pages=total_pages,
        duration_ms=duration_ms,
        matched_terms=matched_terms,
        regex_pattern=regex_pattern,
        items=items,
    )

