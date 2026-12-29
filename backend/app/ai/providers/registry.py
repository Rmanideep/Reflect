from dataclasses import replace
import os

from app.ai.providers.base import LLMProvider, LLMProviderError, VisionProvider
from app.ai.providers.gemini_provider import GeminiProvider
from app.ai.providers.openai_compatible_provider import OpenAICompatibleProvider
from app.core.config import ModelConfig, Settings, get_settings


def build_provider(
    cfg: ModelConfig,
    default_temperature: float,
    app_url: str | None = None,
) -> GeminiProvider | OpenAICompatibleProvider:
    """Create the provider described by one ModelConfig (AI_* or OCR_* variables)."""
    provider = (cfg.provider or "").strip().lower()
    if not provider:
        raise LLMProviderError("AI_PROVIDER is not set.")

    if provider == "gemini":
        return GeminiProvider(
            api_key=cfg.api_key,
            model=cfg.model,
            timeout_seconds=cfg.timeout_seconds,
            fallback_models=cfg.fallback_models,
            temperature=cfg.temperature if cfg.temperature is not None else default_temperature,
            enable_thinking=cfg.enable_thinking,
        )

    return OpenAICompatibleProvider(
        provider_name=provider,
        api_key=cfg.api_key,
        model=cfg.model,
        base_url=cfg.base_url,
        timeout_seconds=cfg.timeout_seconds,
        fallback_models=cfg.fallback_models,
        temperature=cfg.temperature,
        enable_thinking=cfg.enable_thinking,
        # OpenRouter uses these optional headers to attribute requests to the app.
        extra_headers={"X-Title": "Reflect", "HTTP-Referer": app_url or ""}
        if provider == "openrouter"
        else None,
    )


def get_llm_provider(settings: Settings | None = None) -> LLMProvider:
    """Provider for evaluations, configured by the AI_* variables."""
    cfg = settings or get_settings()
    return build_provider(cfg.ai, default_temperature=0.2, app_url=cfg.frontend_url)


def get_stage_provider(stage: str, settings: Settings | None = None) -> LLMProvider:
    """Provider for one pipeline stage (tat, wat, srt, sdt, synthesis), from AI_<STAGE>_* over AI_*."""
    cfg = settings or get_settings()
    stage_cfg = cfg.stage_models.get(stage.lower(), cfg.ai)
    return build_provider(stage_cfg, default_temperature=0.2, app_url=cfg.frontend_url)


def get_escalation_provider(settings: Settings | None = None) -> LLMProvider | None:
    """Stronger model used to retry a stage whose first answer failed, from AI_ESCALATION_*."""
    cfg = settings or get_settings()
    if cfg.escalation is None:
        return None
    return build_provider(cfg.escalation, default_temperature=0.2, app_url=cfg.frontend_url)


def get_practice_provider(settings: Settings | None = None) -> LLMProvider | None:
    """Model for single practice-set analysis, from AI_PRACTICE_*; None means use the stage models."""
    cfg = settings or get_settings()
    if cfg.practice is None:
        return None
    return build_provider(cfg.practice, default_temperature=0.2, app_url=cfg.frontend_url)


_DEFAULT_PIQ_QWEN_MODELS: dict[str, str] = {
    "openrouter": "qwen/qwen4-35b-a3b",
    "qwen": "qwen4-35b-a3b",
}


def get_piq_question_provider(
    temperature: float = 0.75,
    settings: Settings | None = None,
) -> LLMProvider:
    """Dedicated Qwen-backed provider for PIQ interview question generation with controlled sampling."""
    cfg = settings or get_settings()
    base = cfg.practice or cfg.ai
    override_model = os.getenv("AI_PIQ_QUESTION_MODEL", "").strip()
    if override_model:
        model = override_model
    elif "qwen" in (base.model or "").lower():
        model = base.model
    else:
        model = _DEFAULT_PIQ_QWEN_MODELS.get(base.provider, base.model)

    tuned = replace(
        base,
        model=model,
        temperature=temperature,
        enable_thinking=False,
    )
    return build_provider(tuned, default_temperature=temperature, app_url=cfg.frontend_url)


def get_ocr_provider(settings: Settings | None = None) -> VisionProvider:
    """Provider for handwriting OCR, configured by OCR_* (falling back to AI_*)."""
    cfg = settings or get_settings()
    return build_provider(cfg.ocr, default_temperature=0.1, app_url=cfg.frontend_url)
