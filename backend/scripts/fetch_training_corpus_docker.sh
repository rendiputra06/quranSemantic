#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

mkdir -p "$REPO_ROOT/data/training_corpus"

echo "Mengunduh & membersihkan korpus tambahan (Paket Penuh) di container Python 3.11..."
docker run --rm \
  -u "$(id -u):$(id -g)" \
  -e HOME=/tmp \
  -v "$REPO_ROOT/data:/app/data" \
  -v "$REPO_ROOT/backend/scripts:/app/scripts:ro" \
  python:3.11-slim \
  bash -c "pip install --no-cache-dir -q --target /tmp/pylib pyarrow==17.0.0 && PYTHONPATH=/tmp/pylib python /app/scripts/fetch_training_corpus.py $*"

