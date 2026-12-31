#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

mkdir -p "$REPO_ROOT/data/controlled" "$REPO_ROOT/data/training_corpus"

if command -v gcc >/dev/null 2>&1 && [ -x "$REPO_ROOT/backend/.venv/bin/python" ]; then
  echo "Mode cepat terdeteksi: Word2Vec & FastText di Docker, GloVe C99 OpenMP di host..."
  docker run --rm \
    -u "$(id -u):$(id -g)" \
    -e HOME=/tmp \
    -v "$REPO_ROOT/data:/app/data" \
    -v "$REPO_ROOT/backend/scripts:/app/scripts:ro" \
    python:3.11-slim \
    bash -c "pip install --no-cache-dir -q --target /tmp/pylib gensim==4.3.3 numpy==1.26.4 scipy==1.13.1 && PYTHONPATH=/tmp/pylib python /app/scripts/train_controlled_models.py --only w2v_ft $*"
  "$REPO_ROOT/backend/.venv/bin/python" "$SCRIPT_DIR/train_controlled_models.py" --only glove "$@"
else
  echo "Menjalankan training Skenario B (Terkontrol Neural) penuh di container Python 3.11..."
  docker run --rm \
    -u "$(id -u):$(id -g)" \
    -e HOME=/tmp \
    -v "$REPO_ROOT/data:/app/data" \
    -v "$REPO_ROOT/backend/scripts:/app/scripts:ro" \
    python:3.11-slim \
    bash -c "pip install --no-cache-dir -q --target /tmp/pylib gensim==4.3.3 numpy==1.26.4 scipy==1.13.1 && PYTHONPATH=/tmp/pylib python /app/scripts/train_controlled_models.py --only all $*"
fi
