"""Semantic and multi-model combination search business logic."""
from __future__ import annotations

import math
import time

import numpy as np
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import hash_ip
from app.repositories import audit_repo, quran_repo, settings_repo
from app.schemas.search import (
    CombinationSearchRequest,
    CombinationSearchResponse,
    IndividualScores,
    ModelComboSummary,
    SemanticModelInfo,
    SemanticSearchHit,
    SemanticSearchRequest,
    SemanticSearchResponse,
)
from app.services.semantic_registry import BASE_MODEL_IDS, MODEL_DEFAULTS, semantic_registry

_COMBO_LABELS: dict[str, str] = {
    "w2v_ft": "Word2Vec + FastText",
    "w2v_glove": "Word2Vec + GloVe",
    "ft_glove": "FastText + GloVe",
    "multiview3": "Multi-View (3 Model)",
}


def get_available_models() -> list[SemanticModelInfo]:
    base_statuses = semantic_registry.get_models_status()
    infos = [SemanticModelInfo(**s) for s in base_statuses]
    all_ready = all(s["ready"] for s in base_statuses)
    first_ready = next((s for s in base_statuses if s["ready"]), None)
    infos.append(
        SemanticModelInfo(
            id="multiview",
            name="Multi-View (3 Model)",
            description="Gabungan Word2Vec, FastText, dan GloVe dengan skor rata-rata berbobot dan bonus voting.",
            source="multiview",
            ready=all_ready,
            dimension=first_ready["dimension"] if first_ready else 0,
            vocab_size=sum(s["vocab_size"] for s in base_statuses),
            verse_count=first_ready["verse_count"] if first_ready else 0,
            file_size_bytes=sum(s.get("file_size_bytes", 0) for s in base_statuses),
            built_at=first_ready["built_at"] if first_ready else None,
        )
    )
    return infos


def _adaptive_threshold(scores: np.ndarray, fallback: float = 0.35) -> float:
    positive = scores[scores > 0.05]
    if positive.size == 0:
        return fallback
    val = float(np.percentile(positive, 75))
    if math.isnan(val) or val <= 0.0:
        return fallback
    return round(min(max(val, 0.15), 0.85), 4)


def _score_model_map(
    model_id: str,
    query: str,
    allowed_ids: set[int] | None,
) -> tuple[dict[int, float], list[str], list[str]]:
    try:
        verse_ids, scores, matched, oov = semantic_registry.score_query(model_id, query)
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))

    result: dict[int, float] = {}
    for vid_raw, score_raw in zip(verse_ids.tolist(), scores.tolist()):
        vid = int(vid_raw)
        if allowed_ids is not None and vid not in allowed_ids:
            continue
        if score_raw > 0.0:
            result[vid] = float(score_raw)
    return result, matched, oov


def _build_hit_rows(
    db: Session,
    ranked_entries: list[tuple[int, float, IndividualScores | None, int]],
) -> list[SemanticSearchHit]:
    if not ranked_entries:
        return []
    ids = [entry[0] for entry in ranked_entries]
    verse_map = quran_repo.get_verses_by_ids(db, ids)
    hits: list[SemanticSearchHit] = []
    for vid, score, ind_scores, model_count in ranked_entries:
        meta = verse_map.get(vid)
        if not meta:
            continue
        hits.append(
            SemanticSearchHit(
                id=meta["id"],
                surah_number=meta["surah_number"],
                surah_name_arabic=meta["surah_name_arabic"],
                surah_name_latin=meta["surah_name_latin"],
                surah_meaning_id=meta["surah_meaning_id"],
                verse_number=meta["verse_number"],
                arabic_text=meta["arabic_text"],
                translation_id=meta["translation_id"],
                similarity=round(score, 4),
                individual_scores=ind_scores,
                model_count=model_count,
            )
        )
    return hits


def execute_semantic_search(
    db: Session,
    payload: SemanticSearchRequest,
    *,
    user_id: int | None,
    client_ip: str,
) -> SemanticSearchResponse:
    started = time.perf_counter()
    cfg = settings_repo.get_or_create_search_settings(db)
    if payload.page_size > cfg.max_page_size:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Jumlah hasil per halaman maksimal {cfg.max_page_size}.",
        )
    allowed_ids = (
        quran_repo.get_surah_verse_ids(db, payload.surah_number)
        if payload.surah_number is not None
        else None
    )
    adaptive = payload.threshold is None

    if payload.model == "multiview":
        per_model_scores: dict[str, dict[int, float]] = {}
        matched_set: dict[str, None] = {}
        oov_set: dict[str, None] = {}
        for mid in BASE_MODEL_IDS:
            smap, matched, oov = _score_model_map(mid, payload.query, allowed_ids)
            per_model_scores[mid] = smap
            for t in matched:
                matched_set[t] = None
            for t in oov:
                oov_set[t] = None

        all_vids: set[int] = set()
        for smap in per_model_scores.values():
            all_vids.update(smap.keys())

        combined: list[tuple[int, float, IndividualScores | None, int]] = []
        raw_scores: list[float] = []
        for vid in all_vids:
            w2v = per_model_scores["word2vec"].get(vid, 0.0)
            ft = per_model_scores["fasttext"].get(vid, 0.0)
            gv = per_model_scores["glove"].get(vid, 0.0)
            active = [s for s in (w2v, ft, gv) if s > 0.0]
            if not active:
                continue
            avg = sum(active) / len(active)
            strong_count = sum(1 for s in (w2v, ft, gv) if s >= 0.25)
            bonus = 0.05 if strong_count >= 2 else 0.0
            final_score = min(avg + bonus, 1.0)
            raw_scores.append(final_score)
            combined.append(
                (
                    vid,
                    final_score,
                    IndividualScores(
                        word2vec=round(w2v, 4),
                        fasttext=round(ft, 4),
                        glove=round(gv, 4),
                    ),
                    strong_count,
                )
            )

        effective_threshold = (
            _adaptive_threshold(np.array(raw_scores, dtype=np.float32))
            if adaptive
            else float(payload.threshold)
        )
        filtered = [e for e in combined if e[1] >= effective_threshold]
        filtered.sort(key=lambda e: e[1], reverse=True)
        tokens = list(matched_set.keys())
        oov_tokens = [t for t in oov_set.keys() if t not in matched_set]
    else:
        smap, tokens, oov_tokens = _score_model_map(payload.model, payload.query, allowed_ids)
        score_arr = np.array(list(smap.values()), dtype=np.float32) if smap else np.array([], dtype=np.float32)
        effective_threshold = (
            _adaptive_threshold(score_arr)
            if adaptive
            else float(payload.threshold)
        )
        filtered = [
            (vid, sc, None, 1)
            for vid, sc in smap.items()
            if sc >= effective_threshold
        ]
        filtered.sort(key=lambda e: e[1], reverse=True)

    total = len(filtered)
    total_pages = math.ceil(total / payload.page_size) if total > 0 else 1
    start = (payload.page - 1) * payload.page_size
    page_entries = filtered[start : start + payload.page_size]
    items = _build_hit_rows(db, page_entries)
    duration_ms = round((time.perf_counter() - started) * 1000, 2)

    audit_repo.record_search_log(
        db,
        query=payload.query,
        mode=f"semantic:{payload.model}",
        surah_filter=payload.surah_number,
        result_count=total,
        duration_ms=duration_ms,
        user_id=user_id,
        ip_hash=hash_ip(client_ip),
    )

    return SemanticSearchResponse(
        query=payload.query,
        model=payload.model,
        effective_threshold=round(effective_threshold, 4),
        adaptive_threshold=adaptive,
        surah_filter=payload.surah_number,
        page=payload.page,
        page_size=payload.page_size,
        total=total,
        total_pages=total_pages,
        duration_ms=duration_ms,
        tokens=tokens,
        oov_tokens=oov_tokens,
        items=items,
    )


def execute_combination_search(
    db: Session,
    payload: CombinationSearchRequest,
    *,
    user_id: int | None,
    client_ip: str,
) -> CombinationSearchResponse:
    started = time.perf_counter()
    cfg = settings_repo.get_or_create_search_settings(db)
    if payload.page_size > cfg.max_page_size:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Jumlah hasil per halaman maksimal {cfg.max_page_size}.",
        )
    allowed_ids = (
        quran_repo.get_surah_verse_ids(db, payload.surah_number)
        if payload.surah_number is not None
        else None
    )

    if payload.combo == "w2v_ft":
        participants = [("word2vec", payload.weight_a), ("fasttext", payload.weight_b)]
    elif payload.combo == "w2v_glove":
        participants = [("word2vec", payload.weight_a), ("glove", payload.weight_b)]
    elif payload.combo == "ft_glove":
        participants = [("fasttext", payload.weight_a), ("glove", payload.weight_b)]
    else:
        participants = [
            ("word2vec", payload.w2v_weight),
            ("fasttext", payload.ft_weight),
            ("glove", payload.glove_weight),
        ]

    adaptive = payload.threshold is None
    raw_maps: dict[str, dict[int, float]] = {}
    matched_tokens_ordered: dict[str, None] = {}
    all_positive: list[float] = []

    for mid, _ in participants:
        smap, matched, _ = _score_model_map(mid, payload.query, allowed_ids)
        raw_maps[mid] = smap
        all_positive.extend(smap.values())
        for t in matched:
            matched_tokens_ordered[t] = None

    effective_threshold = (
        _adaptive_threshold(np.array(all_positive, dtype=np.float32))
        if adaptive
        else float(payload.threshold)
    )

    # Filter each model's candidates by threshold & build summaries
    filtered_maps: dict[str, dict[int, float]] = {}
    top_ids_needed: set[int] = set()
    sorted_per_model: dict[str, list[tuple[int, float]]] = {}
    for mid, _ in participants:
        fmap = {vid: sc for vid, sc in raw_maps[mid].items() if sc >= effective_threshold}
        filtered_maps[mid] = fmap
        ranked = sorted(fmap.items(), key=lambda kv: kv[1], reverse=True)
        sorted_per_model[mid] = ranked
        for vid, _ in ranked[:5]:
            top_ids_needed.add(vid)

    top_verse_meta = quran_repo.get_verses_by_ids(db, list(top_ids_needed)) if top_ids_needed else {}
    model_summaries: list[ModelComboSummary] = []
    for mid, _ in participants:
        ranked = sorted_per_model[mid]
        avg_score = (sum(sc for _, sc in ranked) / len(ranked)) if ranked else 0.0
        top_refs: list[str] = []
        for vid, _ in ranked[:5]:
            meta = top_verse_meta.get(vid)
            if meta:
                top_refs.append(f"QS. {meta['surah_number']}:{meta['verse_number']}")
        model_summaries.append(
            ModelComboSummary(
                model_id=mid,
                model_name=MODEL_DEFAULTS[mid]["name"],
                total_hits=len(ranked),
                avg_score=round(avg_score, 4),
                top_refs=top_refs,
            )
        )

    # Merge candidates across participating models
    all_candidate_ids: set[int] = set()
    for fmap in filtered_maps.values():
        all_candidate_ids.update(fmap.keys())

    is_dual = payload.combo != "multiview3"
    merged: list[tuple[int, float, IndividualScores | None, int]] = []
    overlap_count = 0

    for vid in all_candidate_ids:
        present_models = [(mid, w, filtered_maps[mid][vid]) for mid, w in participants if vid in filtered_maps[mid]]
        model_count = len(present_models)
        if model_count >= 2:
            overlap_count += 1

        if is_dual and payload.require_both and model_count < 2:
            continue
        if not is_dual and payload.use_voting_filter and model_count < 2:
            continue

        denom = sum(w for _, w, _ in present_models)
        if denom <= 0.0:
            base_sim = sum(sc for _, _, sc in present_models) / model_count
        else:
            base_sim = sum(w * sc for _, w, sc in present_models) / denom

        final_sim = min(base_sim + (payload.voting_bonus if model_count >= 2 else 0.0), 1.0)
        ind_scores = IndividualScores(
            word2vec=round(raw_maps["word2vec"].get(vid, 0.0), 4) if "word2vec" in raw_maps else None,
            fasttext=round(raw_maps["fasttext"].get(vid, 0.0), 4) if "fasttext" in raw_maps else None,
            glove=round(raw_maps["glove"].get(vid, 0.0), 4) if "glove" in raw_maps else None,
        )
        merged.append((vid, final_sim, ind_scores, model_count))

    merged.sort(key=lambda e: e[1], reverse=True)
    total = len(merged)
    total_pages = math.ceil(total / payload.page_size) if total > 0 else 1
    start = (payload.page - 1) * payload.page_size
    items = _build_hit_rows(db, merged[start : start + payload.page_size])
    duration_ms = round((time.perf_counter() - started) * 1000, 2)

    audit_repo.record_search_log(
        db,
        query=payload.query,
        mode=f"combo:{payload.combo}",
        surah_filter=payload.surah_number,
        result_count=total,
        duration_ms=duration_ms,
        user_id=user_id,
        ip_hash=hash_ip(client_ip),
    )

    return CombinationSearchResponse(
        query=payload.query,
        combo=payload.combo,
        combo_label=_COMBO_LABELS[payload.combo],
        effective_threshold=round(effective_threshold, 4),
        adaptive_threshold=adaptive,
        surah_filter=payload.surah_number,
        page=payload.page,
        page_size=payload.page_size,
        total=total,
        total_pages=total_pages,
        overlap_count=overlap_count,
        duration_ms=duration_ms,
        tokens=list(matched_tokens_ordered.keys()),
        model_summaries=model_summaries,
        items=items,
    )

