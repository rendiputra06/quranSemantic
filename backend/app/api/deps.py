"""Centralized authentication, RBAC, and CSRF FastAPI dependencies."""
from __future__ import annotations

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import decode_access_token, verify_csrf_token
from app.models.user import User
from app.repositories import user_repo


def get_optional_user(
    request: Request, db: Session = Depends(get_db)
) -> User | None:
    """Return authenticated active user from HttpOnly JWT cookie, or None."""
    settings = get_settings()
    token = request.cookies.get(settings.access_cookie_name)
    if not token:
        return None
    payload = decode_access_token(token)
    if not payload:
        return None
    sub = payload.get("sub")
    if not sub or not str(sub).isdigit():
        return None
    user = user_repo.get_by_id(db, int(sub))
    if not user or not user.is_active:
        return None
    return user


def get_current_user(
    user: User | None = Depends(get_optional_user),
) -> User:
    """Require an authenticated active user (HTTP 401 otherwise)."""
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Autentikasi diperlukan untuk mengakses sumber daya ini.",
        )
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    """Require an authenticated active admin user (HTTP 403 otherwise)."""
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Akses ditolak. Diperlukan hak akses administrator.",
        )
    return user


def verify_csrf(request: Request) -> None:
    """Double-submit CSRF verification for authenticated state-changing endpoints."""
    settings = get_settings()
    cookie_token = request.cookies.get(settings.csrf_cookie_name)
    header_token = request.headers.get(settings.csrf_header_name)
    if not verify_csrf_token(cookie_token, header_token):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Token CSRF tidak valid atau tidak ditemukan.",
        )

