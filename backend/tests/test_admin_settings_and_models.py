"""Tests for admin search settings, model overview, background rebuild jobs, and test bench."""
from __future__ import annotations

import threading
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.services import model_job_service as job_mod
from app.services import semantic_builder as builder_mod
from app.services import semantic_registry as sem_reg_mod
from tests.test_semantic_and_combination_search import _write_fake_model


@pytest.fixture()
def admin_models_client(
    client: TestClient,
    test_db_session_factory,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> TestClient:
    vdir = tmp_path / "vectors"
    _write_fake_model(vdir, "word2vec", [1, 2, 3, 4])
    _write_fake_model(vdir, "glove", [1, 2, 3, 4])
    _write_fake_model(vdir, "fasttext", [1, 2, 3, 4], is_fasttext=True)

    monkeypatch.setattr(sem_reg_mod, "VECTORS_DIR", vdir)
    monkeypatch.setattr(job_mod, "SessionLocal", test_db_session_factory)
    sem_reg_mod.semantic_registry.reload()
    # Reset singleton job manager state before each test
    with job_mod.model_build_manager._lock:
        job_mod.model_build_manager._state = {
            "status": "idle",
            "target": None,
            "step": "",
            "progress_percent": 0,
            "started_at": None,
            "finished_at": None,
            "built_models": [],
            "error": None,
            "requested_by": None,
        }

    yield client
    monkeypatch.undo()
    sem_reg_mod.semantic_registry.reload()


def _login_admin(client: TestClient) -> str:
    res = client.post(
        "/api/v1/auth/login",
        json={"username": "admin_test", "password": "StrongAdminPass123!"},
    )
    assert res.status_code == 200
    return res.json()["data"]["csrf_token"]


def test_public_search_defaults_accessible(admin_models_client: TestClient) -> None:
    res = admin_models_client.get("/api/v1/search/defaults")
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["default_semantic_model"] == "word2vec"
    assert data["max_page_size"] == 50
    assert data["max_regex_length"] == 80


def test_search_settings_rbac_csrf_validation_and_enforcement(
    admin_models_client: TestClient,
) -> None:
    # Unauthenticated -> 401
    assert admin_models_client.get("/api/v1/admin/search-settings").status_code == 401

    # Non-admin -> 403
    admin_models_client.post(
        "/api/v1/auth/login",
        json={"username": "user_test", "password": "StrongUserPass123!"},
    )
    assert admin_models_client.get("/api/v1/admin/search-settings").status_code == 403

    # Admin login
    csrf = _login_admin(admin_models_client)
    get_res = admin_models_client.get("/api/v1/admin/search-settings")
    assert get_res.status_code == 200
    current = get_res.json()["data"]

    # Build valid update payload (strip read-only fields)
    update_payload = {
        k: v
        for k, v in current.items()
        if k not in ("updated_at", "updated_by_id")
    }
    update_payload["default_semantic_model"] = "fasttext"
    update_payload["threshold_glove"] = 0.6
    update_payload["default_page_size"] = 10
    update_payload["max_page_size"] = 20
    update_payload["max_regex_length"] = 25

    # Missing CSRF -> 403
    assert (
        admin_models_client.put("/api/v1/admin/search-settings", json=update_payload).status_code
        == 403
    )

    headers = {"X-CSRF-Token": csrf}

    # Invalid bounds (default_page_size > max_page_size) -> 422
    bad_payload = dict(update_payload, default_page_size=30, max_page_size=20)
    assert (
        admin_models_client.put(
            "/api/v1/admin/search-settings", headers=headers, json=bad_payload
        ).status_code
        == 422
    )

    # Valid update -> 200 and reflected in public defaults
    put_res = admin_models_client.put(
        "/api/v1/admin/search-settings", headers=headers, json=update_payload
    )
    assert put_res.status_code == 200, put_res.text
    pub_defaults = admin_models_client.get("/api/v1/search/defaults").json()["data"]
    assert pub_defaults["default_semantic_model"] == "fasttext"
    assert pub_defaults["threshold_glove"] == 0.6
    assert pub_defaults["max_page_size"] == 20
    assert pub_defaults["max_regex_length"] == 25

    # Enforcement on lexical search: page_size > max_page_size (20) rejected with 400
    assert (
        admin_models_client.post(
            "/api/v1/search/lexical",
            json={"query": "sabar", "mode": "all_words", "page_size": 30},
        ).status_code
        == 400
    )

    # Enforcement on regex length > 25 rejected with 400
    assert (
        admin_models_client.post(
            "/api/v1/search/lexical",
            json={"query": "a" * 30, "mode": "regex"},
        ).status_code
        == 400
    )

    # Reset restores defaults
    reset_res = admin_models_client.post(
        "/api/v1/admin/search-settings/reset", headers=headers
    )
    assert reset_res.status_code == 200
    assert reset_res.json()["data"]["max_page_size"] == 50
    assert reset_res.json()["data"]["max_regex_length"] == 80

    # Audit log recorded both update and reset
    actions = {
        item["action"]
        for item in admin_models_client.get("/api/v1/admin/audit-logs").json()["data"]["items"]
    }
    assert "settings.search.updated" in actions
    assert "settings.search.reset" in actions


def test_models_overview_and_test_bench(admin_models_client: TestClient) -> None:
    assert admin_models_client.get("/api/v1/admin/models/overview").status_code == 401
    csrf = _login_admin(admin_models_client)
    headers = {"X-CSRF-Token": csrf}

    ov_res = admin_models_client.get("/api/v1/admin/models/overview")
    assert ov_res.status_code == 200
    ov = ov_res.json()["data"]
    assert ov["fts_status"]["healthy"] is True
    assert len(ov["semantic_models"]) == 4
    assert all(m["file_size_bytes"] > 0 for m in ov["semantic_models"])
    assert ov["build_job"]["status"] == "idle"

    # Test bench requires CSRF
    assert (
        admin_models_client.post(
            "/api/v1/admin/models/test-bench", json={"query": "sabar"}
        ).status_code
        == 403
    )

    tb_res = admin_models_client.post(
        "/api/v1/admin/models/test-bench",
        headers=headers,
        json={"query": "sabar"},
    )
    assert tb_res.status_code == 200, tb_res.text
    engines = tb_res.json()["data"]["engines"]
    assert [e["engine_id"] for e in engines] == [
        "lexical",
        "word2vec",
        "fasttext",
        "glove",
        "ensemble",
    ]
    assert all(e["ready"] is True and e["total_hits"] >= 1 for e in engines)


def test_models_background_rebuild_and_conflict(
    admin_models_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    gate = threading.Event()

    def fake_build_models(target: str = "all", on_progress=None):
        if on_progress:
            on_progress("Simulasi training...", 50)
        gate.wait(timeout=2.0)
        return ["word2vec", "glove", "fasttext"] if target == "all" else [target]

    monkeypatch.setattr(builder_mod, "build_models", fake_build_models)

    csrf = _login_admin(admin_models_client)
    headers = {"X-CSRF-Token": csrf}

    # Missing CSRF -> 403
    assert (
        admin_models_client.post(
            "/api/v1/admin/models/rebuild", json={"target": "word2vec"}
        ).status_code
        == 403
    )

    start_res = admin_models_client.post(
        "/api/v1/admin/models/rebuild",
        headers=headers,
        json={"target": "word2vec"},
    )
    assert start_res.status_code == 202
    assert start_res.json()["data"]["status"] == "running"

    # Concurrent rebuild -> 409 Conflict
    conflict_res = admin_models_client.post(
        "/api/v1/admin/models/rebuild",
        headers=headers,
        json={"target": "fasttext"},
    )
    assert conflict_res.status_code == 409

    # Release gate and wait for completion
    gate.set()
    for _ in range(40):
        st = admin_models_client.get("/api/v1/admin/models/rebuild/status").json()["data"]
        if st["status"] != "running":
            break
        time.sleep(0.05)

    assert st["status"] == "succeeded"
    assert st["built_models"] == ["word2vec"]
    assert st["progress_percent"] == 100

