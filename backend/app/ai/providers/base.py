from dataclasses import dataclass
from typing import Any, Protocol


class LLMProviderError(RuntimeError):
    """Raised when an AI provider call fails or returns an invalid response."""


@dataclass(frozen=True)
class LLMResponse:
    """Normalized response and usage metadata from any LLM provider."""

    content: str
    model_provider: str
    model_identifier: str
    model_version: str | None = None
    input_tokens: int | None = None
    output_tokens: int | None = None
    processing_time_ms: int | None = None


class LLMProvider(Protocol):
    """Provider-independent interface for structured text generation."""

    provider_name: str

    def generate_json(
        self,
        system_prompt: str,
        user_prompt: str,
        json_schema: dict[str, Any] | None = None,
    ) -> LLMResponse: ...


class VisionProvider(Protocol):
    """Provider that can read images (used for handwriting OCR)."""

    provider_name: str

    def generate_vision(
        self,
        system_prompt: str,
        user_text: str,
        images_b64: list[str],
        json_mode: bool = False,
        json_schema: dict[str, Any] | None = None,
    ) -> LLMResponse: ...
