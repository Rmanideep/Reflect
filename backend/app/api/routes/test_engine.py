import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.test_engine import service
from app.test_engine.schemas import (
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


@router.get("/media/tat", response_model=list[TatMediaFile])
def list_tat_media(db: Session = Depends(get_db)) -> list[TatMediaFile]:
    """List local TAT images in backend/data/stimuli/tat/ and their annotation status."""
    return service.list_tat_media_files(db=db)


@router.get("/stimuli", response_model=list[StimulusOut])
def get_stimuli(
    test_type: TestCode | None = Query(default=None),
    set_label: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[StimulusOut]:
    """List stored stimuli (TAT, WAT, SRT, SDT)."""
    return service.list_stimuli(db, test_type=test_type, set_label=set_label)


@router.post("/stimuli", response_model=StimulusOut, status_code=status.HTTP_201_CREATED)
def create_stimulus(
    payload: StimulusCreate,
    db: Session = Depends(get_db),
) -> StimulusOut:
    """Create or annotate a stimulus item."""
    return service.create_stimulus(db, payload)


@router.patch("/stimuli/{stimulus_id}", response_model=StimulusOut)
def update_stimulus(
    stimulus_id: uuid.UUID,
    payload: StimulusUpdate,
    db: Session = Depends(get_db),
) -> StimulusOut:
    """Update an existing stimulus or its annotation tags."""
    try:
        return service.update_stimulus(db, stimulus_id, payload)
    except service.TestEngineError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.delete("/stimuli/{stimulus_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_stimulus(
    stimulus_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> None:
    """Delete a stimulus item."""
    try:
        service.delete_stimulus(db, stimulus_id)
    except service.TestEngineError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/sessions", response_model=SessionOut, status_code=status.HTTP_201_CREATED)
def start_session(
    payload: SessionCreateRequest,
    db: Session = Depends(get_db),
) -> SessionOut:
    """Start a new test session for TAT, WAT, SRT, or SDT."""
    try:
        return service.create_test_session(db, payload)
    except service.TestEngineError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/sessions/{session_id}", response_model=SessionOut)
def get_session(
    session_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> SessionOut:
    """Retrieve test session state and ordered stimuli."""
    try:
        return service.get_test_session(db, session_id)
    except service.TestEngineError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/sessions/{session_id}/responses", response_model=ResponseSubmitOut)
def submit_response(
    session_id: uuid.UUID,
    payload: ResponseSubmitRequest,
    db: Session = Depends(get_db),
) -> ResponseSubmitOut:
    """Capture a candidate's typed response for a session item."""
    try:
        return service.submit_session_response(db, session_id, payload)
    except service.TestEngineError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/sessions/{session_id}/complete", response_model=SessionOut)
def complete_session(
    session_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> SessionOut:
    """Mark a test session as completed."""
    try:
        return service.complete_test_session(db, session_id)
    except service.TestEngineError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/sessions/{session_id}/export", response_model=SessionExportOut)
def export_session(
    session_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> SessionExportOut:
    """Export captured responses in a decoupled contract for the Evaluation Engine."""
    try:
        return service.export_session_for_evaluation(db, session_id)
    except service.TestEngineError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
