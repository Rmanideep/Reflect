from app.ai.providers.base import LLMProvider, LLMProviderError
from app.ai.providers.gemini_provider import GeminiProvider
from app.ai.providers.qwen_provider import QwenProvider
from app.core.config import Settings, get_settings


def get_llm_provider(settings: Settings | None = None) -> LLMProvider:
    """Instantiate the configured LLM provider without silent fallback."""
    cfg = settings or get_settings()
    provider = cfg.ai_provider.lower()

    if provider == "gemini":
        return GeminiProvider(
            api_key=cfg.gemini_api_key,
            model=cfg.gemini_model,
            fallback_provider=None,
        )

    if provider == "qwen":
        return QwenProvider(
            api_key=cfg.qwen_api_key,
            model=cfg.qwen_model,
            base_url=cfg.qwen_base_url,
            timeout_seconds=cfg.qwen_timeout_seconds,
            enable_thinking=cfg.qwen_enable_thinking,
        )

    raise LLMProviderError(
        f"Unsupported AI provider '{cfg.ai_provider}'. Supported providers: 'gemini', 'qwen'."
    )
