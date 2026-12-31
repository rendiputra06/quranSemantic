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
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    LoginResponse,
    UpdateProfileRequest,
    UserPublic,
)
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


@router.patch(
    "/me",
    response_model=ApiResponse[UserPublic],
    dependencies=[Depends(get_current_user), Depends(verify_csrf)],
)
def update_my_profile(
    payload: UpdateProfileRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[UserPublic]:
    updated = auth_service.update_profile(
        db,
        user=user,
        full_name=payload.full_name,
        email=payload.email,
        client_ip=get_client_ip(request),
    )
    return ApiResponse(
        data=UserPublic.model_validate(updated),
        message="Profil berhasil diperbarui.",
    )


@router.post(
    "/me/password",
    response_model=ApiResponse[LoginResponse],
    dependencies=[
        Depends(get_current_user),
        Depends(verify_csrf),
        Depends(rate_limit("auth_change_password", 10, 900)),
    ],
)
def change_my_password(
    payload: ChangePasswordRequest,
    request: Request,
    response: Response,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[LoginResponse]:
    updated, access_token, csrf_token = auth_service.change_password(
        db,
        user=user,
        current_password=payload.current_password,
        new_password=payload.new_password,
        client_ip=get_client_ip(request),
    )
    set_auth_cookies(response, access_token, csrf_token)
    return ApiResponse(
        data=LoginResponse(
            user=UserPublic.model_validate(updated), csrf_token=csrf_token
        ),
        message="Password berhasil diubah.",
    )

