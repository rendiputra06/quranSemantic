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
            json={"query": "sabar", "limit": 100},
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

