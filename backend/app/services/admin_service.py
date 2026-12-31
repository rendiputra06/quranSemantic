"""Admin dashboard, user management, and semantic model operations service."""
from __future__ import annotations

import math
import time

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.stopword_config import StopwordConfig
from app.models.user import User
from app.repositories import audit_repo, quran_repo, settings_repo, user_repo
from app.schemas.admin import (
    AuditLogItem,
    AuditLogPage,
    ControlledManifestOut,
    CreateUserRequest,
    DashboardStats,
    ModelBuildJobStatus,
    ModelsOverviewResponse,
    PretrainedSourceInfo,
    RecentSearchItem,
    SearchSettingsOut,
    SearchSettingsUpdateRequest,
    TestBenchEngineResult,
    TestBenchResponse,
    TestBenchTopHit,
    TrainingCorpusFileInfo,
    UpdateUserRequest,
)
from app.schemas.search import SemanticModelInfo
from app.services import semantic_builder, semantic_search_service
from app.services.model_job_service import model_build_manager
from app.services.semantic_registry import BASE_MODEL_IDS, MODEL_DEFAULTS, semantic_registry


def get_dashboard_stats(db: Session) -> DashboardStats:
    counts = quran_repo.get_corpus_counts(db)
    user_count, active_user_count = user_repo.count_users(db)
    total_searches = audit_repo.count_searches(db)
    recent_searches = audit_repo.list_recent_searches(db, limit=10)
    recent_logs, _ = audit_repo.list_audit_logs(db, page=1, page_size=10)

    return DashboardStats(
        surah_count=counts["total_surahs"],
        verse_count=counts["total_verses"],
        user_count=user_count,
        active_user_count=active_user_count,
        total_searches=total_searches,
        semantic_models=semantic_search_service.get_available_models(),
        recent_searches=[RecentSearchItem.model_validate(item) for item in recent_searches],
        recent_audit_logs=[AuditLogItem.model_validate(item) for item in recent_logs],
    )


def reload_semantic_models(
    db: Session, *, actor: User, client_ip: str
) -> list[SemanticModelInfo]:
    semantic_registry.reload()
    models = semantic_search_service.get_available_models()
    ready_ids = [m.id for m in models if m.ready and m.id != "multiview"]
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
    manifest_raw = semantic_builder.get_controlled_manifest()
    controlled_manifest = (
        ControlledManifestOut(**manifest_raw) if manifest_raw else None
    )
    stopwords_updated_at = None
    try:
        sw_row = db.get(StopwordConfig, 1)
        if sw_row is not None:
            stopwords_updated_at = sw_row.updated_at
    except Exception:
        stopwords_updated_at = None

    return ModelsOverviewResponse(
        semantic_models=semantic_search_service.get_available_models(),
        build_job=ModelBuildJobStatus(**model_build_manager.get_status()),
        pretrained_sources=[
            PretrainedSourceInfo(**item)
            for item in semantic_builder.get_pretrained_sources_status()
        ],
        controlled_manifest=controlled_manifest,
        training_corpus_files=[
            TrainingCorpusFileInfo(**item)
            for item in semantic_builder.get_training_corpus_files()
        ],
        stopwords_updated_at=stopwords_updated_at,
    )


def start_models_rebuild(
    db: Session,
    target: str,
    *,
    source: str = "auto",
    actor: User,
    client_ip: str,
) -> ModelBuildJobStatus:
    job = model_build_manager.start_rebuild(
        target,
        source=source,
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
        details={"target": target, "source": source},
        ip_address=client_ip,
    )
    return ModelBuildJobStatus(**job)


def get_models_rebuild_status() -> ModelBuildJobStatus:
    return ModelBuildJobStatus(**model_build_manager.get_status())


def run_test_bench(db: Session, query: str) -> TestBenchResponse:
    """Compare all semantic models and Multi-View on one query without logging to search_logs."""
    cfg = settings_repo.get_or_create_search_settings(db)
    engines: list[TestBenchEngineResult] = []

    # 1. Base semantic models
    thresholds = {
        "word2vec": cfg.threshold_word2vec,
        "fasttext": cfg.threshold_fasttext,
        "glove": cfg.threshold_glove,
    }
    raw_maps: dict[str, dict[int, float]] = {}
    matched_by_model: dict[str, list[str]] = {}
    oov_by_model: dict[str, list[str]] = {}
    for mid in BASE_MODEL_IDS:
        t1 = time.perf_counter()
        thres = thresholds[mid]
        try:
            vids, scores, matched, oov = semantic_registry.score_query(mid, query)
            matched_by_model[mid] = matched
            oov_by_model[mid] = oov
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
                    matched_tokens=matched,
                    oov_tokens=oov,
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

    # 2. Multi-View across ready base models
    t2 = time.perf_counter()
    mv_thres = cfg.threshold_multiview
    if len(raw_maps) == 3:
        mv_matched: list[str] = []
        seen_matched: set[str] = set()
        for mid in BASE_MODEL_IDS:
            for tok in matched_by_model.get(mid, []):
                if tok not in seen_matched:
                    seen_matched.add(tok)
                    mv_matched.append(tok)
        mv_oov: list[str] = []
        seen_oov: set[str] = set()
        for mid in BASE_MODEL_IDS:
            for tok in oov_by_model.get(mid, []):
                if tok not in seen_matched and tok not in seen_oov:
                    seen_oov.add(tok)
                    mv_oov.append(tok)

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
            if score >= mv_thres:
                combined.append((vid, score))
        combined.sort(key=lambda kv: kv[1], reverse=True)
        top_meta = quran_repo.get_verses_by_ids(db, [vid for vid, _ in combined[:3]])
        engines.append(
            TestBenchEngineResult(
                engine_id="multiview",
                engine_name="Multi-View (3 Model)",
                ready=True,
                total_hits=len(combined),
                duration_ms=round((time.perf_counter() - t2) * 1000, 2),
                threshold_used=mv_thres,
                matched_tokens=mv_matched,
                oov_tokens=mv_oov,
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
                engine_id="multiview",
                engine_name="Multi-View (3 Model)",
                ready=False,
                total_hits=0,
                duration_ms=round((time.perf_counter() - t2) * 1000, 2),
                threshold_used=mv_thres,
                error="Memerlukan ketiga model dasar siap.",
            )
        )

    return TestBenchResponse(query=query, engines=engines)

