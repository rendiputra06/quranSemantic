"""Repository helpers for Evaluation V1 queries, ground truth, results, and logs."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models.evaluation import (
    EvaluationCustomRule,
    EvaluationLog,
    EvaluationQuery,
    EvaluationRelevantVerse,
    EvaluationResult,
)


def _sort_key_ref(ref: str) -> tuple[int, int]:
    parts = ref.split(":", 1)
    if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
        return int(parts[0]), int(parts[1])
    return (9999, 9999)


def list_queries_with_stats(db: Session) -> list[dict[str, Any]]:
    rel_subq = (
        select(
            EvaluationRelevantVerse.query_id.label("qid"),
            func.count(EvaluationRelevantVerse.id).label("relevant_count"),
        )
        .group_by(EvaluationRelevantVerse.query_id)
        .subquery()
    )
    res_subq = (
        select(
            EvaluationResult.query_id.label("qid"),
            func.max(EvaluationResult.evaluated_at).label("last_evaluated_at"),
        )
        .group_by(EvaluationResult.query_id)
        .subquery()
    )

    stmt = (
        select(
            EvaluationQuery.id,
            EvaluationQuery.text,
            EvaluationQuery.created_at,
            func.coalesce(rel_subq.c.relevant_count, 0).label("relevant_count"),
            res_subq.c.last_evaluated_at,
        )
        .outerjoin(rel_subq, rel_subq.c.qid == EvaluationQuery.id)
        .outerjoin(res_subq, res_subq.c.qid == EvaluationQuery.id)
        .order_by(EvaluationQuery.id.asc())
    )
    return [dict(row) for row in db.execute(stmt).mappings().all()]


def get_query_by_id(db: Session, query_id: int) -> EvaluationQuery | None:
    return db.get(EvaluationQuery, query_id)


def get_query_by_text(db: Session, text: str) -> EvaluationQuery | None:
    stmt = select(EvaluationQuery).where(
        func.lower(EvaluationQuery.text) == text.strip().lower()
    )
    return db.scalar(stmt)


def create_query(
    db: Session, text: str, *, created_by_id: int | None
) -> EvaluationQuery:
    row = EvaluationQuery(text=text.strip(), created_by_id=created_by_id)
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def update_query(
    db: Session, query: EvaluationQuery, new_text: str
) -> EvaluationQuery:
    query.text = new_text.strip()
    db.commit()
    db.refresh(query)
    return query


def delete_query(db: Session, query: EvaluationQuery) -> None:
    db.delete(query)
    db.commit()


def get_all_relevant_refs(db: Session, query_id: int) -> list[str]:
    rows = db.scalars(
        select(EvaluationRelevantVerse.verse_ref).where(
            EvaluationRelevantVerse.query_id == query_id
        )
    ).all()
    return sorted(rows, key=_sort_key_ref)


def list_relevant_verses_paginated(
    db: Session, query_id: int, *, offset: int = 0, limit: int = 20
) -> tuple[list[EvaluationRelevantVerse], int]:
    all_rows = list(
        db.scalars(
            select(EvaluationRelevantVerse).where(
                EvaluationRelevantVerse.query_id == query_id
            )
        ).all()
    )
    all_rows.sort(key=lambda r: _sort_key_ref(r.verse_ref))
    total = len(all_rows)
    return all_rows[offset : offset + limit], total


def get_relevant_verse_by_id(
    db: Session, verse_id: int
) -> EvaluationRelevantVerse | None:
    return db.get(EvaluationRelevantVerse, verse_id)


def add_relevant_verse(
    db: Session, query_id: int, verse_ref: str
) -> EvaluationRelevantVerse | None:
    existing = db.scalar(
        select(EvaluationRelevantVerse).where(
            EvaluationRelevantVerse.query_id == query_id,
            EvaluationRelevantVerse.verse_ref == verse_ref,
        )
    )
    if existing:
        return None
    row = EvaluationRelevantVerse(query_id=query_id, verse_ref=verse_ref)
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def add_relevant_verses_batch(
    db: Session,
    query_id: int,
    valid_refs: list[str],
) -> dict[str, int]:
    existing_set = set(get_all_relevant_refs(db, query_id))
    existing_before = len(existing_set)
    inserted = 0
    duplicates = 0

    seen_in_batch: set[str] = set()
    to_insert: list[EvaluationRelevantVerse] = []
    for ref in valid_refs:
        if ref in existing_set or ref in seen_in_batch:
            duplicates += 1
            continue
        seen_in_batch.add(ref)
        to_insert.append(EvaluationRelevantVerse(query_id=query_id, verse_ref=ref))
        inserted += 1

    if to_insert:
        db.add_all(to_insert)
        db.commit()

    return {
        "existing_before": existing_before,
        "inserted": inserted,
        "duplicates": duplicates,
        "total_after": existing_before + inserted,
    }


def delete_relevant_verse(db: Session, verse: EvaluationRelevantVerse) -> None:
    db.delete(verse)
    db.commit()


def reset_relevant_verses(db: Session, query_id: int) -> int:
    result = db.execute(
        delete(EvaluationRelevantVerse).where(
            EvaluationRelevantVerse.query_id == query_id
        )
    )
    db.commit()
    return int(result.rowcount or 0)


def get_latest_results_by_query(
    db: Session, query_id: int
) -> list[EvaluationResult]:
    stmt = (
        select(EvaluationResult)
        .where(EvaluationResult.query_id == query_id)
        .order_by(EvaluationResult.evaluated_at.desc(), EvaluationResult.id.desc())
    )
    latest: dict[str, EvaluationResult] = {}
    for row in db.scalars(stmt).all():
        if row.method not in latest:
            latest[row.method] = row
    return list(latest.values())


def get_logs_by_query(
    db: Session, query_id: int, *, limit: int = 100
) -> list[EvaluationLog]:
    stmt = (
        select(EvaluationLog)
        .where(EvaluationLog.query_id == query_id)
        .order_by(EvaluationLog.changed_at.desc(), EvaluationLog.id.desc())
        .limit(limit)
    )
    return list(db.scalars(stmt).all())


def save_evaluation_results_and_logs(
    db: Session,
    query_id: int,
    results: list[dict[str, Any]],
    *,
    user_id: int | None,
) -> list[EvaluationResult]:
    prev_map = {r.method: r.f1 for r in get_latest_results_by_query(db, query_id)}
    now = datetime.now(timezone.utc)
    saved_rows: list[EvaluationResult] = []

    for r in results:
        if r.get("error"):
            continue
        method = str(r["method"])
        new_f1 = float(r["f1"])
        prev_f1 = prev_map.get(method)

        row = EvaluationResult(
            query_id=query_id,
            method=method,
            label=str(r["label"]),
            threshold_used=r.get("threshold_used"),
            result_limit=r.get("result_limit"),
            true_positive=int(r["true_positive"]),
            false_positive=int(r["false_positive"]),
            false_negative=int(r["false_negative"]),
            precision=float(r["precision"]),
            recall=float(r["recall"]),
            f1=new_f1,
            exec_time_ms=float(r["exec_time_ms"]),
            total_relevant=int(r["total_relevant"]),
            total_found=int(r["total_found"]),
            evaluated_at=now,
            evaluated_by_id=user_id,
        )
        db.add(row)
        saved_rows.append(row)

        if prev_f1 is None or abs(prev_f1 - new_f1) > 1e-6:
            db.add(
                EvaluationLog(
                    query_id=query_id,
                    method=method,
                    old_f1=prev_f1,
                    new_f1=new_f1,
                    changed_at=now,
                    changed_by_id=user_id,
                )
            )

    if saved_rows:
        db.commit()
    return saved_rows


# --- V4 Custom Baseline Rules ---


def list_custom_rules(
    db: Session, *, topic: str | None = None
) -> list[EvaluationCustomRule]:
    stmt = select(EvaluationCustomRule)
    if topic and topic.strip():
        stmt = stmt.where(
            func.lower(EvaluationCustomRule.topic) == topic.strip().lower()
        )
    stmt = stmt.order_by(
        EvaluationCustomRule.topic.asc(),
        EvaluationCustomRule.w2v_threshold.asc(),
        EvaluationCustomRule.ft_threshold.asc(),
        EvaluationCustomRule.glove_threshold.asc(),
    )
    return list(db.scalars(stmt).all())


def get_custom_rule_by_id(
    db: Session, rule_id: int
) -> EvaluationCustomRule | None:
    return db.get(EvaluationCustomRule, rule_id)


def find_matching_custom_rule(
    db: Session,
    topic: str,
    w2v_t: float,
    ft_t: float,
    gv_t: float,
    *,
    tol: float = 1e-4,
) -> EvaluationCustomRule | None:
    candidates = list_custom_rules(db, topic=topic)
    for row in candidates:
        if (
            abs(row.w2v_threshold - w2v_t) < tol
            and abs(row.ft_threshold - ft_t) < tol
            and abs(row.glove_threshold - gv_t) < tol
        ):
            return row
    return None


def create_or_update_custom_rule(
    db: Session,
    data: dict[str, Any],
    *,
    user_id: int | None,
) -> tuple[EvaluationCustomRule, bool]:
    """Upsert custom rule by (topic, w2v_t, ft_t, glove_t). Returns (row, created)."""
    topic = str(data["topic"]).strip()
    w2v_t = round(float(data["w2v_threshold"]), 4)
    ft_t = round(float(data["ft_threshold"]), 4)
    gv_t = round(float(data["glove_threshold"]), 4)

    existing = find_matching_custom_rule(db, topic, w2v_t, ft_t, gv_t)
    now = datetime.now(timezone.utc)
    if existing:
        existing.precision = round(float(data["precision"]), 4)
        existing.recall = round(float(data["recall"]), 4)
        existing.f1_score = round(float(data["f1_score"]), 4)
        existing.tp = int(data["tp"])
        existing.fp = int(data["fp"])
        existing.fn = int(data["fn"])
        existing.notes = data.get("notes")
        existing.updated_at = now
        existing.updated_by_id = user_id
        db.commit()
        db.refresh(existing)
        return existing, False

    row = EvaluationCustomRule(
        topic=topic,
        w2v_threshold=w2v_t,
        ft_threshold=ft_t,
        glove_threshold=gv_t,
        precision=round(float(data["precision"]), 4),
        recall=round(float(data["recall"]), 4),
        f1_score=round(float(data["f1_score"]), 4),
        tp=int(data["tp"]),
        fp=int(data["fp"]),
        fn=int(data["fn"]),
        notes=data.get("notes"),
        created_at=now,
        updated_at=now,
        updated_by_id=user_id,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row, True


def update_custom_rule(
    db: Session,
    rule: EvaluationCustomRule,
    data: dict[str, Any],
    *,
    user_id: int | None,
) -> EvaluationCustomRule:
    for field in ("topic", "notes"):
        if field in data and data[field] is not None:
            setattr(rule, field, str(data[field]).strip() if field == "topic" else data[field])
    for field in (
        "w2v_threshold",
        "ft_threshold",
        "glove_threshold",
        "precision",
        "recall",
        "f1_score",
    ):
        if field in data and data[field] is not None:
            setattr(rule, field, round(float(data[field]), 4))
    for field in ("tp", "fp", "fn"):
        if field in data and data[field] is not None:
            setattr(rule, field, int(data[field]))
    rule.updated_at = datetime.now(timezone.utc)
    rule.updated_by_id = user_id
    db.commit()
    db.refresh(rule)
    return rule


def delete_custom_rule(db: Session, rule: EvaluationCustomRule) -> None:
    db.delete(rule)
    db.commit()


def bulk_upsert_custom_rules(
    db: Session,
    rows: list[dict[str, Any]],
    *,
    user_id: int | None,
) -> dict[str, int]:
    inserted = 0
    updated = 0
    for item in rows:
        _, created = create_or_update_custom_rule(db, item, user_id=user_id)
        if created:
            inserted += 1
        else:
            updated += 1
    return {"inserted": inserted, "updated": updated, "total": inserted + updated}

