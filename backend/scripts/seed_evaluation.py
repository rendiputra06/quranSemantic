"""Idempotent seed script for initial Evaluation V1 benchmark queries."""
from __future__ import annotations

import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import func, select  # noqa: E402

from app.core.config import DATA_DIR  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.models.evaluation import EvaluationQuery, EvaluationRelevantVerse  # noqa: E402
from app.models.quran import Verse  # noqa: E402

STARTER_TOPICS = ["sabar", "shalat", "zakat"]


def main() -> None:
    ontology_path = DATA_DIR / "ontology" / "ontology.json"
    if not ontology_path.exists():
        print(f"Ontology file not found at {ontology_path}; skipping seed.")
        return

    raw = json.loads(ontology_path.read_text(encoding="utf-8"))
    concepts_by_id = {c["id"]: c for c in raw.get("concepts", [])}

    with SessionLocal() as db:
        existing_count = int(db.scalar(select(func.count(EvaluationQuery.id))) or 0)
        if existing_count > 0:
            print(f"evaluation_queries already has {existing_count} rows; skipping seed.")
            return

        for topic in STARTER_TOPICS:
            concept = concepts_by_id.get(topic)
            if not concept:
                continue
            q = EvaluationQuery(text=topic)
            db.add(q)
            db.flush()

            valid_refs: list[str] = []
            for ref in concept.get("verses", []):
                if ":" not in ref or "-" in ref:
                    continue
                parts = ref.split(":", 1)
                if not (parts[0].isdigit() and parts[1].isdigit()):
                    continue
                s_num, v_num = int(parts[0]), int(parts[1])
                exists = db.scalar(
                    select(Verse.id).where(
                        Verse.surah_number == s_num, Verse.verse_number == v_num
                    )
                )
                if exists and f"{s_num}:{v_num}" not in valid_refs:
                    valid_refs.append(f"{s_num}:{v_num}")

            for ref in valid_refs:
                db.add(EvaluationRelevantVerse(query_id=q.id, verse_ref=ref))

            print(f"Seeded query '{topic}' with {len(valid_refs)} verified verses.")

        db.commit()


if __name__ == "__main__":
    main()

