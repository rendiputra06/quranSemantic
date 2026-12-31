"""Protected Admin API router (default-deny RBAC + CSRF on all mutations)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app.api.deps import require_admin, verify_csrf
from app.core.database import get_db
from app.core.rate_limit import get_client_ip
from app.models.user import User
from app.repositories import user_repo
from app.schemas.admin import (
    AdminAnalyticsResponse,
    AdminEvalDatasetOverview,
    AuditLogPage,
    BenchmarkReportResponse,
    BenchmarkRunAllRequest,
    CreateUserRequest,
    DashboardStats,
    ModelBuildJobStatus,
    ModelBuildRequest,
    ModelsOverviewResponse,
    SearchSettingsOut,
    SearchSettingsUpdateRequest,
    StopwordsConfigOut,
    StopwordsUpdateRequest,
    TestBenchRequest,
    TestBenchResponse,
    TokenizePreviewRequest,
    TokenizePreviewResponse,
    UpdateUserRequest,
)
from app.schemas.auth import UserPublic
from app.schemas.common import ApiResponse
from app.schemas.search import SemanticModelInfo
from app.services import admin_research_service, admin_service

# Enforce admin RBAC centrally across EVERY route in this router
router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_admin)],
)


@router.get("/dashboard", response_model=ApiResponse[DashboardStats])
def get_dashboard(db: Session = Depends(get_db)) -> ApiResponse[DashboardStats]:
    stats = admin_service.get_dashboard_stats(db)
    return ApiResponse(data=stats)


@router.get("/users", response_model=ApiResponse[list[UserPublic]])
def list_users(db: Session = Depends(get_db)) -> ApiResponse[list[UserPublic]]:
    users = user_repo.list_users(db)
    return ApiResponse(data=[UserPublic.model_validate(u) for u in users])


@router.post(
    "/users",
    response_model=ApiResponse[UserPublic],
    status_code=201,
    dependencies=[Depends(verify_csrf)],
)
def create_user(
    payload: CreateUserRequest,
    request: Request,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ApiResponse[UserPublic]:
    user = admin_service.create_user(
        db, payload, actor=actor, client_ip=get_client_ip(request)
    )
    return ApiResponse(
        data=UserPublic.model_validate(user),
        message="Pengguna baru berhasil ditambahkan.",
    )


@router.patch(
    "/users/{user_id}",
    response_model=ApiResponse[UserPublic],
    dependencies=[Depends(verify_csrf)],
)
def update_user(
    user_id: int,
    payload: UpdateUserRequest,
    request: Request,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ApiResponse[UserPublic]:
    user = admin_service.update_user(
        db, user_id, payload, actor=actor, client_ip=get_client_ip(request)
    )
    return ApiResponse(
        data=UserPublic.model_validate(user),
        message="Data pengguna berhasil diperbarui.",
    )


@router.delete(
    "/users/{user_id}",
    response_model=ApiResponse[dict[str, bool]],
    dependencies=[Depends(verify_csrf)],
)
def delete_user(
    user_id: int,
    request: Request,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ApiResponse[dict[str, bool]]:
    admin_service.delete_user(
        db, user_id, actor=actor, client_ip=get_client_ip(request)
    )
    return ApiResponse(
        data={"deleted": True},
        message="Pengguna berhasil dihapus.",
    )


@router.post(
    "/semantic/reload",
    response_model=ApiResponse[list[SemanticModelInfo]],
    dependencies=[Depends(verify_csrf)],
)
def reload_semantic_models(
    request: Request,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ApiResponse[list[SemanticModelInfo]]:
    models = admin_service.reload_semantic_models(
        db, actor=actor, client_ip=get_client_ip(request)
    )
    return ApiResponse(data=models, message="Model semantik (.npz) berhasil dimuat ulang.")


@router.get("/audit-logs", response_model=ApiResponse[AuditLogPage])
def list_audit_logs(
    action: str | None = Query(default=None, max_length=80),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    db: Session = Depends(get_db),
) -> ApiResponse[AuditLogPage]:
    result = admin_service.get_audit_logs_page(
        db, action=action or None, page=page, page_size=page_size
    )
    return ApiResponse(data=result)


@router.get("/search-settings", response_model=ApiResponse[SearchSettingsOut])
def get_search_settings(db: Session = Depends(get_db)) -> ApiResponse[SearchSettingsOut]:
    return ApiResponse(data=admin_service.get_search_settings(db))


@router.put(
    "/search-settings",
    response_model=ApiResponse[SearchSettingsOut],
    dependencies=[Depends(verify_csrf)],
)
def update_search_settings(
    payload: SearchSettingsUpdateRequest,
    request: Request,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ApiResponse[SearchSettingsOut]:
    data = admin_service.update_search_settings(
        db, payload, actor=actor, client_ip=get_client_ip(request)
    )
    return ApiResponse(data=data, message="Pengaturan pencarian berhasil disimpan.")


@router.post(
    "/search-settings/reset",
    response_model=ApiResponse[SearchSettingsOut],
    dependencies=[Depends(verify_csrf)],
)
def reset_search_settings(
    request: Request,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ApiResponse[SearchSettingsOut]:
    data = admin_service.reset_search_settings(
        db, actor=actor, client_ip=get_client_ip(request)
    )
    return ApiResponse(data=data, message="Pengaturan pencarian dikembalikan ke default.")


@router.get("/models/overview", response_model=ApiResponse[ModelsOverviewResponse])
def get_models_overview(
    db: Session = Depends(get_db),
) -> ApiResponse[ModelsOverviewResponse]:
    return ApiResponse(data=admin_service.get_models_overview(db))


@router.post(
    "/models/rebuild",
    response_model=ApiResponse[ModelBuildJobStatus],
    status_code=202,
    dependencies=[Depends(verify_csrf)],
)
def rebuild_semantic_models(
    payload: ModelBuildRequest,
    request: Request,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ApiResponse[ModelBuildJobStatus]:
    job = admin_service.start_models_rebuild(
        db,
        payload.target,
        source=payload.source,
        actor=actor,
        client_ip=get_client_ip(request),
    )
    return ApiResponse(data=job, message="Proses rebuild model dimulai di latar belakang.")


@router.get(
    "/models/rebuild/status", response_model=ApiResponse[ModelBuildJobStatus]
)
def get_models_rebuild_status() -> ApiResponse[ModelBuildJobStatus]:
    return ApiResponse(data=admin_service.get_models_rebuild_status())


@router.post(
    "/models/test-bench",
    response_model=ApiResponse[TestBenchResponse],
    dependencies=[Depends(verify_csrf)],
)
def run_models_test_bench(
    payload: TestBenchRequest,
    db: Session = Depends(get_db),
) -> ApiResponse[TestBenchResponse]:
    return ApiResponse(data=admin_service.run_test_bench(db, payload.query))


@router.get(
    "/evaluation/dataset",
    response_model=ApiResponse[AdminEvalDatasetOverview],
)
def get_evaluation_dataset(
    db: Session = Depends(get_db),
) -> ApiResponse[AdminEvalDatasetOverview]:
    return ApiResponse(data=admin_research_service.get_evaluation_dataset_overview(db))


@router.get(
    "/evaluation/benchmark-report",
    response_model=ApiResponse[BenchmarkReportResponse],
)
def get_benchmark_report(
    db: Session = Depends(get_db),
) -> ApiResponse[BenchmarkReportResponse]:
    return ApiResponse(data=admin_research_service.get_benchmark_report(db))


@router.post(
    "/evaluation/benchmark-run-all",
    response_model=ApiResponse[BenchmarkReportResponse],
    dependencies=[Depends(verify_csrf)],
)
def run_benchmark_all_queries(
    payload: BenchmarkRunAllRequest,
    request: Request,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ApiResponse[BenchmarkReportResponse]:
    report = admin_research_service.run_benchmark_all_queries(
        db, payload, actor=actor, client_ip=get_client_ip(request)
    )
    return ApiResponse(
        data=report,
        message="Benchmark seluruh query evaluasi selesai dijalankan.",
    )


@router.get(
    "/analytics",
    response_model=ApiResponse[AdminAnalyticsResponse],
)
def get_search_analytics(
    db: Session = Depends(get_db),
) -> ApiResponse[AdminAnalyticsResponse]:
    return ApiResponse(data=admin_research_service.get_search_analytics(db))


@router.get(
    "/stopwords",
    response_model=ApiResponse[StopwordsConfigOut],
)
def get_stopwords(
    db: Session = Depends(get_db),
) -> ApiResponse[StopwordsConfigOut]:
    return ApiResponse(data=admin_research_service.get_stopwords_config(db))


@router.put(
    "/stopwords",
    response_model=ApiResponse[StopwordsConfigOut],
    dependencies=[Depends(verify_csrf)],
)
def update_stopwords(
    payload: StopwordsUpdateRequest,
    request: Request,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ApiResponse[StopwordsConfigOut]:
    data = admin_research_service.update_stopwords_config(
        db, payload, actor=actor, client_ip=get_client_ip(request)
    )
    return ApiResponse(
        data=data,
        message="Daftar stopword berhasil disimpan dan langsung aktif.",
    )


@router.post(
    "/stopwords/reset",
    response_model=ApiResponse[StopwordsConfigOut],
    dependencies=[Depends(verify_csrf)],
)
def reset_stopwords(
    request: Request,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ApiResponse[StopwordsConfigOut]:
    data = admin_research_service.reset_stopwords_config(
        db, actor=actor, client_ip=get_client_ip(request)
    )
    return ApiResponse(
        data=data,
        message="Daftar stopword dikembalikan ke default.",
    )


@router.post(
    "/stopwords/preview",
    response_model=ApiResponse[TokenizePreviewResponse],
    dependencies=[Depends(verify_csrf)],
)
def preview_stopwords_tokenization(
    payload: TokenizePreviewRequest,
    db: Session = Depends(get_db),
) -> ApiResponse[TokenizePreviewResponse]:
    return ApiResponse(data=admin_research_service.preview_tokenization(db, payload))

