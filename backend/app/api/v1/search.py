"""Public lexical, semantic, and combination search endpoints."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.api.deps import get_optional_user
from app.core.config import get_settings
from app.core.database import get_db
from app.core.rate_limit import get_client_ip, rate_limit
from app.models.user import User
from app.schemas.common import ApiResponse
from app.repositories import settings_repo
from app.schemas.search import (
    CombinationSearchRequest,
    CombinationSearchResponse,
    LexicalSearchRequest,
    LexicalSearchResponse,
    PublicSearchDefaults,
    SemanticModelInfo,
    SemanticSearchRequest,
    SemanticSearchResponse,
)
from app.services import lexical_search_service, semantic_search_service

router = APIRouter(prefix="/search", tags=["search"])

_settings = get_settings()
_search_max, _search_window = _settings.parse_rate_limit(_settings.search_rate_limit)


@router.get("/models", response_model=ApiResponse[list[SemanticModelInfo]])
def list_semantic_models() -> ApiResponse[list[SemanticModelInfo]]:
    return ApiResponse(data=semantic_search_service.get_available_models())


@router.get("/defaults", response_model=ApiResponse[PublicSearchDefaults])
def get_public_search_defaults(
    db: Session = Depends(get_db),
) -> ApiResponse[PublicSearchDefaults]:
    row = settings_repo.get_or_create_search_settings(db)
    return ApiResponse(data=PublicSearchDefaults.model_validate(row))


@router.post(
    "/lexical",
    response_model=ApiResponse[LexicalSearchResponse],
    dependencies=[Depends(rate_limit("lexical_search", _search_max, _search_window))],
)
def lexical_search(
    payload: LexicalSearchRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> ApiResponse[LexicalSearchResponse]:
    result = lexical_search_service.execute_lexical_search(
        db,
        payload,
        user_id=current_user.id if current_user else None,
        client_ip=get_client_ip(request),
    )
    return ApiResponse(data=result, message="Pencarian selesai.")


@router.post(
    "/semantic",
    response_model=ApiResponse[SemanticSearchResponse],
    dependencies=[Depends(rate_limit("semantic_search", _search_max, _search_window))],
)
def semantic_search(
    payload: SemanticSearchRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> ApiResponse[SemanticSearchResponse]:
    result = semantic_search_service.execute_semantic_search(
        db,
        payload,
        user_id=current_user.id if current_user else None,
        client_ip=get_client_ip(request),
    )
    return ApiResponse(data=result, message="Pencarian semantik selesai.")


@router.post(
    "/combination",
    response_model=ApiResponse[CombinationSearchResponse],
    dependencies=[Depends(rate_limit("combination_search", _search_max, _search_window))],
)
def combination_search(
    payload: CombinationSearchRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> ApiResponse[CombinationSearchResponse]:
    result = semantic_search_service.execute_combination_search(
        db,
        payload,
        user_id=current_user.id if current_user else None,
        client_ip=get_client_ip(request),
    )
    return ApiResponse(data=result, message="Pencarian kombinasi model selesai.")
