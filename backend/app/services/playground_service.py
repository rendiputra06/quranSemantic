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
    NeighborItem,
    NeighborsResponse,
    PcaPoint,
    PlaygroundIndividualScores,
    PlaygroundResultItem,
    PlaygroundSimulateRequest,
    PlaygroundSimulateResponse,
    PreprocessingTrace,
    TokenVectorDetail,
    TopDimContribution,
    VectorDetailResponse,
    VectorExplorerItem,
    VectorExplorerResponse,
    VectorSummary,
)
from app.services.semantic_registry import BASE_MODEL_IDS, semantic_registry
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


def _average_vectors_same_dim(vectors: list[np.ndarray]) -> np.ndarray | None:
    if not vectors:
        return None
    target_dim = vectors[0].shape[0]
    uniform = [v for v in vectors if v.shape[0] == target_dim]
    mean_vec = np.mean(uniform, axis=0)
    norm = float(np.linalg.norm(mean_vec))
    return (mean_vec / norm).astype(np.float32) if norm > 1e-12 else None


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
    aggregation_used = payload.aggregation_method if payload.model == "ensemble" else None

    if payload.model != "ensemble":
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
            w1, w2, w3 = w_map["word2vec"], w_map["fasttext"], w_map["glove"]
            norm_factor = max(math.sqrt(w1 * w1 + w2 * w2 + w3 * w3) * math.sqrt(3.0), 1e-6)
            for vid in all_vids:
                s1 = raw_maps["word2vec"].get(vid, 0.0)
                s2 = raw_maps["fasttext"].get(vid, 0.0)
                s3 = raw_maps["glove"].get(vid, 0.0)
                sim = min((w1 * s1 + w2 * s2 + w3 * s3) / norm_factor, 1.0)
                m_count = sum(1 for s in (s1, s2, s3) if s >= 0.25)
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

        # Use uniform-dim average vector for query & 2D SVD visualization
        avg_q = _average_vectors_same_dim(valid_sub)
        assert avg_q is not None
        query_vec_summary = _to_vector_summary(avg_q)
        sub_vectors_out = {
            mid: (_to_vector_summary(vec) if vec is not None else None)
            for mid, vec in sub_vecs.items()
        }

        pca_inputs = []
        for vid, sim, _, _ in ranked[:12]:
            meta = meta_map.get(vid)
            if not meta:
                continue
            vv_list = [
                v for mid in BASE_MODEL_IDS
                if (v := semantic_registry.get_verse_vector_by_id(mid, vid)) is not None
                and v.shape[0] == avg_q.shape[0]
            ]
            avg_v = _average_vectors_same_dim(vv_list)
            if avg_v is not None:
                pca_inputs.append(
                    (f"{meta['surah_number']}:{meta['verse_number']}", sim, meta["surah_number"], meta["verse_number"], avg_v)
                )
        pca_points = _compute_pca_2d(avg_q, pca_inputs)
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

    if model == "ensemble":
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
            model="ensemble",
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
    target_models = list(BASE_MODEL_IDS) if model == "ensemble" else [model]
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
        if model == "ensemble":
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
        if model == "ensemble":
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

    primary_id = "word2vec" if model == "ensemble" else model
    primary = semantic_registry.get_model(primary_id)
    if primary is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Model '{model}' belum tersedia.",
        )

    if model == "ensemble":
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
        if model == "ensemble":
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
        if model == "ensemble":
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

