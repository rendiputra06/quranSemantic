"""Authentication endpoints using HttpOnly JWT cookie and CSRF token."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, verify_csrf
from app.core.config import get_settings
from app.core.database import get_db
from app.core.rate_limit import get_client_ip, rate_limit
from app.core.security import clear_auth_cookies, set_auth_cookies
from app.models.user import User
from app.schemas.auth import LoginRequest, LoginResponse, UserPublic
from app.schemas.common import ApiResponse
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["auth"])

_settings = get_settings()
_login_max, _login_window = _settings.parse_rate_limit(_settings.login_rate_limit)


@router.post(
    "/login",
    response_model=ApiResponse[LoginResponse],
    dependencies=[Depends(rate_limit("auth_login", _login_max, _login_window))],
)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> ApiResponse[LoginResponse]:
    user, access_token, csrf_token = auth_service.authenticate_and_issue_tokens(
        db,
        username=payload.username,
        password=payload.password,
        client_ip=get_client_ip(request),
    )
    set_auth_cookies(response, access_token, csrf_token)
    return ApiResponse(
        data=LoginResponse(user=UserPublic.model_validate(user), csrf_token=csrf_token),
        message="Login berhasil.",
    )


@router.post(
    "/logout",
    response_model=ApiResponse[dict[str, bool]],
    dependencies=[Depends(verify_csrf)],
)
def logout(
    request: Request,
    response: Response,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[dict[str, bool]]:
    auth_service.record_logout(db, user=user, client_ip=get_client_ip(request))
    clear_auth_cookies(response)
    return ApiResponse(data={"logged_out": True}, message="Anda telah keluar.")


@router.get("/me", response_model=ApiResponse[UserPublic])
def me(user: User = Depends(get_current_user)) -> ApiResponse[UserPublic]:
    return ApiResponse(data=UserPublic.model_validate(user))

