from datetime import datetime, timezone
import gc
import json
import logging
import threading
import urllib.request
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.providers.base import LLMProviderError
from app.ai.providers.registry import get_llm_provider
from app.api.routes.billing import (
    compute_entitlement,
    release_in_flight_credit,
    reserve_in_flight_credit,
)
from app.core.config import get_settings
from app.core.security import get_current_user
from app.database.connection import SessionLocal, get_db
from app.database.models.identity import PIQProfile, User
from app.database.models.test_engine import CandidateResponse, TestContent, TestSession
from app.evaluation_engine.orchestrator import EvaluationOrchestrator
from app.evaluation_engine.reports import CandidateReport
from app.notifications.email import send_report_ready_email
from app.evaluation_engine.schemas import (
    MultiAgentEvaluationRequest,
    PIQContextInput,
    ResponseInput,
    TestSessionSubmission,
    TestTypeCode,
)
from app.test_engine import service as test_engine_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/evaluations", tags=["Evaluation Engine"])

# Cap concurrent background AI evaluations to protect memory and Gemini rate limits under bursts
_EVAL_SEMAPHORE = threading.Semaphore(2)


class BatteryEvaluationRequest(BaseModel):
    """Evaluate one or more completed sessions together as a unified cross-test battery."""

    session_ids: list[uuid.UUID] = Field(..., min_length=1)
    ocr_supplements: dict[str, str] = Field(default_factory=dict)
    booklet_responses: dict[str, dict[int, str]] = Field(default_factory=dict)
    use_ai: bool = True
    fallback_to_deterministic: bool = True
    async_mode: bool = False


def _load_piq_context(db: Session, user_id: uuid.UUID) -> PIQContextInput | None:
    piq = db.scalar(select(PIQProfile).where(PIQProfile.user_id == user_id))
    if piq is None:
        return None
    return PIQContextInput(
        education_summary=piq.education_summary,
        activities_and_sports=piq.activities_and_sports,
        responsibilities_held=piq.responsibilities_held,
        achievements=piq.achievements,
    )


def _clear_ollama_model_context() -> None:
    """Unload the active Ollama model after evaluation so no test context remains in model memory."""
    try:
        settings = get_settings()
        if (settings.ai_provider or "").lower() != "ollama":
            return
        base_url = settings.ollama_base_url.rstrip("/")
        payload = json.dumps({
            "model": settings.ollama_model,
            "prompt": "",
            "keep_alive": 0,
        }).encode("utf-8")
        req = urllib.request.Request(
            f"{base_url}/api/generate",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=5.0):
            pass
    except Exception:
        pass


def _run_with_optional_fallback(
    request: MultiAgentEvaluationRequest,
    db: Session,
    fallback_to_deterministic: bool,
) -> CandidateReport:
    try:
        report = EvaluationOrchestrator().run(request, db=db)
        return report
    except LLMProviderError as exc:
        if request.use_ai and fallback_to_deterministic:
            logger.warning("AI evaluation failed (%s); falling back to deterministic baseline.", exc)
            fallback_req = request.model_copy(update={"use_ai": False})
            return EvaluationOrchestrator().run(fallback_req, db=db)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.get("/status")
def evaluation_engine_status() -> dict[str, object]:
    """Return active AI provider configuration for the evaluation engine."""
    settings = get_settings()
    if settings.ai_provider == "gemini":
        ai_configured = bool(settings.gemini_api_key)
        model = settings.gemini_model if ai_configured else "rule_v1"
    else:
        ai_configured = settings.ai_provider == "ollama" and bool(settings.ollama_model)
        model = settings.ollama_model if ai_configured else "rule_v1"
    return {
        "ai_provider": settings.ai_provider,
        "model": model,
        "ai_configured": ai_configured,
    }


@router.post("/run", response_model=CandidateReport)
def run_evaluation(request: MultiAgentEvaluationRequest) -> CandidateReport:
    """Run the Multi-Agent Evaluation Engine on a direct structured payload."""
    if get_settings().environment == "production":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Direct evaluation endpoint is disabled in production.",
        )
    try:
        orchestrator = EvaluationOrchestrator()
        return orchestrator.run(request)
    except LLMProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


def _lookup_tat_media_url(db: Session, stimulus_id: str | None) -> str | None:
    if not stimulus_id:
        return None
    try:
        sid_uuid = uuid.UUID(str(stimulus_id))
    except ValueError:
        return None
    return db.scalar(select(TestContent.media_url).where(TestContent.id == sid_uuid))


def _require_evaluation_credit(db: Session, user_id: uuid.UUID) -> None:
    ent = compute_entitlement(db, user_id)
    reserve_in_flight_credit(db, user_id, ent.price_inr)


@router.post("/sessions/{session_id}/evaluate", response_model=CandidateReport)
def evaluate_saved_session(
    session_id: uuid.UUID,
    use_ai: bool = Query(default=True),
    fallback_to_deterministic: bool = Query(default=True),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CandidateReport:
    """Load a completed test session + candidate PIQ from DB, evaluate, and persist report."""
    _require_evaluation_credit(db, current_user.id)
    try:
        session = db.get(TestSession, session_id)
        if session is None or session.user_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Test session not found.",
            )

        exported = test_engine_service.export_session_for_evaluation(db, session_id)
        if not exported.responses:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot evaluate a session with no submitted responses.",
            )

        request = MultiAgentEvaluationRequest(
            user_id=current_user.id,
            sessions=[
                TestSessionSubmission(
                    session_id=exported.session_id,
                    test_type=TestTypeCode(exported.test_type),
                    responses=[
                        ResponseInput(
                            response_id=r.response_id,
                            stimulus_id=r.stimulus_id,
                            stimulus_text=r.stimulus_text,
                            media_url=(
                                _lookup_tat_media_url(db, r.stimulus_id)
                                if exported.test_type == "TAT"
                                else None
                            ),
                            response_text=r.response_text,
                            response_duration_seconds=r.response_duration_seconds,
                        )
                        for r in exported.responses
                    ],
                )
            ],
            piq_context=_load_piq_context(db, current_user.id),
            use_ai=use_ai,
        )
        return _run_with_optional_fallback(request, db, fallback_to_deterministic)
    finally:
        release_in_flight_credit(current_user.id)


def _run_battery_background(
    request: MultiAgentEvaluationRequest,
    recipient_email: str,
    fallback_to_deterministic: bool,
) -> None:
    with _EVAL_SEMAPHORE:
        with SessionLocal() as bg_db:
            try:
                report = _run_with_optional_fallback(request, bg_db, fallback_to_deterministic)
                send_report_ready_email(recipient_email, str(report.report_id))
            except Exception as exc:  # pragma: no cover - background safety net
                logger.exception("Background battery evaluation failed: %s", exc)
            finally:
                release_in_flight_credit(request.user_id)
                gc.collect()


@router.post("/battery")
def evaluate_test_battery(
    payload: BatteryEvaluationRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CandidateReport | dict[str, str]:
    """Evaluate multiple completed test sessions (e.g. TAT+WAT+SRT+SDT) together with cross-test analysis."""
    _require_evaluation_credit(db, current_user.id)
    try:
        submissions: list[TestSessionSubmission] = []
        seen_ids: set[uuid.UUID] = set()
        for sid in payload.session_ids:
            if sid in seen_ids:
                continue
            seen_ids.add(sid)
            session = db.get(TestSession, sid)
            if session is None or session.user_id != current_user.id:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Test session {sid} not found.",
                )
            exported = test_engine_service.export_session_for_evaluation(db, sid)
            response_inputs = [
                ResponseInput(
                    response_id=r.response_id,
                    stimulus_id=r.stimulus_id,
                    stimulus_text=r.stimulus_text,
                    media_url=(
                        _lookup_tat_media_url(db, r.stimulus_id)
                        if exported.test_type == "TAT"
                        else None
                    ),
                    response_text=r.response_text,
                    response_duration_seconds=r.response_duration_seconds,
                )
                for r in exported.responses
            ]
            booklet_map = payload.booklet_responses.get(exported.test_type) or {}
            if booklet_map:
                session_detail = test_engine_service.get_test_session(db, sid)
                already_seq = set()
                for item in session_detail.items:
                    if item.has_response:
                        already_seq.add(item.sequence_order)
                        continue
                    content = db.get(TestContent, item.stimulus_id)
                    cat = (
                        str((content.annotation_tags or {}).get("category", "")).strip().lower()
                        if content and isinstance(content.annotation_tags, dict)
                        else None
                    ) or None
                    notes = content.notes.strip() if content and content.notes else ""
                    base_label = item.prompt_text or f"{exported.test_type} Item {item.sequence_order}"
                    if exported.test_type == "TAT" and item.media_url:
                        base_label = f"TAT Slide {item.sequence_order} ({item.media_url.rsplit('/', 1)[-1]})"
                    if cat:
                        base_label = f"{base_label} [category: {cat}]"
                    if notes:
                        if exported.test_type == "TAT":
                            base_label = f"{base_label} | PICTURE CONTEXT: {notes}"
                        else:
                            base_label = f"{base_label} — {notes}"

                    ocr_item_text = (booklet_map.get(item.sequence_order) or "").strip()
                    saved_resp = db.scalar(
                        select(CandidateResponse).where(
                            CandidateResponse.session_item_id == item.session_item_id
                        )
                    )
                    now = datetime.now(timezone.utc)
                    if saved_resp is None:
                        saved_resp = CandidateResponse(
                            session_id=session.id,
                            session_item_id=item.session_item_id,
                            user_id=current_user.id,
                            response_text=ocr_item_text,
                            submitted_at=now,
                        )
                        db.add(saved_resp)
                        db.flush()
                    else:
                        saved_resp.response_text = ocr_item_text
                        saved_resp.submitted_at = now
                    response_inputs.append(
                        ResponseInput(
                            response_id=saved_resp.id,
                            stimulus_id=str(item.stimulus_id),
                            stimulus_text=base_label,
                            stimulus_category=cat,
                            media_url=item.media_url,
                            response_text=ocr_item_text,
                        )
                    )
                db.commit()
            ocr_text = (payload.ocr_supplements.get(exported.test_type) or "").strip()
            if ocr_text:
                response_inputs.append(
                    ResponseInput(
                        stimulus_id=f"{exported.test_type}-OCR-SHEET",
                        stimulus_text=f"Handwritten {exported.test_type} answer sheet (OCR)",
                        response_text=ocr_text,
                    )
                )
            if not response_inputs:
                continue
            submissions.append(
                TestSessionSubmission(
                    session_id=exported.session_id,
                    test_type=TestTypeCode(exported.test_type),
                    responses=response_inputs,
                )
            )

            if not submissions:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="None of the provided sessions have submitted responses to evaluate.",
                )

        request = MultiAgentEvaluationRequest(
            user_id=current_user.id,
            sessions=submissions,
            piq_context=_load_piq_context(db, current_user.id),
            use_ai=payload.use_ai,
        )
    except Exception:
        release_in_flight_credit(current_user.id)
        raise
    if payload.async_mode:
        background_tasks.add_task(
            _run_battery_background,
            request,
            current_user.email,
            payload.fallback_to_deterministic,
        )
        return {
            "status": "submitted",
            "message": f"Responses submitted. We will notify you at {current_user.email} when your report is ready.",
        }
    try:
        return _run_with_optional_fallback(request, db, payload.fallback_to_deterministic)
    finally:
        release_in_flight_credit(current_user.id)
