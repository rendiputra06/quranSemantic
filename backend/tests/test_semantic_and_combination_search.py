"""Tests for zero-pickle semantic models, semantic search, combination search, and admin reload."""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.services import semantic_registry as sem_reg_mod
from app.services.text_preprocessing import word_and_subword_features


def _write_fake_model(
    vectors_dir: Path,
    model_id: str,
    verse_ids: list[int],
    *,
    is_fasttext: bool = False,
) -> None:
    vectors_dir.mkdir(parents=True, exist_ok=True)
    dim = 4
    base_words = ["sabar", "salat", "allah", "pengasih", "penyayang", "puji", "alam", "iman"]
    if is_fasttext:
        vocab_set: list[str] = []
        for w in base_words:
            for feat in word_and_subword_features(w, min_n=3, max_n=5):
                if feat not in vocab_set:
                    vocab_set.append(feat)
        vocab = vocab_set
    else:
        vocab = base_words

    # Construct orthogonal/clustered unit vectors so similarity behaves deterministically
    sabar_feats = set(word_and_subword_features("sabar", min_n=3, max_n=5)) | set(
        word_and_subword_features("salat", min_n=3, max_n=5)
    )
    kasih_feats = set(word_and_subword_features("pengasih", min_n=3, max_n=5)) | set(
        word_and_subword_features("penyayang", min_n=3, max_n=5)
    )
    allah_feats = set(word_and_subword_features("allah", min_n=3, max_n=5))

    feat_vecs = np.zeros((len(vocab), dim), dtype=np.float32)
    for i, tok in enumerate(vocab):
        if tok in sabar_feats or tok == "iman":
            feat_vecs[i] = [0.95, 0.15, 0.1, 0.0]
        elif tok in kasih_feats:
            feat_vecs[i] = [0.1, 0.95, 0.15, 0.0]
        elif tok in allah_feats:
            feat_vecs[i] = [0.4, 0.4, 0.6, 0.0]
        else:
            feat_vecs[i] = [0.1, 0.1, 0.9, 0.1]
    norms = np.linalg.norm(feat_vecs, axis=1, keepdims=True)
    feat_vecs = feat_vecs / np.where(norms == 0, 1.0, norms)
    feat_weights = np.ones(len(vocab), dtype=np.float32)

    # Align verse ids (from conftest: 1=1:1 pengasih, 2=1:2 puji, 3=2:153 sabar, 4=2:154 jalan)
    v_vecs = np.array(
        [
            [0.1, 0.9, 0.3, 0.0],
            [0.1, 0.1, 0.95, 0.0],
            [0.95, 0.15, 0.1, 0.0],
            [0.2, 0.2, 0.5, 0.7],
        ],
        dtype=np.float32,
    )
    v_vecs = v_vecs / np.linalg.norm(v_vecs, axis=1, keepdims=True)

    np.savez_compressed(
        vectors_dir / f"{model_id}.npz",
        feature_vectors=feat_vecs,
        feature_weights=feat_weights,
        verse_ids=np.array(verse_ids, dtype=np.int32),
        verse_vectors=v_vecs,
    )
    meta = {
        "model_id": model_id,
        "name": f"Test {model_id}",
        "description": "Synthetic test model",
        "dimension": dim,
        "vocab": vocab,
        "ngram_min": 3 if is_fasttext else 0,
        "ngram_max": 5 if is_fasttext else 0,
        "verse_count": len(verse_ids),
        "built_at": "2026-12-30T00:00:00+00:00",
    }
    (vectors_dir / f"{model_id}.meta.json").write_text(json.dumps(meta), encoding="utf-8")


@pytest.fixture()
def semantic_client(client: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    vdir = tmp_path / "vectors"
    _write_fake_model(vdir, "word2vec", [1, 2, 3, 4])
    _write_fake_model(vdir, "glove", [1, 2, 3, 4])
    _write_fake_model(vdir, "fasttext", [1, 2, 3, 4], is_fasttext=True)

    monkeypatch.setattr(sem_reg_mod, "VECTORS_DIR", vdir)
    sem_reg_mod.semantic_registry.reload()
    yield client
    # Restore real default directory for safety
    monkeypatch.undo()
    sem_reg_mod.semantic_registry.reload()


def test_list_semantic_models(semantic_client: TestClient) -> None:
    res = semantic_client.get("/api/v1/search/models")
    assert res.status_code == 200
    models = res.json()["data"]
    ids = {m["id"] for m in models}
    assert ids == {"word2vec", "fasttext", "glove", "ensemble"}
    assert all(m["ready"] is True for m in models)


def test_semantic_search_single_and_ensemble(semantic_client: TestClient) -> None:
    for model_name in ("word2vec", "fasttext", "glove"):
        res = semantic_client.post(
            "/api/v1/search/semantic",
            json={"query": "sabar", "model": model_name, "threshold": 0.3},
        )
        assert res.status_code == 200, res.text
        data = res.json()["data"]
        assert data["total"] >= 1
        assert data["items"][0]["surah_number"] == 2
        assert data["items"][0]["verse_number"] == 153

    # Ensemble returns individual scores
    ens_res = semantic_client.post(
        "/api/v1/search/semantic",
        json={"query": "sabar", "model": "ensemble", "threshold": 0.3},
    )
    assert ens_res.status_code == 200
    ens_item = ens_res.json()["data"]["items"][0]
    assert ens_item["individual_scores"] is not None
    assert ens_item["individual_scores"]["word2vec"] > 0.5
    assert ens_item["model_count"] >= 2


def test_semantic_search_fasttext_handles_oov_morphological_variant(semantic_client: TestClient) -> None:
    # "kesabaran" is NOT in vocab list literally, but shares "sab" n-grams!
    res = semantic_client.post(
        "/api/v1/search/semantic",
        json={"query": "kesabaran", "model": "fasttext", "threshold": 0.3},
    )
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["total"] >= 1
    assert data["items"][0]["verse_number"] == 153


def test_semantic_search_surah_filter_adaptive_and_rejects_extra_fields(
    semantic_client: TestClient,
) -> None:
    # Surah filter
    res = semantic_client.post(
        "/api/v1/search/semantic",
        json={"query": "allah", "model": "word2vec", "threshold": 0.1, "surah_number": 1},
    )
    assert res.status_code == 200
    assert all(i["surah_number"] == 1 for i in res.json()["data"]["items"])

    # Adaptive threshold (threshold: null)
    adapt = semantic_client.post(
        "/api/v1/search/semantic",
        json={"query": "sabar", "model": "word2vec", "threshold": None},
    )
    assert adapt.status_code == 200
    assert adapt.json()["data"]["adaptive_threshold"] is True

    # Reject unknown client parameter `vector_file` (prevent legacy RCE vector!)
    evil = semantic_client.post(
        "/api/v1/search/semantic",
        json={"query": "sabar", "model": "fasttext", "vector_file": "/etc/passwd"},
    )
    assert evil.status_code == 422

    # Reject oversized page_size
    bad_size = semantic_client.post(
        "/api/v1/search/semantic",
        json={"query": "sabar", "model": "word2vec", "page_size": 99},
    )
    assert bad_size.status_code == 422


def test_combination_search_dual_and_ensemble3(semantic_client: TestClient) -> None:
    for combo in ("w2v_ft", "w2v_glove", "ft_glove", "ensemble3"):
        res = semantic_client.post(
            "/api/v1/search/combination",
            json={
                "query": "sabar",
                "combo": combo,
                "threshold": 0.3,
                "require_both": True,
                "use_voting_filter": True,
                "voting_bonus": 0.05,
            },
        )
        assert res.status_code == 200, res.text
        data = res.json()["data"]
        assert data["total"] >= 1
        assert data["overlap_count"] >= 1
        expected_summaries = 3 if combo == "ensemble3" else 2
        assert len(data["model_summaries"]) == expected_summaries
        assert data["items"][0]["individual_scores"] is not None
        assert data["items"][0]["surah_number"] == 2
        assert data["items"][0]["verse_number"] == 153


def test_admin_semantic_reload_rbac_and_csrf(semantic_client: TestClient) -> None:
    assert semantic_client.post("/api/v1/admin/semantic/reload").status_code == 401

    login_res = semantic_client.post(
        "/api/v1/auth/login",
        json={"username": "admin_test", "password": "StrongAdminPass123!"},
    )
    assert login_res.status_code == 200
    csrf = login_res.json()["data"]["csrf_token"]

    # Missing CSRF -> 403
    assert semantic_client.post("/api/v1/admin/semantic/reload").status_code == 403

    # Valid CSRF -> 200
    reload_res = semantic_client.post(
        "/api/v1/admin/semantic/reload",
        headers={"X-CSRF-Token": csrf},
    )
    assert reload_res.status_code == 200
    assert len(reload_res.json()["data"]) == 4

    # Dashboard includes semantic_models
    dash = semantic_client.get("/api/v1/admin/dashboard").json()["data"]
    assert len(dash["semantic_models"]) == 4
