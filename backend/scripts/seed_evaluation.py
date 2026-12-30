"""Idempotent seed script for initial Evaluation benchmark queries (no ontology dependency)."""
from __future__ import annotations

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import func, select  # noqa: E402

from app.core.database import SessionLocal  # noqa: E402
from app.models.evaluation import EvaluationQuery, EvaluationRelevantVerse  # noqa: E402
from app.models.quran import Verse  # noqa: E402

STARTER_GROUND_TRUTH: dict[str, list[str]] = {
    "sabar": ["2:153", "3:200", "8:46", "103:3"],
    "shalat": ["2:43", "2:110", "4:103", "29:45"],
    "zakat": ["2:43", "9:60", "2:267", "30:39"],
}


def main() -> None:
    with SessionLocal() as db:
        existing_count = int(db.scalar(select(func.count(EvaluationQuery.id))) or 0)
        if existing_count > 0:
            print(f"evaluation_queries already has {existing_count} rows; skipping seed.")
            return

        for topic, refs in STARTER_GROUND_TRUTH.items():
            q = EvaluationQuery(text=topic)
            db.add(q)
            db.flush()

            valid_refs: list[str] = []
            for ref in refs:
                s_str, v_str = ref.split(":", 1)
                s_num, v_num = int(s_str), int(v_str)
                exists = db.scalar(
                    select(Verse.id).where(
                        Verse.surah_number == s_num, Verse.verse_number == v_num
                    )
                )
                if exists and ref not in valid_refs:
                    valid_refs.append(ref)

            for ref in valid_refs:
                db.add(EvaluationRelevantVerse(query_id=q.id, verse_ref=ref))

            print(f"Seeded query '{topic}' with {len(valid_refs)} verified verses.")

        db.commit()


if __name__ == "__main__":
    main()
