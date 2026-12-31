"""Tests for admin research features: evaluation dataset hub, benchmark report, and analytics/OOV."""
from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.services import admin_research_service as research_mod
from app.services import semantic_registry as sem_reg_mod
from tests.test_semantic_and_combination_search import _write_fake_model


@pytest.fixture()
def research_client(
    client: TestClient,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> TestClient:
    vdir = tmp_path / "vectors"
    _write_fake_model(vdir, "word2vec", [1, 2, 3, 4])
    _write_fake_model(vdir, "glove", [1, 2, 3, 4])
    _write_fake_model(vdir, "fasttext", [1, 2, 3, 4], is_fasttext=True)

    monkeypatch.setattr(sem_reg_mod, "VECTORS_DIR", vdir)
    sem_reg_mod.semantic_registry.reload()
    with research_mod._CORPUS_COV_LOCK:
        research_mod._CORPUS_COV_CACHE.clear()

    yield client
    monkeypatch.undo()
    sem_reg_mod.semantic_registry.reload()
    with research_mod._CORPUS_COV_LOCK:
        research_mod._CORPUS_COV_CACHE.clear()


def _login(client: TestClient, username: str, password: str) -> str:
    res = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert res.status_code == 200
    return res.json()["data"]["csrf_token"]


def _login_admin(client: TestClient) -> str:
    return _login(client, "admin_test", "StrongAdminPass123!")


def test_admin_research_rbac_and_csrf(research_client: TestClient) -> None:
    get_routes = [
        "/api/v1/admin/evaluation/dataset",
        "/api/v1/admin/evaluation/benchmark-report",
        "/api/v1/admin/analytics",
    ]

    # Unauthenticated -> 401
    for route in get_routes:
        assert research_client.get(route).status_code == 401
    assert (
        research_client.post(
            "/api/v1/admin/evaluation/benchmark-run-all",
            json={"save_results": True, "result_limit": 0},
        ).status_code
        == 401
    )

    # Regular user -> 403
    user_csrf = _login(research_client, "user_test", "StrongUserPass123!")
    for route in get_routes:
        assert research_client.get(route).status_code == 403
    assert (
        research_client.post(
            "/api/v1/admin/evaluation/benchmark-run-all",
            headers={"X-CSRF-Token": user_csrf},
            json={"save_results": True, "result_limit": 0},
        ).status_code
        == 403
    )

    # Admin without CSRF -> 403
    admin_csrf = _login_admin(research_client)
    assert (
        research_client.post(
            "/api/v1/admin/evaluation/benchmark-run-all",
            json={"save_results": True, "result_limit": 0},
        ).status_code
        == 403
    )

    # Extra forbidden field -> 422
    assert (
        research_client.post(
            "/api/v1/admin/evaluation/benchmark-run-all",
            headers={"X-CSRF-Token": admin_csrf},
            json={"save_results": True, "result_limit": 0, "unexpected": 1},
        ).status_code
        == 422
    )


def test_evaluation_dataset_and_benchmark_run_all(research_client: TestClient) -> None:
    csrf = _login_admin(research_client)
    headers = {"X-CSRF-Token": csrf}

    # Create a query with valid ground truth verses
    create_res = research_client.post(
        "/api/v1/evaluation/queries",
        headers=headers,
        json={"text": "sabar"},
    )
    assert create_res.status_code == 201
    qid = create_res.json()["data"]["id"]

    add_res = research_client.post(
        f"/api/v1/evaluation/queries/{qid}/relevant-verses",
        headers=headers,
        json={"verse_ref": "1:1"},
    )
    assert add_res.status_code == 201
    add_res_2 = research_client.post(
        f"/api/v1/evaluation/queries/{qid}/relevant-verses",
        headers=headers,
        json={"verse_ref": "2:153"},
    )
    assert add_res_2.status_code == 201

    # Add a custom baseline rule to verify count appears in dataset overview
    rule_res = research_client.post(
        "/api/v1/evaluation/custom-rules",
        headers=headers,
        json={
            "topic": "sabar",
            "w2v_threshold": 0.4,
            "ft_threshold": 0.4,
            "glove_threshold": 0.4,
            "precision": 0.8,
            "recall": 0.8,
            "f1_score": 0.8,
            "tp": 4,
            "fp": 1,
            "fn": 1,
            "notes": "Baseline uji",
        },
    )
    assert rule_res.status_code == 201

    # Dry-run benchmark (save_results=False)
    dry_res = research_client.post(
        "/api/v1/admin/evaluation/benchmark-run-all",
        headers=headers,
        json={"save_results": False, "result_limit": 0},
    )
    assert dry_res.status_code == 200
    dry_data = dry_res.json()["data"]
    assert dry_data["query_count"] == 1
    assert dry_data["evaluated_query_count"] == 1
    assert "settings_snapshot" in dry_data
    assert len(dry_data["models_snapshot"]) == 4
    methods = {m["method"] for m in dry_data["method_aggregates"]}
    assert methods == {"word2vec", "fasttext", "glove", "multiview"}

    # Before saving, dataset overview should still have no persisted scores
    ds_before = research_client.get("/api/v1/admin/evaluation/dataset").json()["data"]
    assert ds_before["total_queries"] == 1
    assert ds_before["total_relevant_verses"] == 2
    assert ds_before["total_custom_rules"] == 1
    assert ds_before["queries"][0]["latest_scores"] == {}

    # Persist benchmark run
    run_res = research_client.post(
        "/api/v1/admin/evaluation/benchmark-run-all",
        headers=headers,
        json={"save_results": True, "result_limit": 0},
    )
    assert run_res.status_code == 200
    run_data = run_res.json()["data"]
    assert run_data["evaluated_query_count"] == 1
    assert run_data["per_query"][0]["best_method"] in {
        "word2vec",
        "fasttext",
        "glove",
        "multiview",
    }

    # Dataset & report endpoints reflect persisted results
    ds_after = research_client.get("/api/v1/admin/evaluation/dataset").json()["data"]
    assert len(ds_after["queries"][0]["latest_scores"]) == 4
    report = research_client.get("/api/v1/admin/evaluation/benchmark-report").json()["data"]
    assert report["query_count"] == 1
    assert report["evaluated_query_count"] == 1

    # Audit log recorded benchmark_all action
    audit_res = research_client.get(
        "/api/v1/admin/audit-logs?action=evaluation.benchmark_all"
    )
    assert audit_res.status_code == 200
    assert audit_res.json()["data"]["total"] >= 2


def test_search_analytics_and_oov_coverage(research_client: TestClient) -> None:
    _login_admin(research_client)

    # Search with matching term
    s1 = research_client.post(
        "/api/v1/search/semantic",
        json={"query": "sabar", "model": "word2vec", "threshold": 0.1, "page": 1, "page_size": 10},
    )
    assert s1.status_code == 200

    # Search with completely unknown OOV term -> 0 hits
    s2 = research_client.post(
        "/api/v1/search/semantic",
        json={
            "query": "xyzqwertunknown",
            "model": "word2vec",
            "threshold": 0.4,
            "page": 1,
            "page_size": 10,
        },
    )
    assert s2.status_code == 200
    assert s2.json()["data"]["total"] == 0

    # Fetch analytics
    an_res = research_client.get("/api/v1/admin/analytics")
    assert an_res.status_code == 200
    data = an_res.json()["data"]

    assert data["total_searches"] >= 2
    assert data["unique_queries"] >= 2
    assert data["zero_hit_searches"] >= 1
    assert len(data["top_queries"]) >= 2
    assert any(q["query"].lower() == "xyzqwertunknown" for q in data["zero_hit_queries"])
    assert len(data["mode_breakdown"]) >= 1

    assert data["corpus_total_tokens"] > 0
    assert data["corpus_unique_tokens"] > 0
    assert len(data["model_coverage"]) == 3
    model_ids = [m["model_id"] for m in data["model_coverage"]]
    assert model_ids == ["word2vec", "fasttext", "glove"]
    for mc in data["model_coverage"]:
        assert mc["ready"] is True
        assert 0.0 <= mc["corpus_token_coverage"] <= 1.0
        assert 0.0 <= mc["corpus_unique_coverage"] <= 1.0
        assert isinstance(mc["top_corpus_oov"], list)
        assert isinstance(mc["top_query_oov"], list)
        if mc["model_id"] == "word2vec":
            assert any(item["token"] == "xyzqwertunknown" for item in mc["top_query_oov"])
