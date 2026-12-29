"""Tests proving per-test LLM checkpoints save, resume without re-billing, and prune cleanly."""

from __future__ import annotations

import uuid

from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.database.base import Base
import app.database.models  # noqa: F401
from app.database.models.evaluation_engine import EvaluatorCheckpoint
from app.database.models.identity import User
from app.evaluation_engine.orchestrator import (
    _clear_checkpoints,
    _load_checkpoint,
    _save_checkpoint,
    _session_responses_hash,
)
from app.evaluation_engine.schemas import EvaluatorOutput, ResponseInput, TestTypeCode


def _make_sqlite_session():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    return Session()


def test_checkpoint_save_load_hash_and_prune():
    db = _make_sqlite_session()
    user = User(email="resume@example.com", hashed_password="x", is_active=True, consent_accepted=True)
    db.add(user)
    db.commit()
    db.refresh(user)

    sid = uuid.uuid4()
    r1 = ResponseInput(response_id=uuid.uuid4(), stimulus_id="w1", stimulus_text="LEAD", response_text="Lead clearly.")
    h1 = _session_responses_hash([r1])
    out = EvaluatorOutput(
        session_id=sid,
        test_type=TestTypeCode.WAT,
        evidence_items=[],
        summary="Saved WAT output",
        limitations="none",
        model_provider="openrouter",
        model_identifier="test-model",
        input_tokens=100,
        output_tokens=50,
    )

    _save_checkpoint(db, user.id, sid, "WAT", h1, True, out)
    loaded = _load_checkpoint(db, user.id, sid, h1, True)
    assert loaded is not None
    assert loaded.summary == "Saved WAT output"
    assert loaded.input_tokens == 100

    # Different response hash must miss (invalidates stale checkpoint cleanly).
    r1_edited = ResponseInput(response_id=r1.response_id, stimulus_id="w1", stimulus_text="LEAD", response_text="Lead boldly.")
    assert _load_checkpoint(db, user.id, sid, _session_responses_hash([r1_edited]), True) is None

    # Saving again with identical key updates in place instead of duplicating.
    _save_checkpoint(db, user.id, sid, "WAT", h1, True, out.model_copy(update={"summary": "Updated"}))
    rows = db.scalars(select(EvaluatorCheckpoint)).all()
    assert len(rows) == 1
    assert _load_checkpoint(db, user.id, sid, h1, True).summary == "Updated"

    # Pruning after report commit frees temporary checkpoint storage.
    _clear_checkpoints(db, user.id, [sid])
    assert db.scalars(select(EvaluatorCheckpoint)).all() == []
