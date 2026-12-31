"""Authentication business logic with timing-safe verification and audit trail."""
from __future__ import annotations

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import (
    create_access_token,
    dummy_verify,
    generate_csrf_token,
    hash_password,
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


def update_profile(
    db: Session,
    *,
    user: User,
    full_name: str,
    email: str,
    client_ip: str,
) -> User:
    existing = user_repo.get_by_email(db, email)
    if existing and existing.id != user.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email sudah digunakan oleh akun lain.",
        )

    changes: dict[str, object] = {}
    cleaned_name = full_name.strip()
    cleaned_email = email.strip().lower()
    if user.full_name != cleaned_name:
        user.full_name = cleaned_name
        changes["full_name"] = cleaned_name
    if user.email != cleaned_email:
        user.email = cleaned_email
        changes["email"] = cleaned_email

    if changes:
        db.commit()
        db.refresh(user)
        audit_repo.record_audit_log(
            db,
            action="auth.profile.updated",
            actor_id=user.id,
            actor_username=user.username,
            target_type="user",
            target_id=str(user.id),
            details={"changes": changes},
            ip_address=client_ip,
        )
    return user


def change_password(
    db: Session,
    *,
    user: User,
    current_password: str,
    new_password: str,
    client_ip: str,
) -> tuple[User, str, str]:
    if not verify_password(current_password, user.password_hash):
        audit_repo.record_audit_log(
            db,
            action="auth.password.change_failed",
            actor_id=user.id,
            actor_username=user.username,
            target_type="user",
            target_id=str(user.id),
            details={"reason": "invalid_current_password"},
            ip_address=client_ip,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password saat ini tidak sesuai.",
        )

    if new_password == current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password baru tidak boleh sama dengan password saat ini.",
        )

    user.password_hash = hash_password(new_password)
    db.commit()
    db.refresh(user)

    audit_repo.record_audit_log(
        db,
        action="auth.password.changed",
        actor_id=user.id,
        actor_username=user.username,
        target_type="user",
        target_id=str(user.id),
        ip_address=client_ip,
    )

    access_token = create_access_token(user.id, user.username, user.role)
    csrf_token = generate_csrf_token()
    return user, access_token, csrf_token

