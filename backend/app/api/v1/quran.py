"""Public Quran reference endpoints (surah list and verse detail with tafsir)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Path, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.repositories import quran_repo
from app.schemas.common import ApiResponse
from app.schemas.quran import SurahSummary, VerseDetail, VerseNeighbor

router = APIRouter(prefix="/quran", tags=["quran"])


@router.get("/surahs", response_model=ApiResponse[list[SurahSummary]])
def list_surahs(db: Session = Depends(get_db)) -> ApiResponse[list[SurahSummary]]:
    surahs = quran_repo.list_surahs(db)
    return ApiResponse(data=[SurahSummary.model_validate(s) for s in surahs])


@router.get(
    "/verses/{surah_number}/{verse_number}",
    response_model=ApiResponse[VerseDetail],
)
def get_verse_detail(
    surah_number: int = Path(..., ge=1, le=114),
    verse_number: int = Path(..., ge=1, le=286),
    db: Session = Depends(get_db),
) -> ApiResponse[VerseDetail]:
    result = quran_repo.get_verse_with_context(db, surah_number, verse_number)
    if not result:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ayat tidak ditemukan.",
        )
    surah, verse, prev_v, next_v = result
    return ApiResponse(
        data=VerseDetail(
            id=verse.id,
            surah_number=surah.surah_number,
            surah_name_arabic=surah.name_arabic,
            surah_name_latin=surah.name_latin,
            surah_meaning_id=surah.meaning_id,
            total_ayah=surah.total_ayah,
            verse_number=verse.verse_number,
            arabic_text=verse.arabic_text,
            translation_id=verse.translation_id,
            tafsir_kemenag=verse.tafsir_kemenag,
            previous_verse=VerseNeighbor(
                surah_number=prev_v.surah_number,
                verse_number=prev_v.verse_number,
                arabic_text=prev_v.arabic_text,
                translation_id=prev_v.translation_id,
            )
            if prev_v
            else None,
            next_verse=VerseNeighbor(
                surah_number=next_v.surah_number,
                verse_number=next_v.verse_number,
                arabic_text=next_v.arabic_text,
                translation_id=next_v.translation_id,
            )
            if next_v
            else None,
        )
    )

