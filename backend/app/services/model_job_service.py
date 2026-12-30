"""Thread-safe background job runner for rebuilding semantic `.npz` models."""
from __future__ import annotations

import threading
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException, status

from app.core.database import SessionLocal
from app.repositories import audit_repo
from app.services import semantic_builder
from app.services.semantic_registry import semantic_registry


def _utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class ModelBuildManager:
    """Allows at most one active semantic model rebuild at a time."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._state: dict[str, Any] = {
            "status": "idle",
            "target": None,
            "step": "",
            "progress_percent": 0,
            "started_at": None,
            "finished_at": None,
            "built_models": [],
            "error": None,
            "requested_by": None,
        }

    def get_status(self) -> dict[str, Any]:
        with self._lock:
            return {**self._state, "built_models": list(self._state["built_models"])}

    def _update(self, **kwargs: Any) -> None:
        with self._lock:
            self._state.update(kwargs)

    def start_rebuild(
        self,
        target: str,
        *,
        actor_id: int,
        actor_username: str,
        client_ip: str,
    ) -> dict[str, Any]:
        with self._lock:
            if self._state["status"] == "running":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Proses rebuild model sedang berjalan. Tunggu hingga selesai.",
                )
            self._state = {
                "status": "running",
                "target": target,
                "step": "Menyiapkan proses rebuild...",
                "progress_percent": 5,
                "started_at": _utcnow_iso(),
                "finished_at": None,
                "built_models": [],
                "error": None,
                "requested_by": actor_username,
            }
            snapshot = {**self._state, "built_models": []}

        def _worker() -> None:
            try:
                built = semantic_builder.build_models(
                    target=target,
                    on_progress=lambda step, pct: self._update(
                        step=step, progress_percent=pct
                    ),
                )
                semantic_registry.reload()
                self._update(
                    status="succeeded",
                    step="Seluruh model berhasil dibangun & dimuat ulang.",
                    progress_percent=100,
                    finished_at=_utcnow_iso(),
                    built_models=built,
                )
                with SessionLocal() as db:
                    audit_repo.record_audit_log(
                        db,
                        action="semantic.rebuild.completed",
                        actor_id=actor_id,
                        actor_username=actor_username,
                        target_type="semantic_models",
                        target_id=",".join(built),
                        details={"target": target, "built_models": built},
                        ip_address=client_ip,
                    )
            except Exception as exc:
                self._update(
                    status="failed",
                    step="Proses rebuild gagal.",
                    finished_at=_utcnow_iso(),
                    error=str(exc)[:300],
                )
                with SessionLocal() as db:
                    audit_repo.record_audit_log(
                        db,
                        action="semantic.rebuild.failed",
                        actor_id=actor_id,
                        actor_username=actor_username,
                        target_type="semantic_models",
                        target_id=target,
                        details={"error": str(exc)[:300]},
                        ip_address=client_ip,
                    )

        thread = threading.Thread(target=_worker, name=f"rebuild-{target}", daemon=True)
        thread.start()
        return snapshot


model_build_manager = ModelBuildManager()

