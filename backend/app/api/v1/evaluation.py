"""Evaluation V1 API endpoints (public read & trial run, RBAC+CSRF admin CRUD & persistence)."""
from __future__ import annotations

import re

from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    Path,
    Query,
    Request,
    UploadFile,
    status,
)
from sqlalchemy.orm import Session

from app.api.deps import get_optional_user, require_admin, verify_csrf
from app.core.config import get_settings
from app.core.database import get_db
from app.core.rate_limit import rate_limit
from app.core.security import verify_csrf_token
from app.models.user import User
from app.repositories import audit_repo, evaluation_repo, quran_repo
from app.schemas.common import ApiResponse
from app.schemas.evaluation import (
    CustomRuleBulkImportRequest,
    CustomRuleBulkImportResponse,
    CustomRuleCreate,
    CustomRuleOut,
    CustomRuleUpdate,
    EvaluationAdvancedRunRequest,
    EvaluationAdvancedRunResponse,
    EvaluationLogOut,
    EvaluationQueryCreate,
    EvaluationQueryOut,
    EvaluationQueryUpdate,
    EvaluationRunRequest,
    EvaluationRunResponse,
    RelevantVerseCreate,
    RelevantVerseItem,
    RelevantVersesImportRequest,
    RelevantVersesImportResponse,
    RelevantVersesPageOut,
    SavedEvaluationResultOut,
    ThresholdSweepRequest,
    ThresholdSweepResponse,
    VerseBatchItem,
    VerseBatchRequest,
    XlsxParseResponse,
    XlsxSheetPreview,
)
from app.services import evaluation_service
from app.services.xlsx_parser import MAX_XLSX_BYTES, parse_xlsx_bytes

router = APIRouter(prefix="/evaluation", tags=["evaluation"])

_REF_CLEAN_RE = re.compile(r"^(?:qs\.?\s*)?(\d{1,3})\s*:\s*(\d{1,3})$", re.IGNORECASE)


def _normalize_verse_ref(raw: str) -> str | None:
    match = _REF_CLEAN_RE.match(raw.strip())
    if not match:
        return None
    s_num, v_num = int(match.group(1)), int(match.group(2))
    if not (1 <= s_num <= 114 and 1 <= v_num <= 286):
        return None
    return f"{s_num}:{v_num}"


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else ""


# --- Public Read Endpoints ---


@router.get(
    "/queries",
    response_model=ApiResponse[list[EvaluationQueryOut]],
    dependencies=[Depends(rate_limit("eval_read", 60, 60))],
)
def list_queries(db: Session = Depends(get_db)) -> ApiResponse[list[EvaluationQueryOut]]:
    rows = evaluation_repo.list_queries_with_stats(db)
    return ApiResponse(data=[EvaluationQueryOut(**row) for row in rows])


@router.get(
    "/queries/{query_id}/relevant-verses",
    response_model=ApiResponse[RelevantVersesPageOut],
    dependencies=[Depends(rate_limit("eval_read", 60, 60))],
)
def list_relevant_verses(
    query_id: int = Path(..., ge=1),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=50),
    db: Session = Depends(get_db),
) -> ApiResponse[RelevantVersesPageOut]:
    query = evaluation_repo.get_query_by_id(db, query_id)
    if not query:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Query evaluasi tidak ditemukan.",
        )
    all_refs = evaluation_repo.get_all_relevant_refs(db, query_id)
    rows, total = evaluation_repo.list_relevant_verses_paginated(
        db, query_id, offset=offset, limit=limit
    )
    meta_map = quran_repo.get_verses_by_refs(db, [r.verse_ref for r in rows])

    items: list[RelevantVerseItem] = []
    for r in rows:
        meta = meta_map.get(r.verse_ref)
        items.append(
            RelevantVerseItem(
                id=r.id,
                verse_ref=r.verse_ref,
                surah_number=meta["surah_number"] if meta else None,
                surah_name_latin=meta["surah_name_latin"] if meta else None,
                verse_number=meta["verse_number"] if meta else None,
                arabic_text=meta["arabic_text"] if meta else None,
                translation_id=meta["translation_id"] if meta else None,
            )
        )

    return ApiResponse(
        data=RelevantVersesPageOut(
            query_id=query_id,
            total=total,
            offset=offset,
            limit=limit,
            refs=all_refs,
            items=items,
        )
    )


@router.get(
    "/queries/{query_id}/results",
    response_model=ApiResponse[list[SavedEvaluationResultOut]],
    dependencies=[Depends(rate_limit("eval_read", 60, 60))],
)
def get_latest_results(
    query_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
) -> ApiResponse[list[SavedEvaluationResultOut]]:
    if not evaluation_repo.get_query_by_id(db, query_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Query evaluasi tidak ditemukan.",
        )
    rows = evaluation_repo.get_latest_results_by_query(db, query_id)
    return ApiResponse(
        data=[
            SavedEvaluationResultOut(
                id=r.id,
                method=r.method,
                label=r.label,
                threshold_used=r.threshold_used,
                result_limit=r.result_limit,
                true_positive=r.true_positive,
                false_positive=r.false_positive,
                false_negative=r.false_negative,
                precision=r.precision,
                recall=r.recall,
                f1=r.f1,
                exec_time_ms=r.exec_time_ms,
                total_relevant=r.total_relevant,
                total_found=r.total_found,
                evaluated_at=r.evaluated_at,
            )
            for r in rows
        ]
    )


@router.get(
    "/queries/{query_id}/logs",
    response_model=ApiResponse[list[EvaluationLogOut]],
    dependencies=[Depends(rate_limit("eval_read", 60, 60))],
)
def get_evaluation_logs(
    query_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
) -> ApiResponse[list[EvaluationLogOut]]:
    if not evaluation_repo.get_query_by_id(db, query_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Query evaluasi tidak ditemukan.",
        )
    rows = evaluation_repo.get_logs_by_query(db, query_id)
    return ApiResponse(
        data=[
            EvaluationLogOut(
                id=r.id,
                method=r.method,
                old_f1=r.old_f1,
                new_f1=r.new_f1,
                changed_at=r.changed_at,
            )
            for r in rows
        ]
    )


@router.post(
    "/verses/batch",
    response_model=ApiResponse[list[VerseBatchItem]],
    dependencies=[Depends(rate_limit("eval_read", 60, 60))],
)
def get_verses_batch(
    payload: VerseBatchRequest,
    db: Session = Depends(get_db),
) -> ApiResponse[list[VerseBatchItem]]:
    normalized: list[str] = []
    seen: set[str] = set()
    for raw in payload.refs:
        ref = _normalize_verse_ref(raw)
        if ref and ref not in seen:
            seen.add(ref)
            normalized.append(ref)

    meta_map = quran_repo.get_verses_by_refs(db, normalized)
    items: list[VerseBatchItem] = []
    for ref in normalized:
        meta = meta_map.get(ref)
        if not meta:
            continue
        items.append(
            VerseBatchItem(
                verse_ref=ref,
                surah_number=meta["surah_number"],
                surah_name_arabic=meta["surah_name_arabic"],
                surah_name_latin=meta["surah_name_latin"],
                verse_number=meta["verse_number"],
                arabic_text=meta["arabic_text"],
                translation_id=meta["translation_id"],
            )
        )
    return ApiResponse(data=items)


# --- Evaluation Run (public in-memory, admin CSRF-verified persistence) ---


@router.post(
    "/queries/{query_id}/run",
    response_model=ApiResponse[EvaluationRunResponse],
    dependencies=[Depends(rate_limit("eval_run", 15, 60))],
)
def run_evaluation(
    request: Request,
    payload: EvaluationRunRequest,
    query_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> ApiResponse[EvaluationRunResponse]:
    should_persist = False
    if payload.save_results and user is not None and user.role == "admin":
        settings = get_settings()
        cookie_token = request.cookies.get(settings.csrf_cookie_name)
        header_token = request.headers.get(settings.csrf_header_name)
        if not verify_csrf_token(cookie_token, header_token):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Token CSRF tidak valid atau tidak ditemukan.",
            )
        should_persist = True

    data = evaluation_service.run_evaluation(
        db,
        query_id,
        payload,
        persist=should_persist,
        user_id=user.id if (should_persist and user) else None,
    )

    if should_persist and user is not None and data.saved:
        audit_repo.record_audit_log(
            db,
            action="evaluation.run",
            actor_id=user.id,
            actor_username=user.username,
            target_type="evaluation_query",
            target_id=str(query_id),
            details={
                "query_text": data.query_text,
                "methods_succeeded": data.summary.methods_succeeded,
                "methods_failed": data.summary.methods_failed,
                "best_method": data.summary.best_method,
                "best_f1": data.summary.best_f1,
            },
            ip_address=_client_ip(request),
        )

    return ApiResponse(data=data)


# --- Admin CRUD Endpoints (RBAC + CSRF + Audit) ---


@router.post(
    "/queries",
    response_model=ApiResponse[EvaluationQueryOut],
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
def create_query(
    request: Request,
    payload: EvaluationQueryCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> ApiResponse[EvaluationQueryOut]:
    text_clean = payload.text.strip()
    if not text_clean:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Teks query evaluasi wajib diisi.",
        )
    if evaluation_repo.get_query_by_text(db, text_clean):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Query evaluasi '{text_clean}' sudah ada.",
        )
    row = evaluation_repo.create_query(db, text_clean, created_by_id=admin.id)
    audit_repo.record_audit_log(
        db,
        action="evaluation.query_create",
        actor_id=admin.id,
        actor_username=admin.username,
        target_type="evaluation_query",
        target_id=str(row.id),
        details={"text": row.text},
        ip_address=_client_ip(request),
    )
    return ApiResponse(
        data=EvaluationQueryOut(
            id=row.id,
            text=row.text,
            created_at=row.created_at,
            relevant_count=0,
            last_evaluated_at=None,
        )
    )


@router.patch(
    "/queries/{query_id}",
    response_model=ApiResponse[EvaluationQueryOut],
    dependencies=[Depends(verify_csrf)],
)
def update_query(
    request: Request,
    payload: EvaluationQueryUpdate,
    query_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> ApiResponse[EvaluationQueryOut]:
    row = evaluation_repo.get_query_by_id(db, query_id)
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Query evaluasi tidak ditemukan.",
        )
    text_clean = payload.text.strip()
    if not text_clean:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Teks query evaluasi wajib diisi.",
        )
    existing = evaluation_repo.get_query_by_text(db, text_clean)
    if existing and existing.id != row.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Query evaluasi '{text_clean}' sudah digunakan.",
        )
    old_text = row.text
    row = evaluation_repo.update_query(db, row, text_clean)
    audit_repo.record_audit_log(
        db,
        action="evaluation.query_update",
        actor_id=admin.id,
        actor_username=admin.username,
        target_type="evaluation_query",
        target_id=str(row.id),
        details={"old_text": old_text, "new_text": row.text},
        ip_address=_client_ip(request),
    )
    stats = next(
        (q for q in evaluation_repo.list_queries_with_stats(db) if q["id"] == row.id),
        None,
    )
    return ApiResponse(
        data=EvaluationQueryOut(**stats)
        if stats
        else EvaluationQueryOut(
            id=row.id,
            text=row.text,
            created_at=row.created_at,
            relevant_count=0,
            last_evaluated_at=None,
        )
    )


@router.delete(
    "/queries/{query_id}",
    response_model=ApiResponse[dict[str, str]],
    dependencies=[Depends(verify_csrf)],
)
def delete_query(
    request: Request,
    query_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> ApiResponse[dict[str, str]]:
    row = evaluation_repo.get_query_by_id(db, query_id)
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Query evaluasi tidak ditemukan.",
        )
    deleted_text = row.text
    evaluation_repo.delete_query(db, row)
    audit_repo.record_audit_log(
        db,
        action="evaluation.query_delete",
        actor_id=admin.id,
        actor_username=admin.username,
        target_type="evaluation_query",
        target_id=str(query_id),
        details={"text": deleted_text},
        ip_address=_client_ip(request),
    )
    return ApiResponse(data={"message": f"Query '{deleted_text}' berhasil dihapus."})


@router.post(
    "/queries/{query_id}/relevant-verses",
    response_model=ApiResponse[RelevantVerseItem],
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
def add_relevant_verse(
    request: Request,
    payload: RelevantVerseCreate,
    query_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> ApiResponse[RelevantVerseItem]:
    if not evaluation_repo.get_query_by_id(db, query_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Query evaluasi tidak ditemukan.",
        )
    ref = _normalize_verse_ref(payload.verse_ref)
    if not ref:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Format referensi ayat tidak valid. Gunakan surah:ayat (contoh: 2:255).",
        )
    existing_map = quran_repo.get_verses_by_refs(db, [ref])
    if ref not in existing_map:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Ayat {ref} tidak ditemukan di basis data Al-Quran.",
        )
    row = evaluation_repo.add_relevant_verse(db, query_id, ref)
    if not row:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Ayat {ref} sudah terdaftar pada query ini.",
        )
    meta = existing_map[ref]
    audit_repo.record_audit_log(
        db,
        action="evaluation.verse_add",
        actor_id=admin.id,
        actor_username=admin.username,
        target_type="evaluation_query",
        target_id=str(query_id),
        details={"verse_ref": ref},
        ip_address=_client_ip(request),
    )
    return ApiResponse(
        data=RelevantVerseItem(
            id=row.id,
            verse_ref=row.verse_ref,
            surah_number=meta["surah_number"],
            surah_name_latin=meta["surah_name_latin"],
            verse_number=meta["verse_number"],
            arabic_text=meta["arabic_text"],
            translation_id=meta["translation_id"],
        )
    )


@router.delete(
    "/relevant-verses/{verse_id}",
    response_model=ApiResponse[dict[str, str]],
    dependencies=[Depends(verify_csrf)],
)
def delete_relevant_verse(
    request: Request,
    verse_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> ApiResponse[dict[str, str]]:
    row = evaluation_repo.get_relevant_verse_by_id(db, verse_id)
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ayat relevan tidak ditemukan.",
        )
    qid, ref = row.query_id, row.verse_ref
    evaluation_repo.delete_relevant_verse(db, row)
    audit_repo.record_audit_log(
        db,
        action="evaluation.verse_delete",
        actor_id=admin.id,
        actor_username=admin.username,
        target_type="evaluation_query",
        target_id=str(qid),
        details={"verse_ref": ref},
        ip_address=_client_ip(request),
    )
    return ApiResponse(data={"message": f"Ayat {ref} berhasil dihapus."})


@router.post(
    "/queries/{query_id}/relevant-verses/import",
    response_model=ApiResponse[RelevantVersesImportResponse],
    dependencies=[Depends(verify_csrf)],
)
def import_relevant_verses(
    request: Request,
    payload: RelevantVersesImportRequest,
    query_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> ApiResponse[RelevantVersesImportResponse]:
    if not evaluation_repo.get_query_by_id(db, query_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Query evaluasi tidak ditemukan.",
        )

    normalized: list[str] = []
    invalid_format = 0
    for raw in payload.refs:
        ref = _normalize_verse_ref(raw)
        if not ref:
            invalid_format += 1
        else:
            normalized.append(ref)

    existing_quran = quran_repo.get_existing_verse_refs(db, normalized)
    valid_existing = [ref for ref in normalized if ref in existing_quran]
    not_found = len(normalized) - len(valid_existing)

    stats = evaluation_repo.add_relevant_verses_batch(db, query_id, valid_existing)
    audit_repo.record_audit_log(
        db,
        action="evaluation.verses_import",
        actor_id=admin.id,
        actor_username=admin.username,
        target_type="evaluation_query",
        target_id=str(query_id),
        details={
            **stats,
            "invalid_format": invalid_format,
            "not_found_in_quran": not_found,
        },
        ip_address=_client_ip(request),
    )
    return ApiResponse(
        data=RelevantVersesImportResponse(
            existing_before=stats["existing_before"],
            inserted=stats["inserted"],
            duplicates=stats["duplicates"],
            invalid_format=invalid_format,
            not_found_in_quran=not_found,
            total_after=stats["total_after"],
        )
    )


@router.post(
    "/parse-xlsx",
    response_model=ApiResponse[XlsxParseResponse],
    dependencies=[Depends(verify_csrf)],
)
async def parse_xlsx_upload(
    file: UploadFile = File(...),
    _admin: User = Depends(require_admin),
) -> ApiResponse[XlsxParseResponse]:
    filename = file.filename or "upload.xlsx"
    if not filename.lower().endswith(".xlsx"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Format file tidak didukung. Gunakan file Excel .xlsx.",
        )
    raw = await file.read(MAX_XLSX_BYTES + 1)
    sheets = parse_xlsx_bytes(raw)
    return ApiResponse(
        data=XlsxParseResponse(
            filename=filename,
            sheets=[XlsxSheetPreview(**s) for s in sheets],
        )
    )


@router.post(
    "/queries/{query_id}/relevant-verses/reset",
    response_model=ApiResponse[dict[str, object]],
    dependencies=[Depends(verify_csrf)],
)
def reset_relevant_verses(
    request: Request,
    query_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> ApiResponse[dict[str, object]]:
    if not evaluation_repo.get_query_by_id(db, query_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Query evaluasi tidak ditemukan.",
        )
    deleted_count = evaluation_repo.reset_relevant_verses(db, query_id)
    audit_repo.record_audit_log(
        db,
        action="evaluation.verses_reset",
        actor_id=admin.id,
        actor_username=admin.username,
        target_type="evaluation_query",
        target_id=str(query_id),
        details={"deleted_count": deleted_count},
        ip_address=_client_ip(request),
    )
    return ApiResponse(
        data={
            "deleted_count": deleted_count,
            "message": f"{deleted_count} ayat relevan berhasil direset.",
        }
    )


# --- V3 / V4 / V5 Advanced Evaluation, Threshold Sweep, & Custom Rules ---


@router.post(
    "/queries/{query_id}/run-advanced",
    response_model=ApiResponse[EvaluationAdvancedRunResponse],
    dependencies=[Depends(rate_limit("eval_run_adv", 40, 60))],
)
def run_evaluation_advanced(
    request: Request,
    payload: EvaluationAdvancedRunRequest,
    query_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> ApiResponse[EvaluationAdvancedRunResponse]:
    should_persist = False
    if payload.save_results and user is not None and user.role == "admin":
        settings = get_settings()
        cookie_token = request.cookies.get(settings.csrf_cookie_name)
        header_token = request.headers.get(settings.csrf_header_name)
        if not verify_csrf_token(cookie_token, header_token):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Token CSRF tidak valid atau tidak ditemukan.",
            )
        should_persist = True

    data = evaluation_service.run_evaluation_advanced(
        db,
        query_id,
        payload,
        persist=should_persist,
        user_id=user.id if (should_persist and user) else None,
    )

    if should_persist and user is not None and data.saved:
        audit_repo.record_audit_log(
            db,
            action="evaluation.run_advanced",
            actor_id=user.id,
            actor_username=user.username,
            target_type="evaluation_query",
            target_id=str(query_id),
            details={
                "query_text": data.query_text,
                "multiview_method": payload.multiview_config.method,
                "apply_custom_override": payload.apply_custom_override,
                "is_overridden": data.is_overridden,
                "best_method": data.summary.best_method,
                "best_f1": data.summary.best_f1,
            },
            ip_address=_client_ip(request),
        )

    return ApiResponse(data=data)


@router.post(
    "/queries/{query_id}/compare-thresholds",
    response_model=ApiResponse[ThresholdSweepResponse],
    dependencies=[Depends(rate_limit("eval_sweep", 20, 60))],
)
def compare_thresholds_route(
    payload: ThresholdSweepRequest,
    query_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
) -> ApiResponse[ThresholdSweepResponse]:
    data = evaluation_service.compare_thresholds(db, query_id, payload)
    return ApiResponse(data=data)


def _to_custom_rule_out(row) -> CustomRuleOut:
    return CustomRuleOut(
        id=row.id,
        topic=row.topic,
        w2v_threshold=row.w2v_threshold,
        ft_threshold=row.ft_threshold,
        glove_threshold=row.glove_threshold,
        precision=row.precision,
        recall=row.recall,
        f1_score=row.f1_score,
        tp=row.tp,
        fp=row.fp,
        fn=row.fn,
        notes=row.notes,
        updated_at=row.updated_at,
    )


@router.get(
    "/custom-rules",
    response_model=ApiResponse[list[CustomRuleOut]],
    dependencies=[Depends(rate_limit("eval_read", 60, 60))],
)
def list_custom_rules(
    topic: str | None = Query(default=None, max_length=255),
    db: Session = Depends(get_db),
) -> ApiResponse[list[CustomRuleOut]]:
    rows = evaluation_repo.list_custom_rules(db, topic=topic)
    return ApiResponse(data=[_to_custom_rule_out(r) for r in rows])


@router.post(
    "/custom-rules",
    response_model=ApiResponse[CustomRuleOut],
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
def create_custom_rule(
    request: Request,
    payload: CustomRuleCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> ApiResponse[CustomRuleOut]:
    row, created = evaluation_repo.create_or_update_custom_rule(
        db, payload.model_dump(), user_id=admin.id
    )
    audit_repo.record_audit_log(
        db,
        action="evaluation.custom_rule_create" if created else "evaluation.custom_rule_update",
        actor_id=admin.id,
        actor_username=admin.username,
        target_type="evaluation_custom_rule",
        target_id=str(row.id),
        details={
            "topic": row.topic,
            "w2v": row.w2v_threshold,
            "ft": row.ft_threshold,
            "glove": row.glove_threshold,
            "f1": row.f1_score,
        },
        ip_address=_client_ip(request),
    )
    return ApiResponse(data=_to_custom_rule_out(row))


@router.patch(
    "/custom-rules/{rule_id}",
    response_model=ApiResponse[CustomRuleOut],
    dependencies=[Depends(verify_csrf)],
)
def update_custom_rule_route(
    request: Request,
    payload: CustomRuleUpdate,
    rule_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> ApiResponse[CustomRuleOut]:
    row = evaluation_repo.get_custom_rule_by_id(db, rule_id)
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Aturan baseline tidak ditemukan.",
        )
    row = evaluation_repo.update_custom_rule(
        db, row, payload.model_dump(exclude_unset=True), user_id=admin.id
    )
    audit_repo.record_audit_log(
        db,
        action="evaluation.custom_rule_update",
        actor_id=admin.id,
        actor_username=admin.username,
        target_type="evaluation_custom_rule",
        target_id=str(row.id),
        details={"topic": row.topic, "f1": row.f1_score},
        ip_address=_client_ip(request),
    )
    return ApiResponse(data=_to_custom_rule_out(row))


@router.delete(
    "/custom-rules/{rule_id}",
    response_model=ApiResponse[dict[str, str]],
    dependencies=[Depends(verify_csrf)],
)
def delete_custom_rule_route(
    request: Request,
    rule_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> ApiResponse[dict[str, str]]:
    row = evaluation_repo.get_custom_rule_by_id(db, rule_id)
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Aturan baseline tidak ditemukan.",
        )
    topic = row.topic
    evaluation_repo.delete_custom_rule(db, row)
    audit_repo.record_audit_log(
        db,
        action="evaluation.custom_rule_delete",
        actor_id=admin.id,
        actor_username=admin.username,
        target_type="evaluation_custom_rule",
        target_id=str(rule_id),
        details={"topic": topic},
        ip_address=_client_ip(request),
    )
    return ApiResponse(data={"message": f"Aturan baseline '{topic}' berhasil dihapus."})


@router.post(
    "/custom-rules/bulk-import",
    response_model=ApiResponse[CustomRuleBulkImportResponse],
    dependencies=[Depends(verify_csrf)],
)
def bulk_import_custom_rules(
    request: Request,
    payload: CustomRuleBulkImportRequest,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> ApiResponse[CustomRuleBulkImportResponse]:
    stats = evaluation_repo.bulk_upsert_custom_rules(
        db, [r.model_dump() for r in payload.rules], user_id=admin.id
    )
    audit_repo.record_audit_log(
        db,
        action="evaluation.custom_rule_bulk_import",
        actor_id=admin.id,
        actor_username=admin.username,
        target_type="evaluation_custom_rule",
        target_id="bulk",
        details=stats,
        ip_address=_client_ip(request),
    )
    return ApiResponse(data=CustomRuleBulkImportResponse(**stats))

