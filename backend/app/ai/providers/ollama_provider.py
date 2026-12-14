import json
from time import perf_counter
import urllib.error
import urllib.request

from app.ai.providers.base import LLMProviderError, LLMResponse


class OllamaProvider:
    """Local Ollama provider using standard-library HTTP calls."""

    provider_name = "ollama"

    def __init__(
        self,
        base_url: str | None,
        model: str | None,
        timeout_seconds: float = 600.0,
    ) -> None:
        if not base_url or base_url.startswith("YOUR_LOCAL_"):
            raise LLMProviderError(
                "OLLAMA_BASE_URL is not configured. Set it in backend/.env before enabling AI evaluation."
            )
        if not model or model.startswith("YOUR_LOCAL_"):
            raise LLMProviderError(
                "OLLAMA_MODEL is not configured. Set your installed Ollama model name in backend/.env."
            )

        self.base_url = base_url.rstrip("/")
        self.model = model
        self.timeout_seconds = timeout_seconds

    def generate_json(self, system_prompt: str, user_prompt: str) -> LLMResponse:
        url = f"{self.base_url}/api/chat"
        payload = {
            "model": self.model,
            "stream": False,
            "think": False,
            "format": "json",
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        data = json.dumps(payload).encode("utf-8")
        request = urllib.request.Request(
            url,
            data=data,
            headers={"Content-Type": "application/json"},
            method="POST",
        )

        started = perf_counter()
        try:
            with urllib.request.urlopen(request, timeout=self.timeout_seconds) as response:
                raw_body = response.read().decode("utf-8")
        except urllib.error.URLError as exc:
            raise LLMProviderError(
                f"Failed to connect to Ollama at {self.base_url}: {exc.reason}"
            ) from exc
        except TimeoutError as exc:
            raise LLMProviderError(
                f"Ollama request timed out after {self.timeout_seconds}s"
            ) from exc

        elapsed_ms = max(1, int((perf_counter() - started) * 1000))
        try:
            parsed = json.loads(raw_body)
            content = parsed["message"]["content"]
        except (json.JSONDecodeError, KeyError, TypeError) as exc:
            raise LLMProviderError("Unexpected response format from Ollama") from exc

        return LLMResponse(
            content=content,
            model_provider=self.provider_name,
            model_identifier=self.model,
            model_version=parsed.get("model"),
            input_tokens=parsed.get("prompt_eval_count"),
            output_tokens=parsed.get("eval_count"),
            processing_time_ms=elapsed_ms,
        )
