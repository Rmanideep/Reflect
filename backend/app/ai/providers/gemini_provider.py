import json
from time import perf_counter, sleep
import urllib.error
import urllib.request

from app.ai.providers.base import LLMProvider, LLMProviderError, LLMResponse


class GeminiProvider:
    """Google AI Studio (Gemini) REST provider with optional fallback provider."""

    provider_name = "gemini"

    def __init__(
        self,
        api_key: str | None,
        model: str = "gemini-3.1-flash-lite",
        timeout_seconds: float = 120.0,
        fallback_provider: LLMProvider | None = None,
    ) -> None:
        if not api_key or api_key.startswith("YOUR_"):
            raise LLMProviderError(
                "GEMINI_API_KEY is not configured. Set it in backend/.env to use Gemini."
            )
        self.api_key = api_key.strip()
        self.model = (model or "gemini-3.1-flash-lite").strip()
        self.timeout_seconds = timeout_seconds
        self.fallback_provider = fallback_provider

    def generate_json(self, system_prompt: str, user_prompt: str) -> LLMResponse:
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self.model}:generateContent?key={self.api_key}"
        )
        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "responseMimeType": "application/json",
                "temperature": 0.2,
            },
        }
        data = json.dumps(payload).encode("utf-8")
        request = urllib.request.Request(
            url,
            data=data,
            headers={"Content-Type": "application/json"},
            method="POST",
        )

        started = perf_counter()
        raw_body: str | None = None
        last_exc: Exception | None = None
        for attempt in range(3):
            try:
                with urllib.request.urlopen(request, timeout=self.timeout_seconds) as response:
                    raw_body = response.read().decode("utf-8")
                break
            except urllib.error.HTTPError as exc:
                detail = exc.read().decode("utf-8", errors="ignore")
                if exc.code in (429, 503) and attempt < 2:
                    sleep(2.0 * (attempt + 1))
                    last_exc = exc
                    continue
                if self.fallback_provider is not None:
                    return self.fallback_provider.generate_json(system_prompt, user_prompt)
                raise LLMProviderError(
                    f"Gemini API request failed (HTTP {exc.code}): {detail}"
                ) from exc
            except (urllib.error.URLError, TimeoutError) as exc:
                if self.fallback_provider is not None:
                    return self.fallback_provider.generate_json(system_prompt, user_prompt)
                raise LLMProviderError(f"Gemini API connection/timeout failed: {exc}") from exc

        if raw_body is None:
            raise LLMProviderError(f"Gemini API request failed: {last_exc}")

        elapsed_ms = max(1, int((perf_counter() - started) * 1000))
        try:
            parsed = json.loads(raw_body)
            content = parsed["candidates"][0]["content"]["parts"][0]["text"]
            usage = parsed.get("usageMetadata", {})
        except (json.JSONDecodeError, KeyError, IndexError, TypeError) as exc:
            if self.fallback_provider is not None:
                return self.fallback_provider.generate_json(system_prompt, user_prompt)
            raise LLMProviderError("Unexpected response format from Gemini API") from exc

        return LLMResponse(
            content=content,
            model_provider=self.provider_name,
            model_identifier=self.model,
            model_version=self.model,
            input_tokens=usage.get("promptTokenCount"),
            output_tokens=usage.get("candidatesTokenCount"),
            processing_time_ms=elapsed_ms,
        )
