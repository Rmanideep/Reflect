from datetime import datetime, timezone
import gc
import hashlib
import hmac
import json
import logging
import threading
import uuid

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    Header,
    HTTPException,
    Query,
    Request,
    UploadFile,
    status,
)
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.ai.providers.base import LLMProviderError
from app.api.routes.ocr import _ocr_semaphore
from app.ocr.service import iter_booklet_pages_from_pdf
from app.api.routes.billing import (
    IN_FLIGHT_STALE_AFTER,
    CreditReservation,
    _aware,
    compute_entitlement,
    record_evaluation_run,
    release_in_flight_credit,
    reserve_in_flight_credit,
)
from app.core.account_guards import require_verified_email
from app.core.config import get_settings
from app.core.rate_limit import enforce_rate_limit
from app.core.security import get_current_user
from app.database.connection import SessionLocal, get_db
from app.database.models.identity import PIQProfile, User
from app.database.models.practice import EvaluationRequest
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

_eval_sem: threading.Semaphore | None = None


def _eval_semaphore() -> threading.Semaphore:
    global _eval_sem
    if _eval_sem is None:
        _eval_sem = threading.Semaphore(get_settings().eval_max_concurrent)
    return _eval_sem
# Serialises the check-then-insert in _claim_request; the unique constraint covers other processes.
_CLAIM_LOCK = threading.Lock()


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


_FALLBACK_MESSAGE = (
    "The AI reviewer was unavailable, so you got a free basic report and no credit was used. "
    "Submit again for the full AI report."
)


def _run_with_optional_fallback(
    request: MultiAgentEvaluationRequest,
    db: Session,
    fallback_to_deterministic: bool,
    reservation: CreditReservation | None = None,
) -> tuple[CandidateReport, bool]:
    """Run the evaluation; returns (report, charged). A basic fallback report is never charged."""
    orchestrator = EvaluationOrchestrator()
    try:
        report = orchestrator.run(request, db=db)
    except LLMProviderError as exc:
        if not (request.use_ai and fallback_to_deterministic):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=str(exc),
            ) from exc
        logger.warning("AI evaluation failed (%s); falling back to deterministic baseline.", exc)
        orchestrator = EvaluationOrchestrator()
        report = orchestrator.run(request.model_copy(update={"use_ai": False}), db=db)
        return report, False
    if reservation is not None:
        record_evaluation_run(
            db,
            reservation,
            getattr(orchestrator, "persisted_report_ids", []),
            getattr(orchestrator, "last_run_metadata", None),
        )
    return report, True


def _finish_after_run(
    db: Session, request_id: uuid.UUID, report: CandidateReport, charged: bool
) -> None:
    """Completed requests are reused; an uncharged fallback stays retryable for the full AI report."""
    if charged:
        _finish_request(db, request_id, report_id=report.report_id)
    else:
        _finish_request(db, request_id, error=RuntimeError(_FALLBACK_MESSAGE))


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


def _require_evaluation_credit(
    db: Session, user_id: uuid.UUID, request_id: uuid.UUID
) -> CreditReservation:
    return reserve_in_flight_credit(db, user_id, get_settings().evaluation_price_inr, request_id)


_RUNNING_MESSAGE = (
    "This evaluation is already running. Your report will appear under Reports "
    "and we will email you when it is ready."
)
_DONE_MESSAGE = "This evaluation is already done, so no new credit was used. Open it under Reports."


def _request_fingerprint(
    session_ids: list[uuid.UUID],
    ocr_supplements: dict[str, str],
    booklet_responses: dict[str, dict[int, str]],
    use_ai: bool,
) -> str:
    """Same sessions and same uploaded answers give the same fingerprint, whatever the order."""
    data = {
        "sessions": sorted({str(sid) for sid in session_ids}),
        "ocr": {k: v.strip() for k, v in sorted(ocr_supplements.items()) if (v or "").strip()},
        "booklet": {
            test: {str(n): t.strip() for n, t in sorted(answers.items()) if (t or "").strip()}
            for test, answers in sorted(booklet_responses.items())
            if answers
        },
        "use_ai": use_ai,
    }
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode("utf-8")).hexdigest()


def _claim_request(
    db: Session, user_id: uuid.UUID, fingerprint: str
) -> tuple[uuid.UUID | None, dict[str, str | None] | None]:
    """Return (request id, None) when this call should run, or (None, reply) to send back instead."""
    with _CLAIM_LOCK:
        row = db.scalar(
            select(EvaluationRequest).where(
                EvaluationRequest.user_id == user_id,
                EvaluationRequest.fingerprint == fingerprint,
            )
        )
        if row is not None and row.status == "completed":
            return None, {"status": "completed", "report_id": row.report_id, "message": _DONE_MESSAGE}
        stale_before = datetime.now(timezone.utc) - IN_FLIGHT_STALE_AFTER
        if row is not None and row.status == "pending" and (_aware(row.updated_at) or stale_before) > stale_before:
            return None, {"status": "submitted", "report_id": None, "message": _RUNNING_MESSAGE}
        if row is None:
            row = EvaluationRequest(user_id=user_id, fingerprint=fingerprint, status="pending")
            db.add(row)
        else:
            row.status = "pending"
            row.error_message = None
            row.completed_at = None
            row.funded_by = None
            row.updated_at = datetime.now(timezone.utc)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            return None, {"status": "submitted", "report_id": None, "message": _RUNNING_MESSAGE}
        return row.id, None


def _finish_request(
    db: Session,
    request_id: uuid.UUID,
    *,
    report_id: uuid.UUID | None = None,
    error: BaseException | None = None,
) -> None:
    try:
        db.rollback()
        row = db.get(EvaluationRequest, request_id)
        if row is None:
            return
        if error is None:
            row.status = "completed"
            row.report_id = str(report_id) if report_id else None
            row.error_message = None
        else:
            row.status = "failed"
            row.error_message = str(getattr(error, "detail", None) or error)[:500]
        row.completed_at = datetime.now(timezone.utc)
        db.commit()
    except Exception:  # pragma: no cover - status bookkeeping must never hide the real result
        logger.exception("Could not update evaluation request %s", request_id)
        db.rollback()


@router.post("/sessions/{session_id}/evaluate", response_model=CandidateReport)
def evaluate_saved_session(
    session_id: uuid.UUID,
    request: Request,
    use_ai: bool = Query(default=True),
    fallback_to_deterministic: bool = Query(default=True),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CandidateReport:
    """Load a completed test session + candidate PIQ from DB, evaluate, and persist report."""
    require_verified_email(current_user)
    enforce_rate_limit(
        request,
        bucket="evaluation_submit",
        max_requests=6,
        window_seconds=3600,
        user_id=str(current_user.id),
    )
    request_id, duplicate = _claim_request(
        db, current_user.id, _request_fingerprint([session_id], {}, {}, use_ai)
    )
    if duplicate is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=duplicate["message"])
    assert request_id is not None
    try:
        reservation = _require_evaluation_credit(db, current_user.id, request_id)
    except Exception as exc:
        _finish_request(db, request_id, error=exc)
        raise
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
        report, charged = _run_with_optional_fallback(
            request, db, fallback_to_deterministic, reservation
        )
        _finish_after_run(db, request_id, report, charged)
        return report
    except BaseException as exc:
        _finish_request(db, request_id, error=exc)
        raise
    finally:
        release_in_flight_credit(db, reservation)


def _run_battery_background(
    request: MultiAgentEvaluationRequest,
    recipient_email: str,
    fallback_to_deterministic: bool,
    reservation: CreditReservation,
    request_id: uuid.UUID | None = None,
) -> None:
    with _eval_semaphore():
        with SessionLocal() as bg_db:
            try:
                report, charged = _run_with_optional_fallback(
                    request, bg_db, fallback_to_deterministic, reservation
                )
                if request_id is not None:
                    _finish_after_run(bg_db, request_id, report, charged)
                send_report_ready_email(recipient_email, str(report.report_id))
            except Exception as exc:  # pragma: no cover - background safety net
                logger.exception("Background battery evaluation failed: %s", exc)
                if request_id is not None:
                    _finish_request(bg_db, request_id, error=exc)
            finally:
                release_in_flight_credit(bg_db, reservation)
                gc.collect()


def _build_battery_request(
    db: Session,
    user_id: uuid.UUID,
    session_ids: list[uuid.UUID],
    ocr_supplements: dict[str, str],
    booklet_responses: dict[str, dict[int, str]],
    use_ai: bool,
) -> MultiAgentEvaluationRequest:
    submissions: list[TestSessionSubmission] = []
    seen_ids: set[uuid.UUID] = set()
    for sid in session_ids:
        if sid in seen_ids:
            continue
        seen_ids.add(sid)
        session = db.get(TestSession, sid)
        if session is None or session.user_id != user_id:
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
        booklet_map = booklet_responses.get(exported.test_type) or {}
        if booklet_map:
            session_detail = test_engine_service.get_test_session(db, sid)
            for item in session_detail.items:
                ocr_item_text = (booklet_map.get(item.sequence_order) or "").strip()
                # Edited booklet text is the reviewed source of truth when the candidate corrected OCR.
                if item.has_response and not ocr_item_text:
                    continue
                if item.has_response and ocr_item_text:
                    saved_resp = db.scalar(
                        select(CandidateResponse).where(
                            CandidateResponse.session_item_id == item.session_item_id
                        )
                    )
                    if saved_resp is not None:
                        saved_resp.response_text = ocr_item_text
                        for existing in response_inputs:
                            if existing.response_id == saved_resp.id:
                                existing.response_text = ocr_item_text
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
                        user_id=user_id,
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
        ocr_text = (ocr_supplements.get(exported.test_type) or "").strip()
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

    return MultiAgentEvaluationRequest(
        user_id=user_id,
        sessions=submissions,
        piq_context=_load_piq_context(db, user_id),
        use_ai=use_ai,
    )


def _run_booklet_ocr_and_evaluate_background(
    raw_pdf: bytes,
    user_id: uuid.UUID,
    session_ids: list[uuid.UUID],
    recipient_email: str,
    reservation: CreditReservation,
    request_id: uuid.UUID,
) -> None:
    booklet_responses: dict[str, dict[int, str]] = {"TAT": {}, "WAT": {}, "SRT": {}, "SDT": {}}
    try:
        with _ocr_semaphore():
            for event in iter_booklet_pages_from_pdf(raw_pdf):
                section = event.get("section")
                items = event.get("items")
                if section in booklet_responses and isinstance(items, dict):
                    for k, v in items.items():
                        try:
                            n = int(k)
                        except (TypeError, ValueError):
                            continue
                        text = str(v or "").strip()
                        if text:
                            booklet_responses[section][n] = text
        del raw_pdf
        gc.collect()

        with SessionLocal() as bg_db:
            request = _build_battery_request(
                bg_db,
                user_id,
                session_ids,
                {},
                booklet_responses,
                True,
            )
        _run_battery_background(
            request,
            recipient_email,
            True,
            reservation,
            request_id,
        )
    except Exception as exc:  # pragma: no cover - background safety net
        logger.exception("Background booklet OCR/evaluation failed: %s", exc)
        with SessionLocal() as bg_db:
            _finish_request(bg_db, request_id, error=exc)
            release_in_flight_credit(bg_db, reservation)
        gc.collect()


@router.post("/battery-from-booklet", status_code=status.HTTP_202_ACCEPTED)
async def submit_battery_from_booklet(
    request: Request,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    session_ids: str = Form(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Queue a full booklet PDF for background OCR and AI evaluation immediately."""
    require_verified_email(current_user)
    enforce_rate_limit(
        request,
        bucket="evaluation_submit",
        max_requests=6,
        window_seconds=3600,
        user_id=str(current_user.id),
    )
    filename = file.filename or "booklet.pdf"
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please upload a PDF file (.pdf) for full booklet evaluation.",
        )
    try:
        parsed_ids_raw = json.loads(session_ids)
        if not isinstance(parsed_ids_raw, list) or not parsed_ids_raw:
            raise ValueError("empty")
        parsed_ids = [uuid.UUID(str(s)) for s in parsed_ids_raw]
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid session_ids list.",
        )

    raw = await file.read(20 * 1024 * 1024 + 1)
    if len(raw) > 20 * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="PDF file exceeds the 20 MB limit. Please compress or split it.",
        )
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded PDF file is empty.",
        )

    for sid in set(parsed_ids):
        session = db.get(TestSession, sid)
        if session is None or session.user_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Test session {sid} not found.",
            )

    fingerprint = hashlib.sha256(
        json.dumps([str(s) for s in sorted(set(parsed_ids))]).encode() + b":booklet:" + raw[:4096] + str(len(raw)).encode()
    ).hexdigest()
    request_id, duplicate = _claim_request(db, current_user.id, fingerprint)
    if duplicate is not None:
        return duplicate
    assert request_id is not None
    try:
        reservation = _require_evaluation_credit(db, current_user.id, request_id)
    except Exception as exc:
        _finish_request(db, request_id, error=exc)
        raise

    background_tasks.add_task(
        _run_booklet_ocr_and_evaluate_background,
        raw,
        current_user.id,
        parsed_ids,
        current_user.email,
        reservation,
        request_id,
    )
    return {
        "status": "submitted",
        "message": (
            f"Your booklet has been uploaded. Your evaluation will be ready soon — "
            f"we will notify you at {current_user.email} and you can check it anytime under Reports."
        ),
    }


@router.post("/battery")
def evaluate_test_battery(
    payload: BatteryEvaluationRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CandidateReport | dict[str, str]:
    """Evaluate multiple completed test sessions (e.g. TAT+WAT+SRT+SDT) together with cross-test analysis."""
    require_verified_email(current_user)
    enforce_rate_limit(
        request,
        bucket="evaluation_submit",
        max_requests=6,
        window_seconds=3600,
        user_id=str(current_user.id),
    )
    request_id, duplicate = _claim_request(
        db,
        current_user.id,
        _request_fingerprint(
            payload.session_ids, payload.ocr_supplements, payload.booklet_responses, payload.use_ai
        ),
    )
    if duplicate is not None:
        return duplicate
    assert request_id is not None
    try:
        reservation = _require_evaluation_credit(db, current_user.id, request_id)
    except Exception as exc:
        _finish_request(db, request_id, error=exc)
        raise
    try:
        request = _build_battery_request(
            db,
            current_user.id,
            payload.session_ids,
            payload.ocr_supplements,
            payload.booklet_responses,
            payload.use_ai,
        )
    except Exception as exc:
        _finish_request(db, request_id, error=exc)
        release_in_flight_credit(db, reservation)
        raise
    if payload.async_mode:
        background_tasks.add_task(
            _run_battery_background,
            request,
            current_user.email,
            payload.fallback_to_deterministic,
            reservation,
            request_id,
        )
        return {
            "status": "submitted",
            "message": f"Responses submitted. We will notify you at {current_user.email} when your report is ready.",
        }
    try:
        report, charged = _run_with_optional_fallback(
            request, db, payload.fallback_to_deterministic, reservation
        )
        _finish_after_run(db, request_id, report, charged)
        return report
    except BaseException as exc:
        _finish_request(db, request_id, error=exc)
        raise
    finally:
        release_in_flight_credit(db, reservation)


class AdminBatteryEvaluationRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=320)
    session_ids: list[uuid.UUID] = Field(..., min_length=1)
    use_ai: bool = True
    fallback_to_deterministic: bool = True
    async_mode: bool = True


@router.post("/admin/evaluate-battery")
def admin_evaluate_battery(
    payload: AdminBatteryEvaluationRequest,
    background_tasks: BackgroundTasks,
    x_admin_secret: str | None = Header(default=None, alias="X-Admin-Secret"),
    db: Session = Depends(get_db),
) -> dict[str, str | None]:
    """Trigger evaluation of saved sessions for a candidate using X-Admin-Secret."""
    settings = get_settings()
    if not settings.admin_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Admin evaluation trigger is not configured (set ADMIN_SECRET).",
        )
    if not x_admin_secret or not hmac.compare_digest(x_admin_secret, settings.admin_secret):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid admin secret.")

    target_user = db.scalar(select(User).where(User.email == payload.email.strip().lower()))
    if target_user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    request_id, duplicate = _claim_request(
        db,
        target_user.id,
        _request_fingerprint(payload.session_ids, {}, {}, payload.use_ai),
    )
    if duplicate is not None:
        return duplicate
    assert request_id is not None
    try:
        reservation = _require_evaluation_credit(db, target_user.id, request_id)
    except Exception as exc:
        _finish_request(db, request_id, error=exc)
        raise
    try:
        request = _build_battery_request(
            db,
            target_user.id,
            payload.session_ids,
            {},
            {},
            payload.use_ai,
        )
    except Exception as exc:
        _finish_request(db, request_id, error=exc)
        release_in_flight_credit(db, reservation)
        raise

    background_tasks.add_task(
        _run_battery_background,
        request,
        target_user.email,
        payload.fallback_to_deterministic,
        reservation,
        request_id,
    )
    return {
        "status": "submitted",
        "request_id": str(request_id),
        "message": f"Evaluation started for {target_user.email}. It will appear in Dashboard and Reports once complete.",
    }
