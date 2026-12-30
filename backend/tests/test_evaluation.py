"""Tests for Evaluation V1–V4 API (Semantic & Multi-View only), RBAC/CSRF, XLSX parsing, and baseline rules."""
from __future__ import annotations

import io
import zipfile

import numpy as np
import pytest

from app.services.semantic_registry import LoadedSemanticModel, semantic_registry


def _login(client, username: str, password: str) -> str:
    resp = client.post(
        "/api/v1/auth/login", json={"username": username, "password": password}
    )
    assert resp.status_code == 200, resp.text
    csrf = resp.cookies.get("csrf_token")
    assert csrf
    return csrf


def _make_sample_xlsx(cells: list[str]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(
            "[Content_Types].xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
            "</Types>",
        )
        zf.writestr(
            "_rels/.rels",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            "</Relationships>",
        )
        zf.writestr(
            "xl/workbook.xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            '<sheets><sheet name="EvaluasiSabar" sheetId="1" r:id="rId1"/></sheets>'
            "</workbook>",
        )
        zf.writestr(
            "xl/_rels/workbook.xml.rels",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
            "</Relationships>",
        )
        si_xml = "".join(f"<si><t>{c}</t></si>" for c in cells)
        zf.writestr(
            "xl/sharedStrings.xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            f'<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="{len(cells)}" uniqueCount="{len(cells)}">'
            f"{si_xml}</sst>",
        )
        rows_xml = "".join(
            f'<row r="{idx + 1}"><c r="A{idx + 1}" t="s"><v>{idx}</v></c></row>'
            for idx in range(len(cells))
        )
        zf.writestr(
            "xl/worksheets/sheet1.xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            f"<sheetData>{rows_xml}</sheetData></worksheet>",
        )
    return buf.getvalue()


@pytest.fixture()
def synthetic_semantic_models(monkeypatch: pytest.MonkeyPatch):
    verse_ids = np.array([1, 2, 3, 4], dtype=np.int32)
    verse_vecs = np.array(
        [
            [1.0, 0.0, 0.0, 0.0],
            [0.8, 0.2, 0.0, 0.0],
            [0.0, 1.0, 0.0, 0.0],
            [0.0, 0.7, 0.7, 0.0],
        ],
        dtype=np.float32,
    )
    verse_vecs = verse_vecs / np.linalg.norm(verse_vecs, axis=1, keepdims=True)
    word_vecs = np.array(
        [
            [0.0, 1.0, 0.0, 0.0],
            [0.0, 0.9, 0.3, 0.0],
            [0.0, 0.8, 0.6, 0.0],
            [1.0, 0.0, 0.0, 0.0],
        ],
        dtype=np.float32,
    )
    word_vecs = word_vecs / np.linalg.norm(word_vecs, axis=1, keepdims=True)
    vocab = ["sabar", "kesabaran", "tabah", "rahmat"]
    w2i = {w: i for i, w in enumerate(vocab)}

    models: dict[str, LoadedSemanticModel] = {}
    for mid in ("word2vec", "fasttext", "glove"):
        models[mid] = LoadedSemanticModel(
            model_id=mid,
            name=mid.upper(),
            description=f"Synthetic {mid}",
            source="corpus_svd",
            dimension=4,
            vocab=vocab,
            vocab_to_idx=w2i,
            ngram_min=0,
            ngram_max=0,
            verse_count=4,
            built_at="2026-12-30T00:00:00Z",
            feature_vectors=word_vecs,
            feature_weights=np.ones(len(vocab), dtype=np.float32),
            verse_ids=verse_ids,
            verse_vectors=verse_vecs,
            verse_id_to_row={int(vid): idx for idx, vid in enumerate(verse_ids.tolist())},
        )

    monkeypatch.setattr(semantic_registry, "_models", models)
    monkeypatch.setattr(semantic_registry, "_initialized", True)
    return models


def test_evaluation_rbac_and_csrf_enforced(client):
    r = client.get("/api/v1/evaluation/queries")
    assert r.status_code == 200
    assert r.json()["data"] == []

    assert client.post("/api/v1/evaluation/queries", json={"text": "sabar"}).status_code in (401, 403)
    assert client.delete("/api/v1/evaluation/queries/1").status_code in (401, 403)

    csrf = _login(client, "user_test", "StrongUserPass123!")
    assert (
        client.post(
            "/api/v1/evaluation/queries",
            json={"text": "sabar"},
            headers={"X-CSRF-Token": csrf},
        ).status_code
        == 403
    )

    _login(client, "admin_test", "StrongAdminPass123!")
    assert client.post("/api/v1/evaluation/queries", json={"text": "sabar"}).status_code == 403


def test_evaluation_admin_crud_and_xlsx_parser(client):
    csrf = _login(client, "admin_test", "StrongAdminPass123!")
    headers = {"X-CSRF-Token": csrf}

    c = client.post("/api/v1/evaluation/queries", json={"text": "sabar"}, headers=headers)
    assert c.status_code == 201
    qid = c.json()["data"]["id"]

    assert client.post("/api/v1/evaluation/queries", json={"text": "Sabar"}, headers=headers).status_code == 409

    u = client.patch(
        f"/api/v1/evaluation/queries/{qid}",
        json={"text": "sabar dan shalat"},
        headers=headers,
    )
    assert u.status_code == 200
    assert u.json()["data"]["text"] == "sabar dan shalat"

    assert (
        client.post(
            f"/api/v1/evaluation/queries/{qid}/relevant-verses",
            json={"verse_ref": "2:153"},
            headers=headers,
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/v1/evaluation/queries/{qid}/relevant-verses",
            json={"verse_ref": "999:999"},
            headers=headers,
        ).status_code
        == 400
    )

    imp = client.post(
        f"/api/v1/evaluation/queries/{qid}/relevant-verses/import",
        json={"refs": ["Qs.1:1", "2:153", "invalid_ref", "2:255"]},
        headers=headers,
    )
    assert imp.status_code == 200
    stats = imp.json()["data"]
    assert stats["inserted"] == 1
    assert stats["duplicates"] == 1
    assert stats["invalid_format"] == 1
    assert stats["not_found_in_quran"] == 1

    xlsx_bytes = _make_sample_xlsx(["Header", "Qs.2:153", "1:1", "Qs.2:153"])
    px = client.post(
        "/api/v1/evaluation/parse-xlsx",
        files={"file": ("ground_truth.xlsx", xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        headers=headers,
    )
    assert px.status_code == 200
    sheet = px.json()["data"]["sheets"][0]
    assert sheet["verses"] == ["1:1", "2:153"]
    assert sheet["duplicates"] == 1

    assert client.post(f"/api/v1/evaluation/queries/{qid}/relevant-verses/reset", headers=headers).status_code == 200
    assert client.delete(f"/api/v1/evaluation/queries/{qid}", headers=headers).status_code == 200


def test_evaluation_v1_run_public_vs_admin(client, synthetic_semantic_models):
    csrf = _login(client, "admin_test", "StrongAdminPass123!")
    headers = {"X-CSRF-Token": csrf}

    qid = client.post(
        "/api/v1/evaluation/queries", json={"text": "sabar"}, headers=headers
    ).json()["data"]["id"]
    client.post(
        f"/api/v1/evaluation/queries/{qid}/relevant-verses",
        json={"verse_ref": "2:153"},
        headers=headers,
    )

    # Admin run across all 4 semantic + multiview methods
    run_admin = client.post(
        f"/api/v1/evaluation/queries/{qid}/run",
        json={
            "selected_methods": ["word2vec", "fasttext", "glove", "multiview"],
            "result_limit": 0,
            "threshold_per_model": {"word2vec": 0.5, "fasttext": 0.5, "glove": 0.5, "multiview": 0.5},
            "save_results": True,
        },
        headers=headers,
    )
    assert run_admin.status_code == 200, run_admin.text
    adata = run_admin.json()["data"]
    assert adata["saved"] is True
    assert adata["summary"]["methods_succeeded"] == 4

    assert len(client.get(f"/api/v1/evaluation/queries/{qid}/results").json()["data"]) == 4
    assert len(client.get(f"/api/v1/evaluation/queries/{qid}/logs").json()["data"]) == 4

    # Logout -> public run succeeds in memory with saved=False
    client.post("/api/v1/auth/logout", headers=headers)
    run_pub = client.post(
        f"/api/v1/evaluation/queries/{qid}/run",
        json={"selected_methods": ["word2vec", "multiview"], "save_results": True},
    )
    assert run_pub.status_code == 200
    assert run_pub.json()["data"]["saved"] is False


def test_evaluation_v2_multiview_advanced_and_sweep(client, synthetic_semantic_models):
    csrf = _login(client, "admin_test", "StrongAdminPass123!")
    headers = {"X-CSRF-Token": csrf}

    qid = client.post(
        "/api/v1/evaluation/queries", json={"text": "sabar"}, headers=headers
    ).json()["data"]["id"]
    client.post(
        f"/api/v1/evaluation/queries/{qid}/relevant-verses",
        json={"verse_ref": "2:153"},
        headers=headers,
    )

    adv = client.post(
        f"/api/v1/evaluation/queries/{qid}/run-advanced",
        json={
            "selected_methods": ["word2vec", "fasttext", "glove", "multiview"],
            "result_limit": 0,
            "threshold_per_model": {"multiview": 0.4},
            "multiview_config": {
                "method": "all",
                "w2v_weight": 1.2,
                "ft_weight": 1.0,
                "glove_weight": 0.8,
                "w2v_threshold": 0.5,
                "ft_threshold": 0.5,
                "glove_threshold": 0.5,
                "voting_bonus": 0.05,
                "use_voting_filter": False,
            },
            "save_results": True,
            "apply_custom_override": False,
        },
        headers=headers,
    )
    assert adv.status_code == 200, adv.text
    data = adv.json()["data"]
    assert data["saved"] is True
    methods = {r["method"] for r in data["results"]}
    assert {"multiview_weighted", "multiview_voting", "multiview_meta"}.issubset(methods)
    assert data["multiview_analysis"] is not None
    assert data["multiview_analysis"]["best_f1_label"].startswith("Multi-View")

    sweep = client.post(
        f"/api/v1/evaluation/queries/{qid}/compare-thresholds",
        json={"model": "multiview", "thresholds": [0.7, 0.3, 0.5], "result_limit": 0},
    )
    assert sweep.status_code == 200
    assert [p["threshold"] for p in sweep.json()["data"]["points"]] == [0.3, 0.5, 0.7]


def test_evaluation_v3_custom_rules_and_override(client, synthetic_semantic_models):
    csrf = _login(client, "admin_test", "StrongAdminPass123!")
    headers = {"X-CSRF-Token": csrf}

    qid = client.post(
        "/api/v1/evaluation/queries", json={"text": "sabar"}, headers=headers
    ).json()["data"]["id"]
    client.post(
        f"/api/v1/evaluation/queries/{qid}/relevant-verses",
        json={"verse_ref": "2:153"},
        headers=headers,
    )

    cr = client.post(
        "/api/v1/evaluation/custom-rules",
        json={
            "topic": "sabar",
            "w2v_threshold": 0.4,
            "ft_threshold": 0.4,
            "glove_threshold": 0.4,
            "precision": 0.9,
            "recall": 0.8,
            "f1_score": 0.8471,
            "tp": 8,
            "fp": 1,
            "fn": 2,
        },
        headers=headers,
    )
    assert cr.status_code == 201
    rule_id = cr.json()["data"]["id"]

    v3_on = client.post(
        f"/api/v1/evaluation/queries/{qid}/run-advanced",
        json={
            "selected_methods": ["multiview"],
            "multiview_config": {
                "method": "weighted",
                "w2v_threshold": 0.4,
                "ft_threshold": 0.4,
                "glove_threshold": 0.4,
            },
            "save_results": False,
            "apply_custom_override": True,
        },
    )
    assert v3_on.status_code == 200
    assert v3_on.json()["data"]["is_overridden"] is True
    mv_row = v3_on.json()["data"]["results"][0]
    assert mv_row["is_custom_override"] is True
    assert mv_row["f1"] == 0.8471

    assert client.delete(f"/api/v1/evaluation/custom-rules/{rule_id}", headers=headers).status_code == 200
