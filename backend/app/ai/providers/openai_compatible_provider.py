import json
from time import perf_counter
from typing import Callable
import urllib.error
import urllib.request

from app.ai.providers.base import LLMProviderError, LLMResponse
from app.ai.providers.gemini_models import ordered_models, should_try_next_model

UrlOpen = Callable[..., object]

# Default endpoints for known providers; any other provider name needs AI_BASE_URL.
KNOWN_BASE_URLS: dict[str, str] = {
    "qwen": "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
    "openai": "https://api.openai.com/v1",
    "openrouter": "https://openrouter.ai/api/v1",
    "deepseek": "https://api.deepseek.com/v1",
}


def _strip_code_fence(text: str) -> str:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("\n", 1)[1] if "\n" in cleaned else ""
        if cleaned.rstrip().endswith("```"):
            cleaned = cleaned.rstrip()[:-3]
    return cleaned.strip()


class OpenAICompatibleProvider:
    """Any Chat Completions API: Qwen (Model Studio), OpenAI, OpenRouter, DeepSeek, or a custom base URL."""

    def __init__(
        self,
        provider_name: str,
        api_key: str | None,
        model: str,
        base_url: str | None = None,
        timeout_seconds: float = 600.0,
        fallback_models: tuple[str, ...] | list[str] = (),
        temperature: float | None = None,
        enable_thinking: bool | None = None,
        extra_headers: dict[str, str] | None = None,
        opener: UrlOpen | None = None,
    ) -> None:
        self.provider_name = provider_name
        self.api_key = (api_key or "").strip()
        if not self.api_key or self.api_key.startswith("YOUR_"):
            raise LLMProviderError(
                f"AI_API_KEY is not configured for provider '{provider_name}'. Set it in backend/.env."
            )
        self.model = (model or "").strip()
        if not self.model:
            raise LLMProviderError(f"AI_MODEL is not set for provider '{provider_name}'.")
        resolved_url = (base_url or "").strip() or KNOWN_BASE_URLS.get(provider_name, "")
        if not resolved_url:
            raise LLMProviderError(
                f"AI_BASE_URL is required for provider '{provider_name}' (no default endpoint is known)."
            )
        self.base_url = resolved_url.rstrip("/")
        self.timeout_seconds = timeout_seconds
        self.fallback_models = tuple(fallback_models)
        self.temperature = temperature
        self.enable_thinking = enable_thinking
        self.extra_headers = {k: v for k, v in (extra_headers or {}).items() if v}
        self.is_openrouter = provider_name == "openrouter" or "openrouter.ai" in self.base_url
        self.opener = opener

    def generate_json(self, system_prompt: str, user_prompt: str) -> LLMResponse:
        return self._generate(system_prompt, user_prompt, json_mode=True)

    def generate_vision(
        self,
        system_prompt: str,
        user_text: str,
        images_b64: list[str],
        json_mode: bool = False,
    ) -> LLMResponse:
        content: list[dict[str, object]] = [{"type": "text", "text": user_text}]
        for b64 in images_b64:
            mime = "image/jpeg" if b64.startswith("/9j/") else ("image/webp" if b64.startswith("UklGR") else "image/png")
            content.append({"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}})
        return self._generate(system_prompt, content, json_mode=json_mode)

    def _generate(self, system_prompt: str, user_content: object, json_mode: bool) -> LLMResponse:
        started = perf_counter()
        failures: list[str] = []
        for model in ordered_models(self.model, self.fallback_models):
            payload: dict[str, object] = {
                "model": model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_content},
                ],
            }
            if json_mode:
                # json_object mode is rejected unless the messages contain the word "JSON".
                payload["response_format"] = {"type": "json_object"}
            if self.temperature is not None:
                payload["temperature"] = self.temperature
            if self.enable_thinking is not None:
                if self.is_openrouter:
                    payload["reasoning"] = {"enabled": self.enable_thinking}
                else:
                    payload["enable_thinking"] = self.enable_thinking

            try:
                raw_body = self._post(payload)
            except urllib.error.HTTPError as exc:
                detail = exc.read().decode("utf-8", errors="ignore")
                if should_try_next_model(exc.code, detail):
                    failures.append(f"{model} HTTP {exc.code}")
                    continue
                raise LLMProviderError(
                    f"{self.provider_name} API request failed (HTTP {exc.code}): {detail}"
                ) from exc
            except (urllib.error.URLError, TimeoutError) as exc:
                failures.append(f"{model} connection ({getattr(exc, 'reason', exc)})")
                continue

            elapsed_ms = max(1, int((perf_counter() - started) * 1000))
            try:
                parsed = json.loads(raw_body)
            except json.JSONDecodeError as exc:
                raise LLMProviderError(
                    f"Unexpected response format from {self.provider_name} API"
                ) from exc
            error = parsed.get("error") if isinstance(parsed, dict) else None
            if error:
                code = error.get("code") if isinstance(error, dict) else None
                message = error.get("message") if isinstance(error, dict) else str(error)
                if isinstance(code, int) and should_try_next_model(code, str(message)):
                    failures.append(f"{model} error {code}")
                    continue
                raise LLMProviderError(f"{self.provider_name} returned an error ({code}): {message}")
            try:
                choice = parsed["choices"][0]
                content = choice["message"]["content"] or ""
            except (KeyError, IndexError, TypeError) as exc:
                raise LLMProviderError(
                    f"Unexpected response format from {self.provider_name} API"
                ) from exc
            if not content.strip():
                reason = choice.get("finish_reason") if isinstance(choice, dict) else None
                raise LLMProviderError(
                    f"{self.provider_name} returned an empty reply (finish_reason={reason})."
                )

            usage = parsed.get("usage") or {}
            model_used = str(parsed.get("model") or model)
            return LLMResponse(
                content=_strip_code_fence(content),
                model_provider=self.provider_name,
                model_identifier=model_used,
                model_version=model_used,
                input_tokens=usage.get("prompt_tokens"),
                output_tokens=usage.get("completion_tokens"),
                processing_time_ms=elapsed_ms,
            )

        raise LLMProviderError(
            f"All {self.provider_name} models failed: {'; '.join(failures) or 'no models configured'}"
        )

    def _post(self, payload: dict[str, object]) -> str:
        request = urllib.request.Request(
            f"{self.base_url}/chat/completions",
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.api_key}",
                **self.extra_headers,
            },
            method="POST",
        )
        open_url = self.opener or urllib.request.urlopen
        with open_url(request, timeout=self.timeout_seconds) as response:
            return response.read().decode("utf-8")
