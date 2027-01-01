from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import AsyncIterator

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy import update
from sqlalchemy.orm import Session
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.auth import router as auth_router
from app.api.routes.billing import router as billing_router
from app.api.routes.battery_progress import router as battery_progress_router
from app.api.routes.evaluations import router as evaluations_router
from app.api.routes.interview import router as interview_router
from app.api.routes.lecturette import router as lecturette_router
from app.api.routes.ocr import router as ocr_router
from app.api.routes.piq import router as piq_router
from app.api.routes.practice import router as practice_router
from app.api.routes.reports import router as reports_router
from app.api.routes.screening import router as screening_router
from app.api.routes.test_engine import router as test_engine_router
from app.core.config import get_settings
from app.core.logging import configure_logging
from app.database.base import Base
from app.database.connection import SessionLocal, engine
import app.database.models  # noqa: F401
from app.database.models.practice import EvaluationRequest, PracticeAnalysis
from app.database.schema_patches import add_missing_columns
from app.test_engine.service import seed_annotated_stimuli_if_empty


def fail_interrupted_jobs(db: Session) -> int:
    """Background jobs die with the process, so anything still pending at startup will never finish."""
    now = datetime.now(timezone.utc)
    message = "The server restarted while this was running. Please submit again; no credit was used."
    count = 0
    for model in (EvaluationRequest, PracticeAnalysis):
        result = db.execute(
            update(model)
            .where(model.status == "pending")
            .values(status="failed", error_message=message, completed_at=now)
        )
        count += result.rowcount or 0
    db.commit()
    return count


def create_app() -> FastAPI:
    """Create and configure the Reflect FastAPI application."""
    settings = get_settings()
    logger = configure_logging(settings.log_level)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        Base.metadata.create_all(bind=engine)
        add_missing_columns(engine)
        with SessionLocal() as db:
            seeded = seed_annotated_stimuli_if_empty(db)
            if seeded:
                logger.info("Seeded annotated stimuli on startup: %s", seeded)
            interrupted = fail_interrupted_jobs(db)
            if interrupted:
                logger.warning(
                    "Marked %s interrupted evaluation/practice job(s) as failed.",
                    interrupted,
                )
        yield

    # Hide the schema and interactive docs on the public production host.
    docs_urls = (
        {"docs_url": None, "redoc_url": None, "openapi_url": None}
        if settings.environment == "production"
        else {}
    )
    application = FastAPI(
        title=settings.app_name,
        description=settings.app_description,
        version=settings.app_version,
        lifespan=lifespan,
        **docs_urls,
    )

    import os

    frontend_url = os.getenv("FRONTEND_URL", "").strip().rstrip("/")
    if settings.environment == "production":
        # Only the real site may call the API from a browser. Same-origin
        # Cloudflare Workers / Next.js rewrites do not need CORS. No wildcard origins.
        cors_origins = [frontend_url] if frontend_url else []
    else:
        cors_origins = [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ]
        if frontend_url and frontend_url not in cors_origins:
            cors_origins.append(frontend_url)

    application.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    tat_media_dir = Path(__file__).resolve().parents[1] / "data" / "annotated" / "tat"
    tat_media_dir.mkdir(parents=True, exist_ok=True)
    allowed_tat_suffixes = {".jpg", ".jpeg", ".png", ".webp"}

    @application.get("/media/tat/{filename}", include_in_schema=False)
    def tat_media(filename: str) -> FileResponse:
        safe_name = Path(filename).name
        suffix = Path(safe_name).suffix.lower()
        if safe_name != filename or suffix not in allowed_tat_suffixes:
            raise HTTPException(status_code=404, detail="Not found.")
        path = (tat_media_dir / safe_name).resolve()
        try:
            path.relative_to(tat_media_dir.resolve())
        except ValueError as exc:
            raise HTTPException(status_code=404, detail="Not found.") from exc
        if not path.is_file():
            raise HTTPException(status_code=404, detail="Not found.")
        media_types = {
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".png": "image/png",
            ".webp": "image/webp",
        }
        return FileResponse(
            path,
            media_type=media_types[suffix],
            headers={"Cache-Control": "public, max-age=31536000, immutable"},
        )

    @application.get("/", tags=["System"])
    def home() -> dict[str, str]:
        return {
            "message": "Welcome to Reflect API",
            "status": "running",
            "version": settings.app_version,
        }

    @application.get("/health", tags=["System"])
    def health_check() -> dict[str, str]:
        return {"status": "healthy"}

    application.include_router(auth_router)
    application.include_router(billing_router)
    application.include_router(piq_router)
    application.include_router(test_engine_router)
    application.include_router(battery_progress_router)
    application.include_router(evaluations_router)
    application.include_router(interview_router)
    application.include_router(lecturette_router)
    application.include_router(screening_router)
    application.include_router(ocr_router)
    application.include_router(reports_router)
    application.include_router(practice_router)

    logger.info(
        "Initialized %s v%s (%s)",
        settings.app_name,
        settings.app_version,
        settings.environment,
    )
    return application


app = create_app()
