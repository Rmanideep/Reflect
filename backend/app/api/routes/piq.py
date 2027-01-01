from datetime import datetime, timezone
from pathlib import Path
from typing import Literal
import uuid

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.api.routes.ocr import _ocr_semaphore
from app.core.account_guards import require_verified_email
from app.core.rate_limit import enforce_rate_limit
from app.core.security import get_current_user
from app.database.connection import get_db
from app.database.models.identity import PIQProfile, User
from app.ocr.service import extract_piq_fields_from_pdf

router = APIRouter(prefix="/api/v1/piq", tags=["PIQ Profile"])

BACKEND_ROOT = Path(__file__).resolve().parents[3]
PIQ_UPLOAD_DIR = BACKEND_ROOT / "data" / "uploads" / "piq"
MAX_PDF_BYTES = 10 * 1024 * 1024  # 10 MB


class PIQUpsertRequest(BaseModel):
    """Optional structured PIQ payload. Self-reported and unverified by design."""

    education_summary: str | None = None
    activities_and_sports: str | None = None
    responsibilities_held: str | None = None
    achievements: str | None = None
    structured_data: dict | None = None


class PIQProfileOut(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    piq_file_name: str | None = None
    piq_uploaded_at: datetime | None = None
    education_summary: str | None = None
    activities_and_sports: str | None = None
    responsibilities_held: str | None = None
    achievements: str | None = None
    structured_data: dict | None = None
    is_self_reported: Literal[True] = True
    is_verified: Literal[False] = False
    updated_at: datetime


@router.get("", response_model=PIQProfileOut)
def get_piq(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PIQProfileOut:
    """Retrieve the authenticated candidate's PIQ profile."""
    piq = db.scalar(select(PIQProfile).where(PIQProfile.user_id == current_user.id))
    if piq is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="PIQ profile has not been uploaded yet.",
        )
    return _to_piq_out(piq)


@router.get("/file")
def get_piq_pdf_file(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    """Serve the authenticated candidate's uploaded PIQ PDF inline."""
    piq = db.scalar(select(PIQProfile).where(PIQProfile.user_id == current_user.id))
    if piq is None or not piq.piq_file_path:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="PIQ PDF has not been uploaded yet.",
        )
    file_path = Path(piq.piq_file_path)
    if not file_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Uploaded PIQ PDF file was not found on disk.",
        )
    return FileResponse(
        path=file_path,
        media_type="application/pdf",
        filename=piq.piq_file_name or "piq_form.pdf",
        content_disposition_type="inline",
    )


@router.post("/upload", response_model=PIQProfileOut)
async def upload_piq_pdf(
    request: Request,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PIQProfileOut:
    """Upload a candidate's PIQ form as a PDF file."""
    require_verified_email(current_user)
    enforce_rate_limit(
        request,
        bucket="piq_upload",
        max_requests=6,
        window_seconds=3600,
        user_id=str(current_user.id),
    )
    filename = Path(file.filename or "piq.pdf").name
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PDF files (.pdf) are accepted for PIQ upload.",
        )

    content = await file.read(10 * 1024 * 1024 + 1)
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="PIQ PDF exceeds the 10 MB limit. Please upload a smaller file.",
        )
    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded PDF file is empty.",
        )
    if len(content) > MAX_PDF_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="PIQ PDF exceeds the 10 MB size limit.",
        )
    if not content.startswith(b"%PDF"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid PDF file header.",
        )

    def _save_and_extract() -> dict[str, str | None]:
        user_dir.mkdir(parents=True, exist_ok=True)
        dest_path.write_bytes(content)
        try:
            with _ocr_semaphore():
                return extract_piq_fields_from_pdf(content)
        except Exception:
            return {}

    user_dir = PIQ_UPLOAD_DIR / str(current_user.id)
    dest_path = user_dir / "piq_form.pdf"
    extracted_fields = await run_in_threadpool(_save_and_extract)

    now = datetime.now(timezone.utc)
    piq = db.scalar(select(PIQProfile).where(PIQProfile.user_id == current_user.id))
    if piq is None:
        piq = PIQProfile(
            user_id=current_user.id,
            piq_file_name=filename,
            piq_file_path=str(dest_path),
            piq_uploaded_at=now,
            education_summary=extracted_fields.get("education_summary"),
            activities_and_sports=extracted_fields.get("activities_and_sports"),
            responsibilities_held=extracted_fields.get("responsibilities_held"),
            achievements=extracted_fields.get("achievements"),
            is_self_reported=True,
            is_verified=False,
        )
        db.add(piq)
    else:
        piq.piq_file_name = filename
        piq.piq_file_path = str(dest_path)
        piq.piq_uploaded_at = now
        if extracted_fields.get("education_summary"):
            piq.education_summary = extracted_fields["education_summary"]
        if extracted_fields.get("activities_and_sports"):
            piq.activities_and_sports = extracted_fields["activities_and_sports"]
        if extracted_fields.get("responsibilities_held"):
            piq.responsibilities_held = extracted_fields["responsibilities_held"]
        if extracted_fields.get("achievements"):
            piq.achievements = extracted_fields["achievements"]
        piq.is_self_reported = True
        piq.is_verified = False

    db.commit()
    db.refresh(piq)
    return _to_piq_out(piq)


@router.put("", response_model=PIQProfileOut)
def upsert_piq(
    payload: PIQUpsertRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PIQProfileOut:
    """Create or update optional structured PIQ fields."""
    piq = db.scalar(select(PIQProfile).where(PIQProfile.user_id == current_user.id))
    if piq is None:
        piq = PIQProfile(
            user_id=current_user.id,
            education_summary=payload.education_summary,
            activities_and_sports=payload.activities_and_sports,
            responsibilities_held=payload.responsibilities_held,
            achievements=payload.achievements,
            structured_data=payload.structured_data,
            is_self_reported=True,
            is_verified=False,
        )
        db.add(piq)
    else:
        piq.education_summary = payload.education_summary
        piq.activities_and_sports = payload.activities_and_sports
        piq.responsibilities_held = payload.responsibilities_held
        piq.achievements = payload.achievements
        piq.structured_data = payload.structured_data
        piq.is_self_reported = True
        piq.is_verified = False

    db.commit()
    db.refresh(piq)
    return _to_piq_out(piq)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
def delete_piq(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Remove the candidate's uploaded PIQ PDF and profile record."""
    piq = db.scalar(select(PIQProfile).where(PIQProfile.user_id == current_user.id))
    if piq is not None:
        if piq.piq_file_path:
            p = Path(piq.piq_file_path)
            if p.is_file():
                p.unlink()
        db.delete(piq)
        db.commit()


def _to_piq_out(piq: PIQProfile) -> PIQProfileOut:
    return PIQProfileOut(
        id=piq.id,
        user_id=piq.user_id,
        piq_file_name=piq.piq_file_name,
        piq_uploaded_at=piq.piq_uploaded_at,
        education_summary=piq.education_summary,
        activities_and_sports=piq.activities_and_sports,
        responsibilities_held=piq.responsibilities_held,
        achievements=piq.achievements,
        structured_data=piq.structured_data,
        is_self_reported=True,
        is_verified=False,
        updated_at=piq.updated_at,
    )
