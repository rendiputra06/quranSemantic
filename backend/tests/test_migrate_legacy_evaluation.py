"""Unit tests for backend/scripts/migrate_legacy_evaluation.py."""
from __future__ import annotations

import sqlite3
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.core.database import Base, create_db_engine
from app.models.evaluation import (
    EvaluationCustomRule,
    EvaluationQuery,
    EvaluationRelevantVerse,
)
from app.models.quran import Surah, Verse
from scripts.migrate_legacy_evaluation import migrate_legacy_evaluation


def _create_legacy_db(path: Path) -> Path:
    conn = sqlite3.connect(path)
    cur = conn.cursor()
    cur.execute(
        """
        CREATE TABLE queries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            text TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
        """
    )
    cur.execute(
        """
        CREATE TABLE relevant_verses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            query_id INTEGER NOT NULL,
            verse_ref TEXT NOT NULL,
            FOREIGN KEY (query_id) REFERENCES queries (id)
        )
        """
    )
    cur.execute(
        """
        CREATE TABLE custom_evaluations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            topic TEXT NOT NULL,
            w2v_threshold REAL,
            ft_threshold REAL,
            gv_threshold REAL,
            precision REAL,
            recall REAL,
            f1_score REAL,
            tp INTEGER,
            fp INTEGER,
            fn INTEGER,
            created_at TEXT NOT NULL,
            UNIQUE(topic, w2v_threshold, ft_threshold, gv_threshold)
        )
        """
    )

    cur.executemany(
        "INSERT INTO queries (id, text, created_at) VALUES (?, ?, ?)",
        [
            (1, "Sabar", "2026-01-10T08:00:00"),
            (2, "doa", "2026-01-11T09:30:00Z"),
            (3, "   ", "2026-01-12T10:00:00"),
        ],
    )
    cur.executemany(
        "INSERT INTO relevant_verses (query_id, verse_ref) VALUES (?, ?)",
        [
            # Query 1 ("Sabar" matches existing "sabar")
            (1, "002:153"),  # normalized to 2:153 -> duplicate of existing
            (1, "2:155"),    # new valid verse
            (1, "2:155"),    # duplicate inside legacy DB
            (1, "999:999"),  # not in corpus
            (1, "invalid"),  # bad format
            # Query 2 ("doa" -> new query)
            (2, "2:186"),
            (2, "40:60"),
        ],
    )
    cur.execute(
        """
        INSERT INTO custom_evaluations (
            topic, w2v_threshold, ft_threshold, gv_threshold,
            precision, recall, f1_score, tp, fp, fn, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        ("sabar", 0.5, 0.5, 0.4, 0.8, 0.75, 0.774, 3, 1, 1, "2026-02-01T12:00:00"),
    )
    conn.commit()
    conn.close()
    return path


def _make_target_session(db_path: Path) -> tuple[sessionmaker[Session], object]:
    engine = create_db_engine(f"sqlite:///{db_path}")
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)

    with factory() as db:
        surahs = [
            Surah(surah_number=2, name_arabic="البقرة", name_latin="Al-Baqarah", total_ayah=286),
            Surah(surah_number=3, name_arabic="آل عمران", name_latin="Ali 'Imran", total_ayah=200),
            Surah(surah_number=40, name_arabic="غافر", name_latin="Ghafir", total_ayah=85),
        ]
        db.add_all(surahs)
        db.flush()

        verses = [
            Verse(surah_number=2, verse_number=153, arabic_text="...", translation_id="sabar"),
            Verse(surah_number=2, verse_number=155, arabic_text="...", translation_id="uji"),
            Verse(surah_number=2, verse_number=186, arabic_text="...", translation_id="doa"),
            Verse(surah_number=3, verse_number=200, arabic_text="...", translation_id="sabar"),
            Verse(surah_number=40, verse_number=60, arabic_text="...", translation_id="doa"),
        ]
        db.add_all(verses)

        existing_q = EvaluationQuery(text="sabar")
        db.add(existing_q)
        db.flush()
        db.add_all(
            [
                EvaluationRelevantVerse(query_id=existing_q.id, verse_ref="2:153"),
                EvaluationRelevantVerse(query_id=existing_q.id, verse_ref="3:200"),
            ]
        )
        db.commit()

    return factory, engine


def test_dry_run_does_not_modify_target(tmp_path: Path) -> None:
    legacy_db = _create_legacy_db(tmp_path / "app.db")
    factory, engine = _make_target_session(tmp_path / "target.db")
    try:
        with factory() as db:
            summary = migrate_legacy_evaluation(
                legacy_db, db, dry_run=True, include_custom_rules=True
            )
            assert summary.dry_run is True
            assert summary.queries_created == 1
            assert summary.queries_matched == 1
            assert summary.verses_inserted == 3
            assert summary.custom_rules_created == 1

        with factory() as db:
            queries = db.scalars(select(EvaluationQuery).order_by(EvaluationQuery.id)).all()
            assert [q.text for q in queries] == ["sabar"]
            refs = db.scalars(select(EvaluationRelevantVerse.verse_ref)).all()
            assert set(refs) == {"2:153", "3:200"}
            rules = db.scalars(select(EvaluationCustomRule)).all()
            assert rules == []
    finally:
        engine.dispose()


def test_merge_and_idempotency(tmp_path: Path) -> None:
    legacy_db = _create_legacy_db(tmp_path / "app.db")
    factory, engine = _make_target_session(tmp_path / "target.db")
    try:
        with factory() as db:
            s1 = migrate_legacy_evaluation(legacy_db, db)
            assert s1.legacy_queries_found == 3
            assert s1.legacy_queries_skipped_empty == 1
            assert s1.queries_created == 1
            assert s1.queries_matched == 1
            assert s1.verses_inserted == 3  # 2:155, 2:186, 40:60
            assert s1.verses_skipped_duplicate == 2  # 002:153->2:153, duplicate 2:155
            assert s1.verses_skipped_invalid_format == 1  # invalid
            assert s1.verses_skipped_not_in_corpus == 1  # 999:999

        with factory() as db:
            sabar = db.scalar(select(EvaluationQuery).where(EvaluationQuery.text == "sabar"))
            doa = db.scalar(select(EvaluationQuery).where(EvaluationQuery.text == "doa"))
            assert sabar is not None
            assert doa is not None

            sabar_refs = set(
                db.scalars(
                    select(EvaluationRelevantVerse.verse_ref).where(
                        EvaluationRelevantVerse.query_id == sabar.id
                    )
                ).all()
            )
            doa_refs = set(
                db.scalars(
                    select(EvaluationRelevantVerse.verse_ref).where(
                        EvaluationRelevantVerse.query_id == doa.id
                    )
                ).all()
            )
            assert sabar_refs == {"2:153", "2:155", "3:200"}
            assert doa_refs == {"2:186", "40:60"}

        # Second run must be fully idempotent.
        with factory() as db:
            s2 = migrate_legacy_evaluation(legacy_db, db)
            assert s2.queries_created == 0
            assert s2.queries_matched == 2
            assert s2.verses_inserted == 0
    finally:
        engine.dispose()


def test_replace_existing_replaces_ground_truth(tmp_path: Path) -> None:
    legacy_db = _create_legacy_db(tmp_path / "app.db")
    factory, engine = _make_target_session(tmp_path / "target.db")
    try:
        with factory() as db:
            summary = migrate_legacy_evaluation(legacy_db, db, replace_existing=True)
            assert summary.verses_replaced_deleted == 2
            assert summary.verses_inserted == 4  # 2:153, 2:155, 2:186, 40:60

        with factory() as db:
            sabar = db.scalar(select(EvaluationQuery).where(EvaluationQuery.text == "sabar"))
            assert sabar is not None
            sabar_refs = set(
                db.scalars(
                    select(EvaluationRelevantVerse.verse_ref).where(
                        EvaluationRelevantVerse.query_id == sabar.id
                    )
                ).all()
            )
            assert sabar_refs == {"2:153", "2:155"}
    finally:
        engine.dispose()


def test_include_custom_rules_idempotent(tmp_path: Path) -> None:
    legacy_db = _create_legacy_db(tmp_path / "app.db")
    factory, engine = _make_target_session(tmp_path / "target.db")
    try:
        with factory() as db:
            s1 = migrate_legacy_evaluation(legacy_db, db, include_custom_rules=True)
            assert s1.custom_rules_found == 1
            assert s1.custom_rules_created == 1
            assert s1.custom_rules_updated == 0

        with factory() as db:
            rule = db.scalar(select(EvaluationCustomRule))
            assert rule is not None
            assert rule.topic == "sabar"
            assert rule.w2v_threshold == 0.5
            assert rule.ft_threshold == 0.5
            assert rule.glove_threshold == 0.4
            assert rule.tp == 3

        with factory() as db:
            s2 = migrate_legacy_evaluation(legacy_db, db, include_custom_rules=True)
            assert s2.custom_rules_created == 0
            assert s2.custom_rules_updated == 0
            assert s2.custom_rules_skipped_unchanged == 1
    finally:
        engine.dispose()
