#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

echo "Menjalankan konverter Gensim .model -> .vec di container Python 3.11..."
docker run --rm \
  -v "$REPO_ROOT/data:/app/data" \
  -v "$REPO_ROOT/backend/scripts:/app/scripts:ro" \
  python:3.11-slim \
  bash -c "pip install --no-cache-dir -q gensim==4.3.3 numpy==1.26.4 scipy==1.13.1 && python /app/scripts/convert_legacy_gensim.py"

