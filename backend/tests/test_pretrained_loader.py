"""Unit tests for safe pretrained `.txt`/`.vec` ingestion and registry metadata."""
from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from app.services import semantic_builder as builder_mod
from app.services import semantic_registry as sem_reg_mod


def test_load_text_vectors_glove_and_word2vec_formats(tmp_path: Path) -> None:
    # GloVe style (no header), with one malformed line & duplicate token
    glove_file = tmp_path / "alquran_vectors.txt"
    glove_file.write_text(
        "sabar 1.0 0.0 0.0\n"
        "salat 0.0 3.0 4.0\n"
        "bad_dim 1.0 2.0\n"
        "sabar 9.0 9.0 9.0\n"
        "bad_num 1.0 abc 0.0\n",
        encoding="utf-8",
    )
    vocab, mat = builder_mod._load_text_vectors(glove_file)
    assert vocab == ["sabar", "salat"]
    assert mat.shape == (2, 3)
    assert np.allclose(np.linalg.norm(mat, axis=1), 1.0, atol=1e-5)

    # Word2Vec `.vec` style (with "<vocab> <dim>" header)
    w2v_file = tmp_path / "idwiki_word2vec_200_new_lower.vec"
    w2v_file.write_text(
        "2 4\n"
        "allah 1 0 0 0\n"
        "rahmat 0 1 0 0\n",
        encoding="utf-8",
    )
    vocab2, mat2 = builder_mod._load_text_vectors(w2v_file)
    assert vocab2 == ["allah", "rahmat"]
    assert mat2.shape == (2, 4)


def test_build_models_from_pretrained_glove_and_load_in_registry(
    test_db_session_factory,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    pre_dir = tmp_path / "pretrained"
    glove_dir = pre_dir / "glove"
    glove_dir.mkdir(parents=True)
    (glove_dir / "alquran_vectors.txt").write_text(
        "sabar 0.9 0.1 0.0\n"
        "salat 0.8 0.2 0.0\n"
        "allah 0.2 0.9 0.1\n"
        "pengasih 0.1 0.1 0.9\n",
        encoding="utf-8",
    )
    vec_dir = tmp_path / "vectors"

    monkeypatch.setattr(builder_mod, "PRETRAINED_DIR", pre_dir)
    monkeypatch.setattr(builder_mod, "SessionLocal", test_db_session_factory)
    monkeypatch.setattr(sem_reg_mod, "VECTORS_DIR", vec_dir)

    built = builder_mod.build_models(target="glove", source="pretrained")
    assert built == ["glove"]
    assert (vec_dir / "glove.npz").is_file()

    # Load safely with allow_pickle=False via registry
    statuses = sem_reg_mod.semantic_registry.reload()
    glove_status = next(s for s in statuses if s["id"] == "glove")
    assert glove_status["ready"] is True
    assert glove_status["source"] == "pretrained"
    assert glove_status["dimension"] == 3
    assert glove_status["verse_count"] == 4

    vids, scores, matched, oov = sem_reg_mod.semantic_registry.score_query("glove", "sabar")
    assert "sabar" in matched
    assert oov == []
    assert float(scores.max()) > 0.8


def test_build_models_pretrained_raises_clear_error_for_unconverted_model(
    test_db_session_factory,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    pre_dir = tmp_path / "pretrained"
    w2v_dir = pre_dir / "idwiki_word2vec"
    w2v_dir.mkdir(parents=True)
    (w2v_dir / "idwiki_word2vec_200_new_lower.model").write_bytes(b"placeholder")

    monkeypatch.setattr(builder_mod, "PRETRAINED_DIR", pre_dir)
    monkeypatch.setattr(builder_mod, "SessionLocal", test_db_session_factory)

    with pytest.raises(FileNotFoundError, match="convert_legacy_models_docker.sh"):
        builder_mod.build_models(target="word2vec", source="pretrained")
