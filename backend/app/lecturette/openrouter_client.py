"""OpenRouter client for Lecturette Speech-to-Text and structured text analysis.

Uses the verified OpenRouter endpoints:
- STT:  POST https://openrouter.ai/api/v1/audio/transcriptions (base64 input_audio)
- Chat: POST https://openrouter.ai/api/v1/chat/completions
"""

from __future__ import annotations

import base64
from dataclasses import dataclass
import json
from time import perf_counter, sleep
from typing import Any
import urllib.error
import urllib.request

from app.ai.providers.base import LLMProviderError

OPENROUTER_TRANSCRIPTIONS_URL = "https://openrouter.ai/api/v1/audio/transcriptions"
OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions"

# Default verified model IDs (all overridable via environment variables).
DEFAULT_STT_MODEL = "openai/whisper-large-v3-turbo"
DEFAULT_ANALYSIS_MODEL = "inclusionai/ling-3.1-flash"
DEFAULT_BUDGET_MODEL = "inclusionai/ling-3.0-flash"
DEFAULT_FALLBACK_MODEL = "google/gemini-2.5-flash-lite"
DEFAULT_PREMIUM_MODEL = "google/gemini-3.1-flash-lite"

# Verified reference list pricing (USD per 1M tokens or per second for STT).
MODEL_TOKEN_RATES_USD: dict[str, tuple[float, float]] = {
    "inclusionai/ling-3.1-flash": (0.075, 0.225),
    "inclusionai/ling-3.0-flash": (0.025, 0.075),
    "google/gemini-2.5-flash-lite": (0.10, 0.40),
    "google/gemini-3.1-flash-lite": (0.25, 1.50),
}
STT_RATE_USD_PER_SECOND: dict[str, float] = {
    "openai/whisper-large-v3-turbo": 0.000003,
}


@dataclass(frozen=True)
class TranscriptionResponse:
    text: str
    model: str
    language: str | None
    segments: list[dict[str, Any]]
    processing_time_ms: int
    estimated_cost_usd: float | None
    actual_cost_usd: float | None


@dataclass(frozen=True)
class ChatAnalysisResponse:
    content: str
    model: str
    provider: str
    input_tokens: int
    output_tokens: int
    processing_time_ms: int
    estimated_cost_usd: float | None
    actual_cost_usd: float | None


def estimate_chat_cost_usd(model: str, input_tokens: int, output_tokens: int) -> float | None:
    key = (model or "").strip().lower()
    rates = MODEL_TOKEN_RATES_USD.get(key)
    if rates is None:
        return None
    in_rate, out_rate = rates
    return round(
        (max(0, input_tokens) / 1_000_000.0) * in_rate
        + (max(0, output_tokens) / 1_000_000.0) * out_rate,
        6,
    )


def estimate_stt_cost_usd(model: str, duration_seconds: float) -> float | None:
    rate = STT_RATE_USD_PER_SECOND.get((model or "").strip().lower())
    if rate is None or duration_seconds <= 0:
        return None
    return round(duration_seconds * rate, 6)


def _headers(api_key: str, app_url: str | None = None, app_name: str = "Reflect SSB") -> dict[str, str]:
    headers = {
        "Authorization": f"Bearer {api_key.strip()}",
        "Content-Type": "application/json",
        "X-OpenRouter-Title": app_name,
    }
    if app_url:
        headers["HTTP-Referer"] = app_url.strip()
    return headers


def _post_json_with_retry(
    url: str,
    payload: dict[str, Any],
    headers: dict[str, str],
    *,
    timeout_seconds: float = 90.0,
    max_retries: int = 2,
) -> tuple[dict[str, Any], int]:
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    started = perf_counter()
    last_err: Exception | None = None

    for attempt in range(max_retries + 1):
        try:
            with urllib.request.urlopen(req, timeout=timeout_seconds) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
            elapsed_ms = max(1, int((perf_counter() - started) * 1000))
            return json.loads(raw or "{}"), elapsed_ms
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="ignore")[:300]
            if exc.code in (429, 502, 503, 504) and attempt < max_retries:
                sleep(1.5 * (2**attempt))
                last_err = exc
                continue
            raise LLMProviderError(f"OpenRouter HTTP {exc.code}: {detail}") from exc
        except (urllib.error.URLError, TimeoutError) as exc:
            if attempt < max_retries:
                sleep(1.5 * (2**attempt))
                last_err = exc
                continue
            raise LLMProviderError(f"OpenRouter connection/timeout error: {exc}") from exc
        except json.JSONDecodeError as exc:
            raise LLMProviderError(f"OpenRouter returned invalid JSON envelope: {exc}") from exc

    raise LLMProviderError(f"OpenRouter request failed after retries: {last_err}")


def transcribe_audio_openrouter(
    *,
    api_key: str,
    audio_bytes: bytes,
    audio_format: str = "wav",
    duration_seconds: float = 0.0,
    model: str = DEFAULT_STT_MODEL,
    app_url: str | None = None,
    timeout_seconds: float = 90.0,
) -> TranscriptionResponse:
    """Transcribe lecturette audio via OpenRouter /api/v1/audio/transcriptions."""
    if not api_key or api_key.startswith("YOUR_"):
        raise LLMProviderError("OpenRouter API key is not configured for transcription.")

    b64 = base64.b64encode(audio_bytes).decode("ascii")
    payload: dict[str, Any] = {
        "model": model,
        "input_audio": {"data": b64, "format": (audio_format or "wav").lower().lstrip(".")},
        "language": "en",
        "response_format": "verbose_json",
        "prompt": (
            "Indian English SSB lecturette speech. Preserve exact filler words (um, uh, like, "
            "basically, actually), repetitions, grammatical mistakes, and incomplete sentences. "
            "Do not invent words for unclear speech or silence."
        ),
    }

    body, elapsed_ms = _post_json_with_retry(
        OPENROUTER_TRANSCRIPTIONS_URL,
        payload,
        _headers(api_key, app_url=app_url),
        timeout_seconds=timeout_seconds,
        max_retries=2,
    )
    text = str(body.get("text") or "").strip()
    language = str(body.get("language")).strip() if body.get("language") else None
    raw_segments = body.get("segments")
    segments = raw_segments if isinstance(raw_segments, list) else []
    usage = body.get("usage") if isinstance(body.get("usage"), dict) else {}
    actual_cost = float(usage["cost"]) if isinstance(usage.get("cost"), (int, float)) else None
    est_cost = estimate_stt_cost_usd(model, duration_seconds)

    return TranscriptionResponse(
        text=text,
        model=str(body.get("model") or model),
        language=language,
        segments=segments,
        processing_time_ms=elapsed_ms,
        estimated_cost_usd=est_cost,
        actual_cost_usd=actual_cost,
    )


def run_chat_analysis_openrouter(
    *,
    api_key: str,
    model: str,
    system_prompt: str,
    user_prompt: str,
    max_tokens: int = 1800,
    temperature: float = 0.2,
    app_url: str | None = None,
    timeout_seconds: float = 90.0,
) -> ChatAnalysisResponse:
    """Run structured JSON lecturette evaluation on OpenRouter Chat Completions."""
    if not api_key or api_key.startswith("YOUR_"):
        raise LLMProviderError("OpenRouter API key is not configured for lecturette analysis.")

    payload: dict[str, Any] = {
        "model": model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "response_format": {"type": "json_object"},
        "temperature": temperature,
        "max_tokens": max_tokens,
    }

    body, elapsed_ms = _post_json_with_retry(
        OPENROUTER_CHAT_URL,
        payload,
        _headers(api_key, app_url=app_url),
        timeout_seconds=timeout_seconds,
        max_retries=1,
    )
    try:
        content = body["choices"][0]["message"]["content"]
        if not isinstance(content, str):
            content = json.dumps(content)
    except (KeyError, IndexError, TypeError) as exc:
        raise LLMProviderError("Unexpected response format from OpenRouter chat endpoint.") from exc

    usage = body.get("usage") if isinstance(body.get("usage"), dict) else {}
    in_tok = int(usage.get("prompt_tokens") or 0)
    out_tok = int(usage.get("completion_tokens") or 0)
    actual_cost = float(usage["cost"]) if isinstance(usage.get("cost"), (int, float)) else None
    returned_model = str(body.get("model") or model)
    est_cost = estimate_chat_cost_usd(model, in_tok, out_tok)

    return ChatAnalysisResponse(
        content=content,
        model=returned_model,
        provider="openrouter",
        input_tokens=in_tok,
        output_tokens=out_tok,
        processing_time_ms=elapsed_ms,
        estimated_cost_usd=est_cost,
        actual_cost_usd=actual_cost,
    )
