from app.ai.providers.base import LLMProvider, LLMProviderError
from app.ai.providers.gemini_provider import GeminiProvider
from app.ai.providers.ollama_provider import OllamaProvider
from app.ai.providers.openrouter_provider import OpenRouterProvider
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

    if provider == "openrouter":
        return OpenRouterProvider(
            api_key=cfg.openrouter_api_key,
            model=cfg.openrouter_model,
            timeout_seconds=cfg.openrouter_timeout_seconds,
            app_url=cfg.frontend_url,
            app_name=cfg.app_name,
            fallback_provider=None,
        )

    if provider == "ollama":
        return OllamaProvider(
            base_url=cfg.ollama_base_url,
            model=cfg.ollama_model,
            timeout_seconds=cfg.ollama_timeout_seconds,
        )

    raise LLMProviderError(
        f"Unsupported AI provider '{cfg.ai_provider}'. Supported providers: 'ollama', 'gemini', 'openrouter'."
    )
