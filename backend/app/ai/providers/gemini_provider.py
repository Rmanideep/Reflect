import json
from time import perf_counter
from typing import Callable
import urllib.error
import urllib.request

from app.ai.providers.base import LLMProviderError, LLMResponse
from app.ai.providers.gemini_models import (
    FREE_TIER_MODEL_PRIORITY,
    ordered_models,
    should_try_next_model,
)

UrlOpen = Callable[..., object]


def call_gemini(
    *,
    api_key: str,
    primary_model: str,
    payload: dict,
    timeout_seconds: float,
    fallback_models: tuple[str, ...] | list[str] = FREE_TIER_MODEL_PRIORITY,
    opener: UrlOpen | None = None,
) -> tuple[dict, str]:
    """POST generateContent, moving to the next fallback model on quota or unavailability."""
    if not api_key or api_key.startswith("YOUR_"):
        raise LLMProviderError(
            "AI_API_KEY (or GEMINI_API_KEY) is not configured. Set it in backend/.env to use Gemini."
        )
    open_url = opener or urllib.request.urlopen
    failures: list[str] = []
    last_error: Exception | None = None
    for model in ordered_models(primary_model, fallback_models):
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model}:generateContent"
        )
        request = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": api_key,
            },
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
        except (urllib.error.URLError, TimeoutError):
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
    """Google AI Studio provider that walks the fallback model list when one is exhausted."""

    provider_name = "gemini"

    def __init__(
        self,
        api_key: str | None,
        model: str = "",
        timeout_seconds: float = 120.0,
        fallback_models: tuple[str, ...] | list[str] = FREE_TIER_MODEL_PRIORITY,
        temperature: float = 0.2,
        enable_thinking: bool | None = None,
        opener: UrlOpen | None = None,
    ) -> None:
        self.api_key = (api_key or "").strip()
        self.model = (model or "").strip()
        self.timeout_seconds = timeout_seconds
        self.fallback_models = tuple(fallback_models)
        self.temperature = temperature
        self.enable_thinking = enable_thinking
        self.opener = opener

    def generate_json(self, system_prompt: str, user_prompt: str) -> LLMResponse:
        return self._generate(system_prompt, [{"text": user_prompt}], json_mode=True)

    def generate_vision(
        self,
        system_prompt: str,
        user_text: str,
        images_b64: list[str],
        json_mode: bool = False,
    ) -> LLMResponse:
        parts: list[dict[str, object]] = [{"text": user_text}]
        parts.extend(
            {"inlineData": {"mimeType": _sniff_image_mime(b64), "data": b64}}
            for b64 in images_b64
        )
        return self._generate(system_prompt, parts, json_mode=json_mode)

    def _generate(
        self,
        system_prompt: str,
        parts: list[dict[str, object]],
        json_mode: bool,
    ) -> LLMResponse:
        generation_config: dict[str, object] = {"temperature": self.temperature}
        if json_mode:
            generation_config["responseMimeType"] = "application/json"
        if self.enable_thinking is False:
            generation_config["thinkingConfig"] = {"thinkingBudget": 0}
        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": parts}],
            "generationConfig": generation_config,
        }
        started = perf_counter()
        parsed, model_used = call_gemini(
            api_key=self.api_key,
            primary_model=self.model,
            payload=payload,
            timeout_seconds=self.timeout_seconds,
            fallback_models=self.fallback_models,
            opener=self.opener,
        )

        elapsed_ms = max(1, int((perf_counter() - started) * 1000))
        try:
            reply_parts = parsed["candidates"][0]["content"]["parts"]
            content = "".join(
                str(p.get("text", "")) for p in reply_parts if not p.get("thought")
            )
            usage = parsed.get("usageMetadata", {})
        except (KeyError, IndexError, TypeError) as exc:
            raise LLMProviderError("Unexpected response format from Gemini API") from exc
        if json_mode:
            content = _strip_code_fence(content)
        if not content.strip():
            raise LLMProviderError("Gemini returned an empty reply.")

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


def _sniff_image_mime(b64: str) -> str:
    if b64.startswith("/9j/"):
        return "image/jpeg"
    if b64.startswith("UklGR"):
        return "image/webp"
    return "image/png"


def _strip_code_fence(text: str) -> str:
    stripped = text.strip()
    if stripped.startswith("```"):
        lines = stripped.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        return "\n".join(lines).strip()
    return text
