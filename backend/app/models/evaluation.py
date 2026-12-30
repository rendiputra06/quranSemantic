"""SQLAlchemy 2.0 ORM models for Evaluation V1 queries, ground truth, results, and logs."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import (
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class EvaluationQuery(Base):
    __tablename__ = "evaluation_queries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    text: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )
    created_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    relevant_verses: Mapped[list["EvaluationRelevantVerse"]] = relationship(
        back_populates="query", cascade="all, delete-orphan"
    )
    results: Mapped[list["EvaluationResult"]] = relationship(
        back_populates="query", cascade="all, delete-orphan"
    )
    logs: Mapped[list["EvaluationLog"]] = relationship(
        back_populates="query", cascade="all, delete-orphan"
    )


class EvaluationRelevantVerse(Base):
    __tablename__ = "evaluation_relevant_verses"
    __table_args__ = (
        UniqueConstraint("query_id", "verse_ref", name="uq_eval_query_verse_ref"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    query_id: Mapped[int] = mapped_column(
        ForeignKey("evaluation_queries.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    verse_ref: Mapped[str] = mapped_column(String(16), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )

    query: Mapped[EvaluationQuery] = relationship(back_populates="relevant_verses")


class EvaluationResult(Base):
    __tablename__ = "evaluation_results"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    query_id: Mapped[int] = mapped_column(
        ForeignKey("evaluation_queries.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    method: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    label: Mapped[str] = mapped_column(String(80), nullable=False)
    threshold_used: Mapped[float | None] = mapped_column(Float, nullable=True)
    result_limit: Mapped[int | None] = mapped_column(Integer, nullable=True)
    true_positive: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    false_positive: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    false_negative: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    precision: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    recall: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    f1: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    exec_time_ms: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_relevant: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_found: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    evaluated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False, index=True
    )
    evaluated_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    query: Mapped[EvaluationQuery] = relationship(back_populates="results")


class EvaluationLog(Base):
    __tablename__ = "evaluation_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    query_id: Mapped[int] = mapped_column(
        ForeignKey("evaluation_queries.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    method: Mapped[str] = mapped_column(String(40), nullable=False)
    old_f1: Mapped[float | None] = mapped_column(Float, nullable=True)
    new_f1: Mapped[float] = mapped_column(Float, nullable=False)
    changed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False, index=True
    )
    changed_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    query: Mapped[EvaluationQuery] = relationship(back_populates="logs")


class EvaluationCustomRule(Base):
    __tablename__ = "evaluation_custom_rules"
    __table_args__ = (
        UniqueConstraint(
            "topic",
            "w2v_threshold",
            "ft_threshold",
            "glove_threshold",
            name="uq_eval_custom_rule_key",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    topic: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    w2v_threshold: Mapped[float] = mapped_column(Float, nullable=False)
    ft_threshold: Mapped[float] = mapped_column(Float, nullable=False)
    glove_threshold: Mapped[float] = mapped_column(Float, nullable=False)
    precision: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    recall: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    f1_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    tp: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    fp: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    fn: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    notes: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )
    updated_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

