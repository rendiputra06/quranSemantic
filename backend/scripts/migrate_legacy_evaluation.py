"""Idempotent migration script for evaluation queries from legacy `semantic` to `semantic-new`.

Reads the legacy SQLite database (`../semantic/database/app.db` by default) in read-only
mode and migrates `queries` + `relevant_verses` into `evaluation_queries` +
`evaluation_relevant_verses`. Optionally migrates `custom_evaluations` into
`evaluation_custom_rules`.

Examples:
    # Preview migration without modifying the target database
    python scripts/migrate_legacy_evaluation.py --dry-run

    # Run migration (merge mode: keeps existing ground truth and adds missing refs)
    python scripts/migrate_legacy_evaluation.py

    # Custom paths + include Evaluation V4 custom rules
    python scripts/migrate_legacy_evaluation.py \
        --source-db ../semantic/database/app.db \
        --include-custom-rules
"""
from __future__ import annotations

import argparse
import sqlite3
import sys
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import delete, func, select  # noqa: E402
from sqlalchemy.orm import Session, sessionmaker  # noqa: E402

from app.core.database import SessionLocal, create_db_engine  # noqa: E402
from app.models.evaluation import (  # noqa: E402
    EvaluationCustomRule,
    EvaluationQuery,
    EvaluationRelevantVerse,
)
from app.models.quran import Verse  # noqa: E402

DEFAULT_SOURCE_DB = REPO_ROOT.parent / "semantic" / "database" / "app.db"


@dataclass
class MigrationSummary:
    source_db: Path
    dry_run: bool
    replace_existing: bool
    include_custom_rules: bool
    skip_verse_validation: bool
    legacy_queries_found: int = 0
    legacy_queries_skipped_empty: int = 0
    queries_created: int = 0
    queries_matched: int = 0
    legacy_verses_found: int = 0
    verses_inserted: int = 0
    verses_replaced_deleted: int = 0
    verses_skipped_duplicate: int = 0
    verses_skipped_invalid_format: int = 0
    verses_skipped_not_in_corpus: int = 0
    custom_rules_found: int = 0
    custom_rules_created: int = 0
    custom_rules_updated: int = 0
    custom_rules_skipped_unchanged: int = 0
    warnings: list[str] = field(default_factory=list)
    invalid_refs_sample: list[str] = field(default_factory=list)

    def format_report(self) -> str:
        prefix = "[DRY RUN] " if self.dry_run else ""
        lines = [
            f"{prefix}Ringkasan Migrasi Evaluasi Legacy",
            f"  Sumber DB               : {self.source_db}",
            f"  Mode konflik            : {'replace-existing' if self.replace_existing else 'merge'}",
            f"  Validasi ayat           : {'dilewati' if self.skip_verse_validation else 'aktif'}",
            f"  Query legacy ditemukan  : {self.legacy_queries_found}",
            f"  Query kosong dilewati   : {self.legacy_queries_skipped_empty}",
            f"  Query baru dibuat       : {self.queries_created}",
            f"  Query sudah ada         : {self.queries_matched}",
            f"  Ayat legacy ditemukan   : {self.legacy_verses_found}",
            f"  Ayat lama dihapus       : {self.verses_replaced_deleted}",
            f"  Ayat baru disisipkan    : {self.verses_inserted}",
            f"  Ayat duplikat dilewati  : {self.verses_skipped_duplicate}",
            f"  Ayat format invalid     : {self.verses_skipped_invalid_format}",
            f"  Ayat tidak ada di korpus: {self.verses_skipped_not_in_corpus}",
        ]
        if self.include_custom_rules:
            lines.extend(
                [
                    f"  Custom rules ditemukan  : {self.custom_rules_found}",
                    f"  Custom rules dibuat     : {self.custom_rules_created}",
                    f"  Custom rules diperbarui : {self.custom_rules_updated}",
                    f"  Custom rules tetap      : {self.custom_rules_skipped_unchanged}",
                ]
            )
        if self.invalid_refs_sample:
            sample = ", ".join(self.invalid_refs_sample)
            lines.append(f"  Contoh ref dilewati     : {sample}")
        for w in self.warnings:
            lines.append(f"  PERINGATAN              : {w}")
        if self.dry_run:
            lines.append("  Status                  : Tidak ada perubahan disimpan (rollback).")
        else:
            lines.append("  Status                  : Migrasi selesai dan di-commit.")
        return "\n".join(lines)


def _record_invalid_sample(summary: MigrationSummary, item: str, limit: int = 10) -> None:
    if len(summary.invalid_refs_sample) < limit:
        summary.invalid_refs_sample.append(item)


def parse_iso_datetime(value: Any) -> datetime:
    """Parse legacy SQLite ISO timestamp defensively to timezone-aware UTC datetime."""
    if not value or not isinstance(value, str):
        return datetime.now(timezone.utc)
    text = value.strip()
    if not text:
        return datetime.now(timezone.utc)
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return datetime.now(timezone.utc)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def normalize_verse_ref(raw: Any) -> tuple[str, int, int] | None:
    """Normalize a verse reference like '002:153' into ('2:153', 2, 153)."""
    if raw is None:
        return None
    text = str(raw).strip()
    parts = text.split(":")
    if len(parts) != 2:
        return None
    s_part, v_part = parts[0].strip(), parts[1].strip()
    if not s_part.isdigit() or not v_part.isdigit():
        return None
    s_num, v_num = int(s_part), int(v_part)
    if s_num <= 0 or v_num <= 0:
        return None
    return f"{s_num}:{v_num}", s_num, v_num


def _open_readonly_sqlite(source_db: Path) -> sqlite3.Connection:
    if not source_db.exists():
        raise FileNotFoundError(f"Database sumber tidak ditemukan: {source_db}")
    if not source_db.is_file():
        raise ValueError(f"Path database sumber bukan file: {source_db}")
    if source_db.stat().st_size == 0:
        raise ValueError(f"Database sumber kosong (0 byte): {source_db}")
    uri = f"{source_db.resolve().as_uri()}?mode=ro"
    conn = sqlite3.connect(uri, uri=True)
    conn.row_factory = sqlite3.Row
    return conn


def _get_sqlite_tables(conn: sqlite3.Connection) -> set[str]:
    rows = conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table'"
    ).fetchall()
    return {str(r[0]) for r in rows}


def _get_sqlite_columns(conn: sqlite3.Connection, table: str) -> set[str]:
    rows = conn.execute(f'PRAGMA table_info("{table}")').fetchall()
    return {str(r[1]) for r in rows}


def _safe_float(value: Any, default: float = 0.0) -> float:
    if value is None or value == "":
        return default
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _safe_int(value: Any, default: int = 0) -> int:
    if value is None or value == "":
        return default
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def migrate_legacy_evaluation(
    source_db: Path,
    db: Session,
    *,
    dry_run: bool = False,
    replace_existing: bool = False,
    include_custom_rules: bool = False,
    skip_verse_validation: bool = False,
) -> MigrationSummary:
    """Execute migration from legacy SQLite DB into the target SQLAlchemy session."""
    resolved_source = source_db.resolve()
    summary = MigrationSummary(
        source_db=resolved_source,
        dry_run=dry_run,
        replace_existing=replace_existing,
        include_custom_rules=include_custom_rules,
        skip_verse_validation=skip_verse_validation,
    )

    conn = _open_readonly_sqlite(resolved_source)
    try:
        tables = _get_sqlite_tables(conn)
        missing_tables = {"queries", "relevant_verses"} - tables
        if missing_tables:
            missing_list = ", ".join(sorted(missing_tables))
            raise ValueError(
                f"Tabel wajib tidak ditemukan di database sumber: {missing_list}"
            )

        legacy_queries = conn.execute(
            "SELECT id, text, created_at FROM queries ORDER BY id ASC"
        ).fetchall()
        legacy_verses = conn.execute(
            "SELECT query_id, verse_ref FROM relevant_verses ORDER BY id ASC"
        ).fetchall()

        verses_by_qid: dict[int, list[Any]] = defaultdict(list)
        for row in legacy_verses:
            verses_by_qid[int(row["query_id"])].append(row["verse_ref"])

        summary.legacy_queries_found = len(legacy_queries)
        summary.legacy_verses_found = len(legacy_verses)

        valid_verses: set[tuple[int, int]] | None = None
        if not skip_verse_validation:
            rows = db.execute(select(Verse.surah_number, Verse.verse_number)).all()
            valid_verses = {(int(r[0]), int(r[1])) for r in rows}
            if not valid_verses:
                summary.warnings.append(
                    "Tabel 'verses' di database target kosong. Jalankan seed_quran.py "
                    "terlebih dahulu atau gunakan --skip-verse-validation."
                )

        # Cache existing queries (case-insensitive) to stay safe with duplicate legacy texts.
        existing_queries_by_lower: dict[str, EvaluationQuery] = {
            q.text.strip().lower(): q
            for q in db.scalars(select(EvaluationQuery)).all()
        }
        existing_refs_by_qid: dict[int, set[str]] = {}
        replaced_qids: set[int] = set()

        for lq in legacy_queries:
            lq_id = int(lq["id"])
            raw_text = lq["text"]
            text = str(raw_text).strip() if raw_text is not None else ""
            if not text:
                summary.legacy_queries_skipped_empty += 1
                continue

            key = text.lower()
            target_q = existing_queries_by_lower.get(key)
            if target_q is None:
                target_q = EvaluationQuery(
                    text=text,
                    created_at=parse_iso_datetime(lq["created_at"]),
                )
                db.add(target_q)
                db.flush()
                existing_queries_by_lower[key] = target_q
                existing_refs_by_qid[target_q.id] = set()
                summary.queries_created += 1
            else:
                summary.queries_matched += 1
                if target_q.id not in existing_refs_by_qid:
                    current_refs = db.scalars(
                        select(EvaluationRelevantVerse.verse_ref).where(
                            EvaluationRelevantVerse.query_id == target_q.id
                        )
                    ).all()
                    existing_refs_by_qid[target_q.id] = set(current_refs)

                if replace_existing and target_q.id not in replaced_qids:
                    res = db.execute(
                        delete(EvaluationRelevantVerse).where(
                            EvaluationRelevantVerse.query_id == target_q.id
                        )
                    )
                    summary.verses_replaced_deleted += int(res.rowcount or 0)
                    existing_refs_by_qid[target_q.id] = set()
                    replaced_qids.add(target_q.id)

            known_refs = existing_refs_by_qid[target_q.id]
            new_rows: list[EvaluationRelevantVerse] = []
            for raw_ref in verses_by_qid.get(lq_id, []):
                normalized = normalize_verse_ref(raw_ref)
                if normalized is None:
                    summary.verses_skipped_invalid_format += 1
                    _record_invalid_sample(summary, f"{text}:{raw_ref!r}")
                    continue

                norm_ref, s_num, v_num = normalized
                if valid_verses is not None and (s_num, v_num) not in valid_verses:
                    summary.verses_skipped_not_in_corpus += 1
                    _record_invalid_sample(summary, f"{text}:{norm_ref}")
                    continue

                if norm_ref in known_refs:
                    summary.verses_skipped_duplicate += 1
                    continue

                known_refs.add(norm_ref)
                new_rows.append(
                    EvaluationRelevantVerse(query_id=target_q.id, verse_ref=norm_ref)
                )
                summary.verses_inserted += 1

            if new_rows:
                db.add_all(new_rows)

        if include_custom_rules:
            _migrate_custom_rules(conn, tables, db, summary)

        if dry_run:
            db.flush()
            db.rollback()
        else:
            db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        conn.close()

    return summary


def _migrate_custom_rules(
    conn: sqlite3.Connection,
    tables: set[str],
    db: Session,
    summary: MigrationSummary,
) -> None:
    if "custom_evaluations" not in tables:
        summary.warnings.append(
            "Tabel 'custom_evaluations' tidak ditemukan di database sumber; "
            "migrasi custom rules dilewati."
        )
        return

    cols = _get_sqlite_columns(conn, "custom_evaluations")
    required_cols = {"topic", "w2v_threshold", "ft_threshold", "gv_threshold"}
    if not required_cols.issubset(cols):
        missing = ", ".join(sorted(required_cols - cols))
        summary.warnings.append(
            f"Kolom wajib pada 'custom_evaluations' tidak lengkap ({missing}); "
            "migrasi custom rules dilewati."
        )
        return

    select_cols = [
        "topic",
        "w2v_threshold",
        "ft_threshold",
        "gv_threshold",
        "precision" if "precision" in cols else "0.0 AS precision",
        "recall" if "recall" in cols else "0.0 AS recall",
        "f1_score" if "f1_score" in cols else "0.0 AS f1_score",
        "tp" if "tp" in cols else "0 AS tp",
        "fp" if "fp" in cols else "0 AS fp",
        "fn" if "fn" in cols else "0 AS fn",
        "created_at" if "created_at" in cols else "NULL AS created_at",
    ]
    rows = conn.execute(
        f"SELECT {', '.join(select_cols)} FROM custom_evaluations ORDER BY id ASC"
    ).fetchall()
    summary.custom_rules_found = len(rows)

    existing_rules: dict[tuple[str, float, float, float], EvaluationCustomRule] = {
        (
            r.topic,
            float(r.w2v_threshold),
            float(r.ft_threshold),
            float(r.glove_threshold),
        ): r
        for r in db.scalars(select(EvaluationCustomRule)).all()
    }

    for row in rows:
        topic = str(row["topic"]).strip() if row["topic"] is not None else ""
        if not topic:
            continue

        w2v = _safe_float(row["w2v_threshold"], 0.0)
        ft = _safe_float(row["ft_threshold"], 0.0)
        glove = _safe_float(row["gv_threshold"], 0.0)
        precision = _safe_float(row["precision"], 0.0)
        recall = _safe_float(row["recall"], 0.0)
        f1_score = _safe_float(row["f1_score"], 0.0)
        tp = _safe_int(row["tp"], 0)
        fp = _safe_int(row["fp"], 0)
        fn = _safe_int(row["fn"], 0)
        created_at = parse_iso_datetime(row["created_at"])

        key = (topic, w2v, ft, glove)
        existing = existing_rules.get(key)
        if existing is None:
            rule = EvaluationCustomRule(
                topic=topic,
                w2v_threshold=w2v,
                ft_threshold=ft,
                glove_threshold=glove,
                precision=precision,
                recall=recall,
                f1_score=f1_score,
                tp=tp,
                fp=fp,
                fn=fn,
                created_at=created_at,
                updated_at=created_at,
            )
            db.add(rule)
            existing_rules[key] = rule
            summary.custom_rules_created += 1
        else:
            changed = (
                existing.precision != precision
                or existing.recall != recall
                or existing.f1_score != f1_score
                or existing.tp != tp
                or existing.fp != fp
                or existing.fn != fn
            )
            if changed:
                existing.precision = precision
                existing.recall = recall
                existing.f1_score = f1_score
                existing.tp = tp
                existing.fp = fp
                existing.fn = fn
                summary.custom_rules_updated += 1
            else:
                summary.custom_rules_skipped_unchanged += 1


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            "Migrasikan query evaluasi dan ground truth ayat relevan dari project "
            "lama `semantic` (SQLite read-only) ke database `semantic-new`."
        )
    )
    parser.add_argument(
        "--source-db",
        type=Path,
        default=DEFAULT_SOURCE_DB,
        help=f"Path ke file SQLite project semantic (default: {DEFAULT_SOURCE_DB})",
    )
    parser.add_argument(
        "--target-db-url",
        type=str,
        default=None,
        help=(
            "Opsional override DATABASE_URL target. Default memakai konfigurasi "
            "DATABASE_URL / .env pada semantic-new."
        ),
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Simulasikan migrasi tanpa menyimpan perubahan ke database target.",
    )
    parser.add_argument(
        "--replace-existing",
        action="store_true",
        help=(
            "Ganti daftar ayat relevan untuk query yang sudah ada di target "
            "(default: mode merge, hanya menambah ayat yang belum ada)."
        ),
    )
    parser.add_argument(
        "--include-custom-rules",
        action="store_true",
        help="Ikut migrasikan tabel custom_evaluations ke evaluation_custom_rules.",
    )
    parser.add_argument(
        "--skip-verse-validation",
        action="store_true",
        help="Lewati validasi verse_ref terhadap tabel verses di database target.",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    session_factory: sessionmaker[Session]
    engine = None
    if args.target_db_url:
        engine = create_db_engine(args.target_db_url)
        session_factory = sessionmaker(
            bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
        )
    else:
        session_factory = SessionLocal

    try:
        with session_factory() as db:
            summary = migrate_legacy_evaluation(
                args.source_db,
                db,
                dry_run=args.dry_run,
                replace_existing=args.replace_existing,
                include_custom_rules=args.include_custom_rules,
                skip_verse_validation=args.skip_verse_validation,
            )
    except (FileNotFoundError, ValueError, sqlite3.Error) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1
    finally:
        if engine is not None:
            engine.dispose()

    print(summary.format_report())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
