"""Lightweight JSON-backed Islamic concept ontology service for query expansion."""
from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Any

from app.core.config import REPO_ROOT

DEFAULT_ONTOLOGY_PATH = REPO_ROOT / "data" / "ontology" / "ontology.json"


class OntologyService:
    def __init__(self, ontology_path: Path = DEFAULT_ONTOLOGY_PATH) -> None:
        self._path = ontology_path
        self._lock = threading.Lock()
        self._loaded = False
        self._concepts: list[dict[str, Any]] = []

    def _ensure_loaded(self) -> None:
        if self._loaded:
            return
        with self._lock:
            if not self._loaded:
                self._load_unlocked()

    def _load_unlocked(self) -> None:
        if not self._path.exists():
            self._concepts = []
            self._loaded = True
            return
        try:
            raw = json.loads(self._path.read_text(encoding="utf-8"))
            concepts = raw.get("concepts", [])
            self._concepts = concepts if isinstance(concepts, list) else []
        except (OSError, json.JSONDecodeError):
            self._concepts = []
        self._loaded = True

    def reload(self) -> int:
        with self._lock:
            self._load_unlocked()
            return len(self._concepts)

    def get_concept_count(self) -> int:
        self._ensure_loaded()
        return len(self._concepts)

    def find_concept(self, keyword: str) -> dict[str, Any] | None:
        self._ensure_loaded()
        needle = keyword.strip().lower()
        if not needle:
            return None
        for concept in self._concepts:
            cid = str(concept.get("id", "")).lower()
            label = str(concept.get("label", "")).lower()
            synonyms = [str(s).lower() for s in concept.get("synonyms", [])]
            if cid == needle or label == needle or needle in synonyms:
                return concept
        return None

    def _collect_terms(self, concept: dict[str, Any]) -> list[str]:
        terms: list[str] = []
        label = str(concept.get("label", "")).strip()
        if label:
            terms.append(label)
        for syn in concept.get("synonyms", []):
            s = str(syn).strip()
            if s:
                terms.append(s)
        for rel in concept.get("related", []):
            r = str(rel).strip().replace("_", " ")
            if r:
                terms.append(r)
        return terms

    def expand_query(self, query_text: str, *, max_terms: int = 12) -> list[str]:
        """Expand query using ontology concept label, synonyms, and related concepts."""
        cleaned = query_text.strip()
        if not cleaned:
            return []

        expanded: list[str] = [cleaned]
        seen: set[str] = {cleaned.lower()}

        def add_term(term: str) -> None:
            key = term.strip().lower()
            if not key or key in seen or len(expanded) >= max_terms:
                return
            seen.add(key)
            expanded.append(term.strip())

        main_concept = self.find_concept(cleaned)
        if main_concept:
            for term in self._collect_terms(main_concept):
                add_term(term)
        else:
            for word in cleaned.split():
                concept = self.find_concept(word)
                if concept:
                    for term in self._collect_terms(concept):
                        add_term(term)

        return expanded


ontology_service = OntologyService()

