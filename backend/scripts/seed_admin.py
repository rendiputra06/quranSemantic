#!/usr/bin/env python3
"""CLI script to securely create or update an admin user (no hardcoded app default)."""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.core.database import SessionLocal  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.repositories import user_repo  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Create or update initial admin account.")
    parser.add_argument("--username", default=os.getenv("SEED_ADMIN_USERNAME", "admin"))
    parser.add_argument("--email", default=os.getenv("SEED_ADMIN_EMAIL", ""))
    parser.add_argument("--full-name", default=os.getenv("SEED_ADMIN_FULL_NAME", "Administrator"))
    parser.add_argument("--password", default=os.getenv("SEED_ADMIN_PASSWORD", ""))
    args = parser.parse_args()

    if not args.email or "@" not in args.email:
        raise SystemExit("Error: --email (atau SEED_ADMIN_EMAIL) wajib diisi dengan email valid.")
    if len(args.password) < 10:
        raise SystemExit("Error: --password (atau SEED_ADMIN_PASSWORD) minimal 10 karakter.")

    with SessionLocal() as db:
        existing = user_repo.get_by_username(db, args.username.strip())
        if existing:
            existing.email = args.email.strip().lower()
            existing.full_name = args.full_name.strip()
            existing.password_hash = hash_password(args.password)
            existing.role = "admin"
            existing.is_active = True
            db.commit()
            print(f"Akun admin '{existing.username}' berhasil diperbarui.")
        else:
            user = user_repo.create_user(
                db,
                username=args.username.strip(),
                email=args.email.strip().lower(),
                full_name=args.full_name.strip(),
                password_hash=hash_password(args.password),
                role="admin",
                is_active=True,
            )
            print(f"Akun admin '{user.username}' berhasil dibuat (id={user.id}).")


if __name__ == "__main__":
    main()

