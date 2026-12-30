"""Repository for singleton search settings configuration."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.models.search_setting import SearchSetting

SINGLETON_ID = 1

DEFAULT_SEARCH_SETTINGS: dict[str, Any] = {
    "default_semantic_model": "word2vec",
    "threshold_word2vec": 0.35,
    "threshold_fasttext": 0.35,
    "threshold_glove": 0.55,
    "threshold_ensemble": 0.40,
    "use_adaptive_threshold": False,
    "combo_default": "w2v_ft",
    "combo_weight_w2v": 1.0,
    "combo_weight_ft": 1.0,
    "combo_weight_glove": 1.0,
    "combo_voting_bonus": 0.05,
    "combo_require_both": True,
    "combo_use_voting_filter": True,
    "default_page_size": 20,
    "max_page_size": 50,
    "max_regex_length": 80,
    "max_regex_scan_seconds": 1.0,
}


def get_or_create_search_settings(db: Session) -> SearchSetting:
    """Return the singleton search_settings row, creating defaults if absent."""
    row = db.get(SearchSetting, SINGLETON_ID)
    if row is not None:
        return row
    row = SearchSetting(
        id=SINGLETON_ID,
        updated_at=datetime.now(timezone.utc),
        **DEFAULT_SEARCH_SETTINGS,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def update_search_settings(
    db: Session, updates: dict[str, Any], actor_id: int | None
) -> tuple[SearchSetting, dict[str, Any]]:
    """Apply validated updates to singleton search settings and return changed diff."""
    row = get_or_create_search_settings(db)
    changes: dict[str, Any] = {}
    for field, new_val in updates.items():
        if field not in DEFAULT_SEARCH_SETTINGS:
            continue
        old_val = getattr(row, field)
        if old_val != new_val:
            setattr(row, field, new_val)
            changes[field] = {"from": old_val, "to": new_val}

    if changes:
        row.updated_at = datetime.now(timezone.utc)
        row.updated_by_id = actor_id
        db.commit()
        db.refresh(row)
    return row, changes


def reset_search_settings(db: Session, actor_id: int | None) -> SearchSetting:
    """Reset singleton search settings back to safe factory defaults."""
    row = get_or_create_search_settings(db)
    for field, default_val in DEFAULT_SEARCH_SETTINGS.items():
        setattr(row, field, default_val)
    row.updated_at = datetime.now(timezone.utc)
    row.updated_by_id = actor_id
    db.commit()
    db.refresh(row)
    return row

