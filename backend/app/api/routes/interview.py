"""API routes for the Duolingo-style SSB Personal Interview practice course."""

from __future__ import annotations

from collections import OrderedDict
from datetime import datetime, timedelta, timezone
import hashlib
from typing import Any

from fastapi import APIRouter, Body, Depends, File, HTTPException, Request, Response, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.ai.providers.base import LLMProviderError
from app.api.routes.billing import is_pro_active
from app.core.account_guards import require_verified_email
from app.core.config import get_settings
from app.core.rate_limit import enforce_rate_limit
from app.core.security import get_current_user
from app.database.connection import get_db
from app.database.models.identity import CandidateProfile, PIQProfile, User
from app.database.models.interview import (
    InterviewAnswer,
    InterviewLessonProgress,
    InterviewPersonalizedLesson,
)
from app.database.models.lecturette import LecturetteTranscriptCache
from app.interview.ai_analysis import (
    analyze_interview_answer,
    evaluate_ciq_response,
    evaluate_random_session,
    generate_adaptive_followup,
    generate_ciq_sequence,
    generate_piq_questions,
    generate_random_opening_question,
)
from app.interview.curriculum import UNITS, get_all_lessons_ordered, get_lesson_by_id
from app.interview.pdf_export import build_interview_lesson_pdf
from app.lecturette.audio_pipeline import (
    AudioProcessingError,
    cleanup_temp_file,
    compute_audio_hash,
    convert_to_standard_wav,
    validate_audio_upload,
)
from app.lecturette.evaluator import resolve_lecturette_models, resolve_openrouter_key
from app.lecturette.openrouter_client import transcribe_audio_openrouter

PIQ_LESSON_ID = "piq-personal"
PIQ_UNIT_META: dict[str, Any] = {
    "id": "unit-piq",
    "number": 7,
    "code": "PIQ",
    "title": "Your Personalized PIQ",
}


def _build_piq_lesson_dict(questions: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "id": PIQ_LESSON_ID,
        "title": "Personalized PIQ Questionnaire",
        "subtitle": "Questions built directly from your own PIQ form.",
        "estimated_minutes": 6,
        "xp": 40,
        "io_focus": "Probes consistency between what you declared in your PIQ and how naturally you explain it.",
        "tip": "Every date, hobby, achievement, and responsibility in your PIQ is fair game—back each claim with one real detail.",
        "weak_example": "I wrote basketball in my PIQ because I used to watch matches with friends.",
        "strong_example": "I listed basketball because I played inter-hostel point guard for two years and still shoot drills three mornings a week.",
        "questions": questions,
    }


def _resolve_lesson(
    db: Session,
    user: User,
    lesson_id: str,
    pro_active: bool,
) -> tuple[dict[str, Any], dict[str, Any]]:
    if lesson_id == PIQ_LESSON_ID:
        if not pro_active:
            settings = get_settings()
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail=(
                    f"Personalized PIQ lessons are part of Pro "
                    f"(₹{settings.pro_price_inr} for {settings.pro_pass_days} days)."
                ),
            )
        row = db.scalar(
            select(InterviewPersonalizedLesson).where(
                InterviewPersonalizedLesson.user_id == user.id
            )
        )
        questions = list(row.questions) if row and row.questions else []
        return PIQ_UNIT_META, _build_piq_lesson_dict(questions)

    found = get_lesson_by_id(lesson_id)
    if found is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Interview lesson not found.",
        )
    return found

def _completed_lesson_ids(db: Session, user_id: Any) -> set[str]:
    return set(
        db.scalars(
            select(InterviewLessonProgress.lesson_id).where(
                InterviewLessonProgress.user_id == user_id
            )
        ).all()
    )


def _locked_lesson_ids(completed: set[str]) -> set[str]:
    """A course lesson unlocks only once the lesson before it is completed."""
    ids = [lesson["id"] for _u, lesson in get_all_lessons_ordered()]
    return {
        lid
        for idx, lid in enumerate(ids)
        if idx > 0 and ids[idx - 1] not in completed and lid not in completed
    }


def _ensure_unlocked(db: Session, user_id: Any, lesson_id: str) -> None:
    if lesson_id == PIQ_LESSON_ID:
        return
    completed = _completed_lesson_ids(db, user_id)
    if lesson_id not in _locked_lesson_ids(completed):
        return
    ordered = get_all_lessons_ordered()
    ids = [lesson["id"] for _u, lesson in ordered]
    prev_unit, prev_lesson = ordered[ids.index(lesson_id) - 1]
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=(
            f"Complete \"{prev_lesson['title']}\" ({prev_unit['code']}) first "
            "to unlock this lesson."
        ),
    )


router = APIRouter(prefix="/api/v1/interview", tags=["Interview Practice"])


class SaveAnswerRequest(BaseModel):
    answer_text: str = Field(default="", max_length=6000)
    checklist_state: list[bool] = Field(default_factory=list)


def _compute_streak(completed_dates: list[datetime]) -> int:
    """Count consecutive UTC days (ending today or yesterday) with a completed lesson."""
    if not completed_dates:
        return 0
    unique_days = sorted({dt.astimezone(timezone.utc).date() for dt in completed_dates}, reverse=True)
    today = datetime.now(timezone.utc).date()
    if unique_days[0] < today - timedelta(days=1):
        return 0
    streak = 1
    for prev, curr in zip(unique_days, unique_days[1:]):
        if prev - curr == timedelta(days=1):
            streak += 1
        else:
            break
    return streak


def _build_course_payload(db: Session, user_id: Any) -> dict[str, Any]:
    progress_rows = db.scalars(
        select(InterviewLessonProgress).where(InterviewLessonProgress.user_id == user_id)
    ).all()
    answer_rows = db.scalars(
        select(InterviewAnswer).where(InterviewAnswer.user_id == user_id)
    ).all()

    completed_by_lesson = {row.lesson_id: row for row in progress_rows}
    locked_ids = _locked_lesson_ids(set(completed_by_lesson))
    answered_counts: dict[str, int] = {}
    for row in answer_rows:
        if row.answer_text and row.answer_text.strip():
            answered_counts[row.lesson_id] = answered_counts.get(row.lesson_id, 0) + 1

    ordered = get_all_lessons_ordered()
    current_lesson_id: str | None = None
    for _unit, lesson in ordered:
        if lesson["id"] not in completed_by_lesson:
            current_lesson_id = lesson["id"]
            break

    units_out: list[dict[str, Any]] = []
    for unit in UNITS:
        lessons_out: list[dict[str, Any]] = []
        unit_completed = 0
        for lesson in unit["lessons"]:
            lid = lesson["id"]
            done = lid in completed_by_lesson
            if done:
                unit_completed += 1
            lessons_out.append(
                {
                    "id": lid,
                    "title": lesson["title"],
                    "subtitle": lesson["subtitle"],
                    "estimated_minutes": lesson["estimated_minutes"],
                    "xp": lesson["xp"],
                    "question_count": len(lesson["questions"]),
                    "answered_count": answered_counts.get(lid, 0),
                    "completed": done,
                    "completed_at": (
                        completed_by_lesson[lid].completed_at.isoformat() if done else None
                    ),
                    "is_current": lid == current_lesson_id,
                    "locked": lid in locked_ids,
                    "olqs": sorted(
                        {olq for q in lesson["questions"] for olq in q.get("olqs", [])}
                    ),
                }
            )
        units_out.append(
            {
                "id": unit["id"],
                "number": unit["number"],
                "code": unit["code"],
                "title": unit["title"],
                "subtitle": unit["subtitle"],
                "olqs": unit["olqs"],
                "completed_count": unit_completed,
                "locked": bool(lessons_out) and lessons_out[0]["locked"],
                "total_lessons": len(lessons_out),
                "lessons": lessons_out,
            }
        )

    total_xp = sum(row.xp_earned for row in progress_rows)
    total_lessons = len(ordered)
    completed_count = len(completed_by_lesson)
    streak = _compute_streak([row.completed_at for row in progress_rows])
    pro_active = is_pro_active(db, user_id)

    piq_profile = db.scalar(select(PIQProfile).where(PIQProfile.user_id == user_id))
    has_piq = bool(
        piq_profile
        and any(
            (getattr(piq_profile, field) or "").strip()
            for field in (
                "education_summary",
                "activities_and_sports",
                "responsibilities_held",
                "achievements",
            )
        )
    )
    piq_row = (
        db.scalar(
            select(InterviewPersonalizedLesson).where(
                InterviewPersonalizedLesson.user_id == user_id
            )
        )
        if pro_active
        else None
    )
    piq_questions = list(piq_row.questions) if piq_row and piq_row.questions else []

    return {
        "pro_active": pro_active,
        "piq_lesson": {
            "id": PIQ_LESSON_ID,
            "locked": not pro_active,
            "has_piq": has_piq,
            "generated": len(piq_questions) > 0,
            "question_count": len(piq_questions),
            "answered_count": answered_counts.get(PIQ_LESSON_ID, 0),
            "completed": PIQ_LESSON_ID in completed_by_lesson,
        },
        "stats": {
            "xp": total_xp,
            "streak_days": streak,
            "completed_lessons": completed_count,
            "total_lessons": total_lessons,
            "answers_saved": sum(answered_counts.values()),
            "current_lesson_id": current_lesson_id,
        },
        "units": units_out,
    }


@router.get("/course")
def get_interview_course(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Return the full SSB Interview Practice course map and the user's progress."""
    return _build_course_payload(db, current_user.id)


@router.post("/piq-lesson/generate")
def generate_personalized_piq_lesson(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    enforce_rate_limit(
        request,
        bucket="interview_piq_generate",
        max_requests=8,
        window_seconds=3600,
        user_id=str(current_user.id),
    )
    """Generate (or regenerate) a personalized 5-question lesson from the user's PIQ (Pro only)."""
    if not is_pro_active(db, current_user.id):
        settings = get_settings()
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"Personalized PIQ lessons are part of Pro "
                f"(₹{settings.pro_price_inr} for {settings.pro_pass_days} days)."
            ),
        )

    piq = db.scalar(select(PIQProfile).where(PIQProfile.user_id == current_user.id))
    profile = db.scalar(
        select(CandidateProfile).where(CandidateProfile.user_id == current_user.id)
    )
    if piq is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Upload or fill in your PIQ details under My Profile first.",
        )

    try:
        questions = generate_piq_questions(
            education_summary=piq.education_summary,
            activities_and_sports=piq.activities_and_sports,
            responsibilities_held=piq.responsibilities_held,
            achievements=piq.achievements,
            target_entry=profile.target_entry if profile else None,
            attempt_status=profile.attempt_status if profile else None,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except LLMProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    snapshot = {
        "education_summary": piq.education_summary,
        "activities_and_sports": piq.activities_and_sports,
        "responsibilities_held": piq.responsibilities_held,
        "achievements": piq.achievements,
    }
    row = db.scalar(
        select(InterviewPersonalizedLesson).where(
            InterviewPersonalizedLesson.user_id == current_user.id
        )
    )
    if row is None:
        row = InterviewPersonalizedLesson(
            user_id=current_user.id,
            questions=questions,
            piq_snapshot=snapshot,
        )
        db.add(row)
    else:
        row.questions = questions
        row.piq_snapshot = snapshot

    db.commit()
    return {
        "lesson": _build_piq_lesson_dict(questions),
        "generated": True,
    }


@router.get("/lessons/{lesson_id}")
def get_interview_lesson(
    lesson_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Return a single lesson with its prompts and the user's saved answers."""
    pro_active = is_pro_active(db, current_user.id)
    unit, lesson = _resolve_lesson(db, current_user, lesson_id, pro_active)
    _ensure_unlocked(db, current_user.id, lesson_id)

    answer_rows = db.scalars(
        select(InterviewAnswer).where(
            InterviewAnswer.user_id == current_user.id,
            InterviewAnswer.lesson_id == lesson_id,
        )
    ).all()
    answers_map = {
        row.question_id: {
            "answer_text": row.answer_text,
            "checklist_state": row.checklist_state or [],
            "ai_analysis": row.ai_analysis if pro_active else None,
            "updated_at": row.updated_at.isoformat(),
        }
        for row in answer_rows
    }

    progress = db.scalar(
        select(InterviewLessonProgress).where(
            InterviewLessonProgress.user_id == current_user.id,
            InterviewLessonProgress.lesson_id == lesson_id,
        )
    )

    if lesson_id == PIQ_LESSON_ID:
        prev_id = None
        next_id = None
    else:
        ordered = get_all_lessons_ordered()
        ids = [l["id"] for _u, l in ordered]
        idx = ids.index(lesson_id)
        prev_id = ids[idx - 1] if idx > 0 else None
        next_id = ids[idx + 1] if idx + 1 < len(ids) else None

    return {
        "pro_active": pro_active,
        "unit": {
            "id": unit["id"],
            "number": unit["number"],
            "code": unit["code"],
            "title": unit["title"],
        },
        "lesson": lesson,
        "answers": answers_map,
        "completed": progress is not None,
        "completed_at": progress.completed_at.isoformat() if progress else None,
        "prev_lesson_id": prev_id,
        "next_lesson_id": next_id,
    }


@router.put("/lessons/{lesson_id}/answers/{question_id}")
def save_interview_answer(
    lesson_id: str,
    question_id: str,
    payload: SaveAnswerRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Save or update the candidate's answer and checklist ticks for a lesson prompt."""
    pro_active = is_pro_active(db, current_user.id)
    _unit, lesson = _resolve_lesson(db, current_user, lesson_id, pro_active)
    _ensure_unlocked(db, current_user.id, lesson_id)
    valid_qids = {q["id"] for q in lesson["questions"]}
    if question_id not in valid_qids:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question not found in this lesson.",
        )

    existing = db.scalar(
        select(InterviewAnswer).where(
            InterviewAnswer.user_id == current_user.id,
            InterviewAnswer.question_id == question_id,
        )
    )
    if existing is None:
        existing = InterviewAnswer(
            user_id=current_user.id,
            lesson_id=lesson_id,
            question_id=question_id,
            answer_text=payload.answer_text.strip(),
            checklist_state=payload.checklist_state,
        )
        db.add(existing)
        try:
            db.commit()
        except IntegrityError:
            # A concurrent save created the row first; update that one instead.
            db.rollback()
            existing = db.scalar(
                select(InterviewAnswer).where(
                    InterviewAnswer.user_id == current_user.id,
                    InterviewAnswer.question_id == question_id,
                )
            )
            if existing is None:
                raise
            existing.answer_text = payload.answer_text.strip()
            existing.checklist_state = payload.checklist_state
            db.commit()
    else:
        existing.answer_text = payload.answer_text.strip()
        existing.checklist_state = payload.checklist_state
        db.commit()

    db.refresh(existing)
    return {
        "question_id": existing.question_id,
        "answer_text": existing.answer_text,
        "checklist_state": existing.checklist_state or [],
        "updated_at": existing.updated_at.isoformat(),
    }


@router.post("/lessons/{lesson_id}/complete")
def complete_interview_lesson(
    lesson_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Mark a lesson complete and award XP (idempotent — XP is awarded once per lesson)."""
    pro_active = is_pro_active(db, current_user.id)
    _unit, lesson = _resolve_lesson(db, current_user, lesson_id, pro_active)
    _ensure_unlocked(db, current_user.id, lesson_id)

    existing = db.scalar(
        select(InterviewLessonProgress).where(
            InterviewLessonProgress.user_id == current_user.id,
            InterviewLessonProgress.lesson_id == lesson_id,
        )
    )
    if existing is None:
        question_ids = {q["id"] for q in lesson["questions"]}
        answered_ids = {
            row.question_id
            for row in db.scalars(
                select(InterviewAnswer).where(
                    InterviewAnswer.user_id == current_user.id,
                    InterviewAnswer.lesson_id == lesson_id,
                )
            ).all()
            if row.answer_text and row.answer_text.strip()
        }
        missing = len(question_ids - answered_ids)
        if not question_ids or missing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Answer all {len(question_ids)} questions to complete this lesson "
                    f"({missing} still empty)."
                    if question_ids
                    else "This lesson has no questions yet."
                ),
            )

    newly_completed = False
    if existing is None:
        existing = InterviewLessonProgress(
            user_id=current_user.id,
            lesson_id=lesson_id,
            xp_earned=int(lesson["xp"]),
            completed_at=datetime.now(timezone.utc),
        )
        db.add(existing)
        newly_completed = True
        try:
            db.commit()
        except IntegrityError:
            # A concurrent request completed it first; XP was awarded there.
            db.rollback()
            newly_completed = False
    else:
        existing.completed_at = datetime.now(timezone.utc)
        db.commit()

    course = _build_course_payload(db, current_user.id)
    return {
        "lesson_id": lesson_id,
        "newly_completed": newly_completed,
        "xp_awarded": int(lesson["xp"]) if newly_completed else 0,
        "stats": course["stats"],
    }


@router.post("/lessons/{lesson_id}/answers/{question_id}/analyze")
def analyze_lesson_answer(
    lesson_id: str,
    question_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    enforce_rate_limit(
        request,
        bucket="interview_analyze",
        max_requests=30,
        window_seconds=3600,
        user_id=str(current_user.id),
    )
    """Run AI OLQ tagging, better wording, and improvement analysis (Pro users only)."""
    if not is_pro_active(db, current_user.id):
        settings = get_settings()
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"AI interview analysis, OLQ tagging, and wording suggestions are part of Pro "
                f"(₹{settings.pro_price_inr} for {settings.pro_pass_days} days). "
                "Recording and PDF export remain free."
            ),
        )

    unit, lesson = _resolve_lesson(db, current_user, lesson_id, True)
    _ensure_unlocked(db, current_user.id, lesson_id)
    question = next((q for q in lesson["questions"] if q["id"] == question_id), None)
    if question is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question not found in this lesson.",
        )

    saved = db.scalar(
        select(InterviewAnswer).where(
            InterviewAnswer.user_id == current_user.id,
            InterviewAnswer.question_id == question_id,
        )
    )
    if saved is None or not saved.answer_text.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Save your response first before running AI analysis.",
        )

    try:
        analysis = analyze_interview_answer(
            unit_code=unit["code"],
            lesson_title=lesson["title"],
            io_focus=lesson["io_focus"],
            question_prompt=question["prompt"],
            answer_text=saved.answer_text,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except LLMProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    saved.ai_analysis = analysis
    db.commit()
    db.refresh(saved)
    return {
        "question_id": question_id,
        "ai_analysis": saved.ai_analysis,
    }


@router.get("/lessons/{lesson_id}/pdf")
def export_lesson_pdf(
    lesson_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Export a lesson's recorded responses as PDF (AI analysis included for Pro users only)."""
    pro_active = is_pro_active(db, current_user.id)
    unit, lesson = _resolve_lesson(db, current_user, lesson_id, pro_active)
    _ensure_unlocked(db, current_user.id, lesson_id)

    answer_rows = db.scalars(
        select(InterviewAnswer).where(
            InterviewAnswer.user_id == current_user.id,
            InterviewAnswer.lesson_id == lesson_id,
        )
    ).all()
    answers_by_qid = {
        row.question_id: {
            "answer_text": row.answer_text,
            "ai_analysis": row.ai_analysis if pro_active else None,
        }
        for row in answer_rows
    }

    candidate_name = (
        db.scalar(
            select(CandidateProfile.full_name).where(CandidateProfile.user_id == current_user.id)
        )
        or current_user.email
    )
    pdf_bytes = build_interview_lesson_pdf(
        unit=unit,
        lesson=lesson,
        answers_by_qid=answers_by_qid,
        candidate_name=candidate_name,
        exported_at=datetime.now(timezone.utc),
        include_ai=pro_active,
    )
    filename = f"reflect_interview_{lesson_id}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/transcribe")
async def transcribe_interview_audio(
    request: Request,
    audio: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Transcribe a recorded Personal Interview answer with OpenRouter Whisper Large V3 Turbo."""
    require_verified_email(current_user)
    enforce_rate_limit(
        request,
        bucket="interview_transcribe",
        max_requests=12,
        window_seconds=600,
        user_id=str(current_user.id),
    )

    openrouter_key = resolve_openrouter_key()
    if not openrouter_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="OpenRouter API key is not configured for transcription.",
        )

    max_bytes = 10 * 1024 * 1024
    audio_bytes = await audio.read(max_bytes + 1)
    try:
        audio_fmt = validate_audio_upload(
            audio_bytes, audio.content_type, audio.filename, max_bytes=max_bytes
        )
    except AudioProcessingError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    audio_hash = compute_audio_hash(audio_bytes)
    cached = db.scalar(
        select(LecturetteTranscriptCache).where(
            LecturetteTranscriptCache.audio_hash == audio_hash
        )
    )
    if cached is not None:
        return {"text": cached.transcript_text, "model": cached.model, "cached": True}

    settings = get_settings()
    stt_model = resolve_lecturette_models()["stt"]
    def _convert_and_transcribe():
        local_tmp = None
        local_bytes = audio_bytes
        local_fmt = audio_fmt
        local_dur = 0.0
        try:
            try:
                pre = convert_to_standard_wav(
                    audio_bytes, audio_fmt, sample_rate=16000, max_duration_seconds=300.0
                )
                local_tmp = pre.wav_path
                local_bytes = pre.wav_path.read_bytes()
                local_fmt = "wav"
                local_dur = pre.duration_seconds
            except AudioProcessingError:
                local_bytes = audio_bytes
                local_fmt = audio_fmt
            stt_res = transcribe_audio_openrouter(
                api_key=openrouter_key,
                audio_bytes=local_bytes,
                audio_format=local_fmt,
                duration_seconds=local_dur,
                model=stt_model,
                app_url=settings.frontend_url,
            )
            return stt_res, local_dur
        finally:
            cleanup_temp_file(local_tmp)

    try:
        stt, duration_seconds = await run_in_threadpool(_convert_and_transcribe)
    except LLMProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)
        ) from exc

    if stt.text:
        db.add(
            LecturetteTranscriptCache(
                audio_hash=audio_hash,
                model=stt.model,
                transcript_text=stt.text,
                language=stt.language,
                segments=stt.segments,
                duration_seconds=duration_seconds or None,
            )
        )
        db.commit()

    return {"text": stt.text, "model": stt.model, "cached": False}


class _TurnItem(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    answer: str = Field(min_length=1, max_length=8000)
    stage: str = ""


class _RandomStartIn(BaseModel):
    exclude_questions: list[str] = Field(default_factory=list, max_length=40)
    exclude_stages: list[str] = Field(default_factory=list, max_length=20)


class _RandomFollowupIn(BaseModel):
    turns: list[_TurnItem] = Field(min_length=1, max_length=6)
    exclude_questions: list[str] = Field(default_factory=list, max_length=40)


class _CiqQuestionItem(BaseModel):
    index: int
    topic: str = ""
    text: str


class _CiqEvaluateIn(BaseModel):
    questions: list[_CiqQuestionItem] = Field(min_length=1, max_length=20)
    answer_text: str = Field(min_length=4, max_length=16000)


def _require_piq_pro(
    db: Session, current_user: User
) -> tuple[PIQProfile | None, CandidateProfile | None]:
    if not is_pro_active(db, current_user.id):
        settings = get_settings()
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"Live PIQ interview sessions are part of Pro "
                f"(₹{settings.pro_price_inr} for {settings.pro_pass_days} days)."
            ),
        )
    piq = db.scalar(select(PIQProfile).where(PIQProfile.user_id == current_user.id))
    profile = db.scalar(
        select(CandidateProfile).where(CandidateProfile.user_id == current_user.id)
    )
    return piq, profile


@router.post("/piq-session/random/start")
def start_random_piq_session(
    request: Request,
    payload: _RandomStartIn | None = Body(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Generate a non-repeating PIQ-grounded opening question across SSB IO categories."""
    enforce_rate_limit(
        request,
        bucket="interview_piq_session",
        max_requests=30,
        window_seconds=300,
        user_id=str(current_user.id),
    )
    piq, profile = _require_piq_pro(db, current_user)

    from app.database.models.screening import SavedAttempt

    recent_saved = db.scalars(
        select(SavedAttempt)
        .where(SavedAttempt.user_id == current_user.id, SavedAttempt.kind == "piq_random")
        .order_by(desc(SavedAttempt.created_at))
        .limit(25)
    ).all()

    seen_questions: list[str] = []
    seen_stages: list[str] = []
    for row in recent_saved:
        turns = (row.payload or {}).get("turns") if isinstance(row.payload, dict) else None
        if isinstance(turns, list) and turns:
            first = turns[0]
            if isinstance(first, dict):
                q_text = str(first.get("question") or "").strip()
                st = str(first.get("stage") or "").strip()
                if q_text and q_text not in seen_questions:
                    seen_questions.append(q_text)
                if st and st not in seen_stages:
                    seen_stages.append(st)

    if payload:
        for q_text in payload.exclude_questions:
            cleaned = q_text.strip()
            if cleaned and cleaned not in seen_questions:
                seen_questions.append(cleaned)
        for st in payload.exclude_stages:
            cleaned = st.strip()
            if cleaned and cleaned not in seen_stages:
                seen_stages.append(cleaned)

    try:
        return generate_random_opening_question(
            education_summary=piq.education_summary if piq else None,
            activities_and_sports=piq.activities_and_sports if piq else None,
            responsibilities_held=piq.responsibilities_held if piq else None,
            achievements=piq.achievements if piq else None,
            target_entry=profile.target_entry if profile else None,
            attempt_status=profile.attempt_status if profile else None,
            exclude_questions=seen_questions,
            exclude_stages=seen_stages,
        )
    except LLMProviderError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc


@router.post("/piq-session/random/followup")
def next_random_piq_followup(
    payload: _RandomFollowupIn,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Generate the next on-the-spot follow-up question based on previous Q&A turns."""
    enforce_rate_limit(
        request,
        bucket="interview_piq_session",
        max_requests=40,
        window_seconds=300,
        user_id=str(current_user.id),
    )
    piq, profile = _require_piq_pro(db, current_user)
    try:
        return generate_adaptive_followup(
            turns=[t.model_dump() for t in payload.turns],
            education_summary=piq.education_summary if piq else None,
            activities_and_sports=piq.activities_and_sports if piq else None,
            responsibilities_held=piq.responsibilities_held if piq else None,
            achievements=piq.achievements if piq else None,
            target_entry=profile.target_entry if profile else None,
            attempt_status=profile.attempt_status if profile else None,
            exclude_questions=payload.exclude_questions,
        )
    except (ValueError, LLMProviderError) as exc:
        code = status.HTTP_400_BAD_REQUEST if isinstance(exc, ValueError) else status.HTTP_503_SERVICE_UNAVAILABLE
        raise HTTPException(status_code=code, detail=str(exc)) from exc


@router.post("/piq-session/random/evaluate")
def evaluate_random_piq_session(
    payload: _RandomFollowupIn,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Evaluate the completed random adaptive interview sequence."""
    enforce_rate_limit(
        request,
        bucket="interview_piq_session",
        max_requests=20,
        window_seconds=300,
        user_id=str(current_user.id),
    )
    piq, _ = _require_piq_pro(db, current_user)
    try:
        result = evaluate_random_session(
            turns=[t.model_dump() for t in payload.turns],
            education_summary=piq.education_summary if piq else None,
            activities_and_sports=piq.activities_and_sports if piq else None,
            responsibilities_held=piq.responsibilities_held if piq else None,
            achievements=piq.achievements if piq else None,
        )
    except (ValueError, LLMProviderError) as exc:
        code = status.HTTP_400_BAD_REQUEST if isinstance(exc, ValueError) else status.HTTP_503_SERVICE_UNAVAILABLE
        raise HTTPException(status_code=code, detail=str(exc)) from exc

    from app.database.models.screening import SavedAttempt

    saved = SavedAttempt(
        user_id=current_user.id,
        kind="piq_random",
        title=f"PIQ Adaptive Interview ({len(payload.turns)} Qs)",
        summary=str(result.get("summary") or result.get("overall_feedback") or "")[:480],
        payload={"turns": [t.model_dump() for t in payload.turns]},
        result=result if isinstance(result, dict) else {"value": result},
    )
    db.add(saved)
    db.commit()
    db.refresh(saved)
    if isinstance(result, dict):
        result["attempt_id"] = str(saved.id)
    return result


@router.post("/piq-session/ciq/start")
def start_ciq_piq_session(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Generate a 10-15 question linked CIQ sequence for authoritative voice dictation."""
    enforce_rate_limit(
        request,
        bucket="interview_piq_session",
        max_requests=20,
        window_seconds=300,
        user_id=str(current_user.id),
    )
    piq, profile = _require_piq_pro(db, current_user)
    try:
        return generate_ciq_sequence(
            education_summary=piq.education_summary if piq else None,
            activities_and_sports=piq.activities_and_sports if piq else None,
            responsibilities_held=piq.responsibilities_held if piq else None,
            achievements=piq.achievements if piq else None,
            target_entry=profile.target_entry if profile else None,
            attempt_status=profile.attempt_status if profile else None,
        )
    except LLMProviderError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc


_TTS_LOCKED_DEFAULT_VOICE = "en-IN-PrabhatNeural"
_TTS_INDIAN_FALLBACK_VOICES = (
    "en-IN-PrabhatNeural",
    "en-IN-NeerjaNeural",
    "en-IN-NeerjaExpressiveNeural",
)
_TTS_LOCKED_PITCH = "-8Hz"
_TTS_LOCKED_RATE = "+8%"
_TTS_CACHE: OrderedDict[tuple[str, str, str, str], bytes] = OrderedDict()
_TTS_CACHE_MAX = 64
_TTS_ACTIVE_VOICE = _TTS_LOCKED_DEFAULT_VOICE


async def _synthesize_indian_voice(text: str, voice: str, rate: str, pitch: str) -> bytes:
    import edge_tts

    audio_parts: list[bytes] = []
    communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch)
    async for chunk in communicate.stream():
        if chunk.get("type") == "audio" and chunk.get("data"):
            audio_parts.append(chunk["data"])
    return b"".join(audio_parts)


class _InterviewTtsIn(BaseModel):
    text: str = Field(min_length=1, max_length=1500)
    voice: str = _TTS_LOCKED_DEFAULT_VOICE
    pitch: str = "-8Hz"
    rate: str = "+8%"


@router.post("/tts")
async def synthesize_interview_voice(
    payload: _InterviewTtsIn,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Synthesize authoritative SSB Interviewing Officer speech using edge-tts."""
    enforce_rate_limit(
        request,
        bucket="interview_tts",
        max_requests=90,
        window_seconds=300,
        user_id=str(current_user.id),
    )
    _require_piq_pro(db, current_user)

    global _TTS_ACTIVE_VOICE

    text = payload.text.strip()
    pitch = _TTS_LOCKED_PITCH
    rate = _TTS_LOCKED_RATE
    voice_order = [_TTS_ACTIVE_VOICE, *_TTS_INDIAN_FALLBACK_VOICES]
    tried: list[str] = []
    last_error = "Voice synthesis returned empty audio."

    for voice in voice_order:
        if voice in tried:
            continue
        tried.append(voice)
        cache_key = (hashlib.sha256(text.encode("utf-8")).hexdigest(), voice, rate, pitch)
        cached = _TTS_CACHE.get(cache_key)
        if cached:
            _TTS_CACHE.move_to_end(cache_key)
            _TTS_ACTIVE_VOICE = voice
            return Response(
                content=cached,
                media_type="audio/mpeg",
                headers={
                    "Cache-Control": "private, max-age=3600",
                    "X-Reflect-Voice": voice,
                },
            )
        try:
            audio_bytes = await _synthesize_indian_voice(text, voice, rate, pitch)
        except Exception as exc:
            last_error = str(exc)
            continue
        if not audio_bytes:
            continue
        _TTS_ACTIVE_VOICE = voice
        _TTS_CACHE[cache_key] = audio_bytes
        _TTS_CACHE.move_to_end(cache_key)
        while len(_TTS_CACHE) > _TTS_CACHE_MAX:
            _TTS_CACHE.popitem(last=False)
        return Response(
            content=audio_bytes,
            media_type="audio/mpeg",
            headers={
                "Cache-Control": "private, max-age=3600",
                "X-Reflect-Voice": voice,
            },
        )

    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail=f"Voice synthesis unavailable: {last_error}",
    )


@router.post("/piq-session/ciq/evaluate")
def evaluate_ciq_piq_session(
    payload: _CiqEvaluateIn,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Evaluate a CIQ response for answer order, missed items, and 5 targeted follow-ups."""
    enforce_rate_limit(
        request,
        bucket="interview_piq_session",
        max_requests=20,
        window_seconds=300,
        user_id=str(current_user.id),
    )
    _require_piq_pro(db, current_user)
    try:
        result = evaluate_ciq_response(
            questions=[q.model_dump() for q in payload.questions],
            answer_text=payload.answer_text,
        )
    except (ValueError, LLMProviderError) as exc:
        code = status.HTTP_400_BAD_REQUEST if isinstance(exc, ValueError) else status.HTTP_503_SERVICE_UNAVAILABLE
        raise HTTPException(status_code=code, detail=str(exc)) from exc

    from app.database.models.screening import SavedAttempt

    saved = SavedAttempt(
        user_id=current_user.id,
        kind="piq_ciq",
        title=f"PIQ CIQ Interview ({len(payload.questions)} Qs)",
        summary=str(result.get("summary") or result.get("overall_feedback") or "")[:480],
        payload={
            "questions": [q.model_dump() for q in payload.questions],
            "answer_text": payload.answer_text,
        },
        result=result if isinstance(result, dict) else {"value": result},
    )
    db.add(saved)
    db.commit()
    db.refresh(saved)
    if isinstance(result, dict):
        result["attempt_id"] = str(saved.id)
    return result
