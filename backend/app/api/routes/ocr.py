import gc
import json
import threading

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app.core.security import get_current_user
from app.database.models.identity import User
from app.ocr.service import (
    OCREngineError,
    extract_booklet_from_pdf,
    extract_text_from_image,
    extract_text_from_pdf,
    iter_booklet_pages_from_pdf,
)

router = APIRouter(prefix="/api/v1/ocr", tags=["OCR Engine"])

# Cap simultaneous heavy PDF/image OCR jobs so low-memory instances queue safely instead of OOM-crashing
_OCR_SEMAPHORE = threading.Semaphore(2)

ALLOWED_OCR_EXTENSIONS = {".pdf", ".jpg", ".jpeg", ".png", ".webp"}
MAX_OCR_UPLOAD_BYTES = 25 * 1024 * 1024


class OCRExtractResponse(BaseModel):
    extracted_text: str
    engine: str


class OCRBookletResponse(BaseModel):
    tat: dict[str, str]
    wat: dict[str, str]
    srt: dict[str, str]
    sdt: dict[str, str]
    engine: str
    pages_processed: int


@router.post("/extract-booklet", response_model=OCRBookletResponse)
async def extract_full_booklet_pdf(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
) -> OCRBookletResponse:
    """Extract structured numbered responses (TAT, WAT, SRT, SDT) from an uploaded booklet PDF."""
    _ = current_user
    filename = file.filename or "booklet.pdf"
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please upload a PDF file (.pdf) for full booklet extraction.",
        )
    raw = await file.read()
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded PDF file is empty.",
        )
    if len(raw) > MAX_OCR_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Uploaded PDF exceeds the 25 MB limit.",
        )
    try:
        with _OCR_SEMAPHORE:
            result = extract_booklet_from_pdf(raw)
    except OCREngineError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    finally:
        gc.collect()

    return OCRBookletResponse(**result)


@router.post("/extract-booklet-stream")
async def extract_full_booklet_pdf_stream(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
) -> StreamingResponse:
    """Stream per-page NDJSON extractions so the UI fills boxes dynamically while remaining pages process."""
    _ = current_user
    filename = file.filename or "booklet.pdf"
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please upload a PDF file (.pdf) for full booklet extraction.",
        )
    raw = await file.read()
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded PDF file is empty.",
        )
    if len(raw) > MAX_OCR_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Uploaded PDF exceeds the 25 MB limit.",
        )

    def _ndjson_generator():
        acquired = False
        try:
            while not _OCR_SEMAPHORE.acquire(timeout=5):
                yield json.dumps({"status": "queued"}) + "\n"
            acquired = True
            for event in iter_booklet_pages_from_pdf(raw):
                yield json.dumps(event) + "\n"
        except OCREngineError as exc:
            yield json.dumps({"error": str(exc)}) + "\n"
        finally:
            if acquired:
                _OCR_SEMAPHORE.release()
            gc.collect()

    return StreamingResponse(
        _ndjson_generator(),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/extract", response_model=OCRExtractResponse)
async def extract_handwritten_sheet(
    file: UploadFile = File(...),
    test_type: str | None = Form(default=None),
    current_user: User = Depends(get_current_user),
) -> OCRExtractResponse:
    """Extract handwritten or printed responses from an uploaded SSB answer sheet photo."""
    _ = current_user
    filename = file.filename or "sheet.png"
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in ALLOWED_OCR_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported format. Upload PDF, JPG, JPEG, PNG, or WEBP.",
        )

    raw = await file.read()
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

    try:
        with _OCR_SEMAPHORE:
            if ext == ".pdf":
                result = extract_text_from_pdf(raw, test_type=test_type)
            else:
                result = extract_text_from_image(raw, filename=filename, test_type=test_type)
    except OCREngineError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    finally:
        gc.collect()

    return OCRExtractResponse(
        extracted_text=result["extracted_text"],
        engine=result["engine"],
    )
