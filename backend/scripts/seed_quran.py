#!/usr/bin/env python3
"""Idempotent CLI script to import all 114 Quran surahs & verses + rebuild FTS5 index."""
from __future__ import annotations

import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import select  # noqa: E402

from app.core.config import DATA_DIR  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.models.quran import Surah, Verse  # noqa: E402
from app.repositories import quran_repo  # noqa: E402


def seed_quran(surah_dir: Path) -> tuple[int, int, int]:
    json_files = sorted(surah_dir.glob("*.json"), key=lambda p: int(p.stem))
    if not json_files:
        raise FileNotFoundError(f"Tidak ada file JSON surah di {surah_dir}")

    surah_count = 0
    verse_count = 0

    with SessionLocal() as db:
        for path in json_files:
            raw = json.loads(path.read_text(encoding="utf-8"))
            surah_key = next(iter(raw.keys()))
            payload = raw[surah_key]
            surah_number = int(payload["number"])

            surah = db.scalar(select(Surah).where(Surah.surah_number == surah_number))
            meaning_id = payload.get("translations", {}).get("id", {}).get("name", "")
            total_ayah = int(payload["number_of_ayah"])

            if not surah:
                surah = Surah(
                    surah_number=surah_number,
                    name_arabic=payload["name"],
                    name_latin=payload["name_latin"],
                    meaning_id=meaning_id,
                    total_ayah=total_ayah,
                )
                db.add(surah)
                db.flush()
            else:
                surah.name_arabic = payload["name"]
                surah.name_latin = payload["name_latin"]
                surah.meaning_id = meaning_id
                surah.total_ayah = total_ayah
            surah_count += 1

            arabic_map: dict[str, str] = payload.get("text", {})
            trans_map: dict[str, str] = (
                payload.get("translations", {}).get("id", {}).get("text", {})
            )
            tafsir_map: dict[str, str] = (
                payload.get("tafsir", {}).get("id", {}).get("kemenag", {}).get("text", {})
            )

            existing_verses = {
                v.verse_number: v
                for v in db.scalars(
                    select(Verse).where(Verse.surah_number == surah_number)
                ).all()
            }

            for ayah_str, arabic_text in sorted(arabic_map.items(), key=lambda kv: int(kv[0])):
                ayah_num = int(ayah_str)
                translation_id = trans_map.get(ayah_str, "").strip()
                tafsir_text = tafsir_map.get(ayah_str)

                existing = existing_verses.get(ayah_num)
                if not existing:
                    db.add(
                        Verse(
                            surah_number=surah_number,
                            verse_number=ayah_num,
                            arabic_text=arabic_text.strip(),
                            translation_id=translation_id,
                            tafsir_kemenag=tafsir_text.strip() if tafsir_text else None,
                        )
                    )
                else:
                    existing.arabic_text = arabic_text.strip()
                    existing.translation_id = translation_id
                    existing.tafsir_kemenag = tafsir_text.strip() if tafsir_text else None
                verse_count += 1

        db.commit()
        indexed = quran_repo.rebuild_fts_index(db)

    return surah_count, verse_count, indexed


def main() -> None:
    surah_dir = DATA_DIR / "quran" / "surah"
    surahs, verses, indexed = seed_quran(surah_dir)
    print(f"Import selesai: {surahs} surah, {verses} ayat, {indexed} ayat terindeks FTS5.")


if __name__ == "__main__":
    main()

