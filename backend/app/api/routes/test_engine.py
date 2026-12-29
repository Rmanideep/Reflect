import hmac
import uuid

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import _bearer_scheme, get_current_user
from app.database.connection import get_db
from app.database.models.test_engine import TestSession
from app.test_engine import service
from app.test_engine.schemas import (
    BatchResponsesSubmitOut,
    BatchResponsesSubmitRequest,
    ResponseSubmitOut,
    ResponseSubmitRequest,
    SessionCreateRequest,
    SessionExportOut,
    SessionOut,
    StimulusCreate,
    StimulusOut,
    StimulusUpdate,
    TatMediaFile,
    TestCode,
)

router = APIRouter(prefix="/api/v1/test-engine", tags=["Test Engine & Annotation"])


def _require_admin_in_prod(x_admin_secret: str | None) -> None:
    """Block unauthenticated stimuli mutations in production."""
    settings = get_settings()
    if settings.environment != "production":
        return
    if not settings.admin_secret:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Stimuli modification is disabled in production.",
        )
    if not x_admin_secret or not hmac.compare_digest(x_admin_secret, settings.admin_secret):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid admin secret.",
        )


def _require_session_owner_in_prod(
    db: Session,
    credentials: HTTPAuthorizationCredentials | None,
    session_id: uuid.UUID | None = None,
    target_user_id: uuid.UUID | None = None,
) -> None:
    """Enforce authenticated user & session ownership in production."""
    if get_settings().environment != "production":
        return
    current_user = get_current_user(credentials=credentials, db=db)
    if target_user_id is not None and target_user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot create a session for another user.",
        )
    if session_id is not None:
        session = db.get(TestSession, session_id)
        if session is None or session.user_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Test session not found.",
            )


@router.get("/media/tat", response_model=list[TatMediaFile])
def list_tat_media(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> list[TatMediaFile]:
    """List local TAT images and their annotation status. Requires a logged-in user in production."""
    if get_settings().environment == "production":
        get_current_user(credentials=credentials, db=db)
    return service.list_tat_media_files(db=db)


@router.get("/stimuli", response_model=list[StimulusOut])
def get_stimuli(
    test_type: TestCode | None = Query(default=None),
    set_label: str | None = Query(default=None),
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> list[StimulusOut]:
    """List stored stimuli. Requires a logged-in user in production so the question bank is not public."""
    if get_settings().environment == "production":
        get_current_user(credentials=credentials, db=db)
    return service.list_stimuli(db, test_type=test_type, set_label=set_label)


@router.post("/stimuli", response_model=StimulusOut, status_code=status.HTTP_201_CREATED)
def create_stimulus(
    payload: StimulusCreate,
    x_admin_secret: str | None = Header(default=None, alias="X-Admin-Secret"),
    db: Session = Depends(get_db),
) -> StimulusOut:
    """Create or annotate a stimulus item."""
    _require_admin_in_prod(x_admin_secret)
    return service.create_stimulus(db, payload)


@router.patch("/stimuli/{stimulus_id}", response_model=StimulusOut)
def update_stimulus(
    stimulus_id: uuid.UUID,
    payload: StimulusUpdate,
    x_admin_secret: str | None = Header(default=None, alias="X-Admin-Secret"),
    db: Session = Depends(get_db),
) -> StimulusOut:
    """Update an existing stimulus or its annotation tags."""
    _require_admin_in_prod(x_admin_secret)
    try:
        return service.update_stimulus(db, stimulus_id, payload)
    except service.TestEngineError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.delete("/stimuli/{stimulus_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_stimulus(
    stimulus_id: uuid.UUID,
    x_admin_secret: str | None = Header(default=None, alias="X-Admin-Secret"),
    db: Session = Depends(get_db),
) -> None:
    """Delete a stimulus item."""
    _require_admin_in_prod(x_admin_secret)
    try:
        service.delete_stimulus(db, stimulus_id)
    except service.TestEngineError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/sessions", response_model=SessionOut, status_code=status.HTTP_201_CREATED)
def start_session(
    payload: SessionCreateRequest,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> SessionOut:
    """Start a new test session for TAT, WAT, SRT, or SDT."""
    _require_session_owner_in_prod(db, credentials, target_user_id=payload.user_id)
    try:
        return service.create_test_session(db, payload)
    except service.ProfileIncompleteError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
            headers={"X-Missing-Profile-Fields": ",".join(exc.missing_fields)},
        ) from exc
    except service.TestEngineError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/sessions/{session_id}", response_model=SessionOut)
def get_session(
    session_id: uuid.UUID,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> SessionOut:
    """Retrieve test session state and ordered stimuli."""
    _require_session_owner_in_prod(db, credentials, session_id=session_id)
    try:
        return service.get_test_session(db, session_id)
    except service.TestEngineError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/sessions/{session_id}/responses", response_model=ResponseSubmitOut)
def submit_response(
    session_id: uuid.UUID,
    payload: ResponseSubmitRequest,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> ResponseSubmitOut:
    """Capture a candidate's typed response for a session item."""
    _require_session_owner_in_prod(db, credentials, session_id=session_id)
    try:
        return service.submit_session_response(db, session_id, payload)
    except service.TestEngineError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/sessions/{session_id}/responses/batch", response_model=BatchResponsesSubmitOut)
def submit_responses_batch(
    session_id: uuid.UUID,
    payload: BatchResponsesSubmitRequest,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> BatchResponsesSubmitOut:
    """Batch upsert candidate responses for a session in a single transaction."""
    _require_session_owner_in_prod(db, credentials, session_id=session_id)
    try:
        return service.submit_session_responses_batch(db, session_id, payload)
    except service.TestEngineError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/sessions/{session_id}/complete", response_model=SessionOut)
def complete_session(
    session_id: uuid.UUID,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> SessionOut:
    """Mark a test session as completed."""
    _require_session_owner_in_prod(db, credentials, session_id=session_id)
    try:
        return service.complete_test_session(db, session_id)
    except service.TestEngineError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/sessions/{session_id}/export", response_model=SessionExportOut)
def export_session(
    session_id: uuid.UUID,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> SessionExportOut:
    """Export captured responses in a decoupled contract for the Evaluation Engine."""
    _require_session_owner_in_prod(db, credentials, session_id=session_id)
    try:
        return service.export_session_for_evaluation(db, session_id)
    except service.TestEngineError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
