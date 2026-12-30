"""User CRUD repository."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.user import User


def get_by_id(db: Session, user_id: int) -> User | None:
    return db.get(User, user_id)


def get_by_username(db: Session, username: str) -> User | None:
    return db.scalar(select(User).where(User.username == username))


def get_by_email(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(User.email == email.lower()))


def list_users(db: Session) -> list[User]:
    return list(db.scalars(select(User).order_by(User.id.asc())).all())


def count_users(db: Session) -> tuple[int, int]:
    total = int(db.scalar(select(func.count(User.id))) or 0)
    active = int(
        db.scalar(select(func.count(User.id)).where(User.is_active.is_(True))) or 0
    )
    return total, active


def create_user(
    db: Session,
    *,
    username: str,
    email: str,
    full_name: str,
    password_hash: str,
    role: str = "user",
    is_active: bool = True,
) -> User:
    user = User(
        username=username,
        email=email.lower(),
        full_name=full_name.strip(),
        password_hash=password_hash,
        role=role,
        is_active=is_active,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def touch_last_login(db: Session, user: User) -> None:
    user.last_login_at = datetime.now(timezone.utc)
    db.commit()


def delete_user(db: Session, user: User) -> None:
    db.delete(user)
    db.commit()

