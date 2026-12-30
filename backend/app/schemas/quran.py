"""Quran Surah and Verse schemas."""
from __future__ import annotations

from pydantic import BaseModel, ConfigDict


class SurahSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    surah_number: int
    name_arabic: str
    name_latin: str
    meaning_id: str
    total_ayah: int


class VerseNeighbor(BaseModel):
    surah_number: int
    verse_number: int
    arabic_text: str
    translation_id: str


class VerseDetail(BaseModel):
    id: int
    surah_number: int
    surah_name_arabic: str
    surah_name_latin: str
    surah_meaning_id: str
    total_ayah: int
    verse_number: int
    arabic_text: str
    translation_id: str
    tafsir_kemenag: str | None = None
    previous_verse: VerseNeighbor | None = None
    next_verse: VerseNeighbor | None = None

