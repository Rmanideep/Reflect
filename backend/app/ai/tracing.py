"""Persist compact AI call traces without storing candidate answer text."""

from __future__ import annotations

import logging
from typing import Any
import uuid

from sqlalchemy.orm import Session

from app.database.models.evaluation_engine import AiTraceEvent

logger = logging.getLogger(__name__)


def record_ai_trace(
    db: Session | None,
    *,
    stage: str,
    status: str,
    user_id: uuid.UUID | None = None,
    request_id: uuid.UUID | None = None,
    provider: str | None = None,
    model: str | None = None,
    prompt_version: str | None = None,
    input_tokens: int | None = None,
    output_tokens: int | None = None,
    latency_ms: int | None = None,
    retry_count: int = 0,
    detail: dict[str, Any] | None = None,
) -> None:
    """Write one trace row. Failures are logged and never break evaluation."""
    if db is None:
        return
    try:
        # Nested transaction so a trace write failure cannot poison the evaluation session.
        with db.begin_nested():
            db.add(
                AiTraceEvent(
                    user_id=user_id,
                    request_id=request_id,
                    stage=stage[:64],
                    status=status[:32],
                    provider=(provider or "")[:64] or None,
                    model=(model or "")[:128] or None,
                    prompt_version=(prompt_version or "")[:64] or None,
                    input_tokens=input_tokens,
                    output_tokens=output_tokens,
                    latency_ms=latency_ms,
                    retry_count=retry_count,
                    detail=detail or {},
                )
            )
            db.flush()
    except Exception:
        logger.exception("Could not persist AI trace for stage %s", stage)
