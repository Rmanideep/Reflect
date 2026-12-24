import json
from time import perf_counter, sleep
import urllib.error
import urllib.request

from app.ai.providers.base import LLMProvider, LLMProviderError, LLMResponse


class OpenRouterProvider:
    """OpenRouter Chat Completions provider with JSON and native audio input support."""

    provider_name = "openrouter"
    api_url = "https://openrouter.ai/api/v1/chat/completions"

    def __init__(
        self,
        api_key: str | None,
        model: str = "google/gemini-3.1-flash-lite",
        timeout_seconds: float = 120.0,
        app_url: str | None = None,
        app_name: str = "Reflect API",
        fallback_provider: LLMProvider | None = None,
    ) -> None:
        if not api_key or api_key.startswith("YOUR_"):
            raise LLMProviderError(
                "OPENROUTER_API_KEY is not configured. Set it in your environment to use OpenRouter."
            )
        self.api_key = api_key.strip()
        self.model = (model or "google/gemini-3.1-flash-lite").strip()
        self.timeout_seconds = timeout_seconds
        self.app_url = (app_url or "").strip() or None
        self.app_name = app_name
        self.fallback_provider = fallback_provider

    def _send_request(self, payload: dict[str, object]) -> LLMResponse:
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "X-Title": self.app_name,
        }
        if self.app_url:
            headers["HTTP-Referer"] = self.app_url

        data = json.dumps(payload).encode("utf-8")
        request = urllib.request.Request(
            self.api_url,
            data=data,
            headers=headers,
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
                raise LLMProviderError(
                    f"OpenRouter API request failed (HTTP {exc.code}): {detail}"
                ) from exc
            except (urllib.error.URLError, TimeoutError) as exc:
                raise LLMProviderError(
                    f"OpenRouter API connection/timeout failed: {exc}"
                ) from exc

        if raw_body is None:
            raise LLMProviderError(f"OpenRouter API request failed: {last_exc}")

        elapsed_ms = max(1, int((perf_counter() - started) * 1000))
        try:
            parsed = json.loads(raw_body)
            content = parsed["choices"][0]["message"]["content"]
            if not isinstance(content, str):
                content = json.dumps(content)
            usage = parsed.get("usage") or {}
            returned_model = parsed.get("model") or self.model
        except (json.JSONDecodeError, KeyError, IndexError, TypeError) as exc:
            raise LLMProviderError("Unexpected response format from OpenRouter API") from exc

        return LLMResponse(
            content=content,
            model_provider=self.provider_name,
            model_identifier=self.model,
            model_version=returned_model,
            input_tokens=usage.get("prompt_tokens"),
            output_tokens=usage.get("completion_tokens"),
            processing_time_ms=elapsed_ms,
        )

    def generate_json(self, system_prompt: str, user_prompt: str) -> LLMResponse:
        payload: dict[str, object] = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "response_format": {"type": "json_object"},
            "temperature": 0.2,
        }
        try:
            return self._send_request(payload)
        except LLMProviderError:
            if self.fallback_provider is not None:
                return self.fallback_provider.generate_json(system_prompt, user_prompt)
            raise

    def generate_json_with_audio(
        self,
        system_prompt: str,
        user_prompt: str,
        audio_base64: str,
        audio_format: str = "wav",
    ) -> LLMResponse:
        """Analyze raw audio (tone, modulation, pacing, fillers, grammar, content) and return JSON."""
        fmt = (audio_format or "wav").lower().lstrip(".")
        payload: dict[str, object] = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": user_prompt},
                        {
                            "type": "input_audio",
                            "input_audio": {
                                "data": audio_base64,
                                "format": fmt,
                            },
                        },
                    ],
                },
            ],
            "response_format": {"type": "json_object"},
            "temperature": 0.2,
        }
        return self._send_request(payload)
