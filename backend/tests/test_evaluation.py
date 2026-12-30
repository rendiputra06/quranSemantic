"""Tests for Evaluation V1 API, RBAC/CSRF protection, safe XLSX parsing, and ontology expansion."""
from __future__ import annotations

import io
import zipfile
from pathlib import Path

import numpy as np
import pytest

from app.services.ontology_service import ontology_service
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
    """Build a minimal valid .xlsx OOXML archive in memory using stdlib zipfile."""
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
def synthetic_semantic_models(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    """Inject lightweight deterministic 4-d embedding models + temp ontology for evaluation tests."""
    verse_ids = np.array([1, 2, 3, 4], dtype=np.int32)
    # 1 -> 1:1, 2 -> 1:2, 3 -> 2:153 (sabar), 4 -> 2:154
    verse_vecs = np.array(
        [
            [1.0, 0.0, 0.0, 0.0],
            [0.8, 0.2, 0.0, 0.0],
            [0.0, 1.0, 0.0, 0.0],
            [0.0, 0.7, 0.7, 0.0],
        ],
        dtype=np.float32,
    )
    # Normalize
    verse_vecs = verse_vecs / np.linalg.norm(verse_vecs, axis=1, keepdims=True)
    word_vecs = np.array(
        [
            [0.0, 1.0, 0.0, 0.0],  # sabar
            [0.0, 0.9, 0.3, 0.0],  # kesabaran
            [0.0, 0.8, 0.6, 0.0],  # tabah
            [1.0, 0.0, 0.0, 0.0],  # rahmat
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

    ont_file = tmp_path / "ontology.json"
    ont_file.write_text(
        '{"concepts":[{"id":"sabar","label":"Sabar","synonyms":["kesabaran"],"related":["tabah"],"verses":["2:153"]}]}',
        encoding="utf-8",
    )
    monkeypatch.setattr(ontology_service, "_path", ont_file)
    monkeypatch.setattr(ontology_service, "_loaded", False)
    ontology_service.reload()
    return models


def test_evaluation_rbac_and_csrf_enforced(client):
    # Public read works
    r = client.get("/api/v1/evaluation/queries")
    assert r.status_code == 200
    assert r.json()["data"] == []

    # Anonymous mutations blocked (401 or 403 CSRF)
    assert client.post("/api/v1/evaluation/queries", json={"text": "sabar"}).status_code in (401, 403)
    assert client.delete("/api/v1/evaluation/queries/1").status_code in (401, 403)

    # Regular user blocked (403)
    csrf = _login(client, "user_test", "StrongUserPass123!")
    resp = client.post(
        "/api/v1/evaluation/queries",
        json={"text": "sabar"},
        headers={"X-CSRF-Token": csrf},
    )
    assert resp.status_code == 403

    # Admin without CSRF blocked (403)
    admin_csrf = _login(client, "admin_test", "StrongAdminPass123!")
    no_csrf = client.post("/api/v1/evaluation/queries", json={"text": "sabar"})
    assert no_csrf.status_code == 403
    assert admin_csrf


def test_evaluation_admin_crud_and_xlsx_parser(client):
    csrf = _login(client, "admin_test", "StrongAdminPass123!")
    headers = {"X-CSRF-Token": csrf}

    # Create query
    c = client.post("/api/v1/evaluation/queries", json={"text": "sabar"}, headers=headers)
    assert c.status_code == 201, c.text
    qid = c.json()["data"]["id"]

    # Duplicate rejected (409)
    dup = client.post("/api/v1/evaluation/queries", json={"text": "Sabar"}, headers=headers)
    assert dup.status_code == 409

    # Update query
    u = client.patch(
        f"/api/v1/evaluation/queries/{qid}",
        json={"text": "sabar dan shalat"},
        headers=headers,
    )
    assert u.status_code == 200
    assert u.json()["data"]["text"] == "sabar dan shalat"

    # Add valid verse
    av = client.post(
        f"/api/v1/evaluation/queries/{qid}/relevant-verses",
        json={"verse_ref": "2:153"},
        headers=headers,
    )
    assert av.status_code == 201, av.text

    # Invalid verse rejected (400)
    bad = client.post(
        f"/api/v1/evaluation/queries/{qid}/relevant-verses",
        json={"verse_ref": "999:999"},
        headers=headers,
    )
    assert bad.status_code == 400

    # Batch import with duplicate + invalid + missing-in-db
    imp = client.post(
        f"/api/v1/evaluation/queries/{qid}/relevant-verses/import",
        json={"refs": ["Qs.1:1", "2:153", "invalid_ref", "2:255"]},
        headers=headers,
    )
    assert imp.status_code == 200, imp.text
    stats = imp.json()["data"]
    assert stats["inserted"] == 1  # 1:1
    assert stats["duplicates"] == 1  # 2:153
    assert stats["invalid_format"] == 1  # invalid_ref
    assert stats["not_found_in_quran"] == 1  # 2:255 (not in minimal fixture DB)
    assert stats["total_after"] == 2

    # Batch fetch verse details
    batch = client.post("/api/v1/evaluation/verses/batch", json={"refs": ["1:1", "2:153"]})
    assert batch.status_code == 200
    assert len(batch.json()["data"]) == 2

    # Safe XLSX parser: valid archive
    xlsx_bytes = _make_sample_xlsx(["Header", "Qs.2:153", "1:1", "Qs.2:153"])
    px = client.post(
        "/api/v1/evaluation/parse-xlsx",
        files={"file": ("ground_truth.xlsx", xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        headers=headers,
    )
    assert px.status_code == 200, px.text
    sheet = px.json()["data"]["sheets"][0]
    assert sheet["name"] == "EvaluasiSabar"
    assert sheet["verses"] == ["1:1", "2:153"]
    assert sheet["duplicates"] == 1

    # Corrupt zip rejected (400)
    bad_xlsx = client.post(
        "/api/v1/evaluation/parse-xlsx",
        files={"file": ("bad.xlsx", b"not-a-zip-file", "application/octet-stream")},
        headers=headers,
    )
    assert bad_xlsx.status_code == 400

    # Reset relevant verses
    rst = client.post(f"/api/v1/evaluation/queries/{qid}/relevant-verses/reset", headers=headers)
    assert rst.status_code == 200
    assert rst.json()["data"]["deleted_count"] == 2

    # Delete query
    d = client.delete(f"/api/v1/evaluation/queries/{qid}", headers=headers)
    assert d.status_code == 200


def test_evaluation_run_public_vs_admin_persistence(client, synthetic_semantic_models):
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

    # Admin run persists results & writes logs
    run_admin = client.post(
        f"/api/v1/evaluation/queries/{qid}/run",
        json={
            "selected_methods": [
                "lexical",
                "word2vec",
                "fasttext",
                "glove",
                "ensemble",
                "ontology_word2vec",
                "ontology_fasttext",
                "ontology_glove",
                "ontology_ensemble",
            ],
            "result_limit": 0,
            "threshold_per_model": {"word2vec": 0.5, "fasttext": 0.5, "glove": 0.5, "ensemble": 0.5},
            "save_results": True,
        },
        headers=headers,
    )
    assert run_admin.status_code == 200, run_admin.text
    adata = run_admin.json()["data"]
    assert adata["saved"] is True
    assert adata["summary"]["methods_succeeded"] == 9
    ont_row = next(r for r in adata["results"] if r["method"] == "ontology_word2vec")
    assert "kesabaran" in (ont_row["expanded_queries"] or [])

    saved = client.get(f"/api/v1/evaluation/queries/{qid}/results")
    assert saved.status_code == 200
    assert len(saved.json()["data"]) == 9

    logs = client.get(f"/api/v1/evaluation/queries/{qid}/logs")
    assert logs.status_code == 200
    assert len(logs.json()["data"]) == 9

    # Logout -> public run succeeds in-memory with saved=False
    client.post("/api/v1/auth/logout", headers=headers)
    run_pub = client.post(
        f"/api/v1/evaluation/queries/{qid}/run",
        json={"selected_methods": ["lexical", "word2vec"], "save_results": True},
    )
    assert run_pub.status_code == 200, run_pub.text
    assert run_pub.json()["data"]["saved"] is False


def test_evaluation_v3_advanced_and_threshold_sweep(client, synthetic_semantic_models):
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
            "selected_methods": ["lexical", "word2vec", "fasttext", "glove", "ensemble"],
            "result_limit": 0,
            "threshold_per_model": {"ensemble": 0.4},
            "ensemble_config": {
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
    assert data["is_overridden"] is False
    methods = {r["method"] for r in data["results"]}
    assert {"ensemble_weighted", "ensemble_voting", "ensemble_meta"}.issubset(methods)
    assert data["ensemble_analysis"] is not None
    assert data["ensemble_analysis"]["best_f1_label"].startswith("Ensemble")

    # Threshold sweep
    sweep = client.post(
        f"/api/v1/evaluation/queries/{qid}/compare-thresholds",
        json={
            "model": "ensemble",
            "thresholds": [0.7, 0.3, 0.5],
            "result_limit": 0,
        },
    )
    assert sweep.status_code == 200, sweep.text
    sdata = sweep.json()["data"]
    assert [p["threshold"] for p in sdata["points"]] == [0.3, 0.5, 0.7]
    assert sdata["error"] is None


def test_evaluation_v4_custom_rules_rbac_and_override(client, synthetic_semantic_models):
    # Anonymous blocked on mutations
    assert client.post(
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
    ).status_code in (401, 403)

    # Regular user blocked
    u_csrf = _login(client, "user_test", "StrongUserPass123!")
    assert client.post(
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
        headers={"X-CSRF-Token": u_csrf},
    ).status_code == 403

    # Admin login + CRUD + bulk import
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
            "notes": "Baseline terverifikasi",
        },
        headers=headers,
    )
    assert cr.status_code == 201, cr.text
    rule_id = cr.json()["data"]["id"]

    # Bulk upsert updates existing and inserts new
    bi = client.post(
        "/api/v1/evaluation/custom-rules/bulk-import",
        json={
            "rules": [
                {
                    "topic": "sabar",
                    "w2v_threshold": 0.4,
                    "ft_threshold": 0.4,
                    "glove_threshold": 0.4,
                    "precision": 0.92,
                    "recall": 0.85,
                    "f1_score": 0.8836,
                    "tp": 9,
                    "fp": 1,
                    "fn": 1,
                },
                {
                    "topic": "shalat",
                    "w2v_threshold": 0.5,
                    "ft_threshold": 0.5,
                    "glove_threshold": 0.5,
                    "precision": 0.75,
                    "recall": 0.75,
                    "f1_score": 0.75,
                    "tp": 3,
                    "fp": 1,
                    "fn": 1,
                },
            ]
        },
        headers=headers,
    )
    assert bi.status_code == 200, bi.text
    assert bi.json()["data"] == {"inserted": 1, "updated": 1, "total": 2}

    # Run V4 with override ON
    v4_on = client.post(
        f"/api/v1/evaluation/queries/{qid}/run-advanced",
        json={
            "selected_methods": ["lexical", "ensemble"],
            "ensemble_config": {
                "method": "weighted",
                "w2v_threshold": 0.4,
                "ft_threshold": 0.4,
                "glove_threshold": 0.4,
            },
            "save_results": False,
            "apply_custom_override": True,
        },
    )
    assert v4_on.status_code == 200, v4_on.text
    v4_data = v4_on.json()["data"]
    assert v4_data["is_overridden"] is True
    ens_row = next(r for r in v4_data["results"] if r["method"] == "ensemble_weighted")
    assert ens_row["is_custom_override"] is True
    assert ens_row["f1"] == 0.8836
    assert ens_row["tp_verses"] == []

    # Run with override OFF
    v4_off = client.post(
        f"/api/v1/evaluation/queries/{qid}/run-advanced",
        json={
            "selected_methods": ["ensemble"],
            "ensemble_config": {
                "method": "weighted",
                "w2v_threshold": 0.4,
                "ft_threshold": 0.4,
                "glove_threshold": 0.4,
            },
            "save_results": False,
            "apply_custom_override": False,
        },
    )
    assert v4_off.status_code == 200
    assert v4_off.json()["data"]["is_overridden"] is False

    # Update & delete rule
    upd = client.patch(
        f"/api/v1/evaluation/custom-rules/{rule_id}",
        json={"notes": "Updated"},
        headers=headers,
    )
    assert upd.status_code == 200
    assert upd.json()["data"]["notes"] == "Updated"
    assert client.delete(f"/api/v1/evaluation/custom-rules/{rule_id}", headers=headers).status_code == 200
