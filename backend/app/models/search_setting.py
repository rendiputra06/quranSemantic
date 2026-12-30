"""Persistent singleton search settings ORM model."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class SearchSetting(Base):
    __tablename__ = "search_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    default_semantic_model: Mapped[str] = mapped_column(
        String(32), nullable=False, default="word2vec"
    )
    threshold_word2vec: Mapped[float] = mapped_column(Float, nullable=False, default=0.35)
    threshold_fasttext: Mapped[float] = mapped_column(Float, nullable=False, default=0.35)
    threshold_glove: Mapped[float] = mapped_column(Float, nullable=False, default=0.55)
    threshold_ensemble: Mapped[float] = mapped_column(Float, nullable=False, default=0.40)
    use_adaptive_threshold: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )

    combo_default: Mapped[str] = mapped_column(String(32), nullable=False, default="w2v_ft")
    combo_weight_w2v: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    combo_weight_ft: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    combo_weight_glove: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    combo_voting_bonus: Mapped[float] = mapped_column(Float, nullable=False, default=0.05)
    combo_require_both: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    combo_use_voting_filter: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )

    default_page_size: Mapped[int] = mapped_column(Integer, nullable=False, default=20)
    max_page_size: Mapped[int] = mapped_column(Integer, nullable=False, default=50)
    max_regex_length: Mapped[int] = mapped_column(Integer, nullable=False, default=80)
    max_regex_scan_seconds: Mapped[float] = mapped_column(
        Float, nullable=False, default=1.0
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )
    updated_by_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

