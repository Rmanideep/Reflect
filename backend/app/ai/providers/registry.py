from app.ai.providers.base import LLMProvider, LLMProviderError, VisionProvider
from app.ai.providers.gemini_provider import GeminiProvider
from app.ai.providers.openai_compatible_provider import OpenAICompatibleProvider
from app.core.config import ModelConfig, Settings, get_settings


def build_provider(cfg: ModelConfig, default_temperature: float) -> GeminiProvider | OpenAICompatibleProvider:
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
    )


def get_llm_provider(settings: Settings | None = None) -> LLMProvider:
    """Provider for evaluations, configured by the AI_* variables."""
    cfg = settings or get_settings()
    return build_provider(cfg.ai, default_temperature=0.2)


def get_ocr_provider(settings: Settings | None = None) -> VisionProvider:
    """Provider for handwriting OCR, configured by OCR_* (falling back to AI_*)."""
    cfg = settings or get_settings()
    return build_provider(cfg.ocr, default_temperature=0.1)
