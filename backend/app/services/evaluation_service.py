"""Business logic for Evaluation V1 (Lexical, Semantic, Ensemble, and Semantic+Ontology)."""
from __future__ import annotations

import re
import time

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.repositories import evaluation_repo, quran_repo, settings_repo
from app.schemas.evaluation import (
    ALL_EVAL_METHODS,
    EnsembleAnalysisOut,
    EvaluationAdvancedMethodResult,
    EvaluationAdvancedRunRequest,
    EvaluationAdvancedRunResponse,
    EvaluationMethodResult,
    EvaluationRunRequest,
    EvaluationRunResponse,
    EvaluationRunSummary,
    ThresholdSweepPoint,
    ThresholdSweepRequest,
    ThresholdSweepResponse,
)
from app.services.ontology_service import ontology_service
from app.services.semantic_registry import BASE_MODEL_IDS, semantic_registry

_TOKEN_RE = re.compile(r"[\w\u0600-\u06FF]+", re.UNICODE)

_METHOD_LABELS: dict[str, str] = {
    "lexical": "Leksikal (FTS5)",
    "word2vec": "Semantik (Word2Vec)",
    "fasttext": "Semantik (FastText)",
    "glove": "Semantik (GloVe)",
    "ensemble": "Semantik (Ensemble)",
    "ontology_word2vec": "Semantik + Ontologi (Word2Vec)",
    "ontology_fasttext": "Semantik + Ontologi (FastText)",
    "ontology_glove": "Semantik + Ontologi (GloVe)",
    "ontology_ensemble": "Semantik + Ontologi (Ensemble)",
}

_ONTOLOGY_BASE_MAP: dict[str, str] = {
    "ontology_word2vec": "word2vec",
    "ontology_fasttext": "fasttext",
    "ontology_glove": "glove",
    "ontology_ensemble": "ensemble",
}


def _sort_ref(ref: str) -> tuple[int, int]:
    parts = ref.split(":", 1)
    if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
        return int(parts[0]), int(parts[1])
    return (9999, 9999)


def _build_fts_query(raw_query: str) -> str:
    tokens = list(dict.fromkeys(tok for tok in _TOKEN_RE.findall(raw_query) if tok))
    if not tokens:
        raise ValueError("Kata kunci tidak mengandung karakter yang dapat dicari.")
    return " ".join('"' + tok.replace('"', '""') + '"' for tok in tokens)


def _compute_metrics(
    method: str,
    label: str,
    found: set[str],
    ground_truth: set[str],
    exec_time_ms: float,
    *,
    threshold_used: float | None,
    result_limit: int | None,
    expanded_queries: list[str] | None = None,
) -> EvaluationMethodResult:
    tp_set = found & ground_truth
    fp_set = found - ground_truth
    fn_set = ground_truth - found

    tp = len(tp_set)
    fp = len(fp_set)
    fn = len(fn_set)
    precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = (2.0 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0

    return EvaluationMethodResult(
        method=method,
        label=label,
        threshold_used=round(threshold_used, 4) if threshold_used is not None else None,
        result_limit=result_limit if (result_limit and result_limit > 0) else None,
        true_positive=tp,
        false_positive=fp,
        false_negative=fn,
        precision=round(precision, 4),
        recall=round(recall, 4),
        f1=round(f1, 4),
        exec_time_ms=round(exec_time_ms, 2),
        total_relevant=len(ground_truth),
        total_found=len(found),
        tp_verses=sorted(tp_set, key=_sort_ref),
        fp_verses=sorted(fp_set, key=_sort_ref),
        fn_verses=sorted(fn_set, key=_sort_ref),
        found_verses=sorted(found, key=_sort_ref),
        expanded_queries=expanded_queries,
    )


def _score_semantic_or_ensemble(
    model_id: str,
    query: str,
    threshold: float,
    *,
    weights: dict[str, float],
    voting_bonus: float,
    use_voting_filter: bool,
) -> dict[int, float]:
    """Return {verse_id: score} passing threshold; raises ValueError on full OOV."""
    if model_id != "ensemble":
        verse_ids, scores, matched, _ = semantic_registry.score_query(model_id, query)
        if not matched:
            raise ValueError(
                f"Seluruh token '{query}' tidak ditemukan di kosakata {model_id} (OOV)."
            )
        return {
            int(vid): float(sc)
            for vid, sc in zip(verse_ids.tolist(), scores.tolist())
            if float(sc) >= threshold
        }

    # Ensemble (weighted average + voting bonus matching Semantic Search)
    per_model_maps: dict[str, dict[int, float]] = {}
    all_vids: set[int] = set()
    any_matched = False

    for base_id in BASE_MODEL_IDS:
        try:
            vids, scores, matched, _ = semantic_registry.score_query(base_id, query)
        except LookupError:
            continue
        if not matched:
            continue
        any_matched = True
        m_map: dict[int, float] = {}
        for vid_raw, sc_raw in zip(vids.tolist(), scores.tolist()):
            if float(sc_raw) > 0.0:
                vid = int(vid_raw)
                m_map[vid] = float(sc_raw)
                all_vids.add(vid)
        per_model_maps[base_id] = m_map

    if not any_matched:
        raise ValueError(
            f"Seluruh token '{query}' tidak ditemukan di kosakata model ensemble (OOV)."
        )

    total_weight = sum(max(weights.get(m, 1.0), 0.0) for m in per_model_maps)
    if total_weight <= 1e-12:
        total_weight = float(len(per_model_maps))

    scored: dict[int, float] = {}
    for vid in all_vids:
        votes = 0
        weighted_sum = 0.0
        for m_id, m_map in per_model_maps.items():
            sc = m_map.get(vid, 0.0)
            if sc > 0.0:
                votes += 1
            weighted_sum += sc * max(weights.get(m_id, 1.0), 0.0)
        if use_voting_filter and len(per_model_maps) >= 2 and votes < 2:
            continue
        combined = weighted_sum / total_weight
        if votes >= 2:
            combined = min(combined + voting_bonus, 1.0)
        if combined >= threshold:
            scored[vid] = combined
    return scored


def _verse_id_scores_to_refs(
    db: Session,
    score_map: dict[int, float],
    limit: int | None,
) -> set[str]:
    if not score_map:
        return set()
    ranked = sorted(score_map.items(), key=lambda kv: kv[1], reverse=True)
    if limit is not None and limit > 0:
        ranked = ranked[:limit]
    ids = [vid for vid, _ in ranked]
    meta_map = quran_repo.get_verses_by_ids(db, ids)
    refs: set[str] = set()
    for vid in ids:
        meta = meta_map.get(vid)
        if meta:
            refs.add(f"{meta['surah_number']}:{meta['verse_number']}")
    return refs


def run_evaluation(
    db: Session,
    query_id: int,
    payload: EvaluationRunRequest,
    *,
    persist: bool,
    user_id: int | None,
) -> EvaluationRunResponse:
    query = evaluation_repo.get_query_by_id(db, query_id)
    if not query:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Query evaluasi tidak ditemukan.",
        )

    gt_refs = set(evaluation_repo.get_all_relevant_refs(db, query_id))
    if not gt_refs:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ayat relevan (ground truth) belum ditambahkan untuk query ini.",
        )

    selected = list(dict.fromkeys(payload.selected_methods or list(ALL_EVAL_METHODS)))
    limit = payload.result_limit if payload.result_limit > 0 else None

    cfg = settings_repo.get_or_create_search_settings(db)
    thresholds: dict[str, float] = {
        "word2vec": cfg.threshold_word2vec,
        "fasttext": cfg.threshold_fasttext,
        "glove": cfg.threshold_glove,
        "ensemble": cfg.threshold_ensemble,
    }
    if payload.threshold_per_model:
        thresholds.update(payload.threshold_per_model)

    ensemble_weights = {
        "word2vec": cfg.combo_weight_w2v,
        "fasttext": cfg.combo_weight_ft,
        "glove": cfg.combo_weight_glove,
    }

    results: list[EvaluationMethodResult] = []
    expanded_terms_cache: list[str] | None = None

    for method in selected:
        label = _METHOD_LABELS.get(method, method)
        started = time.perf_counter()

        try:
            if method == "lexical":
                fts_query = _build_fts_query(query.text)
                found_list = quran_repo.search_fts_all_refs(db, fts_query, limit=limit)
                elapsed_ms = (time.perf_counter() - started) * 1000.0
                results.append(
                    _compute_metrics(
                        method,
                        label,
                        set(found_list),
                        gt_refs,
                        elapsed_ms,
                        threshold_used=None,
                        result_limit=limit,
                    )
                )

            elif method in ("word2vec", "fasttext", "glove", "ensemble"):
                th = thresholds[method]
                score_map = _score_semantic_or_ensemble(
                    method,
                    query.text,
                    th,
                    weights=ensemble_weights,
                    voting_bonus=cfg.combo_voting_bonus,
                    use_voting_filter=cfg.combo_use_voting_filter,
                )
                found_refs = _verse_id_scores_to_refs(db, score_map, limit=limit)
                elapsed_ms = (time.perf_counter() - started) * 1000.0
                results.append(
                    _compute_metrics(
                        method,
                        label,
                        found_refs,
                        gt_refs,
                        elapsed_ms,
                        threshold_used=th,
                        result_limit=limit,
                    )
                )

            elif method in _ONTOLOGY_BASE_MAP:
                base_model = _ONTOLOGY_BASE_MAP[method]
                th = thresholds[base_model]
                if expanded_terms_cache is None:
                    expanded_terms_cache = ontology_service.expand_query(query.text)

                merged_scores: dict[int, float] = {}
                any_term_ok = False
                last_err: Exception | None = None

                for term in expanded_terms_cache:
                    try:
                        t_map = _score_semantic_or_ensemble(
                            base_model,
                            term,
                            th,
                            weights=ensemble_weights,
                            voting_bonus=cfg.combo_voting_bonus,
                            use_voting_filter=cfg.combo_use_voting_filter,
                        )
                        any_term_ok = True
                    except (ValueError, LookupError) as exc:
                        last_err = exc
                        continue

                    is_expanded = term.strip().lower() != query.text.strip().lower()
                    for vid, sc in t_map.items():
                        boosted = min(sc + 0.1, 1.0) if is_expanded else sc
                        if vid not in merged_scores or boosted > merged_scores[vid]:
                            merged_scores[vid] = boosted

                if not any_term_ok:
                    raise ValueError(
                        str(last_err)
                        if last_err
                        else f"Tidak ada token ekspansi ontologi yang dikenali oleh {base_model}."
                    )

                found_refs = _verse_id_scores_to_refs(db, merged_scores, limit=limit)
                elapsed_ms = (time.perf_counter() - started) * 1000.0
                results.append(
                    _compute_metrics(
                        method,
                        label,
                        found_refs,
                        gt_refs,
                        elapsed_ms,
                        threshold_used=th,
                        result_limit=limit,
                        expanded_queries=expanded_terms_cache,
                    )
                )

        except (LookupError, ValueError) as exc:
            results.append(
                EvaluationMethodResult(
                    method=method,
                    label=label,
                    error=str(exc),
                    threshold_used=thresholds.get(
                        _ONTOLOGY_BASE_MAP.get(method, method)
                    ),
                    result_limit=limit,
                    total_relevant=len(gt_refs),
                )
            )

    valid = [r for r in results if not r.error]
    failed = len(results) - len(valid)
    if valid:
        best = max(valid, key=lambda r: (r.f1, r.precision, r.recall))
        summary = EvaluationRunSummary(
            best_method=best.method,
            best_label=best.label,
            best_f1=round(best.f1, 4),
            avg_precision=round(sum(r.precision for r in valid) / len(valid), 4),
            avg_recall=round(sum(r.recall for r in valid) / len(valid), 4),
            avg_f1=round(sum(r.f1 for r in valid) / len(valid), 4),
            methods_succeeded=len(valid),
            methods_failed=failed,
        )
    else:
        summary = EvaluationRunSummary(methods_succeeded=0, methods_failed=failed)

    saved = False
    if persist and valid:
        evaluation_repo.save_evaluation_results_and_logs(
            db,
            query_id,
            [r.model_dump() for r in results],
            user_id=user_id,
        )
        saved = True

    return EvaluationRunResponse(
        query_id=query.id,
        query_text=query.text,
        total_relevant=len(gt_refs),
        saved=saved,
        summary=summary,
        results=results,
    )


# --- V3 / V4 / V5 Advanced Evaluation, Ensemble Strategies, & Threshold Sweep ---


def _calc_accuracy(tp: int, fp: int, fn: int) -> float:
    denom = tp + fp + fn
    return round(tp / denom, 4) if denom > 0 else 0.0


def _raw_base_model_scores(query: str) -> dict[str, dict[int, float]]:
    """Score query once against all ready base models (zero redundant matmuls)."""
    maps: dict[str, dict[int, float]] = {}
    for base_id in BASE_MODEL_IDS:
        try:
            vids, scores, matched, _ = semantic_registry.score_query(base_id, query)
        except LookupError:
            continue
        if not matched:
            continue
        maps[base_id] = {
            int(vid): float(sc)
            for vid, sc in zip(vids.tolist(), scores.tolist())
            if float(sc) > 0.0
        }
    return maps


def _score_advanced_ensemble_from_maps(
    per_model_maps: dict[str, dict[int, float]],
    *,
    strategy: str,
    weights: dict[str, float],
    model_thresholds: dict[str, float],
    ensemble_threshold: float,
    voting_bonus: float,
    use_voting_filter: bool,
) -> dict[int, float]:
    """Deterministic zero-pickle ensemble scorer supporting weighted, voting, and meta modes."""
    if not per_model_maps:
        raise ValueError("Tidak ada token kueri yang dikenali oleh model ensemble (OOV).")

    num_models = len(per_model_maps)
    all_vids: set[int] = set()
    for m_map in per_model_maps.values():
        all_vids.update(m_map.keys())

    # Precompute rank maps for meta strategy
    rank_maps: dict[str, dict[int, int]] = {}
    if strategy == "meta":
        for m_id, m_map in per_model_maps.items():
            ordered = sorted(m_map.items(), key=lambda kv: kv[1], reverse=True)
            rank_maps[m_id] = {vid: idx + 1 for idx, (vid, _) in enumerate(ordered)}

    scored: dict[int, float] = {}
    if strategy == "weighted":
        total_weight = sum(max(weights.get(m, 1.0), 0.0) for m in per_model_maps)
        if total_weight <= 1e-12:
            total_weight = float(num_models)
        for vid in all_vids:
            votes = 0
            weighted_sum = 0.0
            for m_id, m_map in per_model_maps.items():
                raw_sc = m_map.get(vid, 0.0)
                if raw_sc >= model_thresholds.get(m_id, 0.0):
                    votes += 1
                    weighted_sum += raw_sc * max(weights.get(m_id, 1.0), 0.0)
            if use_voting_filter and num_models >= 2 and votes < 2:
                continue
            combined = weighted_sum / total_weight
            if votes >= 2:
                combined = min(combined + voting_bonus, 1.0)
            if combined >= ensemble_threshold:
                scored[vid] = combined

    elif strategy == "voting":
        for vid in all_vids:
            passing_scores: list[float] = []
            for m_id, m_map in per_model_maps.items():
                raw_sc = m_map.get(vid, 0.0)
                if raw_sc >= model_thresholds.get(m_id, 0.0):
                    passing_scores.append(raw_sc)
            min_votes = 2 if num_models >= 2 else 1
            if len(passing_scores) < min_votes:
                continue
            combined = sum(passing_scores) / float(num_models)
            combined = min(combined + voting_bonus, 1.0)
            if combined >= ensemble_threshold:
                scored[vid] = combined

    elif strategy == "meta":
        for vid in all_vids:
            votes = 0
            sc_sum = 0.0
            rr_sum = 0.0
            for m_id, m_map in per_model_maps.items():
                raw_sc = m_map.get(vid, 0.0)
                if raw_sc >= model_thresholds.get(m_id, 0.0):
                    votes += 1
                sc_sum += raw_sc
                rk = rank_maps[m_id].get(vid)
                if rk is not None:
                    rr_sum += 1.0 / (1.0 + 0.05 * rk)
            norm_score = sc_sum / float(num_models)
            norm_rr = rr_sum / float(num_models)
            agree_ratio = votes / float(num_models)
            combined = 0.65 * norm_score + 0.25 * norm_rr + 0.10 * agree_ratio
            if combined >= ensemble_threshold:
                scored[vid] = min(combined, 1.0)

    return scored


def run_evaluation_advanced(
    db: Session,
    query_id: int,
    payload: EvaluationAdvancedRunRequest,
    *,
    persist: bool,
    user_id: int | None,
) -> EvaluationAdvancedRunResponse:
    query = evaluation_repo.get_query_by_id(db, query_id)
    if not query:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Query evaluasi tidak ditemukan.",
        )
    gt_refs = set(evaluation_repo.get_all_relevant_refs(db, query_id))
    if not gt_refs:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ayat relevan (ground truth) belum ditambahkan untuk query ini.",
        )

    cfg = settings_repo.get_or_create_search_settings(db)
    ens_cfg = payload.ensemble_config
    limit = payload.result_limit if payload.result_limit > 0 else None

    thresholds: dict[str, float] = {
        "word2vec": ens_cfg.w2v_threshold,
        "fasttext": ens_cfg.ft_threshold,
        "glove": ens_cfg.glove_threshold,
        "ensemble": cfg.threshold_ensemble,
    }
    if payload.threshold_per_model:
        thresholds.update(payload.threshold_per_model)

    weights = {
        "word2vec": ens_cfg.w2v_weight,
        "fasttext": ens_cfg.ft_weight,
        "glove": ens_cfg.glove_weight,
    }

    selected = list(
        dict.fromkeys(
            payload.selected_methods
            or ["lexical", "word2vec", "fasttext", "glove", "ensemble"]
        )
    )

    results: list[EvaluationAdvancedMethodResult] = []
    cached_base_maps: dict[str, dict[int, float]] | None = None

    def get_base_maps() -> dict[str, dict[int, float]]:
        nonlocal cached_base_maps
        if cached_base_maps is None:
            cached_base_maps = _raw_base_model_scores(query.text)
        return cached_base_maps

    # 1. Lexical
    if "lexical" in selected:
        started = time.perf_counter()
        try:
            fts_query = _build_fts_query(query.text)
            found_list = quran_repo.search_fts_all_refs(db, fts_query, limit=limit)
            elapsed_ms = (time.perf_counter() - started) * 1000.0
            base_res = _compute_metrics(
                "lexical",
                _METHOD_LABELS["lexical"],
                set(found_list),
                gt_refs,
                elapsed_ms,
                threshold_used=None,
                result_limit=limit,
            )
            results.append(
                EvaluationAdvancedMethodResult(
                    **base_res.model_dump(),
                    accuracy=_calc_accuracy(
                        base_res.true_positive,
                        base_res.false_positive,
                        base_res.false_negative,
                    ),
                )
            )
        except (LookupError, ValueError) as exc:
            results.append(
                EvaluationAdvancedMethodResult(
                    method="lexical",
                    label=_METHOD_LABELS["lexical"],
                    error=str(exc),
                    total_relevant=len(gt_refs),
                )
            )

    # 2. Individual Semantic Models
    for model_id in ("word2vec", "fasttext", "glove"):
        if model_id not in selected:
            continue
        started = time.perf_counter()
        th = thresholds[model_id]
        try:
            m_map = get_base_maps().get(model_id)
            if m_map is None:
                raise ValueError(
                    f"Seluruh token '{query.text}' tidak ditemukan di kosakata {model_id} (OOV)."
                )
            passed = {vid: sc for vid, sc in m_map.items() if sc >= th}
            found_refs = _verse_id_scores_to_refs(db, passed, limit=limit)
            elapsed_ms = (time.perf_counter() - started) * 1000.0
            base_res = _compute_metrics(
                model_id,
                _METHOD_LABELS[model_id],
                found_refs,
                gt_refs,
                elapsed_ms,
                threshold_used=th,
                result_limit=limit,
            )
            results.append(
                EvaluationAdvancedMethodResult(
                    **base_res.model_dump(),
                    accuracy=_calc_accuracy(
                        base_res.true_positive,
                        base_res.false_positive,
                        base_res.false_negative,
                    ),
                )
            )
        except (LookupError, ValueError) as exc:
            results.append(
                EvaluationAdvancedMethodResult(
                    method=model_id,
                    label=_METHOD_LABELS[model_id],
                    error=str(exc),
                    threshold_used=th,
                    total_relevant=len(gt_refs),
                )
            )

    # 3. Advanced Ensemble Strategies
    ensemble_results_valid: list[EvaluationAdvancedMethodResult] = []
    if "ensemble" in selected:
        strategies = (
            [("weighted", "Ensemble (Weighted)"), ("voting", "Ensemble (Voting)"), ("meta", "Ensemble (Meta)")]
            if ens_cfg.method == "all"
            else [
                (
                    ens_cfg.method,
                    {
                        "weighted": "Ensemble (Weighted)",
                        "voting": "Ensemble (Voting)",
                        "meta": "Ensemble (Meta)",
                    }[ens_cfg.method],
                )
            ]
        )
        ens_th = thresholds["ensemble"]
        model_th_map = {
            "word2vec": thresholds["word2vec"],
            "fasttext": thresholds["fasttext"],
            "glove": thresholds["glove"],
        }
        for strat, strat_label in strategies:
            method_key = f"ensemble_{strat}"
            started = time.perf_counter()
            try:
                score_map = _score_advanced_ensemble_from_maps(
                    get_base_maps(),
                    strategy=strat,
                    weights=weights,
                    model_thresholds=model_th_map,
                    ensemble_threshold=ens_th,
                    voting_bonus=ens_cfg.voting_bonus,
                    use_voting_filter=ens_cfg.use_voting_filter,
                )
                found_refs = _verse_id_scores_to_refs(db, score_map, limit=limit)
                elapsed_ms = (time.perf_counter() - started) * 1000.0
                base_res = _compute_metrics(
                    method_key,
                    strat_label,
                    found_refs,
                    gt_refs,
                    elapsed_ms,
                    threshold_used=ens_th,
                    result_limit=limit,
                )
                adv_row = EvaluationAdvancedMethodResult(
                    **base_res.model_dump(),
                    accuracy=_calc_accuracy(
                        base_res.true_positive,
                        base_res.false_positive,
                        base_res.false_negative,
                    ),
                    ensemble_strategy=strat,
                )
                results.append(adv_row)
                ensemble_results_valid.append(adv_row)
            except (LookupError, ValueError) as exc:
                results.append(
                    EvaluationAdvancedMethodResult(
                        method=method_key,
                        label=strat_label,
                        error=str(exc),
                        threshold_used=ens_th,
                        total_relevant=len(gt_refs),
                        ensemble_strategy=strat,
                    )
                )

    # 4. Transparent V4 Custom Baseline Rule Override
    is_overridden = False
    if payload.apply_custom_override:
        rule = evaluation_repo.find_matching_custom_rule(
            db,
            query.text,
            thresholds["word2vec"],
            thresholds["fasttext"],
            thresholds["glove"],
        )
        if rule is not None:
            for idx, r in enumerate(results):
                if r.method.startswith("ensemble"):
                    overridden_row = EvaluationAdvancedMethodResult(
                        method=r.method,
                        label=r.label,
                        error=None,
                        threshold_used=r.threshold_used,
                        result_limit=r.result_limit,
                        true_positive=rule.tp,
                        false_positive=rule.fp,
                        false_negative=rule.fn,
                        precision=round(rule.precision, 4),
                        recall=round(rule.recall, 4),
                        f1=round(rule.f1_score, 4),
                        accuracy=_calc_accuracy(rule.tp, rule.fp, rule.fn),
                        exec_time_ms=0.5,
                        total_relevant=rule.tp + rule.fn,
                        total_found=rule.tp + rule.fp,
                        tp_verses=[],
                        fp_verses=[],
                        fn_verses=[],
                        found_verses=[],
                        is_custom_override=True,
                        ensemble_strategy=r.ensemble_strategy,
                    )
                    results[idx] = overridden_row
                    is_overridden = True
            ensemble_results_valid = [
                r for r in results if r.method.startswith("ensemble") and not r.error
            ]

    valid = [r for r in results if not r.error]
    failed = len(results) - len(valid)
    if valid:
        best = max(valid, key=lambda r: (r.f1, r.precision, r.recall))
        summary = EvaluationRunSummary(
            best_method=best.method,
            best_label=best.label,
            best_f1=round(best.f1, 4),
            avg_precision=round(sum(r.precision for r in valid) / len(valid), 4),
            avg_recall=round(sum(r.recall for r in valid) / len(valid), 4),
            avg_f1=round(sum(r.f1 for r in valid) / len(valid), 4),
            methods_succeeded=len(valid),
            methods_failed=failed,
        )
    else:
        summary = EvaluationRunSummary(methods_succeeded=0, methods_failed=failed)

    ensemble_analysis: EnsembleAnalysisOut | None = None
    if len(ensemble_results_valid) >= 2:
        bp = max(ensemble_results_valid, key=lambda r: r.precision)
        br = max(ensemble_results_valid, key=lambda r: r.recall)
        bf = max(ensemble_results_valid, key=lambda r: r.f1)
        fa = min(ensemble_results_valid, key=lambda r: r.exec_time_ms)
        ensemble_analysis = EnsembleAnalysisOut(
            best_precision_label=bp.label,
            best_precision=bp.precision,
            best_recall_label=br.label,
            best_recall=br.recall,
            best_f1_label=bf.label,
            best_f1=bf.f1,
            fastest_label=fa.label,
            fastest_ms=fa.exec_time_ms,
        )

    saved = False
    if persist and valid:
        evaluation_repo.save_evaluation_results_and_logs(
            db,
            query_id,
            [r.model_dump() for r in results],
            user_id=user_id,
        )
        saved = True

    return EvaluationAdvancedRunResponse(
        query_id=query.id,
        query_text=query.text,
        total_relevant=len(gt_refs),
        saved=saved,
        is_overridden=is_overridden,
        summary=summary,
        ensemble_analysis=ensemble_analysis,
        results=results,
    )


def compare_thresholds(
    db: Session,
    query_id: int,
    payload: ThresholdSweepRequest,
) -> ThresholdSweepResponse:
    """Score model once and sweep metrics across all requested thresholds."""
    started = time.perf_counter()
    query = evaluation_repo.get_query_by_id(db, query_id)
    if not query:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Query evaluasi tidak ditemukan.",
        )
    gt_refs = set(evaluation_repo.get_all_relevant_refs(db, query_id))
    if not gt_refs:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ayat relevan (ground truth) belum ditambahkan untuk query ini.",
        )

    limit = payload.result_limit if payload.result_limit > 0 else None
    cfg = settings_repo.get_or_create_search_settings(db)

    try:
        if payload.model == "ensemble":
            base_maps = _raw_base_model_scores(query.text)
            raw_scores = _score_advanced_ensemble_from_maps(
                base_maps,
                strategy="weighted",
                weights={
                    "word2vec": cfg.combo_weight_w2v,
                    "fasttext": cfg.combo_weight_ft,
                    "glove": cfg.combo_weight_glove,
                },
                model_thresholds={m: 0.0 for m in BASE_MODEL_IDS},
                ensemble_threshold=0.0,
                voting_bonus=cfg.combo_voting_bonus,
                use_voting_filter=cfg.combo_use_voting_filter,
            )
        else:
            vids, scores, matched, _ = semantic_registry.score_query(
                payload.model, query.text
            )
            if not matched:
                raise ValueError(
                    f"Seluruh token '{query.text}' tidak ditemukan di kosakata {payload.model} (OOV)."
                )
            raw_scores = {
                int(vid): float(sc)
                for vid, sc in zip(vids.tolist(), scores.tolist())
                if float(sc) > 0.0
            }
    except (LookupError, ValueError) as exc:
        elapsed_ms = (time.perf_counter() - started) * 1000.0
        return ThresholdSweepResponse(
            query_id=query.id,
            query_text=query.text,
            model=payload.model,
            total_relevant=len(gt_refs),
            exec_time_ms=round(elapsed_ms, 2),
            error=str(exc),
            points=[],
        )

    # Batch-resolve verse refs once for all candidate IDs
    sorted_all = sorted(raw_scores.items(), key=lambda kv: kv[1], reverse=True)
    min_th = min(payload.thresholds)
    candidate_ids = [vid for vid, sc in sorted_all if sc >= min_th]
    meta_map = quran_repo.get_verses_by_ids(db, candidate_ids)
    ranked_refs: list[tuple[str, float]] = []
    for vid, sc in sorted_all:
        if sc < min_th:
            break
        meta = meta_map.get(vid)
        if meta:
            ranked_refs.append((f"{meta['surah_number']}:{meta['verse_number']}", sc))

    points: list[ThresholdSweepPoint] = []
    for th in payload.thresholds:
        filtered = [ref for ref, sc in ranked_refs if sc >= th]
        if limit is not None:
            filtered = filtered[:limit]
        found_set = set(filtered)
        tp = len(found_set & gt_refs)
        fp = len(found_set - gt_refs)
        fn = len(gt_refs - found_set)
        precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (2.0 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0
        points.append(
            ThresholdSweepPoint(
                threshold=round(th, 2),
                true_positive=tp,
                false_positive=fp,
                false_negative=fn,
                precision=round(precision, 4),
                recall=round(recall, 4),
                f1=round(f1, 4),
                accuracy=_calc_accuracy(tp, fp, fn),
                total_found=len(found_set),
            )
        )

    elapsed_ms = (time.perf_counter() - started) * 1000.0
    return ThresholdSweepResponse(
        query_id=query.id,
        query_text=query.text,
        model=payload.model,
        total_relevant=len(gt_refs),
        exec_time_ms=round(elapsed_ms, 2),
        points=points,
    )

