"""Safe zero-dependency XLSX verse-reference parser using Python stdlib zipfile + XML."""
from __future__ import annotations

import io
import re
import zipfile
from typing import Any
from xml.etree import ElementTree as ET

from fastapi import HTTPException, status

MAX_XLSX_BYTES = 2 * 1024 * 1024  # 2 MB compressed
MAX_UNCOMPRESSED_BYTES = 10 * 1024 * 1024  # 10 MB uncompressed zip-bomb guard
MAX_CELLS_PER_SHEET = 50_000

_QS_REF_RE = re.compile(r"\b(?:qs\.?\s*)?(\d{1,3})\s*:\s*(\d{1,3})\b", re.IGNORECASE)
_NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
_NS_REL_ATTR = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
_NS_PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships"


def _sort_ref(ref: str) -> tuple[int, int]:
    s, v = ref.split(":", 1)
    return int(s), int(v)


def extract_verse_refs_from_strings(values: list[str]) -> dict[str, Any]:
    """Extract normalized 'surah:ayat' references from freeform text/cell values."""
    unique: set[str] = set()
    duplicates = 0
    valid_format = 0

    for raw in values:
        if not raw:
            continue
        for match in _QS_REF_RE.finditer(raw):
            s_num = int(match.group(1))
            v_num = int(match.group(2))
            if not (1 <= s_num <= 114 and 1 <= v_num <= 286):
                continue
            valid_format += 1
            ref = f"{s_num}:{v_num}"
            if ref in unique:
                duplicates += 1
            else:
                unique.add(ref)

    sorted_verses = sorted(unique, key=_sort_ref)
    return {
        "verses": sorted_verses,
        "duplicates": duplicates,
        "total_cells": len(values),
        "valid_format": valid_format,
    }


def _read_zip_member_safe(zf: zipfile.ZipFile, member_name: str) -> bytes:
    info = zf.getinfo(member_name)
    if info.file_size > MAX_UNCOMPRESSED_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Isi file Excel melebihi batas ukuran aman.",
        )
    return zf.read(member_name)


def _load_shared_strings(zf: zipfile.ZipFile) -> list[str]:
    if "xl/sharedStrings.xml" not in zf.namelist():
        return []
    raw_xml = _read_zip_member_safe(zf, "xl/sharedStrings.xml")
    root = ET.fromstring(raw_xml)
    shared: list[str] = []
    for si in root.findall(f"{{{_NS_MAIN}}}si"):
        texts = [t.text or "" for t in si.iter(f"{{{_NS_MAIN}}}t")]
        shared.append("".join(texts))
    return shared


def _resolve_sheet_targets(zf: zipfile.ZipFile) -> list[tuple[str, str]]:
    names = set(zf.namelist())
    if "xl/workbook.xml" not in names:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Struktur file Excel (.xlsx) tidak valid (workbook.xml tidak ditemukan).",
        )
    wb_root = ET.fromstring(_read_zip_member_safe(zf, "xl/workbook.xml"))
    rel_map: dict[str, str] = {}
    if "xl/_rels/workbook.xml.rels" in names:
        rel_root = ET.fromstring(
            _read_zip_member_safe(zf, "xl/_rels/workbook.xml.rels")
        )
        for rel in rel_root.findall(f"{{{_NS_PKG_REL}}}Relationship"):
            rid = rel.attrib.get("Id")
            target = rel.attrib.get("Target", "").lstrip("/")
            if rid and target:
                if not target.startswith("xl/"):
                    target = f"xl/{target}"
                rel_map[rid] = target

    targets: list[tuple[str, str]] = []
    for idx, sheet in enumerate(wb_root.iter(f"{{{_NS_MAIN}}}sheet"), start=1):
        sheet_name = sheet.attrib.get("name", f"Sheet{idx}")
        rid = sheet.attrib.get(_NS_REL_ATTR)
        target = rel_map.get(rid or "") if rid else None
        if not target:
            candidate = f"xl/worksheets/sheet{idx}.xml"
            target = candidate if candidate in names else ""
        if target and target in names:
            targets.append((sheet_name, target))
    return targets


def parse_xlsx_bytes(raw: bytes) -> list[dict[str, Any]]:
    """Safely parse all worksheets of an .xlsx file and extract Quran verse references."""
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="File Excel kosong."
        )
    if len(raw) > MAX_XLSX_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ukuran file Excel maksimal 2 MB.",
        )

    try:
        zf = zipfile.ZipFile(io.BytesIO(raw), "r")
    except zipfile.BadZipFile:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File bukan arsip Excel (.xlsx) yang valid.",
        )

    with zf:
        total_uncompressed = sum(info.file_size for info in zf.infolist())
        if total_uncompressed > MAX_UNCOMPRESSED_BYTES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Ukuran ekstrak file Excel melebihi batas aman (10 MB).",
            )

        try:
            shared_strings = _load_shared_strings(zf)
            targets = _resolve_sheet_targets(zf)
            sheets_out: list[dict[str, Any]] = []

            for sheet_name, member_path in targets:
                sheet_root = ET.fromstring(_read_zip_member_safe(zf, member_path))
                cell_values: list[str] = []
                for cell in sheet_root.iter(f"{{{_NS_MAIN}}}c"):
                    if len(cell_values) >= MAX_CELLS_PER_SHEET:
                        break
                    ctype = cell.attrib.get("t", "")
                    if ctype == "s":
                        v_el = cell.find(f"{{{_NS_MAIN}}}v")
                        if v_el is not None and v_el.text and v_el.text.isdigit():
                            idx = int(v_el.text)
                            if 0 <= idx < len(shared_strings):
                                cell_values.append(shared_strings[idx])
                    elif ctype == "inlineStr":
                        texts = [t.text or "" for t in cell.iter(f"{{{_NS_MAIN}}}t")]
                        cell_values.append("".join(texts))
                    elif ctype in ("str", ""):
                        v_el = cell.find(f"{{{_NS_MAIN}}}v")
                        if v_el is not None and v_el.text:
                            cell_values.append(v_el.text)

                extracted = extract_verse_refs_from_strings(cell_values)
                sheets_out.append({"name": sheet_name, **extracted})

            return sheets_out
        except ET.ParseError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="XML di dalam file Excel (.xlsx) tidak dapat diparsing.",
            )

