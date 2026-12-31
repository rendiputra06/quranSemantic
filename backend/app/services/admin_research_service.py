"""Admin research service: Evaluation Dataset Hub, Benchmark Report, and Search/OOV Analytics."""
from __future__ import annotations

import threading
from collections import Counter
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.models.quran import Verse
from app.models.search_log import SearchLog
from app.models.user import User
from app.repositories import audit_repo, evaluation_repo, stopword_repo
from app.schemas.admin import (
    AdminAnalyticsResponse,
    AdminEvalDatasetItem,
    AdminEvalDatasetOverview,
    AdminEvalMethodScore,
    BenchmarkMethodAggregate,
    BenchmarkReportResponse,
    BenchmarkRunAllRequest,
    ModeBreakdownStat,
    ModelCoverageStat,
    OovTokenCount,
    StopwordsConfigOut,
    StopwordsUpdateRequest,
    TokenizePreviewRequest,
    TokenizePreviewResponse,
    TokenModelStatus,
    TopQueryStat,
)
from app.schemas.evaluation import ALL_EVAL_METHODS, EvaluationRunRequest
from app.services import admin_service, evaluation_service, semantic_search_service
from app.services.semantic_registry import (
    BASE_MODEL_IDS,
    MODEL_DEFAULTS,
    LoadedSemanticModel,
    semantic_registry,
)
from app.services.text_preprocessing import (
    DEFAULT_STOPWORDS_ID,
    get_stopwords_version,
    normalize_stopword_list,
    tokenize_id,
    tokenize_with_breakdown,
    word_and_subword_features,
)

_METHOD_LABELS: dict[str, str] = {
    "word2vec": "Word2Vec",
    "fasttext": "FastText",
    "glove": "GloVe",
    "multiview": "Multi-View",
}

_CORPUS_COV_LOCK = threading.Lock()
_CORPUS_COV_CACHE: dict[tuple[Any, ...], tuple[int, int, dict[str, dict[str, Any]]]] = {}


def _sort_ref(ref: str) -> tuple[int, int]:
    parts = ref.split(":", 1)
    if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
        return int(parts[0]), int(parts[1])
    return (9999, 9999)


def _pick_best_score(
    scores: dict[str, AdminEvalMethodScore],
) -> tuple[str | None, float | None]:
    if not scores:
        return None, None
    best = max(scores.values(), key=lambda s: (s.f1, s.precision, s.recall))
    return best.method, round(best.f1, 4)


def get_evaluation_dataset_overview(db: Session) -> AdminEvalDatasetOverview:
    rows = evaluation_repo.list_queries_with_stats(db)
    items: list[AdminEvalDatasetItem] = []

    for row in rows:
        qid = int(row["id"])
        refs = sorted(evaluation_repo.get_all_relevant_refs(db, qid), key=_sort_ref)
        latest_rows = evaluation_repo.get_latest_results_by_query(db, qid)
        latest_scores: dict[str, AdminEvalMethodScore] = {}
        for res in latest_rows:
            if res.method not in ALL_EVAL_METHODS:
                continue
            latest_scores[res.method] = AdminEvalMethodScore(
                method=res.method,
                label=_METHOD_LABELS.get(res.method, res.label),
                precision=round(float(res.precision), 4),
                recall=round(float(res.recall), 4),
                f1=round(float(res.f1), 4),
                true_positive=int(res.true_positive),
                false_positive=int(res.false_positive),
                false_negative=int(res.false_negative),
                threshold_used=(
                    round(float(res.threshold_used), 4)
                    if res.threshold_used is not None
                    else None
                ),
                exec_time_ms=round(float(res.exec_time_ms), 2),
                evaluated_at=res.evaluated_at,
            )
        best_method, best_f1 = _pick_best_score(latest_scores)
        items.append(
            AdminEvalDatasetItem(
                id=qid,
                text=str(row["text"]),
                relevant_count=int(row["relevant_count"]),
                relevant_refs=refs,
                last_evaluated_at=row["last_evaluated_at"],
                latest_scores=latest_scores,
                best_method=best_method,
                best_f1=best_f1,
            )
        )

    total_custom_rules = len(evaluation_repo.list_custom_rules(db))
    total_relevant_verses = sum(item.relevant_count for item in items)

    return AdminEvalDatasetOverview(
        total_queries=len(items),
        total_relevant_verses=total_relevant_verses,
        total_custom_rules=total_custom_rules,
        queries=items,
    )


def _build_benchmark_report(
    db: Session,
    items: list[AdminEvalDatasetItem],
) -> BenchmarkReportResponse:
    settings_snapshot = admin_service.get_search_settings(db)
    models_snapshot = semantic_search_service.get_available_models()

    aggregates: list[BenchmarkMethodAggregate] = []
    for method in ALL_EVAL_METHODS:
        scores = [
            it.latest_scores[method]
            for it in items
            if method in it.latest_scores
        ]
        n = len(scores)
        if n > 0:
            avg_p = round(sum(s.precision for s in scores) / n, 4)
            avg_r = round(sum(s.recall for s in scores) / n, 4)
            avg_f1 = round(sum(s.f1 for s in scores) / n, 4)
            avg_ms = round(sum(s.exec_time_ms for s in scores) / n, 2)
            total_tp = sum(s.true_positive for s in scores)
            total_fp = sum(s.false_positive for s in scores)
            total_fn = sum(s.false_negative for s in scores)
        else:
            avg_p = 0.0
            avg_r = 0.0
            avg_f1 = 0.0
            avg_ms = 0.0
            total_tp = 0
            total_fp = 0
            total_fn = 0

        best_count = sum(1 for it in items if it.best_method == method)
        aggregates.append(
            BenchmarkMethodAggregate(
                method=method,
                label=_METHOD_LABELS.get(method, method),
                queries_evaluated=n,
                avg_precision=avg_p,
                avg_recall=avg_r,
                avg_f1=avg_f1,
                avg_exec_time_ms=avg_ms,
                total_tp=total_tp,
                total_fp=total_fp,
                total_fn=total_fn,
                best_query_count=best_count,
            )
        )

    evaluated_query_count = sum(1 for it in items if it.latest_scores)
    return BenchmarkReportResponse(
        generated_at=datetime.now(timezone.utc),
        settings_snapshot=settings_snapshot,
        models_snapshot=models_snapshot,
        query_count=len(items),
        evaluated_query_count=evaluated_query_count,
        method_aggregates=aggregates,
        per_query=items,
    )


def get_benchmark_report(db: Session) -> BenchmarkReportResponse:
    overview = get_evaluation_dataset_overview(db)
    return _build_benchmark_report(db, overview.queries)


def run_benchmark_all_queries(
    db: Session,
    payload: BenchmarkRunAllRequest,
    *,
    actor: User,
    client_ip: str,
) -> BenchmarkReportResponse:
    rows = evaluation_repo.list_queries_with_stats(db)
    eligible = [row for row in rows if int(row["relevant_count"]) > 0]

    fresh_scores_by_qid: dict[int, dict[str, AdminEvalMethodScore]] = {}
    ran_ids: list[int] = []
    now = datetime.now(timezone.utc)

    for row in eligible:
        qid = int(row["id"])
        run_res = evaluation_service.run_evaluation(
            db,
            qid,
            EvaluationRunRequest(
                selected_methods=list(ALL_EVAL_METHODS),
                result_limit=payload.result_limit,
            ),
            persist=payload.save_results,
            user_id=actor.id,
        )
        ran_ids.append(qid)
        method_map: dict[str, AdminEvalMethodScore] = {}
        for r in run_res.results:
            if r.error:
                continue
            method_map[r.method] = AdminEvalMethodScore(
                method=r.method,
                label=_METHOD_LABELS.get(r.method, r.label),
                precision=round(float(r.precision), 4),
                recall=round(float(r.recall), 4),
                f1=round(float(r.f1), 4),
                true_positive=int(r.true_positive),
                false_positive=int(r.false_positive),
                false_negative=int(r.false_negative),
                threshold_used=(
                    round(float(r.threshold_used), 4)
                    if r.threshold_used is not None
                    else None
                ),
                exec_time_ms=round(float(r.exec_time_ms), 2),
                evaluated_at=now,
            )
        fresh_scores_by_qid[qid] = method_map

    audit_repo.record_audit_log(
        db,
        action="evaluation.benchmark_all",
        actor_id=actor.id,
        actor_username=actor.username,
        target_type="evaluation",
        target_id="all",
        details={
            "queries_run": len(ran_ids),
            "save_results": payload.save_results,
            "result_limit": payload.result_limit,
        },
        ip_address=client_ip,
    )

    if payload.save_results:
        return get_benchmark_report(db)

    overview = get_evaluation_dataset_overview(db)
    overlaid: list[AdminEvalDatasetItem] = []
    for item in overview.queries:
        if item.id in fresh_scores_by_qid:
            fresh_map = fresh_scores_by_qid[item.id]
            best_method, best_f1 = _pick_best_score(fresh_map)
            overlaid.append(
                item.model_copy(
                    update={
                        "latest_scores": fresh_map,
                        "last_evaluated_at": now if fresh_map else item.last_evaluated_at,
                        "best_method": best_method,
                        "best_f1": best_f1,
                    }
                )
            )
        else:
            overlaid.append(item)
    return _build_benchmark_report(db, overlaid)


# --- Search Analytics & Corpus/Query OOV Coverage ---


def _is_token_covered(model: LoadedSemanticModel, token: str) -> bool:
    if token in model.vocab_to_idx:
        return True
    if model.model_id == "fasttext" and model.ngram_min > 0:
        for feat in word_and_subword_features(
            token, min_n=model.ngram_min, max_n=model.ngram_max
        ):
            if feat in model.vocab_to_idx:
                return True
    return False


def _compute_corpus_coverage_cached(
    db: Session,
    loaded_models: list[tuple[str, LoadedSemanticModel | None]],
) -> tuple[int, int, dict[str, dict[str, Any]]]:
    verse_count = int(db.scalar(select(func.count(Verse.id))) or 0)
    cache_key = (
        verse_count,
        get_stopwords_version(),
        tuple(
            (
                mid,
                m.built_at if m else None,
                len(m.vocab) if m else 0,
                m.dimension if m else 0,
            )
            for mid, m in loaded_models
        ),
    )

    with _CORPUS_COV_LOCK:
        cached = _CORPUS_COV_CACHE.get(cache_key)
        if cached is not None:
            return cached

    corpus_counter: Counter[str] = Counter()
    for text in db.scalars(select(Verse.translation_id)):
        if text:
            corpus_counter.update(tokenize_id(text, remove_stopwords=True))

    total_tokens = int(sum(corpus_counter.values()))
    total_unique = len(corpus_counter)

    per_model: dict[str, dict[str, Any]] = {}
    for mid, model in loaded_models:
        if model is None:
            per_model[mid] = {
                "corpus_token_coverage": 0.0,
                "corpus_unique_coverage": 0.0,
                "covered_unique_tokens": 0,
                "top_corpus_oov": [],
            }
            continue

        covered_occ = 0
        covered_uniq = 0
        oov_items: list[tuple[str, int]] = []
        for tok, cnt in corpus_counter.items():
            if _is_token_covered(model, tok):
                covered_occ += cnt
                covered_uniq += 1
            else:
                oov_items.append((tok, cnt))

        oov_items.sort(key=lambda kv: (-kv[1], kv[0]))
        per_model[mid] = {
            "corpus_token_coverage": (
                round(covered_occ / total_tokens, 4) if total_tokens > 0 else 0.0
            ),
            "corpus_unique_coverage": (
                round(covered_uniq / total_unique, 4) if total_unique > 0 else 0.0
            ),
            "covered_unique_tokens": covered_uniq,
            "top_corpus_oov": [
                OovTokenCount(token=tok, count=cnt) for tok, cnt in oov_items[:20]
            ],
        }

    result = (total_tokens, total_unique, per_model)
    with _CORPUS_COV_LOCK:
        _CORPUS_COV_CACHE.clear()
        _CORPUS_COV_CACHE[cache_key] = result
    return result


def _row_to_top_query_stat(row: Any) -> TopQueryStat:
    return TopQueryStat(
        query=str(row.query_label),
        count=int(row.cnt),
        avg_results=round(float(row.avg_results or 0.0), 2),
        avg_duration_ms=round(float(row.avg_duration_ms or 0.0), 2),
        zero_hit_count=int(row.zero_hit_count or 0),
        last_searched_at=row.last_searched_at,
    )


def get_search_analytics(db: Session) -> AdminAnalyticsResponse:
    zero_expr = case((SearchLog.result_count == 0, 1), else_=0)

    overall_row = db.execute(
        select(
            func.count(SearchLog.id).label("total_searches"),
            func.count(func.distinct(func.lower(SearchLog.query))).label("unique_queries"),
            func.coalesce(func.sum(zero_expr), 0).label("zero_hit_searches"),
            func.coalesce(func.avg(SearchLog.duration_ms), 0.0).label("avg_duration_ms"),
        )
    ).one()

    norm_query = func.lower(SearchLog.query)
    top_rows = db.execute(
        select(
            func.min(SearchLog.query).label("query_label"),
            func.count(SearchLog.id).label("cnt"),
            func.avg(SearchLog.result_count).label("avg_results"),
            func.avg(SearchLog.duration_ms).label("avg_duration_ms"),
            func.coalesce(func.sum(zero_expr), 0).label("zero_hit_count"),
            func.max(SearchLog.created_at).label("last_searched_at"),
        )
        .group_by(norm_query)
        .order_by(func.count(SearchLog.id).desc(), func.max(SearchLog.created_at).desc())
        .limit(15)
    ).all()

    zero_rows = db.execute(
        select(
            func.min(SearchLog.query).label("query_label"),
            func.count(SearchLog.id).label("cnt"),
            func.avg(SearchLog.result_count).label("avg_results"),
            func.avg(SearchLog.duration_ms).label("avg_duration_ms"),
            func.coalesce(func.sum(zero_expr), 0).label("zero_hit_count"),
            func.max(SearchLog.created_at).label("last_searched_at"),
        )
        .where(SearchLog.result_count == 0)
        .group_by(norm_query)
        .order_by(func.count(SearchLog.id).desc(), func.max(SearchLog.created_at).desc())
        .limit(15)
    ).all()

    mode_rows = db.execute(
        select(
            SearchLog.mode.label("mode"),
            func.count(SearchLog.id).label("cnt"),
            func.avg(SearchLog.result_count).label("avg_results"),
            func.avg(SearchLog.duration_ms).label("avg_duration_ms"),
            func.coalesce(func.sum(zero_expr), 0).label("zero_hit_count"),
        )
        .group_by(SearchLog.mode)
        .order_by(func.count(SearchLog.id).desc(), SearchLog.mode.asc())
    ).all()

    loaded_models: list[tuple[str, LoadedSemanticModel | None]] = [
        (mid, semantic_registry.get_model(mid)) for mid in BASE_MODEL_IDS
    ]
    corpus_total_tokens, corpus_unique_tokens, corpus_cov_map = (
        _compute_corpus_coverage_cached(db, loaded_models)
    )

    query_token_counter: Counter[str] = Counter()
    for q_text in db.scalars(select(SearchLog.query)):
        if q_text:
            query_token_counter.update(tokenize_id(q_text, remove_stopwords=True))

    model_coverage: list[ModelCoverageStat] = []
    for mid, model in loaded_models:
        cov = corpus_cov_map[mid]
        top_query_oov: list[OovTokenCount] = []
        if model is not None and query_token_counter:
            q_oov = [
                (tok, cnt)
                for tok, cnt in query_token_counter.items()
                if not _is_token_covered(model, tok)
            ]
            q_oov.sort(key=lambda kv: (-kv[1], kv[0]))
            top_query_oov = [OovTokenCount(token=tok, count=cnt) for tok, cnt in q_oov[:15]]

        model_coverage.append(
            ModelCoverageStat(
                model_id=mid,
                model_name=model.name if model else MODEL_DEFAULTS[mid]["name"],
                source=model.source if model else "unknown",
                ready=model is not None,
                dimension=model.dimension if model else 0,
                vocab_size=len(model.vocab) if model else 0,
                corpus_token_coverage=cov["corpus_token_coverage"],
                corpus_unique_coverage=cov["corpus_unique_coverage"],
                covered_unique_tokens=cov["covered_unique_tokens"],
                total_unique_tokens=corpus_unique_tokens,
                top_corpus_oov=cov["top_corpus_oov"],
                top_query_oov=top_query_oov,
            )
        )

    return AdminAnalyticsResponse(
        total_searches=int(overall_row.total_searches or 0),
        unique_queries=int(overall_row.unique_queries or 0),
        zero_hit_searches=int(overall_row.zero_hit_searches or 0),
        avg_duration_ms=round(float(overall_row.avg_duration_ms or 0.0), 2),
        top_queries=[_row_to_top_query_stat(r) for r in top_rows],
        zero_hit_queries=[_row_to_top_query_stat(r) for r in zero_rows],
        mode_breakdown=[
            ModeBreakdownStat(
                mode=str(r.mode),
                count=int(r.cnt),
                avg_results=round(float(r.avg_results or 0.0), 2),
                avg_duration_ms=round(float(r.avg_duration_ms or 0.0), 2),
                zero_hit_count=int(r.zero_hit_count or 0),
            )
            for r in mode_rows
        ],
        corpus_total_tokens=corpus_total_tokens,
        corpus_unique_tokens=corpus_unique_tokens,
        model_coverage=model_coverage,
    )


# --- Stopwords Management & Tokenization Preview ---


def _build_stopwords_out(row: Any) -> StopwordsConfigOut:
    words = stopword_repo.parse_words(row)
    current_set = set(words)
    added = sorted(current_set - DEFAULT_STOPWORDS_ID)
    removed = sorted(DEFAULT_STOPWORDS_ID - current_set)
    return StopwordsConfigOut(
        words=words,
        total_count=len(words),
        default_count=len(DEFAULT_STOPWORDS_ID),
        added_from_default=added,
        removed_from_default=removed,
        keep_orang=bool(row.keep_orang),
        updated_at=row.updated_at,
        updated_by_id=row.updated_by_id,
    )


def get_stopwords_config(db: Session) -> StopwordsConfigOut:
    row = stopword_repo.get_or_create_stopword_config(db)
    stopword_repo.sync_stopwords_from_db(db)
    return _build_stopwords_out(row)


def update_stopwords_config(
    db: Session,
    payload: StopwordsUpdateRequest,
    *,
    actor: User,
    client_ip: str,
) -> StopwordsConfigOut:
    row, diff = stopword_repo.save_stopword_config(
        db, payload.words, payload.keep_orang, actor_id=actor.id
    )
    audit_repo.record_audit_log(
        db,
        action="preprocessing.stopwords.updated",
        actor_id=actor.id,
        actor_username=actor.username,
        target_type="stopword_config",
        target_id="1",
        details=diff,
        ip_address=client_ip,
    )
    return _build_stopwords_out(row)


def reset_stopwords_config(
    db: Session,
    *,
    actor: User,
    client_ip: str,
) -> StopwordsConfigOut:
    row = stopword_repo.reset_stopword_config(db, actor_id=actor.id)
    audit_repo.record_audit_log(
        db,
        action="preprocessing.stopwords.reset",
        actor_id=actor.id,
        actor_username=actor.username,
        target_type="stopword_config",
        target_id="1",
        details={"total_count": len(DEFAULT_STOPWORDS_ID)},
        ip_address=client_ip,
    )
    return _build_stopwords_out(row)


def preview_tokenization(
    db: Session, payload: TokenizePreviewRequest
) -> TokenizePreviewResponse:
    custom_set: frozenset[str] | None = None
    if payload.use_custom_words is not None:
        normalized = normalize_stopword_list(payload.use_custom_words)
        custom_set = frozenset(normalized)
    else:
        stopword_repo.sync_stopwords_from_db(db)

    raw_tokens, removed_stopwords, final_tokens = tokenize_with_breakdown(
        payload.text,
        stopwords=custom_set,
        keep_orang=payload.keep_orang,
    )

    loaded_map = {mid: semantic_registry.get_model(mid) for mid in BASE_MODEL_IDS}
    seen: set[str] = set()
    token_coverage: list[TokenModelStatus] = []
    for tok in final_tokens:
        if tok in seen:
            continue
        seen.add(tok)
        token_coverage.append(
            TokenModelStatus(
                token=tok,
                word2vec=(
                    _is_token_covered(loaded_map["word2vec"], tok)
                    if loaded_map["word2vec"] is not None
                    else False
                ),
                fasttext=(
                    _is_token_covered(loaded_map["fasttext"], tok)
                    if loaded_map["fasttext"] is not None
                    else False
                ),
                glove=(
                    _is_token_covered(loaded_map["glove"], tok)
                    if loaded_map["glove"] is not None
                    else False
                ),
            )
        )

    return TokenizePreviewResponse(
        raw_tokens=raw_tokens,
        removed_stopwords=removed_stopwords,
        final_tokens=final_tokens,
        token_coverage=token_coverage,
    )

