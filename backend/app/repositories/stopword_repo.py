"""Repository for singleton stopword configuration and live runtime sync."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.stopword_config import StopwordConfig
from app.services.text_preprocessing import (
    DEFAULT_STOPWORDS_ID,
    normalize_stopword_list,
    reset_active_stopwords,
    set_active_stopwords,
)

SINGLETON_ID = 1


def parse_words(row: StopwordConfig) -> list[str]:
    try:
        raw = json.loads(row.words_json)
        if not isinstance(raw, list):
            return sorted(DEFAULT_STOPWORDS_ID)
        return sorted({str(item).strip().lower() for item in raw if str(item).strip()})
    except (ValueError, TypeError):
        return sorted(DEFAULT_STOPWORDS_ID)


def get_or_create_stopword_config(db: Session) -> StopwordConfig:
    """Return singleton stopword_config row, creating defaults if absent."""
    row = db.get(StopwordConfig, SINGLETON_ID)
    if row is not None:
        return row
    default_list = sorted(DEFAULT_STOPWORDS_ID)
    row = StopwordConfig(
        id=SINGLETON_ID,
        words_json=json.dumps(default_list, ensure_ascii=False),
        keep_orang=True,
        updated_at=datetime.now(timezone.utc),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def sync_stopwords_from_db(db: Session) -> list[str]:
    """Load persisted stopwords into memory if table exists; fall back safely to defaults."""
    try:
        row = db.get(StopwordConfig, SINGLETON_ID)
        if row is None:
            reset_active_stopwords()
            return sorted(DEFAULT_STOPWORDS_ID)
        words = parse_words(row)
        set_active_stopwords(words, keep_orang=bool(row.keep_orang))
        return words
    except SQLAlchemyError:
        return sorted(DEFAULT_STOPWORDS_ID)


def save_stopword_config(
    db: Session,
    words: list[str],
    keep_orang: bool,
    actor_id: int | None,
) -> tuple[StopwordConfig, dict[str, Any]]:
    """Persist validated stopwords, sync live runtime state, and return diff."""
    normalized = normalize_stopword_list(words)
    row = get_or_create_stopword_config(db)
    old_set = set(parse_words(row))
    new_set = set(normalized)

    added = sorted(new_set - old_set)
    removed = sorted(old_set - new_set)
    keep_orang_changed = bool(row.keep_orang) != bool(keep_orang)

    row.words_json = json.dumps(normalized, ensure_ascii=False)
    row.keep_orang = bool(keep_orang)
    row.updated_at = datetime.now(timezone.utc)
    row.updated_by_id = actor_id
    db.commit()
    db.refresh(row)

    set_active_stopwords(normalized, keep_orang=bool(keep_orang))
    diff: dict[str, Any] = {
        "added_count": len(added),
        "removed_count": len(removed),
        "added_sample": added[:20],
        "removed_sample": removed[:20],
        "keep_orang_changed": keep_orang_changed,
        "keep_orang": bool(keep_orang),
        "total_count": len(normalized),
    }
    return row, diff


def reset_stopword_config(db: Session, actor_id: int | None) -> StopwordConfig:
    """Reset persisted stopwords back to factory defaults and sync runtime state."""
    row = get_or_create_stopword_config(db)
    default_list = sorted(DEFAULT_STOPWORDS_ID)
    row.words_json = json.dumps(default_list, ensure_ascii=False)
    row.keep_orang = True
    row.updated_at = datetime.now(timezone.utc)
    row.updated_by_id = actor_id
    db.commit()
    db.refresh(row)

    reset_active_stopwords()
    return row

