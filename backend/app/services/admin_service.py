"""Admin dashboard, user management, and lexical index service."""
from __future__ import annotations

import math
import time

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.user import User
from app.repositories import audit_repo, quran_repo, settings_repo, user_repo
from app.schemas.admin import (
    AuditLogItem,
    AuditLogPage,
    CreateUserRequest,
    DashboardStats,
    FtsStatus,
    ModelBuildJobStatus,
    ModelsOverviewResponse,
    RebuildIndexResponse,
    RecentSearchItem,
    SearchSettingsOut,
    SearchSettingsUpdateRequest,
    TestBenchEngineResult,
    TestBenchResponse,
    TestBenchTopHit,
    UpdateUserRequest,
)
from app.schemas.search import SemanticModelInfo
from app.services import lexical_search_service, semantic_search_service
from app.services.model_job_service import model_build_manager
from app.services.semantic_registry import BASE_MODEL_IDS, MODEL_DEFAULTS, semantic_registry


def get_dashboard_stats(db: Session) -> DashboardStats:
    fts = quran_repo.get_fts_status(db)
    user_count, active_user_count = user_repo.count_users(db)
    total_searches = audit_repo.count_searches(db)
    recent_searches = audit_repo.list_recent_searches(db, limit=10)
    recent_logs, _ = audit_repo.list_audit_logs(db, page=1, page_size=10)

    return DashboardStats(
        surah_count=fts["total_surahs"],
        verse_count=fts["total_verses"],
        user_count=user_count,
        active_user_count=active_user_count,
        total_searches=total_searches,
        fts_status=FtsStatus(**fts),
        semantic_models=semantic_search_service.get_available_models(),
        recent_searches=[RecentSearchItem.model_validate(item) for item in recent_searches],
        recent_audit_logs=[AuditLogItem.model_validate(item) for item in recent_logs],
    )


def reload_semantic_models(
    db: Session, *, actor: User, client_ip: str
) -> list[SemanticModelInfo]:
    semantic_registry.reload()
    models = semantic_search_service.get_available_models()
    ready_ids = [m.id for m in models if m.ready and m.id != "ensemble"]
    audit_repo.record_audit_log(
        db,
        action="semantic.reload_models",
        actor_id=actor.id,
        actor_username=actor.username,
        target_type="semantic_models",
        target_id=",".join(ready_ids) or "none",
        details={"ready_models": ready_ids},
        ip_address=client_ip,
    )
    return models


def rebuild_lexical_index(
    db: Session, *, actor: User, client_ip: str
) -> RebuildIndexResponse:
    started = time.perf_counter()
    indexed = quran_repo.rebuild_fts_index(db)
    status_info = quran_repo.get_fts_status(db)
    duration_ms = round((time.perf_counter() - started) * 1000, 2)

    audit_repo.record_audit_log(
        db,
        action="lexical.rebuild_index",
        actor_id=actor.id,
        actor_username=actor.username,
        target_type="fts_index",
        target_id="verses_fts",
        details={"indexed_verses": indexed, "duration_ms": duration_ms},
        ip_address=client_ip,
    )
    return RebuildIndexResponse(
        indexed_verses=indexed,
        total_verses=status_info["total_verses"],
        duration_ms=duration_ms,
    )


def create_user(
    db: Session,
    payload: CreateUserRequest,
    *,
    actor: User,
    client_ip: str,
) -> User:
    if user_repo.get_by_username(db, payload.username):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username sudah digunakan.",
        )
    if user_repo.get_by_email(db, payload.email):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email sudah terdaftar.",
        )

    user = user_repo.create_user(
        db,
        username=payload.username,
        email=payload.email,
        full_name=payload.full_name,
        password_hash=hash_password(payload.password),
        role=payload.role,
    )
    audit_repo.record_audit_log(
        db,
        action="user.created",
        actor_id=actor.id,
        actor_username=actor.username,
        target_type="user",
        target_id=str(user.id),
        details={"username": user.username, "role": user.role},
        ip_address=client_ip,
    )
    return user


def update_user(
    db: Session,
    user_id: int,
    payload: UpdateUserRequest,
    *,
    actor: User,
    client_ip: str,
) -> User:
    user = user_repo.get_by_id(db, user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pengguna tidak ditemukan.",
        )

    if user.id == actor.id:
        if payload.is_active is False:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Anda tidak dapat menonaktifkan akun Anda sendiri.",
            )
        if payload.role is not None and payload.role != "admin":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Anda tidak dapat menurunkan role admin milik Anda sendiri.",
            )

    changed: dict[str, object] = {}
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
        changed["full_name"] = user.full_name
    if payload.role is not None:
        user.role = payload.role
        changed["role"] = user.role
    if payload.is_active is not None:
        user.is_active = payload.is_active
        changed["is_active"] = user.is_active
    if payload.password is not None:
        user.password_hash = hash_password(payload.password)
        changed["password_reset"] = True

    db.commit()
    db.refresh(user)

    audit_repo.record_audit_log(
        db,
        action="user.updated",
        actor_id=actor.id,
        actor_username=actor.username,
        target_type="user",
        target_id=str(user.id),
        details={"username": user.username, "changes": changed},
        ip_address=client_ip,
    )
    return user


def delete_user(
    db: Session,
    user_id: int,
    *,
    actor: User,
    client_ip: str,
) -> None:
    user = user_repo.get_by_id(db, user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pengguna tidak ditemukan.",
        )
    if user.id == actor.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Anda tidak dapat menghapus akun Anda sendiri.",
        )

    username = user.username
    user_repo.delete_user(db, user)
    audit_repo.record_audit_log(
        db,
        action="user.deleted",
        actor_id=actor.id,
        actor_username=actor.username,
        target_type="user",
        target_id=str(user_id),
        details={"username": username},
        ip_address=client_ip,
    )


def get_audit_logs_page(
    db: Session,
    *,
    action: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> AuditLogPage:
    rows, total = audit_repo.list_audit_logs(
        db, action=action, page=page, page_size=page_size
    )
    total_pages = math.ceil(total / page_size) if total > 0 else 1
    return AuditLogPage(
        items=[AuditLogItem.model_validate(item) for item in rows],
        page=page,
        page_size=page_size,
        total=total,
        total_pages=total_pages,
    )


def get_search_settings(db: Session) -> SearchSettingsOut:
    row = settings_repo.get_or_create_search_settings(db)
    return SearchSettingsOut.model_validate(row)


def update_search_settings(
    db: Session,
    payload: SearchSettingsUpdateRequest,
    *,
    actor: User,
    client_ip: str,
) -> SearchSettingsOut:
    row, changes = settings_repo.update_search_settings(
        db, payload.model_dump(), actor_id=actor.id
    )
    if changes:
        audit_repo.record_audit_log(
            db,
            action="settings.search.updated",
            actor_id=actor.id,
            actor_username=actor.username,
            target_type="search_settings",
            target_id="1",
            details={"changes": changes},
            ip_address=client_ip,
        )
    return SearchSettingsOut.model_validate(row)


def reset_search_settings(
    db: Session, *, actor: User, client_ip: str
) -> SearchSettingsOut:
    row = settings_repo.reset_search_settings(db, actor_id=actor.id)
    audit_repo.record_audit_log(
        db,
        action="settings.search.reset",
        actor_id=actor.id,
        actor_username=actor.username,
        target_type="search_settings",
        target_id="1",
        ip_address=client_ip,
    )
    return SearchSettingsOut.model_validate(row)


def get_models_overview(db: Session) -> ModelsOverviewResponse:
    fts = quran_repo.get_fts_status(db)
    return ModelsOverviewResponse(
        fts_status=FtsStatus(**fts),
        semantic_models=semantic_search_service.get_available_models(),
        build_job=ModelBuildJobStatus(**model_build_manager.get_status()),
    )


def start_models_rebuild(
    db: Session,
    target: str,
    *,
    actor: User,
    client_ip: str,
) -> ModelBuildJobStatus:
    job = model_build_manager.start_rebuild(
        target,
        actor_id=actor.id,
        actor_username=actor.username,
        client_ip=client_ip,
    )
    audit_repo.record_audit_log(
        db,
        action="semantic.rebuild.started",
        actor_id=actor.id,
        actor_username=actor.username,
        target_type="semantic_models",
        target_id=target,
        details={"target": target},
        ip_address=client_ip,
    )
    return ModelBuildJobStatus(**job)


def get_models_rebuild_status() -> ModelBuildJobStatus:
    return ModelBuildJobStatus(**model_build_manager.get_status())


def run_test_bench(db: Session, query: str) -> TestBenchResponse:
    """Compare Lexical FTS5 + all semantic models on one query without logging to search_logs."""
    cfg = settings_repo.get_or_create_search_settings(db)
    engines: list[TestBenchEngineResult] = []

    # 1. Lexical FTS5
    t0 = time.perf_counter()
    try:
        fts_q, _ = lexical_search_service._build_fts_query(query, "all_words")
        rows, total = quran_repo.search_fts(db, fts_query=fts_q, surah_number=None, page=1, page_size=3)
        engines.append(
            TestBenchEngineResult(
                engine_id="lexical",
                engine_name="Leksikal (FTS5)",
                ready=True,
                total_hits=total,
                duration_ms=round((time.perf_counter() - t0) * 1000, 2),
                top_hits=[
                    TestBenchTopHit(
                        ref=f"QS. {r['surah_number']}:{r['verse_number']}",
                        surah_number=r["surah_number"],
                        verse_number=r["verse_number"],
                        surah_name_latin=r["surah_name_latin"],
                    )
                    for r in rows
                ],
            )
        )
    except Exception as exc:
        engines.append(
            TestBenchEngineResult(
                engine_id="lexical",
                engine_name="Leksikal (FTS5)",
                ready=False,
                total_hits=0,
                duration_ms=round((time.perf_counter() - t0) * 1000, 2),
                error=str(getattr(exc, "detail", exc)),
            )
        )

    # 2. Base semantic models
    thresholds = {
        "word2vec": cfg.threshold_word2vec,
        "fasttext": cfg.threshold_fasttext,
        "glove": cfg.threshold_glove,
    }
    raw_maps: dict[str, dict[int, float]] = {}
    for mid in BASE_MODEL_IDS:
        t1 = time.perf_counter()
        thres = thresholds[mid]
        try:
            vids, scores, _, _ = semantic_registry.score_query(mid, query)
            smap = {int(v): float(s) for v, s in zip(vids.tolist(), scores.tolist()) if s > 0.0}
            raw_maps[mid] = smap
            hits_ranked = sorted(
                ((vid, sc) for vid, sc in smap.items() if sc >= thres),
                key=lambda kv: kv[1],
                reverse=True,
            )
            top_meta = quran_repo.get_verses_by_ids(db, [vid for vid, _ in hits_ranked[:3]])
            engines.append(
                TestBenchEngineResult(
                    engine_id=mid,
                    engine_name=MODEL_DEFAULTS[mid]["name"],
                    ready=True,
                    total_hits=len(hits_ranked),
                    duration_ms=round((time.perf_counter() - t1) * 1000, 2),
                    threshold_used=thres,
                    top_hits=[
                        TestBenchTopHit(
                            ref=f"QS. {top_meta[vid]['surah_number']}:{top_meta[vid]['verse_number']}",
                            surah_number=top_meta[vid]["surah_number"],
                            verse_number=top_meta[vid]["verse_number"],
                            surah_name_latin=top_meta[vid]["surah_name_latin"],
                            score=round(sc, 4),
                        )
                        for vid, sc in hits_ranked[:3]
                        if vid in top_meta
                    ],
                )
            )
        except LookupError as exc:
            engines.append(
                TestBenchEngineResult(
                    engine_id=mid,
                    engine_name=MODEL_DEFAULTS[mid]["name"],
                    ready=False,
                    total_hits=0,
                    duration_ms=round((time.perf_counter() - t1) * 1000, 2),
                    threshold_used=thres,
                    error=str(exc),
                )
            )

    # 3. Ensemble across ready base models
    t2 = time.perf_counter()
    ens_thres = cfg.threshold_ensemble
    if len(raw_maps) == 3:
        all_vids: set[int] = set()
        for smap in raw_maps.values():
            all_vids.update(smap.keys())
        combined: list[tuple[int, float]] = []
        for vid in all_vids:
            vals = [raw_maps[m].get(vid, 0.0) for m in BASE_MODEL_IDS]
            active = [v for v in vals if v > 0.0]
            if not active:
                continue
            avg = sum(active) / len(active)
            strong = sum(1 for v in vals if v >= 0.25)
            score = min(avg + (cfg.combo_voting_bonus if strong >= 2 else 0.0), 1.0)
            if score >= ens_thres:
                combined.append((vid, score))
        combined.sort(key=lambda kv: kv[1], reverse=True)
        top_meta = quran_repo.get_verses_by_ids(db, [vid for vid, _ in combined[:3]])
        engines.append(
            TestBenchEngineResult(
                engine_id="ensemble",
                engine_name="Ensemble (3 Model)",
                ready=True,
                total_hits=len(combined),
                duration_ms=round((time.perf_counter() - t2) * 1000, 2),
                threshold_used=ens_thres,
                top_hits=[
                    TestBenchTopHit(
                        ref=f"QS. {top_meta[vid]['surah_number']}:{top_meta[vid]['verse_number']}",
                        surah_number=top_meta[vid]["surah_number"],
                        verse_number=top_meta[vid]["verse_number"],
                        surah_name_latin=top_meta[vid]["surah_name_latin"],
                        score=round(sc, 4),
                    )
                    for vid, sc in combined[:3]
                    if vid in top_meta
                ],
            )
        )
    else:
        engines.append(
            TestBenchEngineResult(
                engine_id="ensemble",
                engine_name="Ensemble (3 Model)",
                ready=False,
                total_hits=0,
                duration_ms=round((time.perf_counter() - t2) * 1000, 2),
                threshold_used=ens_thres,
                error="Memerlukan ketiga model dasar siap.",
            )
        )

    return TestBenchResponse(query=query, engines=engines)

