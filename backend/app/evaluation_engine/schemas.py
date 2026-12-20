from enum import Enum
from typing import Literal
import uuid

from pydantic import BaseModel, Field


class TestTypeCode(str, Enum):
    """Supported SSB psychology test modules."""

    TAT = "TAT"
    WAT = "WAT"
    SRT = "SRT"
    SDT = "SDT"


class ConfidenceLabel(str, Enum):
    """Calibrated uncertainty labels — never use arbitrary numerical percentages."""

    INSUFFICIENT_EVIDENCE = "insufficient_evidence"
    LOW = "low"
    MODERATE = "moderate"
    HIGH = "high"


class EvidenceDirection(str, Enum):
    """Direction of an observation without assigning fake OLQ scores."""

    CONSTRUCTIVE = "constructive"
    NEEDS_REFLECTION = "needs_reflection"
    NEUTRAL = "neutral"
    INSUFFICIENT_EVIDENCE = "insufficient_evidence"


class ResponseInput(BaseModel):
    """Single candidate response paired with its original stimulus."""

    response_id: uuid.UUID = Field(default_factory=uuid.uuid4)
    stimulus_id: str | None = Field(default=None, description="Database or set stimulus identifier")
    stimulus_text: str | None = Field(default=None, description="Original prompt, word, or situation")
    stimulus_category: str | None = Field(default=None, description="Annotation category (normal, hazy, negative, etc.)")
    media_url: str | None = Field(default=None, description="Optional media URL for TAT picture context")
    response_text: str = Field(default="", description="Candidate's written response")
    response_duration_seconds: int | None = Field(default=None, ge=0)


class PIQContextInput(BaseModel):
    """Candidate-reported PIQ context. Always treated as self-reported and unverified."""

    education_summary: str | None = None
    activities_and_sports: str | None = None
    responsibilities_held: str | None = None
    achievements: str | None = None
    is_self_reported: Literal[True] = True
    is_verified: Literal[False] = False


class CommonEvidenceItem(BaseModel):
    """Common Evidence Framework shared across all four evaluators, Cross-Test, Critical Review, and Reports."""

    evidence_id: uuid.UUID = Field(default_factory=uuid.uuid4)
    test_type: TestTypeCode
    response_id: uuid.UUID
    stimulus_id: str | None = None
    quoted_text: str = Field(default="", description="Exact verbatim quotation from response_text")
    observation: str = Field(..., min_length=1, description="What the candidate actually wrote")
    interpretation: str | None = Field(
        default=None,
        description="Cautious hypothesis about what the response may suggest",
    )
    recommendation: str | None = Field(
        default=None,
        description="Constructive reflection prompt or area to consider",
    )
    potential_dimensions: list[str] = Field(default_factory=list)
    potential_olqs: list[str] = Field(
        default_factory=list,
        description="Cautious, non-scored OLQ associations within Reflect's framework only",
    )
    evidence_direction: EvidenceDirection = EvidenceDirection.NEUTRAL
    confidence_label: ConfidenceLabel = ConfidenceLabel.INSUFFICIENT_EVIDENCE
    alternative_interpretations: list[str] = Field(default_factory=list)
    limitations: str | None = None
    is_insufficient_evidence: bool = False


class EvaluatorOutput(BaseModel):
    """Standardized output contract returned by each test-specific evaluator."""

    test_type: TestTypeCode
    session_id: uuid.UUID
    evidence_items: list[CommonEvidenceItem] = Field(default_factory=list)
    summary: str = Field(..., min_length=1)
    limitations: str = Field(..., min_length=1)
    reflection_prompts: list[str] = Field(default_factory=list)
    prompt_version: str = "deterministic_v1"
    model_provider: str = "deterministic"
    model_identifier: str = "rule_v1"
    input_tokens: int | None = None
    output_tokens: int | None = None
    estimated_cost_usd: float | None = None
    processing_duration_ms: int = 1
    retry_count: int = 0


class EvaluatorUsageBreakdown(BaseModel):
    """Token and model telemetry for one test evaluator call in a battery run."""

    test_type: str
    session_id: uuid.UUID
    model_provider: str
    model_identifier: str | None = None
    input_tokens: int = 0
    output_tokens: int = 0
    retry_count: int = 0
    estimated_cost_usd: float = 0.0


class RunMetadata(BaseModel):
    """Execution, token, and error telemetry for cost and performance tracking."""

    provider: str
    model: str | None = None
    prompt_versions: dict[str, str] = Field(default_factory=dict)
    total_input_tokens: int = 0
    total_output_tokens: int = 0
    processing_duration_ms: int = 0
    retry_count: int = 0
    llm_call_count: int = 0
    use_ai: bool = False
    per_test: list[EvaluatorUsageBreakdown] = Field(default_factory=list)
    synthesis_input_tokens: int = 0
    synthesis_output_tokens: int = 0
    synthesis_model: str | None = None
    synthesis_estimated_cost_usd: float = 0.0
    estimated_cost_usd: float = 0.0
    estimated_cost_usd_micros: int = 0
    cost_rates_usd_per_million: dict[str, float] = Field(default_factory=dict)
    errors: list[str] = Field(default_factory=list)
    estimated_cost_note: str = "Deterministic baseline — no AI inference cost."


class TestSessionSubmission(BaseModel):
    """Completed test session input for a single test type."""

    session_id: uuid.UUID = Field(default_factory=uuid.uuid4)
    test_type: TestTypeCode
    responses: list[ResponseInput] = Field(default_factory=list)


class MultiAgentEvaluationRequest(BaseModel):
    """Top-level input contract for the Evaluation Orchestrator."""

    user_id: uuid.UUID = Field(default_factory=uuid.uuid4)
    candidate_name: str | None = None
    sessions: list[TestSessionSubmission] = Field(..., min_length=1)
    piq_context: PIQContextInput | None = None
    use_ai: bool = Field(
        default=False,
        description="When true, uses the AI model configured by AI_* variables; otherwise uses deterministic baseline.",
    )
