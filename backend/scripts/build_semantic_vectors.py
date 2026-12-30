#!/usr/bin/env python3
"""CLI wrapper to build zero-pickle semantic `.npz` models."""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.services.semantic_builder import VALID_SOURCES, VALID_TARGETS, build_models  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Build zero-pickle semantic .npz models.")
    parser.add_argument(
        "--target",
        choices=VALID_TARGETS,
        default="all",
        help="Model yang akan dibangun (default: all)",
    )
    parser.add_argument(
        "--source",
        choices=VALID_SOURCES,
        default="auto",
        help="Sumber model: auto (pakai pretrained jika ada), pretrained (wajib), atau corpus (default: auto)",
    )
    args = parser.parse_args()

    started = time.perf_counter()
    built = build_models(
        target=args.target,
        source=args.source,
        on_progress=lambda step, pct: print(f"[{pct:3d}%] {step}"),
    )
    elapsed = time.perf_counter() - started
    print(f"Selesai membangun model {', '.join(built)} (source={args.source}) dalam {elapsed:.2f}s.")


if __name__ == "__main__":
    main()
