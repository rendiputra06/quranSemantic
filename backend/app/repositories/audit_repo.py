"""Audit log and search log repository."""
from __future__ import annotations

import json
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.search_log import SearchLog


def record_audit_log(
    db: Session,
    *,
    action: str,
    actor_id: int | None = None,
    actor_username: str = "anonymous",
    target_type: str | None = None,
    target_id: str | None = None,
    details: dict[str, Any] | None = None,
    ip_address: str = "",
) -> AuditLog:
    entry = AuditLog(
        actor_id=actor_id,
        actor_username=actor_username,
        action=action,
        target_type=target_type,
        target_id=target_id,
        details_json=json.dumps(details, ensure_ascii=False) if details else None,
        ip_address=ip_address,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry


def list_audit_logs(
    db: Session,
    *,
    action: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[AuditLog], int]:
    stmt = select(AuditLog)
    count_stmt = select(func.count(AuditLog.id))
    if action:
        stmt = stmt.where(AuditLog.action == action)
        count_stmt = count_stmt.where(AuditLog.action == action)

    total = int(db.scalar(count_stmt) or 0)
    rows = list(
        db.scalars(
            stmt.order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return rows, total


def record_search_log(
    db: Session,
    *,
    query: str,
    mode: str,
    surah_filter: int | None,
    result_count: int,
    duration_ms: float,
    user_id: int | None,
    ip_hash: str,
) -> SearchLog:
    entry = SearchLog(
        query=query[:200],
        mode=mode,
        surah_filter=surah_filter,
        result_count=result_count,
        duration_ms=round(duration_ms, 2),
        user_id=user_id,
        ip_hash=ip_hash,
    )
    db.add(entry)
    db.commit()
    return entry


def count_searches(db: Session) -> int:
    return int(db.scalar(select(func.count(SearchLog.id))) or 0)


def list_recent_searches(db: Session, limit: int = 10) -> list[SearchLog]:
    return list(
        db.scalars(
            select(SearchLog)
            .order_by(SearchLog.created_at.desc(), SearchLog.id.desc())
            .limit(limit)
        ).all()
    )

