"""Lexical search modes, filters, bounds, FTS5 safety, ReDoS guard, and verse detail tests."""
from __future__ import annotations

from fastapi.testclient import TestClient


def test_lexical_search_all_words(client: TestClient) -> None:
    res = client.post(
        "/api/v1/search/lexical",
        json={"query": "sabar salat", "mode": "all_words"},
    )
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["total"] == 1
    assert data["items"][0]["surah_number"] == 2
    assert data["items"][0]["verse_number"] == 153
    assert "sabar" in data["matched_terms"]


def test_lexical_search_any_word(client: TestClient) -> None:
    res = client.post(
        "/api/v1/search/lexical",
        json={"query": "pengasih sabar", "mode": "any_word"},
    )
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["total"] == 2


def test_lexical_search_exact_phrase(client: TestClient) -> None:
    res = client.post(
        "/api/v1/search/lexical",
        json={"query": "Maha Penyayang", "mode": "exact_phrase"},
    )
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["total"] == 1
    assert data["items"][0]["surah_number"] == 1
    assert data["items"][0]["verse_number"] == 1


def test_lexical_search_surah_filter(client: TestClient) -> None:
    res = client.post(
        "/api/v1/search/lexical",
        json={"query": "Allah", "mode": "all_words", "surah_number": 1},
    )
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["total"] == 2
    assert all(item["surah_number"] == 1 for item in data["items"])


def test_lexical_search_fts_special_chars_do_not_crash(client: TestClient) -> None:
    res = client.post(
        "/api/v1/search/lexical",
        json={"query": 'Allah "OR" * -- NEAR()', "mode": "all_words"},
    )
    assert res.status_code == 200
    assert res.json()["success"] is True


def test_lexical_search_regex_and_redos_guard(client: TestClient) -> None:
    ok_res = client.post(
        "/api/v1/search/lexical",
        json={"query": r"sabar\s+dan\s+salat", "mode": "regex"},
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["data"]["total"] == 1

    redos_res = client.post(
        "/api/v1/search/lexical",
        json={"query": r"(a+)+$", "mode": "regex"},
    )
    assert redos_res.status_code == 400
    assert "ReDoS" in redos_res.json()["error"]["message"]

    invalid_res = client.post(
        "/api/v1/search/lexical",
        json={"query": r"[unclosed", "mode": "regex"},
    )
    assert invalid_res.status_code == 400


def test_lexical_search_rejects_oversized_page_size(client: TestClient) -> None:
    res = client.post(
        "/api/v1/search/lexical",
        json={"query": "Allah", "page_size": 100},
    )
    assert res.status_code == 422


def test_quran_surahs_and_verse_detail(client: TestClient) -> None:
    surahs_res = client.get("/api/v1/quran/surahs")
    assert surahs_res.status_code == 200
    assert len(surahs_res.json()["data"]) == 2

    detail_res = client.get("/api/v1/quran/verses/2/153")
    assert detail_res.status_code == 200
    detail = detail_res.json()["data"]
    assert detail["tafsir_kemenag"] == "Tafsir sabar dan salat."
    assert detail["previous_verse"] is None
    assert detail["next_verse"]["verse_number"] == 154

