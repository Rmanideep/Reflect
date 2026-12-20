import json
from time import perf_counter
from typing import Callable
import urllib.error
import urllib.request

from app.ai.providers.base import LLMProviderError, LLMResponse

UrlOpen = Callable[..., object]

DEFAULT_QWEN_BASE_URL = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1"
DEFAULT_QWEN_MODEL = "qwen4-max"


def _strip_code_fence(text: str) -> str:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("\n", 1)[1] if "\n" in cleaned else ""
        if cleaned.rstrip().endswith("```"):
            cleaned = cleaned.rstrip()[:-3]
    return cleaned.strip()


class QwenProvider:
    """Alibaba Cloud Model Studio (Qwen) provider using the OpenAI-compatible Chat Completions API."""

    provider_name = "qwen"

    def __init__(
        self,
        api_key: str | None,
        model: str = DEFAULT_QWEN_MODEL,
        base_url: str = DEFAULT_QWEN_BASE_URL,
        timeout_seconds: float = 600.0,
        enable_thinking: bool = True,
        opener: UrlOpen | None = None,
    ) -> None:
        self.api_key = (api_key or "").strip()
        if not self.api_key or self.api_key.startswith("YOUR_"):
            raise LLMProviderError(
                "QWEN_API_KEY is not configured. Set it in backend/.env to use Qwen."
            )
        self.model = (model or "").strip() or DEFAULT_QWEN_MODEL
        self.base_url = (base_url or "").strip().rstrip("/") or DEFAULT_QWEN_BASE_URL
        self.timeout_seconds = timeout_seconds
        self.enable_thinking = enable_thinking
        self.opener = opener

    def generate_json(self, system_prompt: str, user_prompt: str) -> LLMResponse:
        payload: dict[str, object] = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            # json_object mode is rejected unless the messages contain the word "JSON".
            "response_format": {"type": "json_object"},
            "enable_thinking": self.enable_thinking,
        }
        if not self.enable_thinking:
            payload["temperature"] = 0.2

        request = urllib.request.Request(
            f"{self.base_url}/chat/completions",
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.api_key}",
            },
            method="POST",
        )
        open_url = self.opener or urllib.request.urlopen
        started = perf_counter()
        try:
            with open_url(request, timeout=self.timeout_seconds) as response:
                raw_body = response.read().decode("utf-8")
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="ignore")
            raise LLMProviderError(f"Qwen API request failed (HTTP {exc.code}): {detail}") from exc
        except urllib.error.URLError as exc:
            raise LLMProviderError(f"Failed to connect to Qwen at {self.base_url}: {exc.reason}") from exc
        except TimeoutError as exc:
            raise LLMProviderError(f"Qwen request timed out after {self.timeout_seconds}s") from exc

        elapsed_ms = max(1, int((perf_counter() - started) * 1000))
        try:
            parsed = json.loads(raw_body)
            choice = parsed["choices"][0]
            content = choice["message"]["content"] or ""
        except (json.JSONDecodeError, KeyError, IndexError, TypeError) as exc:
            raise LLMProviderError("Unexpected response format from Qwen API") from exc
        if not content.strip():
            reason = choice.get("finish_reason") if isinstance(choice, dict) else None
            raise LLMProviderError(f"Qwen returned an empty reply (finish_reason={reason}).")

        usage = parsed.get("usage") or {}
        model_used = str(parsed.get("model") or self.model)
        return LLMResponse(
            content=_strip_code_fence(content),
            model_provider=self.provider_name,
            model_identifier=model_used,
            model_version=model_used,
            input_tokens=usage.get("prompt_tokens"),
            output_tokens=usage.get("completion_tokens"),
            processing_time_ms=elapsed_ms,
        )
