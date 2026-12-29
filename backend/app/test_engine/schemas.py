from datetime import datetime
from typing import Literal
import uuid

from pydantic import BaseModel, Field


TestCode = Literal["TAT", "WAT", "SRT", "SDT"]


class StimulusCreate(BaseModel):
    """Create a stimulus item (TAT image, WAT word, SRT situation, or SDT prompt)."""

    test_type: TestCode
    prompt_text: str | None = Field(default=None, description="Word, situation, SDT prompt, or TAT scene note")
    media_url: str | None = Field(default=None, description="Relative URL e.g. /media/tat/img01.jpg")
    set_label: str | None = Field(default=None, max_length=64)
    default_duration_seconds: int | None = Field(default=None, ge=1)
    annotation_tags: dict[str, str] | None = Field(
        default=None,
        description="Structured tags e.g. {'tone': 'moderate'} or {'clarity': 'hazy'}",
    )
    notes: str | None = None
    is_active: bool = True


class StimulusUpdate(BaseModel):
    """Update stimulus metadata or annotation tags."""

    prompt_text: str | None = None
    media_url: str | None = None
    set_label: str | None = None
    default_duration_seconds: int | None = Field(default=None, ge=1)
    annotation_tags: dict[str, str] | None = None
    notes: str | None = None
    is_active: bool | None = None


class StimulusOut(BaseModel):
    """Serialized stimulus item."""

    id: uuid.UUID
    test_type: TestCode
    prompt_text: str | None = None
    media_url: str | None = None
    set_label: str | None = None
    default_duration_seconds: int | None = None
    annotation_tags: dict[str, str] | None = None
    notes: str | None = None
    is_active: bool
    created_at: datetime


class TatMediaFile(BaseModel):
    """Local TAT image file discovered in backend/data/stimuli/tat/."""

    filename: str
    url: str
    is_annotated: bool = False
    stimulus_id: uuid.UUID | None = None
    annotation_tags: dict[str, str] | None = None


class SessionCreateRequest(BaseModel):
    """Request to start a new test session."""

    user_id: uuid.UUID
    test_type: TestCode
    mode: Literal["practice", "evaluation"] = "practice"
    item_count: int = Field(default=12, ge=1, le=100)
    set_label: str | None = None
    practice_set: int | None = Field(default=None, ge=1)


class SessionItemOut(BaseModel):
    """Ordered stimulus item inside a test session."""

    session_item_id: uuid.UUID
    sequence_order: int
    stimulus_id: uuid.UUID
    prompt_text: str | None = None
    media_url: str | None = None
    default_duration_seconds: int | None = None
    has_response: bool = False


class SessionOut(BaseModel):
    """Test session state returned by the Test Engine."""

    session_id: uuid.UUID
    user_id: uuid.UUID
    test_type: TestCode
    mode: str
    status: str
    started_at: datetime | None = None
    completed_at: datetime | None = None
    items: list[SessionItemOut] = Field(default_factory=list)


class ResponseSubmitRequest(BaseModel):
    """Candidate response submitted for a single session item."""

    session_item_id: uuid.UUID
    response_text: str = Field(..., min_length=1)
    response_duration_seconds: int | None = Field(default=None, ge=0)


class ResponseSubmitOut(BaseModel):
    """Confirmation of captured response."""

    response_id: uuid.UUID
    session_item_id: uuid.UUID
    submitted_at: datetime


class BatchResponsesSubmitRequest(BaseModel):
    """Batch upsert of candidate responses for a session in one round-trip."""

    responses: list[ResponseSubmitRequest] = Field(..., max_length=120)


class BatchResponsesSubmitOut(BaseModel):
    """Confirmation of batch-saved responses."""

    saved: int
    submitted_at: datetime


class ExportedResponseItem(BaseModel):
    """Decoupled response record exported for the Evaluation Engine."""

    response_id: uuid.UUID
    stimulus_id: str
    stimulus_text: str | None = None
    response_text: str
    response_duration_seconds: int | None = None


class SessionExportOut(BaseModel):
    """Structured TestSessionSubmission payload ready for EvaluationEngine."""

    user_id: uuid.UUID
    session_id: uuid.UUID
    test_type: TestCode
    responses: list[ExportedResponseItem]
