"""Authentication business logic with timing-safe verification and audit trail."""
from __future__ import annotations

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import (
    create_access_token,
    dummy_verify,
    generate_csrf_token,
    verify_password,
)
from app.models.user import User
from app.repositories import audit_repo, user_repo


def authenticate_and_issue_tokens(
    db: Session,
    *,
    username: str,
    password: str,
    client_ip: str,
) -> tuple[User, str, str]:
    normalized = username.strip()
    user = user_repo.get_by_username(db, normalized)
    if not user:
        dummy_verify(password)
        audit_repo.record_audit_log(
            db,
            action="auth.login.failed",
            actor_username=normalized or "unknown",
            target_type="user",
            details={"reason": "invalid_credentials"},
            ip_address=client_ip,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Username atau password salah.",
        )

    if not verify_password(password, user.password_hash):
        audit_repo.record_audit_log(
            db,
            action="auth.login.failed",
            actor_id=user.id,
            actor_username=user.username,
            target_type="user",
            target_id=str(user.id),
            details={"reason": "invalid_credentials"},
            ip_address=client_ip,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Username atau password salah.",
        )

    if not user.is_active:
        audit_repo.record_audit_log(
            db,
            action="auth.login.failed",
            actor_id=user.id,
            actor_username=user.username,
            target_type="user",
            target_id=str(user.id),
            details={"reason": "inactive_account"},
            ip_address=client_ip,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Akun Anda sedang dinonaktifkan. Hubungi administrator.",
        )

    user_repo.touch_last_login(db, user)
    audit_repo.record_audit_log(
        db,
        action="auth.login.success",
        actor_id=user.id,
        actor_username=user.username,
        target_type="user",
        target_id=str(user.id),
        ip_address=client_ip,
    )

    access_token = create_access_token(user.id, user.username, user.role)
    csrf_token = generate_csrf_token()
    return user, access_token, csrf_token


def record_logout(db: Session, *, user: User, client_ip: str) -> None:
    audit_repo.record_audit_log(
        db,
        action="auth.logout",
        actor_id=user.id,
        actor_username=user.username,
        target_type="user",
        target_id=str(user.id),
        ip_address=client_ip,
    )

