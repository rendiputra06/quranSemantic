"""Tests for admin build source inspection/selection and stopword management."""
from __future__ import annotations

import json
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.services import model_job_service as job_mod
from app.services import semantic_builder as builder_mod
from app.services import semantic_registry as sem_reg_mod
from app.services.text_preprocessing import (
    DEFAULT_STOPWORDS_ID,
    reset_active_stopwords,
    tokenize_id,
)
from tests.test_semantic_and_combination_search import _write_fake_model


@pytest.fixture()
def sources_stopwords_client(
    client: TestClient,
    test_db_session_factory,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> TestClient:
    vdir = tmp_path / "vectors"
    pdir = tmp_path / "pretrained"
    cdir = tmp_path / "controlled"
    tdir = tmp_path / "training_corpus"
    (pdir / "idwiki_word2vec").mkdir(parents=True, exist_ok=True)
    (pdir / "idwiki_word2vec" / "sample_w2v.vec").write_text(
        "1 2\nsabar 0.5 0.5\n", encoding="utf-8"
    )
    (pdir / "idwiki_word2vec" / "legacy.model").write_text("stub", encoding="utf-8")

    cdir.mkdir(parents=True, exist_ok=True)
    (cdir / "word2vec.vec").write_text("1 2\nsabar 0.5 0.5\n", encoding="utf-8")
    (cdir / "fasttext.vec").write_text("1 2\nsabar 0.5 0.5\n", encoding="utf-8")
    (cdir / "glove.txt").write_text("sabar 0.5 0.5\n", encoding="utf-8")
    (cdir / "manifest.json").write_text(
        json.dumps(
            {
                "trained_at": "2026-12-31T00:00:00+00:00",
                "dimension": 200,
                "window": 5,
                "min_count": 2,
                "epochs": 20,
                "glove_epochs": 20,
                "seed": 42,
                "stopwords_count": 118,
                "keep_orang": True,
                "total_sentences": 100,
                "total_tokens": 1000,
                "vocab_size": 250,
                "corpus_sources": [],
                "models": {},
            }
        ),
        encoding="utf-8",
    )

    tdir.mkdir(parents=True, exist_ok=True)
    (tdir / "extra_tafsir.txt").write_text("sabar dan shalat membawa berkah.\n", encoding="utf-8")

    _write_fake_model(vdir, "word2vec", [1, 2, 3, 4])
    _write_fake_model(vdir, "glove", [1, 2, 3, 4])
    _write_fake_model(vdir, "fasttext", [1, 2, 3, 4], is_fasttext=True)

    monkeypatch.setattr(sem_reg_mod, "VECTORS_DIR", vdir)
    monkeypatch.setattr(builder_mod, "PRETRAINED_DIR", pdir)
    monkeypatch.setattr(builder_mod, "CONTROLLED_DIR", cdir)
    monkeypatch.setattr(builder_mod, "TRAINING_CORPUS_DIR", tdir)
    monkeypatch.setattr(job_mod, "SessionLocal", test_db_session_factory)
    sem_reg_mod.semantic_registry.reload()
    reset_active_stopwords()

    with job_mod.model_build_manager._lock:
        job_mod.model_build_manager._state = {
            "status": "idle",
            "target": None,
            "source": None,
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
    reset_active_stopwords()


def _login(client: TestClient, username: str, password: str) -> str:
    res = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert res.status_code == 200
    return res.json()["data"]["csrf_token"]


def _login_admin(client: TestClient) -> str:
    return _login(client, "admin_test", "StrongAdminPass123!")


def test_pretrained_sources_overview_and_rebuild_source_forwarding(
    sources_stopwords_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    csrf = _login_admin(sources_stopwords_client)
    headers = {"X-CSRF-Token": csrf}

    ov_res = sources_stopwords_client.get("/api/v1/admin/models/overview")
    assert ov_res.status_code == 200
    ov = ov_res.json()["data"]
    assert len(ov["pretrained_sources"]) == 3

    by_id = {item["model_id"]: item for item in ov["pretrained_sources"]}
    assert by_id["word2vec"]["pretrained_ready"] is True
    assert by_id["word2vec"]["text_vector_file"] == "sample_w2v.vec"
    assert by_id["word2vec"]["legacy_model_file"] == "legacy.model"
    assert by_id["word2vec"]["auto_will_use"] == "pretrained"
    assert by_id["word2vec"]["subdir"] == "data/pretrained/idwiki_word2vec"
    assert by_id["glove"]["pretrained_ready"] is False
    assert by_id["glove"]["auto_will_use"] == "corpus_svd"
    assert by_id["word2vec"]["controlled_ready"] is True
    assert by_id["word2vec"]["controlled_file"] == "word2vec.vec"
    assert by_id["word2vec"]["text_vector_mtime"] is not None
    assert by_id["word2vec"]["controlled_mtime"] is not None
    assert by_id["glove"]["controlled_ready"] is True
    assert by_id["glove"]["controlled_file"] == "glove.txt"
    assert ov["controlled_manifest"]["dimension"] == 200
    assert ov["controlled_manifest"]["total_tokens"] == 1000
    assert ov["training_corpus_files"][0]["filename"] == "extra_tafsir.txt"

    # Test bench returns matched_tokens and oov_tokens
    tb_res = sources_stopwords_client.post(
        "/api/v1/admin/models/test-bench",
        headers=headers,
        json={"query": "sabar xyzunknownoov"},
    )
    assert tb_res.status_code == 200
    eng_map = {e["engine_id"]: e for e in tb_res.json()["data"]["engines"]}
    assert "sabar" in eng_map["word2vec"]["matched_tokens"]
    assert "xyzunknownoov" in eng_map["word2vec"]["oov_tokens"]
    assert "matched_tokens" in eng_map["multiview"]
    assert "oov_tokens" in eng_map["multiview"]

    # Invalid source -> 422
    assert (
        sources_stopwords_client.post(
            "/api/v1/admin/models/rebuild",
            headers=headers,
            json={"target": "word2vec", "source": "invalid_source"},
        ).status_code
        == 422
    )

    # Missing CSRF -> 403
    assert (
        sources_stopwords_client.post(
            "/api/v1/admin/models/rebuild",
            json={"target": "word2vec", "source": "corpus"},
        ).status_code
        == 403
    )

    # Verify source="corpus" is forwarded cleanly to build_models
    captured: dict[str, str] = {}

    def _fake_build(target: str = "all", source: str = "auto", on_progress=None):
        captured["target"] = target
        captured["source"] = source
        if on_progress:
            on_progress("Selesai uji", 99)
        return [target]

    monkeypatch.setattr(builder_mod, "build_models", _fake_build)

    rb_res = sources_stopwords_client.post(
        "/api/v1/admin/models/rebuild",
        headers=headers,
        json={"target": "word2vec", "source": "corpus"},
    )
    assert rb_res.status_code == 202
    assert rb_res.json()["data"]["source"] == "corpus"

    deadline = time.time() + 3.0
    status_data = rb_res.json()["data"]
    while status_data["status"] == "running" and time.time() < deadline:
        time.sleep(0.05)
        status_data = sources_stopwords_client.get(
            "/api/v1/admin/models/rebuild/status"
        ).json()["data"]

    assert status_data["status"] == "succeeded"
    assert status_data["source"] == "corpus"
    assert captured == {"target": "word2vec", "source": "corpus"}

    # Verify source="controlled" is accepted and forwarded cleanly
    captured.clear()
    rb_ctrl = sources_stopwords_client.post(
        "/api/v1/admin/models/rebuild",
        headers=headers,
        json={"target": "all", "source": "controlled"},
    )
    assert rb_ctrl.status_code == 202
    assert rb_ctrl.json()["data"]["source"] == "controlled"
    deadline = time.time() + 3.0
    st_ctrl = rb_ctrl.json()["data"]
    while st_ctrl["status"] == "running" and time.time() < deadline:
        time.sleep(0.05)
        st_ctrl = sources_stopwords_client.get(
            "/api/v1/admin/models/rebuild/status"
        ).json()["data"]
    assert st_ctrl["status"] == "succeeded"
    assert captured == {"target": "all", "source": "controlled"}


def test_stopwords_rbac_csrf_and_validation(
    sources_stopwords_client: TestClient,
) -> None:
    # Unauthenticated -> 401
    assert sources_stopwords_client.get("/api/v1/admin/stopwords").status_code == 401
    assert (
        sources_stopwords_client.post(
            "/api/v1/admin/stopwords/preview", json={"text": "sabar"}
        ).status_code
        == 401
    )

    # Regular user -> 403
    user_csrf = _login(sources_stopwords_client, "user_test", "StrongUserPass123!")
    assert sources_stopwords_client.get("/api/v1/admin/stopwords").status_code == 403
    assert (
        sources_stopwords_client.put(
            "/api/v1/admin/stopwords",
            headers={"X-CSRF-Token": user_csrf},
            json={"words": ["yang"], "keep_orang": True},
        ).status_code
        == 403
    )

    # Admin missing CSRF -> 403
    admin_csrf = _login_admin(sources_stopwords_client)
    assert (
        sources_stopwords_client.put(
            "/api/v1/admin/stopwords",
            json={"words": ["yang"], "keep_orang": True},
        ).status_code
        == 403
    )

    headers = {"X-CSRF-Token": admin_csrf}
    # Invalid stopword token (digits/spaces) -> 422
    assert (
        sources_stopwords_client.put(
            "/api/v1/admin/stopwords",
            headers=headers,
            json={"words": ["123invalid"], "keep_orang": True},
        ).status_code
        == 422
    )
    # Extra forbidden field -> 422
    assert (
        sources_stopwords_client.put(
            "/api/v1/admin/stopwords",
            headers=headers,
            json={"words": ["yang"], "keep_orang": True, "extra": 1},
        ).status_code
        == 422
    )


def test_stopwords_crud_live_sync_preview_and_reset(
    sources_stopwords_client: TestClient,
) -> None:
    csrf = _login_admin(sources_stopwords_client)
    headers = {"X-CSRF-Token": csrf}

    # Initial GET returns factory defaults
    get_res = sources_stopwords_client.get("/api/v1/admin/stopwords")
    assert get_res.status_code == 200
    initial = get_res.json()["data"]
    assert initial["total_count"] == len(DEFAULT_STOPWORDS_ID)
    assert initial["default_count"] == len(DEFAULT_STOPWORDS_ID)
    assert initial["keep_orang"] is True
    assert initial["added_from_default"] == []
    assert initial["removed_from_default"] == []

    # Update: add "fiktifkata", remove "tidak", set keep_orang=False
    new_words = [w for w in initial["words"] if w != "tidak"] + ["fiktifkata"]
    put_res = sources_stopwords_client.put(
        "/api/v1/admin/stopwords",
        headers=headers,
        json={"words": new_words, "keep_orang": False},
    )
    assert put_res.status_code == 200
    updated = put_res.json()["data"]
    assert "fiktifkata" in updated["added_from_default"]
    assert "tidak" in updated["removed_from_default"]
    assert updated["keep_orang"] is False

    # Live runtime tokenize_id reflects update immediately
    assert tokenize_id("orang tidak fiktifkata sabar") == ["tidak", "sabar"]

    # Preview using live state
    pv_live = sources_stopwords_client.post(
        "/api/v1/admin/stopwords/preview",
        headers=headers,
        json={"text": "orang tidak fiktifkata sabar"},
    )
    assert pv_live.status_code == 200
    pv_data = pv_live.json()["data"]
    assert pv_data["removed_stopwords"] == ["orang", "fiktifkata"]
    assert pv_data["final_tokens"] == ["tidak", "sabar"]
    assert len(pv_data["token_coverage"]) == 2
    assert set(pv_data["token_coverage"][0].keys()) == {
        "token",
        "word2vec",
        "fasttext",
        "glove",
    }

    # Preview with unsaved draft list does NOT mutate live state
    pv_draft = sources_stopwords_client.post(
        "/api/v1/admin/stopwords/preview",
        headers=headers,
        json={
            "text": "orang sabar shalat",
            "use_custom_words": ["shalat"],
            "keep_orang": True,
        },
    )
    assert pv_draft.status_code == 200
    assert pv_draft.json()["data"]["removed_stopwords"] == ["shalat"]
    assert pv_draft.json()["data"]["final_tokens"] == ["orang", "sabar"]
    # Live state untouched
    assert tokenize_id("orang sabar shalat") == ["sabar", "shalat"]

    # Reset restores factory defaults
    reset_res = sources_stopwords_client.post(
        "/api/v1/admin/stopwords/reset", headers=headers
    )
    assert reset_res.status_code == 200
    restored = reset_res.json()["data"]
    assert restored["total_count"] == len(DEFAULT_STOPWORDS_ID)
    assert restored["keep_orang"] is True
    assert tokenize_id("orang tidak fiktifkata sabar") == [
        "orang",
        "fiktifkata",
        "sabar",
    ]

    # Audit log recorded both update and reset actions
    audit_upd = sources_stopwords_client.get(
        "/api/v1/admin/audit-logs?action=preprocessing.stopwords.updated"
    )
    audit_rst = sources_stopwords_client.get(
        "/api/v1/admin/audit-logs?action=preprocessing.stopwords.reset"
    )
    assert audit_upd.json()["data"]["total"] >= 1
    assert audit_rst.json()["data"]["total"] >= 1

