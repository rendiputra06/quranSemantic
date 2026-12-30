"""Quran Surah and Verse ORM models."""
from __future__ import annotations

from sqlalchemy import ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class Surah(Base):
    __tablename__ = "surahs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    surah_number: Mapped[int] = mapped_column(Integer, unique=True, index=True, nullable=False)
    name_arabic: Mapped[str] = mapped_column(String(120), nullable=False)
    name_latin: Mapped[str] = mapped_column(String(120), nullable=False)
    meaning_id: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    total_ayah: Mapped[int] = mapped_column(Integer, nullable=False)

    verses: Mapped[list["Verse"]] = relationship(
        back_populates="surah", cascade="all, delete-orphan"
    )


class Verse(Base):
    __tablename__ = "verses"
    __table_args__ = (
        UniqueConstraint("surah_number", "verse_number", name="uq_verses_surah_verse"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    surah_number: Mapped[int] = mapped_column(
        Integer, ForeignKey("surahs.surah_number", ondelete="CASCADE"), index=True, nullable=False
    )
    verse_number: Mapped[int] = mapped_column(Integer, nullable=False)
    arabic_text: Mapped[str] = mapped_column(Text, nullable=False)
    translation_id: Mapped[str] = mapped_column(Text, nullable=False)
    tafsir_kemenag: Mapped[str | None] = mapped_column(Text, nullable=True)

    surah: Mapped[Surah] = relationship(back_populates="verses")

