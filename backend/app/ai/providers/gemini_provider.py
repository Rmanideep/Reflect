import json
from time import perf_counter
from typing import Callable
import urllib.error
import urllib.request

from app.ai.providers.base import LLMProviderError, LLMResponse
from app.ai.providers.gemini_models import ordered_models, should_try_next_model

UrlOpen = Callable[..., object]


def call_gemini(
    *,
    api_key: str,
    primary_model: str,
    payload: dict,
    timeout_seconds: float,
    opener: UrlOpen | None = None,
) -> tuple[dict, str]:
    """POST generateContent, moving to the next free-tier model on quota or unavailability."""
    if not api_key or api_key.startswith("YOUR_"):
        raise LLMProviderError(
            "GEMINI_API_KEY is not configured. Set it in backend/.env to use Gemini."
        )
    open_url = opener or urllib.request.urlopen
    failures: list[str] = []
    last_error: Exception | None = None
    for model in ordered_models(primary_model):
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model}:generateContent?key={api_key}"
        )
        request = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with open_url(request, timeout=timeout_seconds) as response:
                raw_body = response.read().decode("utf-8")
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="ignore")
            if should_try_next_model(exc.code, detail):
                failures.append(f"{model} HTTP {exc.code}")
                continue
            raise LLMProviderError(
                f"Gemini API request failed (HTTP {exc.code}): {detail}"
            ) from exc
        except (urllib.error.URLError, TimeoutError) as exc:
            failures.append(f"{model} connection")
            continue
        try:
            return json.loads(raw_body), model
        except json.JSONDecodeError as exc:
            failures.append(f"{model} invalid json")
            last_error = exc
            continue
    detail = "; ".join(failures) or "no models configured"
    raise LLMProviderError(f"All Gemini models failed: {detail}") from last_error


class GeminiProvider:
    """Google AI Studio provider that walks the free-tier model list when one is exhausted."""

    provider_name = "gemini"

    def __init__(
        self,
        api_key: str | None,
        model: str = "",
        timeout_seconds: float = 120.0,
        fallback_provider: object | None = None,
        opener: UrlOpen | None = None,
    ) -> None:
        self.api_key = (api_key or "").strip()
        self.model = (model or "").strip()
        self.timeout_seconds = timeout_seconds
        self.fallback_provider = fallback_provider
        self.opener = opener

    def generate_json(self, system_prompt: str, user_prompt: str) -> LLMResponse:
        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "responseMimeType": "application/json",
                "temperature": 0.2,
            },
        }
        started = perf_counter()
        try:
            parsed, model_used = call_gemini(
                api_key=self.api_key,
                primary_model=self.model,
                payload=payload,
                timeout_seconds=self.timeout_seconds,
                opener=self.opener,
            )
        except LLMProviderError:
            if self.fallback_provider is not None:
                return self.fallback_provider.generate_json(system_prompt, user_prompt)  # type: ignore[attr-defined]
            raise

        elapsed_ms = max(1, int((perf_counter() - started) * 1000))
        try:
            content = parsed["candidates"][0]["content"]["parts"][0]["text"]
            usage = parsed.get("usageMetadata", {})
        except (KeyError, IndexError, TypeError) as exc:
            if self.fallback_provider is not None:
                return self.fallback_provider.generate_json(system_prompt, user_prompt)  # type: ignore[attr-defined]
            raise LLMProviderError("Unexpected response format from Gemini API") from exc

        candidate_tokens = usage.get("candidatesTokenCount")
        thinking_tokens = usage.get("thoughtsTokenCount")
        output_tokens = (
            None
            if candidate_tokens is None and thinking_tokens is None
            else (candidate_tokens or 0) + (thinking_tokens or 0)
        )
        return LLMResponse(
            content=content,
            model_provider=self.provider_name,
            model_identifier=model_used,
            model_version=model_used,
            input_tokens=usage.get("promptTokenCount"),
            output_tokens=output_tokens,
            processing_time_ms=elapsed_ms,
        )
