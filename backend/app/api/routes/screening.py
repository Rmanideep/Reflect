"""Screening (Stage 1) API routes: booklet-based OIR (with persistent attempts) and PPDT."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.ai.providers.base import LLMProviderError
from app.api.routes.billing import is_pro_active
from app.core.config import get_settings
from app.core.rate_limit import enforce_rate_limit
from app.core.security import get_current_user
from app.database.connection import get_db
from app.database.models.identity import User
from app.database.models.screening import OirAttempt, SavedAttempt
from app.screening.oir_sets import (
    get_oir_answer_key_path,
    get_oir_bank_summary,
    get_oir_nv_image_path,
    get_oir_page_path,
    get_oir_set,
    list_oir_answer_keys,
    list_oir_sets,
    score_oir_set,
)
from app.screening.ppdt import evaluate_ppdt_story, pick_random_ppdt_picture
from app.test_engine.service import (
    ProfileIncompleteError,
    normalize_candidate_gender,
    require_complete_profile,
)

router = APIRouter(prefix="/api/v1/screening", tags=["Screening"])


def _require_profile(db: Session, user_id):
    try:
        return require_complete_profile(db, user_id)
    except ProfileIncompleteError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
            headers={"X-Missing-Profile-Fields": ",".join(exc.missing_fields)},
        ) from exc


class OirSubmitIn(BaseModel):
    answers: dict[str, int] = Field(default_factory=dict)
    duration_seconds: int | None = Field(default=None, ge=0, le=7200)


class PpdtEvaluateIn(BaseModel):
    picture_category: str = Field(default="neutral", max_length=64)
    box_action: str = Field(default="", max_length=400)
    main_character: dict[str, Any] = Field(default_factory=dict)
    story_text: str = Field(min_length=10, max_length=5000)


def _serialize_attempt_summary(attempt: OirAttempt) -> dict[str, Any]:
    return {
        "attempt_id": str(attempt.id),
        "set_number": attempt.set_number,
        "title": attempt.title,
        "difficulty": attempt.difficulty,
        "total": attempt.total,
        "correct": attempt.correct,
        "incorrect": attempt.incorrect,
        "unanswered": attempt.unanswered,
        "booklet_1_score": attempt.booklet_1_score,
        "booklet_1_total": attempt.booklet_1_total,
        "booklet_2_score": attempt.booklet_2_score,
        "booklet_2_total": attempt.booklet_2_total,
        "percentage": attempt.percentage,
        "oir_band": attempt.oir_band,
        "band_note": attempt.band_note,
        "duration_seconds": attempt.duration_seconds,
        "created_at": attempt.created_at.isoformat() if attempt.created_at else None,
    }


def _serialize_attempt_detail(attempt: OirAttempt) -> dict[str, Any]:
    data = _serialize_attempt_summary(attempt)
    data["answers"] = attempt.answers or {}
    data["category_breakdown"] = attempt.category_breakdown or []
    data["review"] = attempt.review or []
    return data


@router.get("/oir/sets")
def get_oir_sets_list(
    current_user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _ = current_user
    return {
        "summary": get_oir_bank_summary(),
        "answer_keys": list_oir_answer_keys(),
        "sets": list_oir_sets(),
    }


@router.get("/oir/nv/{filename}")
def get_oir_nv_image(
    filename: str,
    current_user: User = Depends(get_current_user),
) -> FileResponse:
    _ = current_user
    path = get_oir_nv_image_path(filename)
    if path is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="OIR diagram not found.")
    return FileResponse(
        path,
        media_type="image/webp",
        headers={"Cache-Control": "private, max-age=31536000, immutable"},
    )


@router.get("/oir/pages/{filename}")
def get_oir_page_image(
    filename: str,
    current_user: User = Depends(get_current_user),
) -> FileResponse:
    _ = current_user
    path = get_oir_page_path(filename)
    if path is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="OIR page image not found.")
    return FileResponse(
        path,
        media_type="image/webp",
        headers={"Cache-Control": "private, max-age=31536000, immutable"},
    )


@router.get("/oir/answer-keys/{filename}")
def get_oir_answer_key_image(
    filename: str,
    current_user: User = Depends(get_current_user),
) -> FileResponse:
    _ = current_user
    path = get_oir_answer_key_path(filename)
    if path is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="OIR answer key not found.")
    return FileResponse(
        path,
        media_type="image/webp",
        headers={"Cache-Control": "private, max-age=31536000, immutable"},
    )


@router.get("/oir/sets/{set_number}")
def get_oir_set_questions(
    set_number: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _require_profile(db, current_user.id)
    data = get_oir_set(set_number, include_answers=False)
    if data is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="OIR set not found.")
    return data


@router.post("/oir/sets/{set_number}/submit")
def submit_oir_set(
    set_number: int,
    payload: OirSubmitIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    result = score_oir_set(set_number, payload.answers)
    if result is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="OIR set not found.")

    attempt = OirAttempt(
        user_id=current_user.id,
        set_number=result["set_number"],
        title=result["title"],
        difficulty=result.get("difficulty", "Booklet"),
        total=result["total"],
        correct=result["correct"],
        incorrect=result["incorrect"],
        unanswered=result["unanswered"],
        booklet_1_score=result["booklet_1_score"],
        booklet_1_total=result["booklet_1_total"],
        booklet_2_score=result["booklet_2_score"],
        booklet_2_total=result["booklet_2_total"],
        percentage=result["percentage"],
        oir_band=result["oir_band"],
        band_note=result["band_note"],
        duration_seconds=payload.duration_seconds,
        answers=payload.answers,
        category_breakdown=result["category_breakdown"],
        review=result["review"],
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)

    result["attempt_id"] = str(attempt.id)
    result["difficulty"] = attempt.difficulty
    result["duration_seconds"] = attempt.duration_seconds
    result["created_at"] = attempt.created_at.isoformat() if attempt.created_at else None
    return result


@router.get("/oir/attempts")
def list_oir_attempts(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    rows = db.scalars(
        select(OirAttempt)
        .where(OirAttempt.user_id == current_user.id)
        .order_by(desc(OirAttempt.created_at))
        .limit(50)
    ).all()
    return {"attempts": [_serialize_attempt_summary(r) for r in rows]}


@router.get("/oir/attempts/{attempt_id}")
def get_oir_attempt_detail(
    attempt_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    attempt = db.get(OirAttempt, attempt_id)
    if attempt is None or attempt.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="OIR attempt not found.")
    return _serialize_attempt_detail(attempt)


@router.get("/ppdt/random")
def get_random_ppdt_picture(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    profile = _require_profile(db, current_user.id)
    chosen_gender = normalize_candidate_gender(profile.gender) or "male"
    try:
        return pick_random_ppdt_picture(chosen_gender)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/ppdt/evaluate")
def evaluate_ppdt(
    payload: PpdtEvaluateIn,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    enforce_rate_limit(
        request,
        bucket="screening_ppdt_eval",
        max_requests=20,
        window_seconds=300,
        user_id=str(current_user.id),
    )
    profile = _require_profile(db, current_user.id)
    if not is_pro_active(db, current_user.id):
        settings = get_settings()
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"PPDT AI evaluation is part of Pro "
                f"(₹{settings.pro_price_inr} for {settings.pro_pass_days} days)."
            ),
        )
    chosen_gender = normalize_candidate_gender(profile.gender) or "male"
    try:
        result = evaluate_ppdt_story(
            picture_category=payload.picture_category,
            gender=chosen_gender,
            box_action=payload.box_action,
            main_character=payload.main_character,
            story_text=payload.story_text,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except LLMProviderError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    saved = SavedAttempt(
        user_id=current_user.id,
        kind="ppdt",
        title=f"PPDT · {payload.picture_category.title()}",
        summary=str(result.get("summary") or "")[:480],
        payload={
            "picture_category": payload.picture_category,
            "gender": chosen_gender,
            "box_action": payload.box_action,
            "main_character": payload.main_character,
            "story_text": payload.story_text,
        },
        result=result,
    )
    db.add(saved)
    db.commit()
    db.refresh(saved)
    result["attempt_id"] = str(saved.id)
    return result
