"""Tests for the Public Semantic Playground API (Simulator, Neighbors, Indexing Lab, Vector Explorer)."""
from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.services import semantic_registry as sem_reg_mod
from tests.test_semantic_and_combination_search import _write_fake_model


@pytest.fixture()
def pg_client(
    client: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> TestClient:
    vdir = tmp_path / "vectors"
    _write_fake_model(vdir, "word2vec", [1, 2, 3, 4])
    _write_fake_model(vdir, "glove", [1, 2, 3, 4])
    _write_fake_model(vdir, "fasttext", [1, 2, 3, 4], is_fasttext=True)

    monkeypatch.setattr(sem_reg_mod, "VECTORS_DIR", vdir)
    sem_reg_mod.semantic_registry.reload()
    yield client
    monkeypatch.undo()
    sem_reg_mod.semantic_registry.reload()


def test_playground_simulate_single_and_ensemble(pg_client: TestClient) -> None:
    # Single models with custom token weights
    for model_name in ("word2vec", "fasttext", "glove"):
        res = pg_client.post(
            "/api/v1/playground/simulate",
            json={
                "query": "sabar dan salat",
                "model": model_name,
                "token_weights": {"sabar": 2.0, "salat": 1.0},
                "limit": 10,
            },
        )
        assert res.status_code == 200, res.text
        data = res.json()["data"]
        assert "dan" in data["preprocessing"]["stopwords_removed"]
        assert data["query_vector"]["dimensions"] == 4
        assert len(data["pca_points"]) >= 3
        assert data["results"][0]["ref"] == "2:153"

    # Multi-View across all 3 aggregation methods
    for agg in ("score_fusion", "rank_fusion", "concatenation"):
        res = pg_client.post(
            "/api/v1/playground/simulate",
            json={
                "query": "sabar salat",
                "model": "multiview",
                "aggregation_method": agg,
                "model_weights": {"word2vec": 1.5, "fasttext": 1.0, "glove": 0.5},
                "limit": 10,
            },
        )
        assert res.status_code == 200, res.text
        data = res.json()["data"]
        assert data["aggregation_method"] == agg
        assert data["sub_vectors"] is not None
        assert data["results"][0]["individual_scores"] is not None

    # Reject unknown extra field and oversized limit
    assert (
        pg_client.post(
            "/api/v1/playground/simulate",
            json={"query": "sabar", "vector_file": "/etc/passwd"},
        ).status_code
        == 422
    )
    assert (
        pg_client.post(
            "/api/v1/playground/simulate",
            json={"query": "sabar", "limit": 250},
        ).status_code
        == 422
    )


def test_playground_neighbors(pg_client: TestClient) -> None:
    res = pg_client.get("/api/v1/playground/neighbors?word=sabar&model=word2vec")
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["word"] == "sabar"
    assert len(data["neighbors"]) >= 1
    assert all(n["word"] != "sabar" for n in data["neighbors"])

    mv = pg_client.get("/api/v1/playground/neighbors?word=sabar&model=multiview")
    assert mv.status_code == 200
    assert len(mv.json()["data"]["neighbors"]) >= 1


def test_playground_indexing_simulation_and_bounds(pg_client: TestClient) -> None:
    res = pg_client.post(
        "/api/v1/playground/indexing/simulate",
        json={"surah_number": 1, "model": "word2vec", "offset": 0, "limit": 10},
    )
    assert res.status_code == 200, res.text
    data = res.json()["data"]
    assert data["surah_number"] == 1
    assert len(data["items"]) == 2
    assert data["items"][0]["artifact"]["storage_format"].startswith("NumPy .npz")
    assert len(data["items"][0]["vector"]["values_preview"]) == 4

    # Reject limit > 30
    assert (
        pg_client.post(
            "/api/v1/playground/indexing/simulate",
            json={"surah_number": 1, "limit": 50},
        ).status_code
        == 422
    )


def test_playground_vector_explorer_and_dot_product_detail(
    pg_client: TestClient,
) -> None:
    res = pg_client.get(
        "/api/v1/playground/vectors?model=word2vec&page=1&page_size=10&match_word=sabar"
    )
    assert res.status_code == 200, res.text
    data = res.json()["data"]
    assert data["total_verses"] == 4
    assert data["word_vector"] is not None
    assert data["items"][0]["ref"] == "2:153"
    assert data["items"][0]["similarity"] is not None

    # Reject oversized page_size (anti-DoS)
    assert (
        pg_client.get("/api/v1/playground/vectors?page_size=100").status_code == 422
    )

    # Search filter
    filt = pg_client.get("/api/v1/playground/vectors?search=pengasih")
    assert filt.status_code == 200
    assert filt.json()["data"]["total_verses"] == 1

    # Detail dot-product breakdown
    det = pg_client.get(
        "/api/v1/playground/vectors/2/153?model=word2vec&match_word=sabar"
    )
    assert det.status_code == 200, det.text
    detail = det.json()["data"]
    assert detail["cosine_similarity"] is not None
    assert detail["cosine_similarity"] > 0.5
    assert len(detail["element_wise_product"]) == 4
    assert len(detail["top_contributions"]) == 4
    assert any(t["token"] == "sabar" and not t["is_oov"] for t in detail["token_details"])


def test_playground_model_inspector_comparison(pg_client: TestClient) -> None:
    # 1. Compare two base models on an in-vocab word
    res = pg_client.post(
        "/api/v1/playground/inspect",
        json={
            "word": "sabar",
            "model_left": "word2vec",
            "model_right": "fasttext",
            "top_k": 10,
            "top_verses": 5,
        },
    )
    assert res.status_code == 200, res.text
    data = res.json()["data"]
    assert data["word"] == "sabar"
    assert data["left"]["found"] is True
    assert data["right"]["found"] is True
    assert data["left"]["stats"]["dimension"] == 4
    assert abs(data["left"]["stats"]["l2_norm"] - 1.0) < 1e-3
    assert len(data["left"]["similar_words"]) >= 1
    assert len(data["left"]["top_verses"]) >= 1
    assert any(v["ref"] == "2:153" for v in data["left"]["top_verses"])
    assert 0.0 <= data["comparison"]["neighbor_jaccard"] <= 1.0
    assert 0.0 <= data["comparison"]["verse_jaccard"] <= 1.0
    assert data["comparison"]["same_dimension"] is True

    # 2. Compare base model vs Multi-View (concatenated 4+4+4=12 dims)
    mv = pg_client.post(
        "/api/v1/playground/inspect",
        json={
            "word": "sabar",
            "model_left": "word2vec",
            "model_right": "multiview",
            "top_k": 10,
            "top_verses": 5,
        },
    )
    assert mv.status_code == 200, mv.text
    mv_data = mv.json()["data"]
    assert mv_data["right"]["match_type"] == "multiview"
    assert len(mv_data["right"]["view_segments"]) == 3
    assert mv_data["right"]["stats"]["dimension"] == 12
    assert mv_data["comparison"]["same_dimension"] is False
    assert all(
        len(w["source_models"]) >= 1 for w in mv_data["right"]["similar_words"]
    )

    # 3. Graceful OOV handling (must return 200, not crash/404)
    oov = pg_client.post(
        "/api/v1/playground/inspect",
        json={
            "word": "xyzqwert",
            "model_left": "word2vec",
            "model_right": "glove",
        },
    )
    assert oov.status_code == 200, oov.text
    oov_data = oov.json()["data"]
    assert oov_data["left"]["found"] is False
    assert oov_data["left"]["match_type"] == "oov"
    assert oov_data["left"]["oov_reason"]
    assert oov_data["right"]["found"] is False
    assert oov_data["right"]["match_type"] == "oov"
    assert oov_data["right"]["oov_reason"]

    # 4. Strict validation (extra field, oversized top_k, blank word)
    assert (
        pg_client.post(
            "/api/v1/playground/inspect",
            json={"word": "sabar", "extra_field": "nope"},
        ).status_code
        == 422
    )
    assert (
        pg_client.post(
            "/api/v1/playground/inspect",
            json={"word": "sabar", "top_k": 100},
        ).status_code
        == 422
    )
    assert (
        pg_client.post(
            "/api/v1/playground/inspect",
            json={"word": "   "},
        ).status_code
        == 422
    )


def test_playground_multiview_concat_and_heterogeneous_svd(
    client: TestClient,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import json
    import numpy as np

    vdir = tmp_path / "het_vectors"
    vdir.mkdir(parents=True, exist_ok=True)
    verse_ids = np.array([1, 2, 3, 4], dtype=np.int32)

    def _save_het(mid: str, dim: int, vocab: list[str]) -> None:
        rng = np.random.default_rng(10 + dim)
        wvec = np.zeros((len(vocab), dim), dtype=np.float32)
        for i in range(len(vocab)):
            wvec[i, i % dim] = 1.0
        vvec = np.zeros((4, dim), dtype=np.float32)
        vvec[0, 0] = 1.0
        vvec[1, 1 % dim] = 1.0
        vvec[2, 0] = 0.8
        vvec[2, 1 % dim] = 0.6
        vvec[3] = rng.normal(0.0, 0.2, size=dim).astype(np.float32)
        vvec = vvec / np.linalg.norm(vvec, axis=1, keepdims=True)
        np.savez_compressed(
            vdir / f"{mid}.npz",
            feature_vectors=wvec,
            feature_weights=np.ones(len(vocab), dtype=np.float32),
            verse_ids=verse_ids,
            verse_vectors=vvec,
        )
        (vdir / f"{mid}.meta.json").write_text(
            json.dumps(
                {
                    "model_id": mid,
                    "name": mid,
                    "description": mid,
                    "source": "pretrained",
                    "dimension": dim,
                    "vocab": vocab,
                    "ngram_min": 0,
                    "ngram_max": 0,
                    "verse_count": 4,
                }
            ),
            encoding="utf-8",
        )

    # Heterogeneous dims: 8D + 4D + 4D (glove missing "sabar" -> OOV for glove!)
    _save_het("word2vec", 8, ["sabar", "salat"])
    _save_het("fasttext", 4, ["sabar", "salat"])
    _save_het("glove", 4, ["zakat"])

    monkeypatch.setattr(sem_reg_mod, "VECTORS_DIR", vdir)
    sem_reg_mod.semantic_registry.reload()

    # Concatenation with 2 active models (8D + 4D = 12D) and extended limit=100
    res = client.post(
        "/api/v1/playground/simulate",
        json={
            "query": "sabar",
            "model": "multiview",
            "aggregation_method": "concatenation",
            "model_weights": {"word2vec": 1.0, "fasttext": 1.0, "glove": 1.0},
            "limit": 100,
        },
    )
    assert res.status_code == 200, res.text
    data = res.json()["data"]
    assert data["query_vector"]["dimensions"] == 12
    assert len(data["pca_points"]) >= 3
    assert data["sub_vectors"]["word2vec"]["dimensions"] == 8
    assert data["sub_vectors"]["fasttext"]["dimensions"] == 4
    assert data["sub_vectors"]["glove"] is None
    # Active-model normalization: perfect match on both W2V & FT should reach ~1.0
    assert data["results"][0]["similarity"] >= 0.99

    monkeypatch.undo()
    sem_reg_mod.semantic_registry.reload()


def test_playground_worked_example(pg_client: TestClient) -> None:
    for agg in ("score_fusion", "rank_fusion", "concatenation"):
        res = pg_client.post(
            "/api/v1/playground/worked-example",
            json={
                "query": "sabar dan salat",
                "surah_number": 2,
                "verse_number": 153,
                "aggregation_method": agg,
                "model_weights": {"word2vec": 1.0, "fasttext": 1.0, "glove": 1.0},
                "voting_bonus": 0.05,
                "threshold": 0.35,
            },
        )
        assert res.status_code == 200, res.text
        data = res.json()["data"]
        assert data["ref"] == "2:153"
        assert len(data["models"]) == 3
        for m in data["models"]:
            assert m["ready"] is True
            assert m["cosine_similarity"] is not None
            assert m["dot_product"] is not None
            assert len(m["sample_dims"]) >= 1
        assert data["aggregation"]["method"] == agg
        assert data["aggregation"]["formula_substituted"]
        assert isinstance(data["aggregation"]["is_relevant"], bool)

    # Nonexistent verse returns 404
    res_404 = pg_client.post(
        "/api/v1/playground/worked-example",
        json={"query": "sabar", "surah_number": 1, "verse_number": 99},
    )
    assert res_404.status_code == 404

    # Unknown extra field returns 422 (extra="forbid")
    res_422 = pg_client.post(
        "/api/v1/playground/worked-example",
        json={"query": "sabar", "unexpected": True},
    )
    assert res_422.status_code == 422

