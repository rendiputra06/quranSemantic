"""Security helpers: Argon2id password hashing, JWT tokens, CSRF double-submit, cookie helpers."""
from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import Response

from app.core.config import get_settings

_password_hasher = PasswordHasher()
# Pre-computed dummy hash for timing-safe verification when a username does not exist
_DUMMY_HASH = _password_hasher.hash(secrets.token_urlsafe(32))
_JWT_ALGORITHM = "HS256"


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against an Argon2id hash."""
    try:
        return _password_hasher.verify(password_hash, plain_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def dummy_verify(plain_password: str) -> None:
    """Perform a dummy Argon2 verification to reduce username enumeration timing differences."""
    verify_password(plain_password, _DUMMY_HASH)


def hash_ip(ip_address: str) -> str:
    """Privacy-preserving salted SHA-256 hash of a client IP for search analytics."""
    settings = get_settings()
    digest = hmac.new(
        settings.secret_key.encode("utf-8"),
        ip_address.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return digest[:24]


def create_access_token(user_id: int, username: str, role: str) -> str:
    """Create a signed HS256 JWT access token."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    expire = now + timedelta(minutes=settings.access_token_expire_minutes)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "username": username,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
        "jti": secrets.token_hex(12),
    }
    return jwt.encode(payload, settings.secret_key, algorithm=_JWT_ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any] | None:
    """Decode and validate a JWT access token; return None if invalid or expired."""
    settings = get_settings()
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[_JWT_ALGORITHM])
        return payload if isinstance(payload, dict) else None
    except jwt.PyJWTError:
        return None


def generate_csrf_token() -> str:
    """Generate a cryptographically random CSRF token."""
    return secrets.token_urlsafe(32)


def verify_csrf_token(cookie_token: str | None, header_token: str | None) -> bool:
    """Constant-time double-submit CSRF verification."""
    if not cookie_token or not header_token:
        return False
    return hmac.compare_digest(cookie_token, header_token)


def set_auth_cookies(response: Response, access_token: str, csrf_token: str) -> None:
    """Attach hardened access_token (HttpOnly) and csrf_token cookies."""
    settings = get_settings()
    max_age = settings.access_token_expire_minutes * 60
    secure = bool(settings.cookie_secure)

    response.set_cookie(
        key=settings.access_cookie_name,
        value=access_token,
        max_age=max_age,
        httponly=True,
        secure=secure,
        samesite="lax",
        path="/",
    )
    response.set_cookie(
        key=settings.csrf_cookie_name,
        value=csrf_token,
        max_age=max_age,
        httponly=False,
        secure=secure,
        samesite="lax",
        path="/",
    )


def clear_auth_cookies(response: Response) -> None:
    """Remove authentication and CSRF cookies."""
    settings = get_settings()
    response.delete_cookie(key=settings.access_cookie_name, path="/")
    response.delete_cookie(key=settings.csrf_cookie_name, path="/")

