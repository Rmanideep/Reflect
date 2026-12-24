"""Strict Pydantic v2 schemas and rubric definitions for Reflect SSB Lecturette assessment."""

from __future__ import annotations

from enum import Enum
from typing import Any

from pydantic import BaseModel, Field, field_validator, model_validator

RUBRIC_VERSION = "1.0"

RUBRIC_MAX_SCORES: dict[str, int] = {
    "content_quality": 15,
    "topic_relevance": 10,
    "logical_reasoning": 15,
    "organisation_of_thoughts": 10,
    "clarity_of_expression": 10,
    "practical_perspective": 10,
    "grammar_and_vocabulary": 10,
    "fluency": 5,
    "voice_modulation": 5,
    "speaking_pace": 5,
    "time_management": 5,
}

RUBRIC_LABELS: dict[str, str] = {
    "content_quality": "Content quality",
    "topic_relevance": "Topic relevance",
    "logical_reasoning": "Logical reasoning",
    "organisation_of_thoughts": "Organisation of thoughts",
    "clarity_of_expression": "Clarity of expression",
    "practical_perspective": "Practical perspective",
    "grammar_and_vocabulary": "Grammar and vocabulary",
    "fluency": "Fluency",
    "voice_modulation": "Voice modulation",
    "speaking_pace": "Speaking pace",
    "time_management": "Time management",
}

ALLOWED_OLQS: tuple[str, ...] = (
    "Power of Expression",
    "Reasoning Ability",
    "Organising Ability",
    "Effective Intelligence",
)


class ProcessingStatus(str, Enum):
    uploaded = "uploaded"
    preprocessing = "preprocessing"
    transcribing = "transcribing"
    analysing_speech = "analysing_speech"
    evaluating_lecturette = "evaluating_lecturette"
    completed = "completed"
    failed = "failed"


class SpeechSegment(BaseModel):
    start_seconds: float = Field(..., ge=0)
    end_seconds: float = Field(..., ge=0)
    kind: str = Field(..., pattern="^(speech|silence)$")


class FillerWordHit(BaseModel):
    word: str
    count: int = Field(..., ge=0)


class TranscriptionData(BaseModel):
    raw_text: str = ""
    corrected_text: str = ""
    word_count: int = Field(default=0, ge=0)
    language: str | None = None
    segments: list[dict[str, Any]] = Field(default_factory=list)


class CategoryScores(BaseModel):
    content_quality: int = Field(..., ge=0, le=15)
    topic_relevance: int = Field(..., ge=0, le=10)
    logical_reasoning: int = Field(..., ge=0, le=15)
    organisation_of_thoughts: int = Field(..., ge=0, le=10)
    clarity_of_expression: int = Field(..., ge=0, le=10)
    practical_perspective: int = Field(..., ge=0, le=10)
    grammar_and_vocabulary: int = Field(..., ge=0, le=10)
    fluency: int = Field(..., ge=0, le=5)
    voice_modulation: int = Field(..., ge=0, le=5)
    speaking_pace: int = Field(..., ge=0, le=5)
    time_management: int = Field(..., ge=0, le=5)

    def total(self) -> int:
        return sum(int(getattr(self, field)) for field in RUBRIC_MAX_SCORES)


class SpeechMetrics(BaseModel):
    words_per_minute: float | None = Field(default=None, ge=0)
    overall_speaking_rate_wpm: float | None = Field(default=None, ge=0)
    articulation_rate_wpm: float | None = Field(default=None, ge=0)
    total_duration_seconds: float | None = Field(default=None, ge=0)
    speaking_duration_seconds: float | None = Field(default=None, ge=0)
    silence_duration_seconds: float | None = Field(default=None, ge=0)
    pause_count: int | None = Field(default=None, ge=0)
    long_pause_count: int | None = Field(default=None, ge=0)
    average_pause_seconds: float | None = Field(default=None, ge=0)
    longest_pause_seconds: float | None = Field(default=None, ge=0)
    filler_word_count: int | None = Field(default=None, ge=0)
    filler_words: list[str] = Field(default_factory=list)
    filler_word_breakdown: list[FillerWordHit] = Field(default_factory=list)
    pitch_mean_hz: float | None = Field(default=None, ge=0)
    pitch_variation_hz: float | None = Field(default=None, ge=0)
    intensity_variation_db: float | None = Field(default=None, ge=0)
    volume_consistency_score: float | None = Field(default=None, ge=0, le=1)
    speech_to_silence_ratio: float | None = Field(default=None, ge=0)
    voice_modulation_indicator: str | None = None
    vad_engine: str | None = None
    acoustic_engine: str | None = None
    segments: list[SpeechSegment] = Field(default_factory=list)


class ContentAnalysis(BaseModel):
    introduction: str = ""
    body: str = ""
    conclusion: str = ""
    missing_key_points: list[str] = Field(default_factory=list)
    irrelevant_points: list[str] = Field(default_factory=list)
    logical_inconsistencies: list[str] = Field(default_factory=list)
    unverified_factual_claims: list[str] = Field(default_factory=list)


class GrammarMistake(BaseModel):
    original: str = ""
    corrected: str = ""
    explanation: str = ""


class OLQObservation(BaseModel):
    quality: str
    observation: str
    supporting_evidence: str

    @field_validator("quality")
    @classmethod
    def _clean_quality(cls, v: str) -> str:
        return v.strip()


class AssessmentMetadata(BaseModel):
    transcription_model: str = ""
    analysis_model: str = ""
    analysis_provider: str = ""
    tier: str = "standard"
    fallback_used: bool = False
    transcription_cached: bool = False
    processing_time_ms: int = Field(default=0, ge=0)
    input_tokens: int = Field(default=0, ge=0)
    output_tokens: int = Field(default=0, ge=0)
    estimated_api_cost_usd: float | None = Field(default=None, ge=0)
    actual_api_cost_usd: float | None = Field(default=None, ge=0)
    rubric_version: str = RUBRIC_VERSION
    rubric_note: str = (
        "Reflect SSB practice-assessment criteria (100 marks), not official SSB scoring criteria."
    )


class LecturetteAssessmentResult(BaseModel):
    assessment_id: str = ""
    topic: str = ""
    duration_seconds: float = Field(default=0, ge=0)
    overall_score: int = Field(default=0, ge=0, le=100)
    transcription: TranscriptionData = Field(default_factory=TranscriptionData)
    scores: CategoryScores
    speech_metrics: SpeechMetrics = Field(default_factory=SpeechMetrics)
    content_analysis: ContentAnalysis = Field(default_factory=ContentAnalysis)
    grammar_mistakes: list[GrammarMistake] = Field(default_factory=list)
    vocabulary_suggestions: list[str] = Field(default_factory=list)
    olq_observations: list[OLQObservation] = Field(default_factory=list)
    strengths: list[str] = Field(default_factory=list)
    areas_for_improvement: list[str] = Field(default_factory=list)
    personalised_feedback: str = ""
    improved_lecturette: str = ""
    practice_recommendations: list[str] = Field(default_factory=list)
    assessment_limitations: list[str] = Field(default_factory=list)
    metadata: AssessmentMetadata = Field(default_factory=AssessmentMetadata)

    @model_validator(mode="after")
    def _enforce_programmatic_overall_score(self) -> "LecturetteAssessmentResult":
        """Always compute overall_score programmatically from validated category scores."""
        self.overall_score = self.scores.total()
        return self


def compute_overall_score(scores: CategoryScores | dict[str, int]) -> int:
    """Programmatically sum the 11 category scores (0-100)."""
    if isinstance(scores, CategoryScores):
        return scores.total()
    total = 0
    for key, max_val in RUBRIC_MAX_SCORES.items():
        val = int(scores.get(key, 0))
        total += max(0, min(max_val, val))
    return total
