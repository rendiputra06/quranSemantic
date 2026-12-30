"""Quran data access repository (SQLAlchemy 2.0, zero N+1 batch helpers)."""
from __future__ import annotations

from typing import Any

from sqlalchemy import func, select, tuple_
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


def get_corpus_counts(db: Session) -> dict[str, int]:
    total_surahs = int(db.scalar(select(func.count(Surah.id))) or 0)
    total_verses = int(db.scalar(select(func.count(Verse.id))) or 0)
    return {
        "total_surahs": total_surahs,
        "total_verses": total_verses,
    }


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
