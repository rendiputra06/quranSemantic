"""Pytest fixtures using an isolated temporary SQLite database with FTS5."""
from __future__ import annotations

import os
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import sessionmaker

# Ensure test environment settings before importing app
os.environ["ENVIRONMENT"] = "test"
os.environ["SECRET_KEY"] = "test-secret-key-at-least-32-chars-long-for-pytest"
os.environ["RATE_LIMIT_ENABLED"] = "true"

from app.core.database import Base, create_db_engine, get_db  # noqa: E402
from app.core.rate_limit import rate_limit_store  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.main import app  # noqa: E402
from app.models.quran import Surah, Verse  # noqa: E402
from app.repositories import quran_repo, user_repo  # noqa: E402


@pytest.fixture()
def test_db_session_factory(tmp_path: Path):
    db_file = tmp_path / "test_semantic.db"
    engine = create_db_engine(f"sqlite:///{db_file}")
    Base.metadata.create_all(bind=engine)
    with engine.begin() as conn:
        conn.execute(
            text(
                """
                CREATE VIRTUAL TABLE IF NOT EXISTS verses_fts USING fts5(
                    translation_id,
                    arabic_text,
                    content='verses',
                    content_rowid='id',
                    tokenize='unicode61 remove_diacritics 2'
                );
                """
            )
        )

    TestingSession = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )

    # Seed minimal realistic Quran & user records
    with TestingSession() as db:
        db.add_all(
            [
                Surah(
                    surah_number=1,
                    name_arabic="الفاتحة",
                    name_latin="Al-Fatihah",
                    meaning_id="Pembukaan",
                    total_ayah=7,
                ),
                Surah(
                    surah_number=2,
                    name_arabic="البقرة",
                    name_latin="Al-Baqarah",
                    meaning_id="Sapi",
                    total_ayah=286,
                ),
            ]
        )
        db.flush()
        db.add_all(
            [
                Verse(
                    surah_number=1,
                    verse_number=1,
                    arabic_text="بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ",
                    translation_id="Dengan nama Allah Yang Maha Pengasih, Maha Penyayang.",
                    tafsir_kemenag="Tafsir Al-Fatihah ayat 1.",
                ),
                Verse(
                    surah_number=1,
                    verse_number=2,
                    arabic_text="اَلْحَمْدُ لِلّٰهِ رَبِّ الْعٰلَمِيْنَۙ",
                    translation_id="Segala puji bagi Allah, Tuhan seluruh alam,",
                    tafsir_kemenag="Tafsir Al-Fatihah ayat 2.",
                ),
                Verse(
                    surah_number=2,
                    verse_number=153,
                    arabic_text="يٰٓاَيُّهَا الَّذِيْنَ اٰمَنُوا اسْتَعِيْنُوْا بِالصَّبْرِ وَالصَّلٰوةِ ۗ",
                    translation_id="Wahai orang-orang yang beriman! Mohonlah pertolongan (kepada Allah) dengan sabar dan salat.",
                    tafsir_kemenag="Tafsir sabar dan salat.",
                ),
                Verse(
                    surah_number=2,
                    verse_number=154,
                    arabic_text="وَلَا تَقُوْلُوْا لِمَنْ يُّقْتَلُ فِيْ سَبِيْلِ اللّٰهِ اَمْوَاتٌ",
                    translation_id="Dan janganlah kamu mengatakan orang-orang yang terbunuh di jalan Allah mati.",
                    tafsir_kemenag="Tafsir syuhada.",
                ),
            ]
        )
        db.commit()
        quran_repo.rebuild_fts_index(db)

        user_repo.create_user(
            db,
            username="admin_test",
            email="admin@test.local",
            full_name="Test Admin",
            password_hash=hash_password("StrongAdminPass123!"),
            role="admin",
        )
        user_repo.create_user(
            db,
            username="user_test",
            email="user@test.local",
            full_name="Regular User",
            password_hash=hash_password("StrongUserPass123!"),
            role="user",
        )

    yield TestingSession
    engine.dispose()


@pytest.fixture()
def client(test_db_session_factory) -> Generator[TestClient, None, None]:
    rate_limit_store.reset()

    def override_get_db():
        db = test_db_session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()

