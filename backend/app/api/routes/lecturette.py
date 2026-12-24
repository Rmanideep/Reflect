"""API routes for SSB GTO Lecturette cards, practice attempts, Pro AI analysis, and PDF export."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.providers.base import LLMProviderError
from app.api.routes.billing import is_pro_active
from app.core.config import get_settings
from app.core.security import get_current_user
from app.database.connection import get_db
from app.database.models.identity import CandidateProfile, User
from app.database.models.lecturette import LecturetteAttempt
from app.lecturette.cards import LECTURETTE_CARDS, build_custom_card
from app.lecturette.service import (
    analyze_lecturette_talk,
    analyze_lecturette_with_audio,
    build_lecturette_pdf,
)

router = APIRouter(prefix="/api/v1/lecturette", tags=["Lecturette"])


class CreateAttemptRequest(BaseModel):
    card_id: str = Field(..., min_length=1, max_length=32)
    topic_title: str = Field(..., min_length=1, max_length=200)
    topic_level: str = Field(..., min_length=1, max_length=64)
    prep_notes: str = Field(default="", max_length=4000)
    speech_text: str = Field(default="", max_length=8000)
    duration_seconds: int = Field(default=0, ge=0, le=600)
    speech_metrics: dict[str, Any] | None = None


def _serialize_attempt(row: LecturetteAttempt, pro_active: bool) -> dict[str, Any]:
    return {
        "id": str(row.id),
        "card_id": row.card_id,
        "topic_title": row.topic_title,
        "topic_level": row.topic_level,
        "prep_notes": row.prep_notes,
        "speech_text": row.speech_text,
        "duration_seconds": row.duration_seconds,
        "speech_metrics": row.speech_metrics if pro_active else None,
        "ai_analysis": row.ai_analysis if pro_active else None,
        "created_at": row.created_at.isoformat(),
    }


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
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _serialize_attempt(row, pro_active)


class UpdateAttemptRequest(BaseModel):
    speech_text: str = Field(..., max_length=8000)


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


@router.post("/attempts/{attempt_id}/analyze-with-audio")
async def analyze_attempt_with_audio(
    attempt_id: uuid.UUID,
    audio: UploadFile = File(...),
    speech_text: str = Form(default=""),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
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
        analysis, accurate_transcript = analyze_lecturette_with_audio(
            topic_title=row.topic_title,
            topic_level=row.topic_level,
            speech_text=draft_text,
            duration_seconds=row.duration_seconds,
            audio_bytes=audio_bytes,
            audio_mime=(audio.content_type or "audio/webm").split(";")[0].strip(),
            speech_metrics=row.speech_metrics,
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
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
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
    """Delete a saved Lecturette attempt belonging to the authenticated candidate."""
    row = db.get(LecturetteAttempt, attempt_id)
    if row is None or row.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lecturette attempt not found.",
        )
    db.delete(row)
    db.commit()
