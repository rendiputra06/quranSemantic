"""Quran data access and FTS5 / regex lexical search repository."""
from __future__ import annotations

import re
import time
from typing import Any

from sqlalchemy import func, select, text, tuple_
from sqlalchemy.orm import Session

from app.models.quran import Surah, Verse


def list_surahs(db: Session) -> list[Surah]:
    stmt = select(Surah).order_by(Surah.surah_number.asc())
    return list(db.scalars(stmt).all())


def get_surah(db: Session, surah_number: int) -> Surah | None:
    stmt = select(Surah).where(Surah.surah_number == surah_number)
    return db.scalar(stmt)


def get_verse_with_context(
    db: Session, surah_number: int, verse_number: int
) -> tuple[Surah, Verse, Verse | None, Verse | None] | None:
    surah = get_surah(db, surah_number)
    if not surah:
        return None
    verse = db.scalar(
        select(Verse).where(
            Verse.surah_number == surah_number,
            Verse.verse_number == verse_number,
        )
    )
    if not verse:
        return None

    prev_verse = db.scalar(
        select(Verse).where(
            Verse.surah_number == surah_number,
            Verse.verse_number == verse_number - 1,
        )
    )
    next_verse = db.scalar(
        select(Verse).where(
            Verse.surah_number == surah_number,
            Verse.verse_number == verse_number + 1,
        )
    )
    return surah, verse, prev_verse, next_verse


def get_surah_verse_ids(db: Session, surah_number: int) -> set[int]:
    """Return set of Verse.id belonging to a specific surah."""
    rows = db.scalars(select(Verse.id).where(Verse.surah_number == surah_number)).all()
    return {int(v) for v in rows}


def get_verses_by_ids(db: Session, verse_ids: list[int]) -> dict[int, dict[str, Any]]:
    """Batch-fetch verse + surah metadata in a single SQL query (no N+1)."""
    if not verse_ids:
        return {}
    stmt = (
        select(
            Verse.id,
            Verse.surah_number,
            Surah.name_arabic.label("surah_name_arabic"),
            Surah.name_latin.label("surah_name_latin"),
            Surah.meaning_id.label("surah_meaning_id"),
            Verse.verse_number,
            Verse.arabic_text,
            Verse.translation_id,
        )
        .join(Surah, Surah.surah_number == Verse.surah_number)
        .where(Verse.id.in_(verse_ids))
    )
    rows = db.execute(stmt).mappings().all()
    return {int(row["id"]): dict(row) for row in rows}


def rebuild_fts_index(db: Session) -> int:
    """Rebuild the SQLite FTS5 external-content index and return indexed verse count."""
    db.execute(text("INSERT INTO verses_fts(verses_fts) VALUES('rebuild');"))
    db.commit()
    count = db.execute(text("SELECT COUNT(*) FROM verses_fts;")).scalar_one()
    return int(count)


def get_fts_status(db: Session) -> dict[str, Any]:
    total_surahs = int(db.scalar(select(func.count(Surah.id))) or 0)
    total_verses = int(db.scalar(select(func.count(Verse.id))) or 0)
    try:
        indexed_verses = int(db.execute(text("SELECT COUNT(*) FROM verses_fts;")).scalar_one())
    except Exception:
        indexed_verses = 0
    return {
        "total_surahs": total_surahs,
        "total_verses": total_verses,
        "indexed_verses": indexed_verses,
        "healthy": total_verses > 0 and indexed_verses == total_verses,
    }


def search_fts(
    db: Session,
    fts_query: str,
    surah_number: int | None,
    page: int,
    page_size: int,
) -> tuple[list[dict[str, Any]], int]:
    """Execute a parameterized SQLite FTS5 query joined with surah metadata."""
    where_clause = "WHERE verses_fts MATCH :fts_query"
    params: dict[str, Any] = {
        "fts_query": fts_query,
        "limit": page_size,
        "offset": (page - 1) * page_size,
    }
    if surah_number is not None:
        where_clause += " AND v.surah_number = :surah_number"
        params["surah_number"] = surah_number

    count_sql = text(
        f"""
        SELECT COUNT(*)
        FROM verses_fts
        JOIN verses v ON v.id = verses_fts.rowid
        {where_clause}
        """
    )
    total = int(db.execute(count_sql, params).scalar_one())
    if total == 0:
        return [], 0

    rows_sql = text(
        f"""
        SELECT
            v.id,
            v.surah_number,
            s.name_arabic AS surah_name_arabic,
            s.name_latin AS surah_name_latin,
            s.meaning_id AS surah_meaning_id,
            v.verse_number,
            v.arabic_text,
            v.translation_id
        FROM verses_fts
        JOIN verses v ON v.id = verses_fts.rowid
        JOIN surahs s ON s.surah_number = v.surah_number
        {where_clause}
        ORDER BY bm25(verses_fts), v.surah_number ASC, v.verse_number ASC
        LIMIT :limit OFFSET :offset
        """
    )
    rows = db.execute(rows_sql, params).mappings().all()
    return [dict(row) for row in rows], total


def search_regex(
    db: Session,
    pattern: re.Pattern[str],
    surah_number: int | None,
    page: int,
    page_size: int,
    max_scan_seconds: float = 1.0,
) -> tuple[list[dict[str, Any]], int]:
    """Scan verses safely with a compiled regex and hard execution time budget."""
    stmt = (
        select(
            Verse.id,
            Verse.surah_number,
            Surah.name_arabic.label("surah_name_arabic"),
            Surah.name_latin.label("surah_name_latin"),
            Surah.meaning_id.label("surah_meaning_id"),
            Verse.verse_number,
            Verse.arabic_text,
            Verse.translation_id,
        )
        .join(Surah, Surah.surah_number == Verse.surah_number)
        .order_by(Verse.surah_number.asc(), Verse.verse_number.asc())
    )
    if surah_number is not None:
        stmt = stmt.where(Verse.surah_number == surah_number)

    start_idx = (page - 1) * page_size
    end_idx = start_idx + page_size
    deadline = time.monotonic() + max_scan_seconds

    total = 0
    items: list[dict[str, Any]] = []
    for row in db.execute(stmt).mappings():
        if time.monotonic() > deadline:
            raise TimeoutError("Pencarian regex melebihi batas waktu aman.")
        if pattern.search(row["translation_id"]) or pattern.search(row["arabic_text"]):
            if start_idx <= total < end_idx:
                items.append(dict(row))
            total += 1
    return items, total


def _parse_valid_ref_pairs(refs: list[str]) -> list[tuple[int, int]]:
    pairs: list[tuple[int, int]] = []
    seen: set[tuple[int, int]] = set()
    for raw in refs:
        text_ref = str(raw).strip()
        if ":" not in text_ref:
            continue
        parts = text_ref.split(":", 1)
        if not (parts[0].isdigit() and parts[1].isdigit()):
            continue
        s_num, v_num = int(parts[0]), int(parts[1])
        if 1 <= s_num <= 114 and 1 <= v_num <= 286 and (s_num, v_num) not in seen:
            seen.add((s_num, v_num))
            pairs.append((s_num, v_num))
    return pairs


def get_verses_by_refs(db: Session, refs: list[str]) -> dict[str, dict[str, Any]]:
    """Batch-fetch verse + surah metadata keyed by 'surah:ayat' (chunked, zero N+1)."""
    pairs = _parse_valid_ref_pairs(refs)
    if not pairs:
        return {}
    result: dict[str, dict[str, Any]] = {}
    chunk_size = 200
    for i in range(0, len(pairs), chunk_size):
        chunk = pairs[i : i + chunk_size]
        stmt = (
            select(
                Verse.id,
                Verse.surah_number,
                Surah.name_arabic.label("surah_name_arabic"),
                Surah.name_latin.label("surah_name_latin"),
                Surah.meaning_id.label("surah_meaning_id"),
                Verse.verse_number,
                Verse.arabic_text,
                Verse.translation_id,
            )
            .join(Surah, Surah.surah_number == Verse.surah_number)
            .where(tuple_(Verse.surah_number, Verse.verse_number).in_(chunk))
        )
        for row in db.execute(stmt).mappings():
            key = f"{row['surah_number']}:{row['verse_number']}"
            result[key] = dict(row)
    return result


def get_existing_verse_refs(db: Session, refs: list[str]) -> set[str]:
    """Return subset of 'surah:ayat' strings that exist in the verses table."""
    pairs = _parse_valid_ref_pairs(refs)
    if not pairs:
        return set()
    existing: set[str] = set()
    chunk_size = 200
    for i in range(0, len(pairs), chunk_size):
        chunk = pairs[i : i + chunk_size]
        stmt = select(Verse.surah_number, Verse.verse_number).where(
            tuple_(Verse.surah_number, Verse.verse_number).in_(chunk)
        )
        for s_num, v_num in db.execute(stmt).all():
            existing.add(f"{s_num}:{v_num}")
    return existing


def search_fts_all_refs(
    db: Session,
    fts_query: str,
    limit: int | None = None,
) -> list[str]:
    """Return matching 'surah:ayat' refs ordered by BM25 rank for lexical evaluation."""
    params: dict[str, Any] = {"fts_query": fts_query}
    limit_sql = ""
    if limit is not None and limit > 0:
        limit_sql = "LIMIT :limit"
        params["limit"] = int(limit)

    sql = text(
        f"""
        SELECT v.surah_number, v.verse_number
        FROM verses_fts
        JOIN verses v ON v.id = verses_fts.rowid
        WHERE verses_fts MATCH :fts_query
        ORDER BY bm25(verses_fts), v.surah_number ASC, v.verse_number ASC
        {limit_sql}
        """
    )
    rows = db.execute(sql, params).all()
    return [f"{s_num}:{v_num}" for s_num, v_num in rows]

