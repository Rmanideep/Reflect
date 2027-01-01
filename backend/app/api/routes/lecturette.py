"""API routes for SSB GTO Lecturette cards, practice attempts, Pro AI assessment, and PDF export."""

from __future__ import annotations

from datetime import datetime, timezone
import os
from pathlib import Path
import threading
from typing import Any
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.ai.providers.base import LLMProviderError
from app.api.routes.billing import is_pro_active
from app.core.config import get_settings
from app.core.rate_limit import enforce_rate_limit
from app.core.security import get_current_user
from app.database.connection import SessionLocal, get_db
from app.database.models.identity import CandidateProfile, User
from app.database.models.lecturette import LecturetteAttempt, LecturetteTranscriptCache
from app.lecturette.audio_pipeline import (
    AudioProcessingError,
    compute_audio_hash,
    persist_audio_file,
    validate_audio_upload,
)
from app.lecturette.cards import LECTURETTE_CARDS, build_custom_card
from app.lecturette.evaluator import run_full_audio_assessment
from app.lecturette.schemas import LecturetteAssessmentResult, ProcessingStatus
from app.lecturette.service import (
    analyze_lecturette_talk,
    analyze_lecturette_with_audio,
    build_lecturette_pdf,
)

router = APIRouter(prefix="/api/v1/lecturette", tags=["Lecturette"])

_ACTIVE_STATUSES = {
    ProcessingStatus.preprocessing.value,
    ProcessingStatus.transcribing.value,
    ProcessingStatus.analysing_speech.value,
    ProcessingStatus.evaluating_lecturette.value,
}


def _audio_storage_dir() -> Path:
    configured = os.getenv("LECTURETTE_AUDIO_DIR", "").strip()
    if configured:
        return Path(configured)
    return Path(__file__).resolve().parents[3] / "data" / "uploads" / "lecturette"


def _legacy_analysis_from_result(result: LecturetteAssessmentResult) -> dict[str, Any]:
    """Map the new 100-mark structured assessment onto the legacy ai_analysis shape for PDF/UI compatibility."""
    return {
        "olqs": [obs.quality for obs in result.olq_observations],
        "structure": {
            "intro": result.content_analysis.introduction,
            "body": result.content_analysis.body,
            "conclusion": result.content_analysis.conclusion,
        },
        "delivery": {
            "pacing": (
                f"{result.speech_metrics.words_per_minute} WPM"
                if result.speech_metrics.words_per_minute is not None
                else "Pace unavailable"
            ),
            "modulation": result.speech_metrics.voice_modulation_indicator or "Modulation unavailable",
            "fillers": (
                f"{result.speech_metrics.filler_word_count} filler word(s) detected"
                if result.speech_metrics.filler_word_count is not None
                else "Filler count unavailable"
            ),
        },
        "strengths": " ".join(result.strengths[:2]),
        "improvements": result.areas_for_improvement[:5],
        "habits": result.practice_recommendations[:4],
        "better_opening": result.improved_lecturette.split(".")[0].strip() if result.improved_lecturette else "",
        "model_provider": result.metadata.analysis_provider,
        "model_identifier": result.metadata.analysis_model,
    }


def _serialize_attempt(row: LecturetteAttempt, pro_active: bool) -> dict[str, Any]:
    has_audio = bool(row.audio_path and Path(row.audio_path).is_file())
    return {
        "id": str(row.id),
        "card_id": row.card_id,
        "topic_title": row.topic_title,
        "topic_level": row.topic_level,
        "prep_notes": row.prep_notes,
        "speech_text": row.speech_text,
        "duration_seconds": row.duration_seconds,
        "status": row.status,
        "error_message": row.error_message,
        "has_audio": has_audio,
        "audio_url": f"/api/v1/lecturette/attempts/{row.id}/audio" if has_audio else None,
        "overall_score": row.overall_score if pro_active else None,
        "category_scores": row.category_scores if pro_active else None,
        "rubric_version": row.rubric_version,
        "speech_metrics": row.speech_metrics if pro_active else None,
        "ai_analysis": row.ai_analysis if pro_active else None,
        "assessment_result": row.assessment_result if pro_active else None,
        "transcription_model": row.transcription_model if pro_active else None,
        "assessment_model": row.assessment_model if pro_active else None,
        "processing_time_ms": row.processing_time_ms if pro_active else None,
        "estimated_cost_usd": row.estimated_cost_usd if pro_active else None,
        "actual_cost_usd": row.actual_cost_usd if pro_active else None,
        "created_at": row.created_at.isoformat(),
    }


class CreateAttemptRequest(BaseModel):
    card_id: str = Field(..., min_length=1, max_length=32)
    topic_title: str = Field(..., min_length=1, max_length=200)
    topic_level: str = Field(..., min_length=1, max_length=64)
    prep_notes: str = Field(default="", max_length=4000)
    speech_text: str = Field(default="", max_length=8000)
    duration_seconds: int = Field(default=0, ge=0, le=600)
    speech_metrics: dict[str, Any] | None = None


class UpdateAttemptRequest(BaseModel):
    speech_text: str = Field(..., max_length=8000)


def _execute_assessment_job(
    *,
    attempt_id: uuid.UUID,
    audio_bytes: bytes,
    content_type: str | None,
    filename: str | None,
    draft_text: str,
    tier: str,
) -> None:
    """Run the full FFmpeg + STT + Acoustic + Ling/Gemini pipeline and persist results."""
    with SessionLocal() as db:
        row = db.get(LecturetteAttempt, attempt_id)
        if row is None:
            return

        audio_hash = compute_audio_hash(audio_bytes)
        cached_row = db.scalar(
            select(LecturetteTranscriptCache).where(
                LecturetteTranscriptCache.audio_hash == audio_hash
            )
        )
        cached_payload = (
            {
                "text": cached_row.transcript_text,
                "model": cached_row.model,
                "language": cached_row.language,
                "segments": cached_row.segments or [],
            }
            if cached_row is not None
            else None
        )

        def _update_status(new_status: ProcessingStatus) -> None:
            row.status = new_status.value
            db.commit()

        try:
            result, digest, new_cache = run_full_audio_assessment(
                assessment_id=str(row.id),
                topic_title=row.topic_title,
                topic_level=row.topic_level,
                audio_bytes=audio_bytes,
                audio_content_type=content_type,
                filename=filename,
                fallback_transcript=draft_text,
                tier=tier,
                cached_transcription=cached_payload,
                on_status=_update_status,
            )

            if new_cache is not None and cached_row is None:
                db.add(
                    LecturetteTranscriptCache(
                        audio_hash=new_cache["audio_hash"],
                        model=new_cache["model"],
                        transcript_text=new_cache["text"],
                        language=new_cache.get("language"),
                        segments=new_cache.get("segments") or [],
                        duration_seconds=new_cache.get("duration_seconds"),
                    )
                )

            row.audio_hash = digest
            row.speech_text = (result.transcription.raw_text or draft_text)[:8000]
            if result.duration_seconds > 0:
                row.duration_seconds = int(round(result.duration_seconds))
            row.status = ProcessingStatus.completed.value
            row.error_message = None
            row.rubric_version = result.metadata.rubric_version
            row.overall_score = result.overall_score
            row.category_scores = result.scores.model_dump()
            row.speech_metrics = result.speech_metrics.model_dump()
            row.assessment_result = result.model_dump()
            row.ai_analysis = _legacy_analysis_from_result(result)
            row.transcription_model = result.metadata.transcription_model
            row.assessment_model = result.metadata.analysis_model
            row.processing_time_ms = result.metadata.processing_time_ms
            row.input_tokens = result.metadata.input_tokens
            row.output_tokens = result.metadata.output_tokens
            row.estimated_cost_usd = result.metadata.estimated_api_cost_usd
            row.actual_cost_usd = result.metadata.actual_api_cost_usd
            db.commit()
        except Exception as exc:
            row.status = ProcessingStatus.failed.value
            row.error_message = str(exc)[:500]
            db.commit()


@router.get("/cards")
def list_lecturette_cards(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Return all 50 authentic 4-topic SSB Lecturette cards."""
    return {
        "pro_active": is_pro_active(db, current_user.id),
        "cards": LECTURETTE_CARDS,
    }


@router.get("/cards/custom")
def get_custom_lecturette_card(
    current_user: User = Depends(get_current_user),
) -> dict[str, Any]:
    """Generate a fresh random 4-topic card across Easy, Social, Defence, and Abstract."""
    _ = current_user
    return {"card": build_custom_card()}


@router.get("/attempts")
def list_lecturette_attempts(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """List the authenticated candidate's saved Lecturette attempts."""
    pro_active = is_pro_active(db, current_user.id)
    rows = db.scalars(
        select(LecturetteAttempt)
        .where(LecturetteAttempt.user_id == current_user.id)
        .order_by(LecturetteAttempt.created_at.desc())
        .limit(30)
    ).all()
    return {
        "pro_active": pro_active,
        "attempts": [_serialize_attempt(r, pro_active) for r in rows],
    }


@router.post("/attempts", status_code=status.HTTP_201_CREATED)
def create_lecturette_attempt(
    payload: CreateAttemptRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Save a completed or practiced Lecturette talk."""
    pro_active = is_pro_active(db, current_user.id)
    row = LecturetteAttempt(
        user_id=current_user.id,
        card_id=payload.card_id,
        topic_title=payload.topic_title.strip(),
        topic_level=payload.topic_level.strip(),
        prep_notes=payload.prep_notes.strip(),
        speech_text=payload.speech_text.strip(),
        duration_seconds=payload.duration_seconds,
        speech_metrics=payload.speech_metrics,
        status=ProcessingStatus.uploaded.value,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _serialize_attempt(row, pro_active)


@router.patch("/attempts/{attempt_id}")
def update_lecturette_attempt(
    attempt_id: uuid.UUID,
    payload: UpdateAttemptRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Update a saved Lecturette transcript before analyzing."""
    row = db.get(LecturetteAttempt, attempt_id)
    if row is None or row.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lecturette attempt not found.",
        )
    row.speech_text = payload.speech_text.strip()
    db.commit()
    db.refresh(row)
    return _serialize_attempt(row, is_pro_active(db, current_user.id))


@router.post("/attempts/{attempt_id}/assess")
async def assess_lecturette_attempt(
    attempt_id: uuid.UUID,
    request: Request,
    audio: UploadFile = File(...),
    speech_text: str = Form(default=""),
    tier: str = Form(default="standard"),
    sync: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Cost-optimised full audio assessment (FFmpeg + Whisper V3 Turbo + Acoustic + Ling/Gemini).

    Returns immediately with status updates when sync=false (background thread),
    or blocks until completion when sync=true.
    """
    enforce_rate_limit(
        request,
        bucket="lecturette_assess",
        max_requests=10,
        window_seconds=300,
        user_id=str(current_user.id),
    )

    if not is_pro_active(db, current_user.id):
        settings = get_settings()
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"Lecturette AI assessment is part of Pro "
                f"(₹{settings.pro_price_inr} for {settings.pro_pass_days} days). "
                "Practice cards and PDF export remain free."
            ),
        )

    row = db.get(LecturetteAttempt, attempt_id)
    if row is None or row.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lecturette attempt not found.",
        )

    if row.status in _ACTIVE_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Assessment is already in progress (stage: {row.status}).",
        )

    norm_tier = tier.strip().lower()
    if norm_tier not in {"budget", "standard", "premium"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid tier. Use 'budget', 'standard', or 'premium'.",
        )

    max_mb = int(os.getenv("LECTURETTE_MAX_AUDIO_MB", "15") or "15")
    audio_bytes = await audio.read(max_mb * 1024 * 1024 + 1)
    try:
        audio_fmt = validate_audio_upload(
            audio_bytes, audio.content_type, audio.filename, max_bytes=max_mb * 1024 * 1024
        )
    except AudioProcessingError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    audio_hash = compute_audio_hash(audio_bytes)
    # Duplicate-request guard: if this exact audio was already assessed on this attempt, return it.
    if (
        row.audio_hash == audio_hash
        and row.status == ProcessingStatus.completed.value
        and row.assessment_result is not None
    ):
        return _serialize_attempt(row, True)

    stored_path = await run_in_threadpool(
        persist_audio_file, audio_bytes, audio_fmt, audio_hash, _audio_storage_dir()
    )
    row.audio_hash = audio_hash
    row.audio_path = str(stored_path)
    row.audio_mime = (audio.content_type or f"audio/{audio_fmt}").split(";")[0].strip()
    row.status = ProcessingStatus.preprocessing.value
    row.error_message = None
    db.commit()

    draft_text = speech_text.strip() or row.speech_text
    if sync:
        await run_in_threadpool(
            lambda: _execute_assessment_job(
                attempt_id=row.id,
                audio_bytes=audio_bytes,
                content_type=audio.content_type,
                filename=audio.filename,
                draft_text=draft_text,
                tier=norm_tier,
            )
        )
        db.refresh(row)
        if row.status == ProcessingStatus.failed.value:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=row.error_message or "Lecturette assessment failed.",
            )
        return _serialize_attempt(row, True)

    worker = threading.Thread(
        target=_execute_assessment_job,
        kwargs={
            "attempt_id": row.id,
            "audio_bytes": audio_bytes,
            "content_type": audio.content_type,
            "filename": audio.filename,
            "draft_text": draft_text,
            "tier": norm_tier,
        },
        daemon=True,
    )
    worker.start()
    db.refresh(row)
    return _serialize_attempt(row, True)


@router.get("/attempts/{attempt_id}/status")
def get_attempt_status(
    attempt_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Poll processing status for a Lecturette assessment."""
    row = db.get(LecturetteAttempt, attempt_id)
    if row is None or row.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lecturette attempt not found.",
        )
    pro_active = is_pro_active(db, current_user.id)
    return {
        "id": str(row.id),
        "status": row.status,
        "error_message": row.error_message,
        "attempt": _serialize_attempt(row, pro_active) if row.status == ProcessingStatus.completed.value else None,
    }


@router.get("/attempts/{attempt_id}/audio")
def get_attempt_audio(
    attempt_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    """Stream the authenticated user's own stored Lecturette recording."""
    row = db.get(LecturetteAttempt, attempt_id)
    if row is None or row.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lecturette attempt not found.",
        )
    if not row.audio_path or not Path(row.audio_path).is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No audio recording is stored for this attempt.",
        )
    return FileResponse(
        path=row.audio_path,
        media_type=row.audio_mime or "audio/webm",
        filename=f"lecturette_{str(row.id)[:8]}{Path(row.audio_path).suffix}",
    )


@router.post("/attempts/{attempt_id}/analyze-with-audio")
async def analyze_attempt_with_audio(
    attempt_id: uuid.UUID,
    request: Request,
    audio: UploadFile = File(...),
    speech_text: str = Form(default=""),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    enforce_rate_limit(
        request,
        bucket="lecturette_analyze",
        max_requests=10,
        window_seconds=300,
        user_id=str(current_user.id),
    )
    """Run multimodal audio + transcript GTO analysis on a saved talk (Pro users only)."""
    if not is_pro_active(db, current_user.id):
        settings = get_settings()
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"Lecturette audio & AI analysis are part of Pro "
                f"(₹{settings.pro_price_inr} for {settings.pro_pass_days} days). "
                "Practice cards and PDF export remain free."
            ),
        )

    row = db.get(LecturetteAttempt, attempt_id)
    if row is None or row.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lecturette attempt not found.",
        )

    audio_bytes = await audio.read(10 * 1024 * 1024 + 1)
    if len(audio_bytes) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Audio recording exceeds the 10 MB limit.",
        )
    if not audio_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded audio recording is empty.",
        )

    draft_text = speech_text.strip() or row.speech_text
    try:
        analysis, accurate_transcript = await run_in_threadpool(
            lambda: analyze_lecturette_with_audio(
                topic_title=row.topic_title,
                topic_level=row.topic_level,
                speech_text=draft_text,
                duration_seconds=row.duration_seconds,
                audio_bytes=audio_bytes,
                audio_mime=(audio.content_type or "audio/webm").split(";")[0].strip(),
                speech_metrics=row.speech_metrics,
            )
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except LLMProviderError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    row.speech_text = accurate_transcript[:8000]
    row.ai_analysis = analysis
    db.commit()
    db.refresh(row)
    return _serialize_attempt(row, True)


@router.post("/attempts/{attempt_id}/analyze")
def analyze_attempt(
    attempt_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    enforce_rate_limit(
        request,
        bucket="lecturette_analyze",
        max_requests=10,
        window_seconds=300,
        user_id=str(current_user.id),
    )
    """Run AI GTO analysis on a saved Lecturette talk (Pro users only)."""
    if not is_pro_active(db, current_user.id):
        settings = get_settings()
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"Lecturette AI analysis and OLQ feedback are part of Pro "
                f"(₹{settings.pro_price_inr} for {settings.pro_pass_days} days). "
                "Practice cards and PDF export remain free."
            ),
        )

    row = db.get(LecturetteAttempt, attempt_id)
    if row is None or row.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lecturette attempt not found.",
        )

    try:
        analysis = analyze_lecturette_talk(
            topic_title=row.topic_title,
            topic_level=row.topic_level,
            speech_text=row.speech_text,
            duration_seconds=row.duration_seconds,
            speech_metrics=row.speech_metrics,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except LLMProviderError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    row.ai_analysis = analysis
    db.commit()
    db.refresh(row)
    return _serialize_attempt(row, True)


@router.get("/attempts/{attempt_id}/pdf")
def export_attempt_pdf(
    attempt_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Export one Lecturette attempt as PDF (AI analysis included for Pro users only)."""
    row = db.get(LecturetteAttempt, attempt_id)
    if row is None or row.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lecturette attempt not found.",
        )
    pro_active = is_pro_active(db, current_user.id)
    candidate_name = (
        db.scalar(
            select(CandidateProfile.full_name).where(CandidateProfile.user_id == current_user.id)
        )
        or current_user.email
    )
    pdf_bytes = build_lecturette_pdf(
        topic_title=row.topic_title,
        topic_level=row.topic_level,
        prep_notes=row.prep_notes,
        speech_text=row.speech_text,
        duration_seconds=row.duration_seconds,
        candidate_name=candidate_name,
        exported_at=datetime.now(timezone.utc),
        include_ai=pro_active,
        speech_metrics=row.speech_metrics if pro_active else None,
        ai_analysis=row.ai_analysis if pro_active else None,
    )
    filename = f"reflect_lecturette_{str(row.id)[:8]}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.delete("/attempts/{attempt_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_attempt(
    attempt_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Delete a saved Lecturette attempt and its stored audio file (retention control)."""
    row = db.get(LecturetteAttempt, attempt_id)
    if row is None or row.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lecturette attempt not found.",
        )
    audio_path = Path(row.audio_path) if row.audio_path else None
    audio_hash = row.audio_hash
    db.delete(row)
    db.commit()

    if audio_path and audio_path.is_file():
        still_referenced = db.scalar(
            select(LecturetteAttempt.id).where(LecturetteAttempt.audio_hash == audio_hash).limit(1)
        )
        if still_referenced is None:
            try:
                audio_path.unlink(missing_ok=True)
            except OSError:
                pass
