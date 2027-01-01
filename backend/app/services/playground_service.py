"""Business logic for the Public Semantic Playground (Simulator, Indexing Lab, Vector Explorer)."""
from __future__ import annotations

import math
import time

import numpy as np
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.quran import Surah, Verse
from app.repositories import quran_repo
from app.schemas.playground import (
    IndexingArtifactPreview,
    IndexingSimulateRequest,
    IndexingSimulateResponse,
    IndexingVerseItem,
    InspectorSimilarWord,
    InspectorVerseHit,
    ModelComparisonSummary,
    ModelInspectRequest,
    ModelInspectResponse,
    ModelInspectSide,
    NeighborItem,
    NeighborsResponse,
    PcaPoint,
    PlaygroundIndividualScores,
    PlaygroundResultItem,
    PlaygroundSimulateRequest,
    PlaygroundSimulateResponse,
    PreprocessingTrace,
    SharedNeighborItem,
    TokenVectorDetail,
    TopDimContribution,
    VectorDetailResponse,
    VectorExplorerItem,
    VectorExplorerResponse,
    VectorStats,
    VectorSummary,
    ViewSegment,
    WorkedAggregationTrace,
    WorkedDimRow,
    WorkedExampleRequest,
    WorkedExampleResponse,
    WorkedModelTrace,
    WorkedTokenVector,
)
from app.services.semantic_registry import (
    BASE_MODEL_IDS,
    MODEL_DEFAULTS,
    LoadedSemanticModel,
    semantic_registry,
)
from app.services.text_preprocessing import tokenize_id


def _trace_preprocessing(text: str) -> PreprocessingTrace:
    tokens_all = tokenize_id(text, remove_stopwords=False)
    filtered = tokenize_id(text, remove_stopwords=True)
    filtered_set = set(filtered)
    stopwords_removed = [tok for tok in tokens_all if tok not in filtered_set]
    return PreprocessingTrace(
        raw=text,
        lowercased=text.lower(),
        tokens_all=tokens_all,
        filtered_tokens=filtered,
        stopwords_removed=stopwords_removed,
    )


def _to_vector_summary(vec: np.ndarray) -> VectorSummary:
    flat = np.asarray(vec, dtype=np.float32).flatten()
    values = [round(float(x), 6) for x in flat.tolist()]
    return VectorSummary(
        dimensions=int(flat.shape[0]),
        magnitude=round(float(np.linalg.norm(flat)), 6),
        values_preview=values[:10],
        values_full=values,
    )


def _compute_pca_2d(
    query_vec: np.ndarray,
    verse_points: list[tuple[str, float, int, int, np.ndarray]],
) -> list[PcaPoint]:
    if len(verse_points) < 2:
        return []
    q_flat = np.asarray(query_vec, dtype=np.float64).flatten()
    dim = q_flat.shape[0]
    valid_verses = [vp for vp in verse_points if vp[4].shape[0] == dim]
    if len(valid_verses) < 2:
        return []

    mat = np.vstack([q_flat, *[vp[4].astype(np.float64).flatten() for vp in valid_verses]])
    centered = mat - mat.mean(axis=0, keepdims=True)
    u, s, _ = np.linalg.svd(centered, full_matrices=False)
    coords = u[:, :2] * s[:2]

    points: list[PcaPoint] = [
        PcaPoint(
            label="Kueri",
            x=round(float(coords[0, 0]), 4),
            y=round(float(coords[0, 1]), 4),
            type="query",
            similarity=1.0,
        )
    ]
    for idx, (label, sim, surah_num, verse_num, _) in enumerate(valid_verses, start=1):
        points.append(
            PcaPoint(
                label=label,
                x=round(float(coords[idx, 0]), 4),
                y=round(float(coords[idx, 1]), 4),
                type="verse",
                similarity=round(sim, 4),
                surah_number=surah_num,
                verse_number=verse_num,
            )
        )
    return points


def _concat_weighted_vectors(
    items: list[tuple[np.ndarray, float]],
) -> np.ndarray | None:
    """Concatenate heterogeneous-dim vectors with optional weights and L2-normalize."""
    if not items:
        return None
    weights = [max(float(w), 0.0) for _, w in items]
    if sum(weights) <= 1e-12:
        weights = [1.0] * len(items)
    parts = [
        (vec.astype(np.float32).flatten() * w)
        for (vec, _), w in zip(items, weights)
    ]
    concat = np.concatenate(parts, axis=0)
    norm = float(np.linalg.norm(concat))
    return (concat / norm).astype(np.float32) if norm > 1e-12 else None


def run_simulation(
    db: Session, payload: PlaygroundSimulateRequest
) -> PlaygroundSimulateResponse:
    started = time.perf_counter()
    prep = _trace_preprocessing(payload.query)
    if not prep.filtered_tokens:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kueri tidak mengandung kata bermakna setelah preprocessing.",
        )

    sub_vectors_out: dict[str, VectorSummary | None] | None = None
    aggregation_used = payload.aggregation_method if payload.model == "multiview" else None

    if payload.model != "multiview":
        try:
            q_vec, matched, oov = semantic_registry.encode_tokens(
                payload.model, prep.filtered_tokens, payload.token_weights
            )
        except LookupError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))

        if q_vec is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Seluruh token kueri tidak ditemukan di kosakata model (OOV).",
            )

        vids, scores = semantic_registry.score_with_vector(payload.model, q_vec)
        order = np.argsort(scores)[::-1][: payload.limit]
        ranked = [
            (int(vids[i]), float(scores[i]), None, 1)
            for i in order.tolist()
            if float(scores[i]) > 0.0
        ]
        meta_map = quran_repo.get_verses_by_ids(db, [r[0] for r in ranked])
        pca_inputs: list[tuple[str, float, int, int, np.ndarray]] = []
        for vid, sim, _, _ in ranked[:12]:
            meta = meta_map.get(vid)
            v_vec = semantic_registry.get_verse_vector_by_id(payload.model, vid)
            if meta and v_vec is not None:
                pca_inputs.append(
                    (f"{meta['surah_number']}:{meta['verse_number']}", sim, meta["surah_number"], meta["verse_number"], v_vec)
                )
        pca_points = _compute_pca_2d(q_vec, pca_inputs)
        query_vec_summary = _to_vector_summary(q_vec)
        matched_tokens, oov_tokens = matched, oov
    else:
        sub_vecs: dict[str, np.ndarray | None] = {}
        raw_maps: dict[str, dict[int, float]] = {}
        matched_set: dict[str, None] = {}
        oov_set: dict[str, None] = {}
        w_map = {
            "word2vec": float(payload.model_weights.get("word2vec", 1.0)),
            "fasttext": float(payload.model_weights.get("fasttext", 1.0)),
            "glove": float(payload.model_weights.get("glove", 1.0)),
        }

        for mid in BASE_MODEL_IDS:
            try:
                vec, matched, oov = semantic_registry.encode_tokens(
                    mid, prep.filtered_tokens, payload.token_weights
                )
            except LookupError as exc:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
                )
            sub_vecs[mid] = vec
            for t in matched:
                matched_set[t] = None
            for t in oov:
                oov_set[t] = None
            if vec is not None:
                vids, scores = semantic_registry.score_with_vector(mid, vec)
                raw_maps[mid] = {
                    int(v): float(s) for v, s in zip(vids.tolist(), scores.tolist()) if s > 0.0
                }
            else:
                raw_maps[mid] = {}

        valid_sub = [v for v in sub_vecs.values() if v is not None]
        if not valid_sub:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Seluruh token kueri tidak dikenali oleh ketiga model (OOV).",
            )

        all_vids: set[int] = set()
        for smap in raw_maps.values():
            all_vids.update(smap.keys())

        ranked_raw: list[tuple[int, float, PlaygroundIndividualScores, int]] = []
        if payload.aggregation_method == "rank_fusion":
            max_rank = payload.limit * 3
            rank_maps: dict[str, dict[int, int]] = {}
            for mid in BASE_MODEL_IDS:
                top_m = sorted(raw_maps[mid].items(), key=lambda kv: kv[1], reverse=True)[:max_rank]
                rank_maps[mid] = {vid: r for r, (vid, _) in enumerate(top_m)}
            denom = max_rank * max(sum(w_map.values()), 1e-6)
            cand_ids: set[int] = set()
            for rmap in rank_maps.values():
                cand_ids.update(rmap.keys())
            for vid in cand_ids:
                sc_total = 0.0
                m_count = 0
                for mid in BASE_MODEL_IDS:
                    if vid in rank_maps[mid]:
                        sc_total += w_map[mid] * (max_rank - rank_maps[mid][vid])
                        m_count += 1
                norm_sc = min(sc_total / denom, 1.0)
                ranked_raw.append(
                    (
                        vid,
                        norm_sc,
                        PlaygroundIndividualScores(
                            word2vec=round(raw_maps["word2vec"].get(vid, 0.0), 4),
                            fasttext=round(raw_maps["fasttext"].get(vid, 0.0), 4),
                            glove=round(raw_maps["glove"].get(vid, 0.0), 4),
                        ),
                        m_count,
                    )
                )
        elif payload.aggregation_method == "concatenation":
            non_oov_mids = [mid for mid in BASE_MODEL_IDS if sub_vecs[mid] is not None]
            weighted_mids = [mid for mid in non_oov_mids if w_map[mid] > 1e-12]
            active_mids = weighted_mids if weighted_mids else non_oov_mids
            active_weights = (
                [w_map[mid] for mid in active_mids]
                if weighted_mids
                else [1.0] * len(active_mids)
            )
            norm_factor = max(
                math.sqrt(sum(w * w for w in active_weights))
                * math.sqrt(float(len(active_mids))),
                1e-6,
            )
            for vid in all_vids:
                s1 = raw_maps["word2vec"].get(vid, 0.0)
                s2 = raw_maps["fasttext"].get(vid, 0.0)
                s3 = raw_maps["glove"].get(vid, 0.0)
                num = sum(
                    w * raw_maps[mid].get(vid, 0.0)
                    for mid, w in zip(active_mids, active_weights)
                )
                sim = min(num / norm_factor, 1.0)
                m_count = sum(1 for mid in active_mids if raw_maps[mid].get(vid, 0.0) >= 0.25)
                ranked_raw.append(
                    (
                        vid,
                        sim,
                        PlaygroundIndividualScores(
                            word2vec=round(s1, 4),
                            fasttext=round(s2, 4),
                            glove=round(s3, 4),
                        ),
                        m_count,
                    )
                )
        else:  # score_fusion
            for vid in all_vids:
                active = [
                    (raw_maps[mid][vid], w_map[mid])
                    for mid in BASE_MODEL_IDS
                    if vid in raw_maps[mid] and raw_maps[mid][vid] > 0.0
                ]
                if not active:
                    continue
                denom = sum(w for _, w in active)
                avg = (
                    sum(s * w for s, w in active) / denom
                    if denom > 1e-6
                    else sum(s for s, _ in active) / len(active)
                )
                strong = sum(1 for s, _ in active if s >= 0.25)
                sim = min(avg + (payload.voting_bonus if strong >= 2 else 0.0), 1.0)
                ranked_raw.append(
                    (
                        vid,
                        sim,
                        PlaygroundIndividualScores(
                            word2vec=round(raw_maps["word2vec"].get(vid, 0.0), 4),
                            fasttext=round(raw_maps["fasttext"].get(vid, 0.0), 4),
                            glove=round(raw_maps["glove"].get(vid, 0.0), 4),
                        ),
                        strong,
                    )
                )

        ranked_raw.sort(key=lambda e: e[1], reverse=True)
        ranked = ranked_raw[: payload.limit]
        meta_map = quran_repo.get_verses_by_ids(db, [r[0] for r in ranked])

        # Concatenate all active non-OOV views (supports heterogeneous dims like 200D+100D+100D)
        non_oov_mids = [mid for mid in BASE_MODEL_IDS if sub_vecs[mid] is not None]
        weighted_mids = [mid for mid in non_oov_mids if w_map[mid] > 1e-12]
        active_mids = weighted_mids if weighted_mids else non_oov_mids
        concat_q = _concat_weighted_vectors(
            [(sub_vecs[mid], w_map[mid]) for mid in active_mids if sub_vecs[mid] is not None]
        )
        assert concat_q is not None
        query_vec_summary = _to_vector_summary(concat_q)
        sub_vectors_out = {
            mid: (_to_vector_summary(vec) if vec is not None else None)
            for mid, vec in sub_vecs.items()
        }

        pca_inputs = []
        for vid, sim, _, _ in ranked[:12]:
            meta = meta_map.get(vid)
            if not meta:
                continue
            vv_items: list[tuple[np.ndarray, float]] = []
            for mid in active_mids:
                sub_q = sub_vecs[mid]
                assert sub_q is not None
                v_m = semantic_registry.get_verse_vector_by_id(mid, vid)
                if v_m is None or v_m.shape[0] != sub_q.shape[0]:
                    v_m = np.zeros(sub_q.shape[0], dtype=np.float32)
                vv_items.append((v_m, w_map[mid]))
            concat_v = _concat_weighted_vectors(vv_items)
            if concat_v is not None:
                pca_inputs.append(
                    (f"{meta['surah_number']}:{meta['verse_number']}", sim, meta["surah_number"], meta["verse_number"], concat_v)
                )
        pca_points = _compute_pca_2d(concat_q, pca_inputs)
        matched_tokens = list(matched_set.keys())
        oov_tokens = [t for t in oov_set.keys() if t not in matched_set]

    results: list[PlaygroundResultItem] = []
    for vid, sim, ind, m_count in ranked:
        meta = meta_map.get(vid)
        if not meta:
            continue
        results.append(
            PlaygroundResultItem(
                id=meta["id"],
                ref=f"{meta['surah_number']}:{meta['verse_number']}",
                surah_number=meta["surah_number"],
                surah_name_latin=meta["surah_name_latin"],
                surah_name_arabic=meta["surah_name_arabic"],
                verse_number=meta["verse_number"],
                arabic_text=meta["arabic_text"],
                translation_id=meta["translation_id"],
                similarity=round(sim, 4),
                individual_scores=ind,
                model_count=m_count,
            )
        )

    duration_ms = round((time.perf_counter() - started) * 1000, 2)
    return PlaygroundSimulateResponse(
        query=payload.query,
        model=payload.model,
        aggregation_method=aggregation_used,
        duration_ms=duration_ms,
        preprocessing=prep,
        matched_tokens=matched_tokens,
        oov_tokens=oov_tokens,
        query_vector=query_vec_summary,
        sub_vectors=sub_vectors_out,
        pca_points=pca_points,
        results=results,
    )


def get_neighbors(word: str, model: str) -> NeighborsResponse:
    cleaned = word.strip().lower()
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kata tidak boleh kosong.",
        )

    if model == "multiview":
        merged: dict[str, list[float]] = {}
        for mid in BASE_MODEL_IDS:
            try:
                for w, sc in semantic_registry.find_nearest_neighbors(mid, cleaned, top_k=15):
                    merged.setdefault(w, []).append(sc)
            except LookupError:
                continue
        sorted_items = sorted(
            ((w, float(np.mean(scores))) for w, scores in merged.items()),
            key=lambda kv: kv[1],
            reverse=True,
        )[:10]
        return NeighborsResponse(
            word=cleaned,
            model="multiview",
            neighbors=[NeighborItem(word=w, similarity=round(s, 4)) for w, s in sorted_items],
        )

    try:
        items = semantic_registry.find_nearest_neighbors(model, cleaned, top_k=10)
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))
    return NeighborsResponse(
        word=cleaned,
        model=model,  # type: ignore[arg-type]
        neighbors=[NeighborItem(word=w, similarity=s) for w, s in items],
    )


def run_indexing_simulation(
    db: Session, payload: IndexingSimulateRequest
) -> IndexingSimulateResponse:
    surah = quran_repo.get_surah(db, payload.surah_number)
    if not surah:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Surah {payload.surah_number} tidak ditemukan.",
        )

    model = semantic_registry.get_model(payload.model)
    if model is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Model '{payload.model}' belum tersedia.",
        )

    stmt = (
        select(Verse)
        .where(Verse.surah_number == payload.surah_number)
        .order_by(Verse.verse_number.asc())
        .offset(payload.offset)
        .limit(payload.limit)
    )
    verses = list(db.scalars(stmt).all())

    items: list[IndexingVerseItem] = []
    for v in verses:
        prep = _trace_preprocessing(v.translation_id)
        _, matched, oov = semantic_registry.encode_tokens(payload.model, prep.filtered_tokens)
        vec = semantic_registry.get_verse_vector_by_id(payload.model, v.id)
        if vec is None:
            vec = np.zeros(model.dimension, dtype=np.float32)
        items.append(
            IndexingVerseItem(
                id=v.id,
                ref=f"{v.surah_number}:{v.verse_number}",
                verse_number=v.verse_number,
                arabic_text=v.arabic_text,
                translation_id=v.translation_id,
                preprocessing=prep,
                matched_tokens=matched,
                oov_tokens=oov,
                vector=_to_vector_summary(vec),
                artifact=IndexingArtifactPreview(
                    artifact_file=f"data/vectors/{payload.model}.npz",
                    dtype="float32",
                    bytes_per_verse=model.dimension * 4,
                    source=model.source,
                    storage_format="NumPy .npz (allow_pickle=False)",
                ),
            )
        )

    return IndexingSimulateResponse(
        surah_number=surah.surah_number,
        surah_name_latin=surah.name_latin,
        surah_name_arabic=surah.name_arabic,
        total_ayah=surah.total_ayah,
        offset=payload.offset,
        limit=payload.limit,
        model=payload.model,
        dimension=model.dimension,
        items=items,
    )


def query_vector_explorer(
    db: Session,
    *,
    model: str,
    page: int,
    page_size: int,
    search: str,
    match_word: str,
) -> VectorExplorerResponse:
    target_models = list(BASE_MODEL_IDS) if model == "multiview" else [model]
    primary = semantic_registry.get_model(target_models[0])
    if primary is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Model '{model}' belum tersedia.",
        )

    cleaned_word = match_word.strip().lower()
    word_summary: VectorSummary | None = None
    sim_map: dict[int, float] = {}

    if cleaned_word:
        if model == "multiview":
            sub_vecs: list[np.ndarray] = []
            acc: dict[int, list[float]] = {}
            for mid in BASE_MODEL_IDS:
                w_vec = semantic_registry.encode_single_token(mid, cleaned_word)
                if w_vec is not None:
                    sub_vecs.append(w_vec)
                    vids, scores = semantic_registry.score_with_vector(mid, w_vec)
                    for vid_r, sc_r in zip(vids.tolist(), scores.tolist()):
                        acc.setdefault(int(vid_r), []).append(float(sc_r))
            if not sub_vecs:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Kata '{cleaned_word}' tidak dikenali oleh model (OOV).",
                )
            avg_w = _average_vectors_same_dim(sub_vecs)
            if avg_w is not None:
                word_summary = _to_vector_summary(avg_w)
            sim_map = {vid: float(np.mean(scs)) for vid, scs in acc.items()}
        else:
            w_vec = semantic_registry.encode_single_token(model, cleaned_word)
            if w_vec is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Kata '{cleaned_word}' tidak dikenali oleh model (OOV).",
                )
            word_summary = _to_vector_summary(w_vec)
            vids, scores = semantic_registry.score_with_vector(model, w_vec)
            sim_map = {int(v): float(s) for v, s in zip(vids.tolist(), scores.tolist())}

    stmt = (
        select(
            Verse.id,
            Verse.surah_number,
            Surah.name_latin.label("surah_name_latin"),
            Verse.verse_number,
            Verse.arabic_text,
            Verse.translation_id,
        )
        .join(Surah, Surah.surah_number == Verse.surah_number)
        .order_by(Verse.surah_number.asc(), Verse.verse_number.asc())
    )
    all_rows = db.execute(stmt).mappings().all()

    search_lower = search.strip().lower()
    filtered = []
    for row in all_rows:
        ref = f"{row['surah_number']}:{row['verse_number']}"
        if search_lower:
            if (
                search_lower not in ref
                and search_lower not in row["surah_name_latin"].lower()
                and search_lower not in row["translation_id"].lower()
                and search_lower not in row["arabic_text"]
            ):
                continue
        filtered.append(row)

    if sim_map:
        filtered.sort(key=lambda r: sim_map.get(int(r["id"]), 0.0), reverse=True)

    total = len(filtered)
    total_pages = math.ceil(total / page_size) if total > 0 else 1
    safe_page = max(1, min(page, total_pages))
    start = (safe_page - 1) * page_size
    page_rows = filtered[start : start + page_size]

    items: list[VectorExplorerItem] = []
    for row in page_rows:
        vid = int(row["id"])
        if model == "multiview":
            vv_list = [
                v for mid in BASE_MODEL_IDS
                if (v := semantic_registry.get_verse_vector_by_id(mid, vid)) is not None
                and v.shape[0] == primary.dimension
            ]
            vec = _average_vectors_same_dim(vv_list)
        else:
            vec = semantic_registry.get_verse_vector_by_id(model, vid)
        if vec is None:
            vec = np.zeros(primary.dimension, dtype=np.float32)

        items.append(
            VectorExplorerItem(
                id=vid,
                ref=f"{row['surah_number']}:{row['verse_number']}",
                surah_number=int(row["surah_number"]),
                surah_name_latin=str(row["surah_name_latin"]),
                verse_number=int(row["verse_number"]),
                arabic_text=str(row["arabic_text"]),
                translation_id=str(row["translation_id"]),
                vector_preview=[round(float(x), 5) for x in vec[:10].tolist()],
                dimension=int(vec.shape[0]),
                similarity=round(sim_map[vid], 4) if sim_map and vid in sim_map else None,
            )
        )

    return VectorExplorerResponse(
        model=model,  # type: ignore[arg-type]
        dimension=primary.dimension,
        page=safe_page,
        page_size=page_size,
        total_verses=total,
        total_pages=total_pages,
        match_word=cleaned_word or None,
        word_vector=word_summary,
        items=items,
    )


def get_vector_detail(
    db: Session,
    surah_number: int,
    verse_number: int,
    *,
    model: str,
    match_word: str,
) -> VectorDetailResponse:
    result = quran_repo.get_verse_with_context(db, surah_number, verse_number)
    if not result:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ayat tidak ditemukan.",
        )
    surah, verse, _, _ = result

    primary_id = "word2vec" if model == "multiview" else model
    primary = semantic_registry.get_model(primary_id)
    if primary is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Model '{model}' belum tersedia.",
        )

    if model == "multiview":
        vv_list = [
            v for mid in BASE_MODEL_IDS
            if (v := semantic_registry.get_verse_vector_by_id(mid, verse.id)) is not None
            and v.shape[0] == primary.dimension
        ]
        v_vec = _average_vectors_same_dim(vv_list)
    else:
        v_vec = semantic_registry.get_verse_vector_by_id(model, verse.id)
    if v_vec is None:
        v_vec = np.zeros(primary.dimension, dtype=np.float32)

    prep = _trace_preprocessing(verse.translation_id)
    token_details: list[TokenVectorDetail] = []
    for tok in prep.filtered_tokens:
        if model == "multiview":
            t_vecs = [
                tv for mid in BASE_MODEL_IDS
                if (tv := semantic_registry.encode_single_token(mid, tok)) is not None
                and tv.shape[0] == primary.dimension
            ]
            t_vec = _average_vectors_same_dim(t_vecs)
        else:
            t_vec = semantic_registry.encode_single_token(model, tok)

        if t_vec is not None:
            token_details.append(
                TokenVectorDetail(
                    token=tok,
                    is_oov=False,
                    preview=[round(float(x), 4) for x in t_vec[:6].tolist()],
                )
            )
        else:
            token_details.append(TokenVectorDetail(token=tok, is_oov=True, preview=[]))

    cleaned_word = match_word.strip().lower()
    word_summary: VectorSummary | None = None
    cosine_sim: float | None = None
    prod_list: list[float] | None = None
    top_contribs: list[TopDimContribution] = []

    if cleaned_word:
        if model == "multiview":
            w_vecs = [
                wv for mid in BASE_MODEL_IDS
                if (wv := semantic_registry.encode_single_token(mid, cleaned_word)) is not None
                and wv.shape[0] == v_vec.shape[0]
            ]
            w_vec = _average_vectors_same_dim(w_vecs)
        else:
            w_vec = semantic_registry.encode_single_token(model, cleaned_word)

        if w_vec is not None and w_vec.shape[0] == v_vec.shape[0]:
            word_summary = _to_vector_summary(w_vec)
            products = (w_vec * v_vec).astype(np.float64)
            cosine_sim = round(float(np.clip(products.sum(), -1.0, 1.0)), 6)
            prod_list = [round(float(x), 6) for x in products.tolist()]
            top_idxs = np.argsort(np.abs(products))[::-1][:8]
            for idx in top_idxs.tolist():
                top_contribs.append(
                    TopDimContribution(
                        dimension=idx + 1,
                        query_val=round(float(w_vec[idx]), 5),
                        verse_val=round(float(v_vec[idx]), 5),
                        product=round(float(products[idx]), 6),
                    )
                )

    return VectorDetailResponse(
        id=verse.id,
        ref=f"{verse.surah_number}:{verse.verse_number}",
        surah_number=surah.surah_number,
        surah_name_latin=surah.name_latin,
        surah_name_arabic=surah.name_arabic,
        verse_number=verse.verse_number,
        arabic_text=verse.arabic_text,
        translation_id=verse.translation_id,
        model=model,  # type: ignore[arg-type]
        preprocessing=prep,
        token_details=token_details,
        verse_vector=_to_vector_summary(v_vec),
        match_word=cleaned_word or None,
        word_vector=word_summary,
        cosine_similarity=cosine_sim,
        element_wise_product=prod_list,
        top_contributions=top_contribs,
    )


_SHORT_MODEL_LABELS: dict[str, str] = {
    "word2vec": "Word2Vec",
    "fasttext": "FastText",
    "glove": "GloVe",
}


def _compute_vector_stats(vec: np.ndarray) -> VectorStats:
    flat = np.asarray(vec, dtype=np.float32).flatten()
    if flat.size == 0:
        return VectorStats(
            dimension=0,
            l2_norm=0.0,
            min_val=0.0,
            max_val=0.0,
            mean_val=0.0,
            std_val=0.0,
            positive_count=0,
            negative_count=0,
            near_zero_count=0,
        )
    near_zero = int(np.sum(np.abs(flat) <= 1e-4))
    positive = int(np.sum(flat > 1e-4))
    negative = int(np.sum(flat < -1e-4))
    return VectorStats(
        dimension=int(flat.shape[0]),
        l2_norm=round(float(np.linalg.norm(flat)), 6),
        min_val=round(float(np.min(flat)), 6),
        max_val=round(float(np.max(flat)), 6),
        mean_val=round(float(np.mean(flat)), 6),
        std_val=round(float(np.std(flat)), 6),
        positive_count=positive,
        negative_count=negative,
        near_zero_count=near_zero,
    )


def _find_nearest_words_from_vec(
    model: LoadedSemanticModel,
    vec: np.ndarray,
    exclude: set[str],
    top_k: int,
) -> list[tuple[str, float]]:
    if model.feature_vectors.shape[0] == 0:
        return []
    sims = (model.feature_vectors @ vec.astype(np.float32)).astype(np.float32)
    cand_k = min(int(sims.shape[0]), max(top_k * 8, 80))
    if cand_k < sims.shape[0]:
        part_idxs = np.argpartition(sims, -cand_k)[-cand_k:]
        order = part_idxs[np.argsort(sims[part_idxs])[::-1]]
    else:
        order = np.argsort(sims)[::-1]

    neighbors: list[tuple[str, float]] = []
    for idx in order.tolist():
        candidate = model.vocab[idx]
        if (
            candidate.startswith("<")
            or candidate.endswith(">")
            or len(candidate) < 2
            or candidate in exclude
        ):
            continue
        score = float(sims[idx])
        if score <= 0.0:
            break
        neighbors.append((candidate, round(score, 4)))
        if len(neighbors) >= top_k:
            break
    return neighbors


def _inspect_side(
    model_id: str,
    tokens: list[str],
    top_k: int,
    top_verses: int,
) -> tuple[ModelInspectSide, list[tuple[int, float]]]:
    exclude_set = set(tokens)
    joined_query = " ".join(tokens)

    if model_id != "multiview":
        model = semantic_registry.get_model(model_id)
        if model is None:
            default_meta = MODEL_DEFAULTS.get(model_id, {"name": model_id})
            return (
                ModelInspectSide(
                    model_id=model_id,  # type: ignore[arg-type]
                    model_name=default_meta["name"],
                    source="unknown",
                    vocab_size=0,
                    ready=False,
                    found=False,
                    match_type="oov",
                    oov_reason=f"Model '{default_meta['name']}' belum tersedia.",
                ),
                [],
            )

        vec, matched, oov = semantic_registry.encode_tokens(model_id, tokens)
        if vec is None:
            reason = f"Kata '{joined_query}' tidak ditemukan di kosakata {model.name} (OOV)."
            if model_id == "glove" and model.source == "pretrained":
                reason += " Model GloVe pretrained memakai kata dasar (stemmed), coba bentuk kata dasar."
            return (
                ModelInspectSide(
                    model_id=model_id,  # type: ignore[arg-type]
                    model_name=model.name,
                    source=model.source,
                    vocab_size=len(model.vocab),
                    ready=True,
                    found=False,
                    match_type="oov",
                    oov_reason=reason,
                    matched_tokens=matched,
                    oov_tokens=oov,
                ),
                [],
            )

        if len(tokens) > 1:
            match_type = "phrase"
        elif tokens[0] in model.vocab_to_idx:
            match_type = "exact"
        else:
            match_type = "subword"

        raw_neighbors = _find_nearest_words_from_vec(model, vec, exclude_set, top_k)
        similar_words = [
            InspectorSimilarWord(word=w, similarity=s, source_models=[model_id])
            for w, s in raw_neighbors
        ]

        verse_pairs: list[tuple[int, float]] = []
        if top_verses > 0:
            vids, scores = semantic_registry.score_with_vector(model_id, vec)
            v_k = min(int(scores.shape[0]), top_verses)
            if v_k > 0:
                part = np.argpartition(scores, -v_k)[-v_k:]
                order = part[np.argsort(scores[part])[::-1]]
                verse_pairs = [
                    (int(vids[i]), float(scores[i]))
                    for i in order.tolist()
                    if float(scores[i]) > 0.0
                ]

        return (
            ModelInspectSide(
                model_id=model_id,  # type: ignore[arg-type]
                model_name=model.name,
                source=model.source,
                vocab_size=len(model.vocab),
                ready=True,
                found=True,
                match_type=match_type,  # type: ignore[arg-type]
                matched_tokens=matched,
                oov_tokens=oov,
                vector=_to_vector_summary(vec),
                stats=_compute_vector_stats(vec),
                similar_words=similar_words,
            ),
            verse_pairs,
        )

    # Multi-View (concatenation of all ready base models)
    ready_models: list[LoadedSemanticModel] = []
    for mid in BASE_MODEL_IDS:
        m = semantic_registry.get_model(mid)
        if m is not None:
            ready_models.append(m)

    total_vocab = sum(len(m.vocab) for m in ready_models)
    if not ready_models:
        return (
            ModelInspectSide(
                model_id="multiview",
                model_name="Multi-View (3 Model)",
                source="multiview",
                vocab_size=0,
                ready=False,
                found=False,
                match_type="oov",
                oov_reason="Belum ada model dasar yang siap untuk Multi-View.",
            ),
            [],
        )

    segments: list[ViewSegment] = []
    concat_parts: list[np.ndarray] = []
    active_views: list[str] = []
    oov_views: list[str] = []
    matched_set: dict[str, None] = {}
    oov_set: dict[str, None] = {}
    neighbor_agg: dict[str, tuple[list[float], list[str]]] = {}
    per_view_scores: list[dict[int, float]] = []
    cursor = 0

    for m in ready_models:
        vec, matched, oov = semantic_registry.encode_tokens(m.model_id, tokens)
        for t in matched:
            matched_set[t] = None
        for t in oov:
            oov_set[t] = None
        start_dim = cursor
        end_dim = cursor + m.dimension
        cursor = end_dim

        found_view = vec is not None
        segments.append(
            ViewSegment(
                model_id=m.model_id,
                label=_SHORT_MODEL_LABELS.get(m.model_id, m.model_id),
                start_dim=start_dim,
                end_dim=end_dim,
                dimension=m.dimension,
                found=found_view,
            )
        )
        if found_view and vec is not None:
            active_views.append(m.model_id)
            concat_parts.append(vec.astype(np.float32))
            nn = _find_nearest_words_from_vec(m, vec, exclude_set, max(top_k * 2, 20))
            for w, s in nn:
                entry = neighbor_agg.get(w)
                if entry is None:
                    neighbor_agg[w] = ([s], [m.model_id])
                else:
                    entry[0].append(s)
                    entry[1].append(m.model_id)
            if top_verses > 0:
                vids, scores = semantic_registry.score_with_vector(m.model_id, vec)
                # Keep top candidate pool for fast fusion
                pool_k = min(int(scores.shape[0]), max(top_verses * 40, 200))
                part = np.argpartition(scores, -pool_k)[-pool_k:]
                per_view_scores.append(
                    {
                        int(vids[i]): float(scores[i])
                        for i in part.tolist()
                        if float(scores[i]) > 0.0
                    }
                )
        else:
            oov_views.append(m.model_id)
            concat_parts.append(np.zeros(m.dimension, dtype=np.float32))

    if not active_views:
        return (
            ModelInspectSide(
                model_id="multiview",
                model_name="Multi-View (3 Model)",
                source="multiview",
                vocab_size=total_vocab,
                ready=True,
                found=False,
                match_type="oov",
                oov_reason=f"Kata '{joined_query}' tidak dikenali oleh seluruh view model (OOV).",
                oov_tokens=list(oov_set.keys()),
                active_views=[],
                oov_views=oov_views,
                view_segments=segments,
            ),
            [],
        )

    concat_vec = np.concatenate(concat_parts).astype(np.float32)
    concat_norm = float(np.linalg.norm(concat_vec))
    normed_concat = (
        (concat_vec / concat_norm).astype(np.float32)
        if concat_norm > 1e-12
        else concat_vec
    )

    merged_neighbors = sorted(
        (
            (w, round(float(np.mean(sc_list)), 4), src_list)
            for w, (sc_list, src_list) in neighbor_agg.items()
        ),
        key=lambda item: (item[1], len(item[2])),
        reverse=True,
    )[:top_k]
    similar_words = [
        InspectorSimilarWord(word=w, similarity=s, source_models=srcs)
        for w, s, srcs in merged_neighbors
    ]

    verse_pairs = []
    if top_verses > 0 and per_view_scores:
        all_vids: set[int] = set()
        for smap in per_view_scores:
            all_vids.update(smap.keys())
        fused: list[tuple[int, float]] = []
        for vid in all_vids:
            vals = [smap[vid] for smap in per_view_scores if vid in smap]
            if not vals:
                continue
            avg = sum(vals) / len(vals)
            strong = sum(1 for v in vals if v >= 0.25)
            score = min(avg + (0.05 if strong >= 2 else 0.0), 1.0)
            fused.append((vid, score))
        fused.sort(key=lambda kv: kv[1], reverse=True)
        verse_pairs = fused[:top_verses]

    return (
        ModelInspectSide(
            model_id="multiview",
            model_name="Multi-View (3 Model)",
            source="multiview",
            vocab_size=total_vocab,
            ready=True,
            found=True,
            match_type="multiview",
            matched_tokens=list(matched_set.keys()),
            oov_tokens=[t for t in oov_set.keys() if t not in matched_set],
            active_views=active_views,
            oov_views=oov_views,
            view_segments=segments,
            vector=_to_vector_summary(normed_concat),
            stats=_compute_vector_stats(normed_concat),
            similar_words=similar_words,
        ),
        verse_pairs,
    )


def _hydrate_verses(
    pairs: list[tuple[int, float]],
    meta_map: dict[int, dict],
) -> list[InspectorVerseHit]:
    hits: list[InspectorVerseHit] = []
    for vid, sim in pairs:
        meta = meta_map.get(vid)
        if not meta:
            continue
        hits.append(
            InspectorVerseHit(
                id=meta["id"],
                ref=f"{meta['surah_number']}:{meta['verse_number']}",
                surah_number=meta["surah_number"],
                surah_name_latin=meta["surah_name_latin"],
                verse_number=meta["verse_number"],
                translation_id=meta["translation_id"],
                similarity=round(sim, 4),
            )
        )
    return hits


def inspect_model_comparison(
    db: Session, payload: ModelInspectRequest
) -> ModelInspectResponse:
    started = time.perf_counter()
    tokens = tokenize_id(payload.word, remove_stopwords=False)
    if not tokens:
        fallback = payload.word.strip().lower()
        if not fallback:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Kata tidak boleh kosong.",
            )
        tokens = [fallback]

    left_side, left_verse_pairs = _inspect_side(
        payload.model_left, tokens, payload.top_k, payload.top_verses
    )
    right_side, right_verse_pairs = _inspect_side(
        payload.model_right, tokens, payload.top_k, payload.top_verses
    )

    all_verse_ids = list(
        {vid for vid, _ in left_verse_pairs} | {vid for vid, _ in right_verse_pairs}
    )
    meta_map = quran_repo.get_verses_by_ids(db, all_verse_ids) if all_verse_ids else {}
    left_side.top_verses = _hydrate_verses(left_verse_pairs, meta_map)
    right_side.top_verses = _hydrate_verses(right_verse_pairs, meta_map)

    left_map = {
        item.word: (idx + 1, item.similarity)
        for idx, item in enumerate(left_side.similar_words)
    }
    right_map = {
        item.word: (idx + 1, item.similarity)
        for idx, item in enumerate(right_side.similar_words)
    }
    left_words = set(left_map.keys())
    right_words = set(right_map.keys())
    shared_word_keys = left_words & right_words
    union_word_keys = left_words | right_words

    shared_similar = [
        SharedNeighborItem(
            word=w,
            similarity_left=left_map[w][1],
            similarity_right=right_map[w][1],
            rank_left=left_map[w][0],
            rank_right=right_map[w][0],
            score_diff=round(abs(left_map[w][1] - right_map[w][1]), 4),
        )
        for w in shared_word_keys
    ]
    shared_similar.sort(key=lambda item: (item.rank_left + item.rank_right, item.score_diff))

    left_only = [item.word for item in left_side.similar_words if item.word not in right_words]
    right_only = [item.word for item in right_side.similar_words if item.word not in left_words]

    overlap_count = len(shared_word_keys)
    union_count = len(union_word_keys)
    neighbor_jaccard = round(overlap_count / union_count, 4) if union_count > 0 else 0.0

    left_refs = {v.ref for v in left_side.top_verses}
    right_refs = {v.ref for v in right_side.top_verses}
    shared_refs = [v.ref for v in left_side.top_verses if v.ref in right_refs]
    verse_union = len(left_refs | right_refs)
    verse_jaccard = round(len(shared_refs) / verse_union, 4) if verse_union > 0 else 0.0

    dim_left = left_side.stats.dimension if left_side.stats else 0
    dim_right = right_side.stats.dimension if right_side.stats else 0

    comparison = ModelComparisonSummary(
        shared_similar_words=shared_similar,
        left_only_words=left_only,
        right_only_words=right_only,
        neighbor_jaccard=neighbor_jaccard,
        neighbor_overlap_count=overlap_count,
        neighbor_union_count=union_count,
        shared_verse_refs=shared_refs,
        verse_jaccard=verse_jaccard,
        same_dimension=(dim_left > 0 and dim_left == dim_right),
        dimension_left=dim_left,
        dimension_right=dim_right,
    )

    duration_ms = round((time.perf_counter() - started) * 1000, 2)
    return ModelInspectResponse(
        word=payload.word.strip(),
        normalized_tokens=tokens,
        duration_ms=duration_ms,
        left=left_side,
        right=right_side,
        comparison=comparison,
    )


def run_worked_example(
    db: Session, payload: WorkedExampleRequest
) -> WorkedExampleResponse:
    """Compute a transparent end-to-end numerical trace for a (query, verse) pair."""
    result = quran_repo.get_verse_with_context(
        db, payload.surah_number, payload.verse_number
    )
    if not result:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ayat tidak ditemukan.",
        )
    surah, verse, _, _ = result

    query_prep = _trace_preprocessing(payload.query)
    if not query_prep.filtered_tokens:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kueri tidak mengandung kata bermakna setelah preprocessing.",
        )
    verse_prep = _trace_preprocessing(verse.translation_id)

    w_map = {
        mid: float(payload.model_weights.get(mid, 1.0)) for mid in BASE_MODEL_IDS
    }

    def _raw_token_vec(
        loaded: LoadedSemanticModel, model_id: str, token: str
    ) -> np.ndarray | None:
        idx = loaded.vocab_to_idx.get(token)
        if idx is not None:
            return loaded.feature_vectors[idx].astype(np.float32)
        if model_id == "fasttext":
            return semantic_registry.encode_single_token(model_id, token)
        return None

    model_traces: list[WorkedModelTrace] = []
    for mid in BASE_MODEL_IDS:
        loaded = semantic_registry.get_model(mid)
        if loaded is None:
            model_traces.append(
                WorkedModelTrace(
                    model_id=mid,  # type: ignore[arg-type]
                    label=_SHORT_MODEL_LABELS[mid],
                    source="unavailable",
                    dimension=0,
                    ready=False,
                    query_tokens=[],
                    verse_tokens=[],
                    verse_valid_token_count=0,
                    verse_oov_token_count=0,
                    verse_mean_preview=[],
                    verse_raw_magnitude=0.0,
                )
            )
            continue

        query_tok_items: list[WorkedTokenVector] = []
        for tok in query_prep.filtered_tokens:
            tv = _raw_token_vec(loaded, mid, tok)
            if tv is None:
                query_tok_items.append(
                    WorkedTokenVector(token=tok, is_oov=True, values_preview=[])
                )
            else:
                query_tok_items.append(
                    WorkedTokenVector(
                        token=tok,
                        is_oov=False,
                        values_preview=[round(float(x), 4) for x in tv[:5].tolist()],
                    )
                )

        verse_tok_items: list[WorkedTokenVector] = []
        valid_verse_vecs: list[np.ndarray] = []
        oov_count = 0
        for tok in verse_prep.filtered_tokens:
            tv = _raw_token_vec(loaded, mid, tok)
            if tv is None:
                oov_count += 1
                verse_tok_items.append(
                    WorkedTokenVector(token=tok, is_oov=True, values_preview=[])
                )
            else:
                valid_verse_vecs.append(tv)
                verse_tok_items.append(
                    WorkedTokenVector(
                        token=tok,
                        is_oov=False,
                        values_preview=[round(float(x), 4) for x in tv[:5].tolist()],
                    )
                )

        if valid_verse_vecs:
            mean_vec = np.mean(np.vstack(valid_verse_vecs), axis=0).astype(np.float64)
            verse_mean_preview = [round(float(x), 4) for x in mean_vec[:5].tolist()]
            verse_raw_magnitude = round(float(np.linalg.norm(mean_vec)), 6)
        else:
            verse_mean_preview = []
            verse_raw_magnitude = 0.0

        q_vec, _, _ = semantic_registry.encode_tokens(mid, query_prep.filtered_tokens)
        v_vec = semantic_registry.get_verse_vector_by_id(mid, verse.id)

        q_summary = _to_vector_summary(q_vec) if q_vec is not None else None
        v_summary = _to_vector_summary(v_vec) if v_vec is not None else None

        dot_val: float | None = None
        q_norm: float | None = None
        v_norm: float | None = None
        raw_cos: float | None = None
        cos_sim: float | None = None
        rank_in_corpus: int | None = None
        sample_dims: list[WorkedDimRow] = []
        top_contribs: list[TopDimContribution] = []

        if q_vec is not None and v_vec is not None and q_vec.shape[0] == v_vec.shape[0]:
            q64 = q_vec.astype(np.float64)
            v64 = v_vec.astype(np.float64)
            products = q64 * v64
            dot_raw = float(products.sum())
            qn_raw = float(np.linalg.norm(q64))
            vn_raw = float(np.linalg.norm(v64))
            raw_c = dot_raw / max(qn_raw * vn_raw, 1e-12)
            clipped_c = float(np.clip(raw_c, 0.0, 1.0))

            dot_val = round(dot_raw, 6)
            q_norm = round(qn_raw, 6)
            v_norm = round(vn_raw, 6)
            raw_cos = round(raw_c, 6)
            cos_sim = round(clipped_c, 4)

            vids, scores = semantic_registry.score_with_vector(mid, q_vec)
            matches = np.where(vids == verse.id)[0]
            if matches.size > 0:
                target_score = scores[int(matches[0])]
                rank_in_corpus = int(np.sum(scores > target_score)) + 1

            for idx in range(min(10, len(products))):
                sample_dims.append(
                    WorkedDimRow(
                        dimension=idx + 1,
                        query_val=round(float(q64[idx]), 5),
                        verse_val=round(float(v64[idx]), 5),
                        product=round(float(products[idx]), 6),
                    )
                )

            top_idxs = np.argsort(np.abs(products))[::-1][:8]
            for idx in top_idxs.tolist():
                top_contribs.append(
                    TopDimContribution(
                        dimension=idx + 1,
                        query_val=round(float(q64[idx]), 5),
                        verse_val=round(float(v64[idx]), 5),
                        product=round(float(products[idx]), 6),
                    )
                )

        model_traces.append(
            WorkedModelTrace(
                model_id=mid,  # type: ignore[arg-type]
                label=_SHORT_MODEL_LABELS[mid],
                source=loaded.source,
                dimension=loaded.dimension,
                ready=True,
                query_tokens=query_tok_items,
                verse_tokens=verse_tok_items,
                verse_valid_token_count=len(valid_verse_vecs),
                verse_oov_token_count=oov_count,
                verse_mean_preview=verse_mean_preview,
                verse_raw_magnitude=verse_raw_magnitude,
                query_vector=q_summary,
                verse_vector=v_summary,
                dot_product=dot_val,
                query_norm=q_norm,
                verse_norm=v_norm,
                raw_cosine=raw_cos,
                cosine_similarity=cos_sim,
                rank_in_corpus=rank_in_corpus,
                passes_threshold=(
                    cos_sim is not None and cos_sim >= payload.threshold
                ),
                sample_dims=sample_dims,
                top_contributions=top_contribs,
            )
        )

    trace_by_id = {mt.model_id: mt for mt in model_traces}
    strong_count = sum(
        1
        for mt in model_traces
        if mt.cosine_similarity is not None and mt.cosine_similarity >= 0.25
    )
    voting_applied = False

    if payload.aggregation_method == "rank_fusion":
        max_rank = 90  # Matches default limit=30 * 3 in run_simulation
        denom = max_rank * max(sum(w_map.values()), 1e-6)
        terms: list[str] = []
        sc_total = 0.0
        for mid in BASE_MODEL_IDS:
            mt = trace_by_id[mid]
            if mt.rank_in_corpus is not None and mt.rank_in_corpus <= max_rank:
                r0 = mt.rank_in_corpus - 1
                contrib = w_map[mid] * (max_rank - r0)
                sc_total += contrib
                terms.append(f"{w_map[mid]:.1f}×({max_rank}-{r0})")
            else:
                terms.append(f"{w_map[mid]:.1f}×0")
        final_score = round(min(sc_total / denom, 1.0), 4)
        formula_label = "Score = Σ w_m · (max_rank - rank_m) / (max_rank · Σ w_m)"
        formula_sub = (
            f"({' + '.join(terms)}) / ({max_rank} × {sum(w_map.values()):.1f}) = {final_score:.4f}"
        )
    elif payload.aggregation_method == "concatenation":
        non_oov_mids = [
            mid for mid in BASE_MODEL_IDS if trace_by_id[mid].query_vector is not None
        ]
        weighted_mids = [mid for mid in non_oov_mids if w_map[mid] > 1e-12]
        active_mids = weighted_mids if weighted_mids else non_oov_mids
        active_weights = (
            [w_map[mid] for mid in active_mids]
            if weighted_mids
            else [1.0] * len(active_mids)
        )
        if not active_mids:
            final_score = 0.0
            formula_label = "Score = (Σ w_m · s_m) / (||w_aktif|| · √k)"
            formula_sub = "Tidak ada model aktif (semua token OOV) = 0.0000"
        else:
            w_norm = math.sqrt(sum(w * w for w in active_weights))
            k_sqrt = math.sqrt(float(len(active_mids)))
            norm_factor = max(w_norm * k_sqrt, 1e-6)
            terms = []
            num = 0.0
            for mid, w in zip(active_mids, active_weights):
                s_val = max(trace_by_id[mid].cosine_similarity or 0.0, 0.0)
                num += w * s_val
                terms.append(f"{w:.1f}×{s_val:.4f}")
            final_score = round(min(num / norm_factor, 1.0), 4)
            formula_label = "Score = (Σ w_m · s_m) / (||w_aktif|| · √k)"
            formula_sub = (
                f"({' + '.join(terms)}) / ({w_norm:.4f} × √{len(active_mids)}) = {final_score:.4f}"
            )
    else:  # score_fusion
        active_pairs = [
            (mid, trace_by_id[mid].cosine_similarity or 0.0, w_map[mid])
            for mid in BASE_MODEL_IDS
            if (trace_by_id[mid].cosine_similarity or 0.0) > 0.0
        ]
        if not active_pairs:
            final_score = 0.0
            formula_label = (
                "Score = (Σ w_m · sim_m) / (Σ w_m) + voting_bonus (jika ≥ 2 model ≥ 0.25)"
            )
            formula_sub = "Tidak ada skor positif dari ketiga model = 0.0000"
        else:
            denom = sum(w for _, _, w in active_pairs)
            if denom > 1e-6:
                avg = sum(s * w for _, s, w in active_pairs) / denom
                num_str = " + ".join(f"{w:.1f}×{s:.4f}" for _, s, w in active_pairs)
                denom_str = f"{denom:.1f}"
            else:
                avg = sum(s for _, s, _ in active_pairs) / len(active_pairs)
                num_str = " + ".join(f"{s:.4f}" for _, s, _ in active_pairs)
                denom_str = f"{len(active_pairs)}"
            voting_applied = strong_count >= 2
            bonus = payload.voting_bonus if voting_applied else 0.0
            final_score = round(min(avg + bonus, 1.0), 4)
            formula_label = (
                "Score = (Σ w_m · sim_m) / (Σ w_m) + voting_bonus (jika ≥ 2 model ≥ 0.25)"
            )
            formula_sub = (
                f"({num_str}) / {denom_str} = {avg:.4f}"
                + (
                    f" + {payload.voting_bonus:.2f} (voting {strong_count} model) = {final_score:.4f}"
                    if voting_applied
                    else f" + 0.00 (voting < 2 model) = {final_score:.4f}"
                )
            )

    aggregation = WorkedAggregationTrace(
        method=payload.aggregation_method,
        weights=w_map,
        voting_bonus=payload.voting_bonus,
        strong_model_count=strong_count,
        voting_applied=voting_applied,
        formula_label=formula_label,
        formula_substituted=formula_sub,
        final_score=final_score,
        threshold=payload.threshold,
        is_relevant=final_score >= payload.threshold,
    )

    return WorkedExampleResponse(
        query=payload.query,
        query_preprocessing=query_prep,
        verse_id=verse.id,
        ref=f"{verse.surah_number}:{verse.verse_number}",
        surah_number=surah.surah_number,
        surah_name_latin=surah.name_latin,
        surah_name_arabic=surah.name_arabic,
        verse_number=verse.verse_number,
        arabic_text=verse.arabic_text,
        translation_id=verse.translation_id,
        verse_preprocessing=verse_prep,
        models=model_traces,
        aggregation=aggregation,
    )

