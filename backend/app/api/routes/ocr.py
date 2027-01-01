import gc
import json
import logging
import threading

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

from app.ai.tracing import record_ai_trace
from app.core.account_guards import require_verified_email
from app.core.config import get_settings
from app.core.rate_limit import enforce_rate_limit
from app.core.security import get_current_user
from app.database.connection import SessionLocal
from app.database.models.identity import User
from app.ocr.service import (
    OCREngineError,
    extract_text_from_image,
    extract_text_from_pdf,
    iter_booklet_pages_from_pdf,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/ocr", tags=["OCR Engine"])

_ocr_sem: threading.Semaphore | None = None
_ocr_sem_lock = threading.Lock()


def _ocr_semaphore() -> threading.Semaphore:
    global _ocr_sem
    if _ocr_sem is None:
        with _ocr_sem_lock:
            if _ocr_sem is None:
                _ocr_sem = threading.Semaphore(get_settings().ocr_max_concurrent)
    return _ocr_sem

ALLOWED_OCR_EXTENSIONS = {".pdf", ".jpg", ".jpeg", ".png", ".webp"}
MAX_OCR_UPLOAD_BYTES = 25 * 1024 * 1024


class OCRExtractResponse(BaseModel):
    extracted_text: str
    engine: str


@router.post("/extract-booklet-stream")
async def extract_full_booklet_pdf_stream(
    request: Request,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
) -> StreamingResponse:
    """Stream per-page NDJSON extractions so the UI fills boxes dynamically while remaining pages process."""
    require_verified_email(current_user)
    enforce_rate_limit(
        request,
        bucket="ocr_extract",
        max_requests=12,
        window_seconds=600,
        user_id=str(current_user.id),
    )
    filename = file.filename or "booklet.pdf"
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please upload a PDF file (.pdf) for full booklet extraction.",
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

    def _ndjson_generator():
        acquired = False
        try:
            while not _ocr_semaphore().acquire(timeout=5):
                yield json.dumps({"status": "queued"}) + "\n"
            acquired = True
            for event in iter_booklet_pages_from_pdf(raw):
                try:
                    with SessionLocal() as trace_db:
                        record_ai_trace(
                            trace_db,
                            stage="ocr_booklet_page",
                            status="ok" if event.get("items") else "empty",
                            user_id=current_user.id,
                            provider=str(event.get("engine") or ""),
                            detail={
                                "page": event.get("page"),
                                "section": event.get("section"),
                                "item_count": len(event.get("items") or {}),
                                "review_count": len(event.get("review") or {}),
                            },
                        )
                        trace_db.commit()
                except Exception:
                    logger.exception("Could not persist OCR booklet page trace")
                yield json.dumps(event) + "\n"
        except OCREngineError as exc:
            yield json.dumps({"error": str(exc)}) + "\n"
        finally:
            if acquired:
                _ocr_semaphore().release()
            gc.collect()

    return StreamingResponse(
        _ndjson_generator(),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/extract", response_model=OCRExtractResponse)
async def extract_handwritten_sheet(
    request: Request,
    file: UploadFile = File(...),
    test_type: str | None = Form(default=None),
    current_user: User = Depends(get_current_user),
) -> OCRExtractResponse:
    """Extract handwritten or printed responses from an uploaded SSB answer sheet photo."""
    require_verified_email(current_user)
    enforce_rate_limit(
        request,
        bucket="ocr_extract",
        max_requests=12,
        window_seconds=600,
        user_id=str(current_user.id),
    )
    filename = file.filename or "sheet.png"
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in ALLOWED_OCR_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported format. Upload PDF, JPG, JPEG, PNG, or WEBP.",
        )

    max_bytes = 20 * 1024 * 1024 if ext == ".pdf" else 10 * 1024 * 1024
    raw = await file.read(max_bytes + 1)
    if len(raw) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=(
                "PDF exceeds the 20 MB limit. Please compress or split it."
                if ext == ".pdf"
                else "File exceeds the 10 MB limit. Please upload a smaller image."
            ),
        )
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if len(raw) > MAX_OCR_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Uploaded file exceeds the 25 MB limit.",
        )

    def _run_extract() -> dict[str, str]:
        try:
            with _ocr_semaphore():
                if ext == ".pdf":
                    return extract_text_from_pdf(raw, test_type=test_type)
                return extract_text_from_image(raw, filename=filename, test_type=test_type)
        finally:
            gc.collect()

    try:
        result = await run_in_threadpool(_run_extract)
    except OCREngineError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    return OCRExtractResponse(
        extracted_text=result["extracted_text"],
        engine=result["engine"],
    )
