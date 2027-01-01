import dataclasses
import io
import json
import os
import unittest
import urllib.error
import urllib.request
from unittest import mock

from app.ai.providers.base import LLMProviderError
from app.ai.providers.gemini_models import FREE_TIER_MODEL_PRIORITY
from app.ai.providers.gemini_provider import GeminiProvider
from app.ai.providers.openai_compatible_provider import OpenAICompatibleProvider
from app.ai.providers.registry import build_provider, get_llm_provider, get_ocr_provider
from app.ai.usage_cost import rates_for_model
from app.core.config import _load_model_config, get_settings


class _Body:
    def __init__(self, raw: bytes) -> None:
        self.raw = raw

    def read(self) -> bytes:
        return self.raw

    def __enter__(self) -> "_Body":
        return self

    def __exit__(self, *args: object) -> bool:
        return False


def _chat_reply(content: str, model: str = "qwen4-max", finish_reason: str = "stop") -> bytes:
    return json.dumps(
        {
            "model": model,
            "choices": [{"message": {"role": "assistant", "content": content}, "finish_reason": finish_reason}],
            "usage": {"prompt_tokens": 120, "completion_tokens": 340},
        }
    ).encode("utf-8")


def _http_error(code: int, body: str) -> urllib.error.HTTPError:
    return urllib.error.HTTPError(
        url="https://example.test", code=code, msg="error", hdrs=None, fp=io.BytesIO(body.encode("utf-8"))
    )


def _configs(env: dict[str, str]):
    with mock.patch.dict(os.environ, env, clear=True):
        ai = _load_model_config("AI_")
        return ai, _load_model_config("OCR_", inherit=ai)


class ModelConfigFromEnvTest(unittest.TestCase):
    def test_switching_provider_is_env_only(self) -> None:
        ai, ocr = _configs(
            {"AI_PROVIDER": "openrouter", "AI_MODEL": "anthropic/claude-sonnet-5.5", "AI_API_KEY": "sk-or"}
        )
        self.assertEqual((ai.provider, ai.model, ai.api_key), ("openrouter", "anthropic/claude-sonnet-5.5", "sk-or"))
        self.assertEqual(ai.fallback_models, ())
        self.assertEqual(ai.timeout_seconds, 600.0)
        self.assertEqual((ocr.provider, ocr.model, ocr.api_key), (ai.provider, ai.model, ai.api_key))

    def test_legacy_gemini_and_qwen_variables_still_work(self) -> None:
        ai, _ = _configs({"GEMINI_API_KEY": "g-key", "GEMINI_MODEL": "gemini-3.5-flash-lite"})
        self.assertEqual((ai.provider, ai.model, ai.api_key), ("gemini", "gemini-3.5-flash-lite", "g-key"))
        self.assertEqual(ai.fallback_models, FREE_TIER_MODEL_PRIORITY)

        ai, _ = _configs({"AI_PROVIDER": "qwen", "DASHSCOPE_API_KEY": "q-key", "QWEN_ENABLE_THINKING": "false"})
        self.assertEqual((ai.model, ai.api_key, ai.enable_thinking), ("qwen4-max", "q-key", False))

    def test_ai_variables_win_over_legacy_ones(self) -> None:
        ai, _ = _configs({"AI_MODEL": "gemini-4-hydrogen", "GEMINI_MODEL": "gemini-3.5-flash-lite"})
        self.assertEqual(ai.model, "gemini-4-hydrogen")

    def test_ocr_can_use_a_different_provider(self) -> None:
        ai, ocr = _configs(
            {
                "AI_PROVIDER": "qwen",
                "AI_API_KEY": "q-key",
                "OCR_PROVIDER": "gemini",
                "OCR_MODEL": "gemini-4-hydrogen",
                "GEMINI_API_KEY": "g-key",
            }
        )
        self.assertEqual(ai.provider, "qwen")
        self.assertEqual((ocr.provider, ocr.model, ocr.api_key), ("gemini", "gemini-4-hydrogen", "g-key"))

    def test_fallback_list_parsing(self) -> None:
        ai, _ = _configs({"AI_FALLBACK_MODELS": "gemini-3.8-flash, gemini-3.6-flash"})
        self.assertEqual(ai.fallback_models, ("gemini-3.8-flash", "gemini-3.6-flash"))
        for blank in ("", "none"):
            ai, _ = _configs({"AI_FALLBACK_MODELS": blank})
            self.assertEqual(ai.fallback_models, ())

    def test_optional_numbers_and_flags(self) -> None:
        ai, _ = _configs(
            {
                "AI_TEMPERATURE": "0.3",
                "AI_ENABLE_THINKING": "true",
                "AI_PRICE_INPUT_PER_MILLION": "1.5",
                "AI_PRICE_OUTPUT_PER_MILLION": "7.5",
                "AI_TIMEOUT": "90",
            }
        )
        self.assertEqual((ai.temperature, ai.enable_thinking, ai.timeout_seconds), (0.3, True, 90.0))
        self.assertEqual((ai.input_price_per_million, ai.output_price_per_million), (1.5, 7.5))


class RegistryTest(unittest.TestCase):
    def test_builds_the_right_provider(self) -> None:
        ai, _ = _configs({"AI_PROVIDER": "gemini", "AI_API_KEY": "g", "AI_MODEL": "gemini-4-hydrogen"})
        provider = build_provider(ai, default_temperature=0.2)
        self.assertIsInstance(provider, GeminiProvider)
        self.assertEqual((provider.model, provider.temperature), ("gemini-4-hydrogen", 0.2))

        ai, _ = _configs({"AI_PROVIDER": "qwen", "AI_API_KEY": "q"})
        provider = build_provider(ai, default_temperature=0.2)
        self.assertIsInstance(provider, OpenAICompatibleProvider)
        self.assertEqual(provider.base_url, "https://dashscope-intl.aliyuncs.com/compatible-mode/v1")
        self.assertEqual(provider.provider_name, "qwen")

    def test_custom_provider_needs_a_base_url(self) -> None:
        ai, _ = _configs({"AI_PROVIDER": "mylab", "AI_API_KEY": "k", "AI_MODEL": "m"})
        with self.assertRaises(LLMProviderError):
            build_provider(ai, default_temperature=0.2)
        ai, _ = _configs(
            {"AI_PROVIDER": "mylab", "AI_API_KEY": "k", "AI_MODEL": "m", "AI_BASE_URL": "https://llm.example/v1/"}
        )
        self.assertEqual(build_provider(ai, default_temperature=0.2).base_url, "https://llm.example/v1")

    def test_get_providers_use_settings_sections(self) -> None:
        ai, ocr = _configs(
            {"AI_PROVIDER": "openai", "AI_API_KEY": "o", "AI_MODEL": "gpt-6.2-sol", "OCR_PROVIDER": "gemini", "OCR_API_KEY": "g"}
        )
        cfg = dataclasses.replace(get_settings(), ai=ai, ocr=ocr)
        self.assertEqual(get_llm_provider(cfg).provider_name, "openai")
        ocr_provider = get_ocr_provider(cfg)
        self.assertIsInstance(ocr_provider, GeminiProvider)
        self.assertEqual(ocr_provider.temperature, 0.1)


class OpenAICompatibleProviderTest(unittest.TestCase):
    def _provider(self, opener, **kwargs) -> OpenAICompatibleProvider:
        return OpenAICompatibleProvider(
            provider_name=kwargs.pop("provider_name", "qwen"),
            api_key="sk-test",
            model=kwargs.pop("model", "qwen4-max"),
            opener=opener,
            **kwargs,
        )

    def test_json_request_and_usage(self) -> None:
        sent: dict[str, object] = {}

        def opener(request: urllib.request.Request, timeout: float) -> _Body:
            sent["url"] = request.full_url
            sent["auth"] = request.get_header("Authorization")
            sent["body"] = json.loads(request.data.decode("utf-8"))
            return _Body(_chat_reply('```json\n{"ok": true}\n```'))

        result = self._provider(opener).generate_json("Return JSON.", "user")
        self.assertEqual(sent["url"], "https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions")
        self.assertEqual(sent["auth"], "Bearer sk-test")
        self.assertEqual(sent["body"]["response_format"], {"type": "json_object"})

    def test_json_schema_is_sent_when_provided(self) -> None:
        sent: dict[str, object] = {}

        def opener(request: urllib.request.Request, timeout: float) -> _Body:
            sent["body"] = json.loads(request.data.decode("utf-8"))
            return _Body(_chat_reply('{"ok": true}'))

        schema = {"type": "object", "properties": {"ok": {"type": "boolean"}}}
        result = self._provider(opener).generate_json("Return JSON.", "user", json_schema=schema)
        self.assertEqual(sent["body"]["response_format"]["type"], "json_schema")
        self.assertEqual(sent["body"]["response_format"]["json_schema"]["schema"], schema)
        self.assertEqual(result.content, '{"ok": true}')
        self.assertNotIn("temperature", sent["body"])
        self.assertNotIn("enable_thinking", sent["body"])
        self.assertEqual(result.content, '{"ok": true}')
        self.assertEqual((result.input_tokens, result.output_tokens), (120, 340))

    def test_optional_settings_are_sent_only_when_set(self) -> None:
        sent: dict[str, object] = {}

        def opener(request: urllib.request.Request, timeout: float) -> _Body:
            sent["body"] = json.loads(request.data.decode("utf-8"))
            return _Body(_chat_reply("{}"))

        self._provider(opener, temperature=0.2, enable_thinking=False).generate_json("JSON", "u")
        self.assertEqual(sent["body"]["temperature"], 0.2)
        self.assertFalse(sent["body"]["enable_thinking"])

    def test_vision_sends_images_as_data_urls(self) -> None:
        sent: dict[str, object] = {}

        def opener(request: urllib.request.Request, timeout: float) -> _Body:
            sent["body"] = json.loads(request.data.decode("utf-8"))
            return _Body(_chat_reply("1. text"))

        result = self._provider(opener).generate_vision("sys", "Transcribe", ["QUJD"], json_mode=False)
        content = sent["body"]["messages"][1]["content"]
        self.assertEqual(content[0], {"type": "text", "text": "Transcribe"})
        self.assertEqual(content[1]["image_url"]["url"], "data:image/png;base64,QUJD")
        self.assertNotIn("response_format", sent["body"])
        self.assertEqual(result.content, "1. text")

    def test_fallback_model_used_on_quota(self) -> None:
        seen: list[str] = []

        def opener(request: urllib.request.Request, timeout: float) -> _Body:
            model = json.loads(request.data.decode("utf-8"))["model"]
            seen.append(model)
            if model == "qwen4-max":
                raise _http_error(429, '{"error": "rate limit"}')
            return _Body(_chat_reply("{}", model=model))

        result = self._provider(opener, fallback_models=("qwen4-35b-a3b",)).generate_json("JSON", "u")
        self.assertEqual(seen, ["qwen4-max", "qwen4-35b-a3b"])
        self.assertEqual(result.model_identifier, "qwen4-35b-a3b")

    def test_errors_raise_provider_error(self) -> None:
        def unauthorized(request: urllib.request.Request, timeout: float) -> _Body:
            raise _http_error(401, '{"error": {"code": "invalid_api_key"}}')

        with self.assertRaises(LLMProviderError) as ctx:
            self._provider(unauthorized).generate_json("JSON", "u")
        self.assertIn("401", str(ctx.exception))

        with self.assertRaises(LLMProviderError) as ctx:
            self._provider(lambda r, timeout: _Body(_chat_reply("", finish_reason="length"))).generate_json("JSON", "u")
        self.assertIn("length", str(ctx.exception))

        with self.assertRaises(LLMProviderError):
            OpenAICompatibleProvider(provider_name="qwen", api_key="", model="qwen4-max")


class OpenRouterTest(unittest.TestCase):
    def test_qwen_via_openrouter_from_env(self) -> None:
        ai, _ = _configs({"AI_PROVIDER": "openrouter", "AI_MODEL": "qwen/qwen4-max", "OPENROUTER_API_KEY": "sk-or"})
        cfg = dataclasses.replace(get_settings(), ai=ai, ocr=ai, frontend_url="https://reflect.example")
        provider = get_llm_provider(cfg)
        self.assertEqual(provider.base_url, "https://openrouter.ai/api/v1")
        self.assertEqual(provider.extra_headers, {"X-Title": "Reflect", "HTTP-Referer": "https://reflect.example"})
        rates = rates_for_model("qwen/qwen4-max")
        self.assertEqual((rates.input_per_million, rates.output_per_million), (1.425, 4.275))

    def test_reasoning_flag_and_headers(self) -> None:
        sent: dict[str, object] = {}

        def opener(request: urllib.request.Request, timeout: float) -> _Body:
            sent["body"] = json.loads(request.data.decode("utf-8"))
            sent["title"] = request.get_header("X-title")
            return _Body(_chat_reply("{}", model="qwen/qwen4-max"))

        provider = OpenAICompatibleProvider(
            provider_name="openrouter",
            api_key="sk-or",
            model="qwen/qwen4-max",
            enable_thinking=False,
            extra_headers={"X-Title": "Reflect", "HTTP-Referer": ""},
            opener=opener,
        )
        provider.generate_json("JSON", "u")
        self.assertEqual(sent["body"]["reasoning"], {"enabled": False})
        self.assertNotIn("enable_thinking", sent["body"])
        self.assertEqual(sent["title"], "Reflect")

    def test_error_in_ok_response(self) -> None:
        def busy_then_ok(models: list[str]):
            def opener(request: urllib.request.Request, timeout: float) -> _Body:
                model = json.loads(request.data.decode("utf-8"))["model"]
                models.append(model)
                if model == "qwen/qwen4-max":
                    return _Body(json.dumps({"error": {"code": 429, "message": "rate limited"}}).encode("utf-8"))
                return _Body(_chat_reply("{}", model=model))

            return opener

        seen: list[str] = []
        provider = OpenAICompatibleProvider(
            provider_name="openrouter",
            api_key="sk-or",
            model="qwen/qwen4-max",
            fallback_models=("google/gemini-4-hydrogen",),
            opener=busy_then_ok(seen),
        )
        self.assertEqual(provider.generate_json("JSON", "u").model_identifier, "google/gemini-4-hydrogen")
        self.assertEqual(seen, ["qwen/qwen4-max", "google/gemini-4-hydrogen"])

        bad = OpenAICompatibleProvider(
            provider_name="openrouter",
            api_key="sk-or",
            model="qwen/qwen4-max",
            opener=lambda r, timeout: _Body(b'{"error": {"code": 402, "message": "Insufficient credits"}}'),
        )
        with self.assertRaises(LLMProviderError) as ctx:
            bad.generate_json("JSON", "u")
        self.assertIn("Insufficient credits", str(ctx.exception))


class GeminiVisionTest(unittest.TestCase):
    def test_vision_sends_inline_images(self) -> None:
        sent: dict[str, object] = {}

        def opener(request: urllib.request.Request, timeout: float) -> _Body:
            sent["body"] = json.loads(request.data.decode("utf-8"))
            payload = {"candidates": [{"content": {"parts": [{"text": "1. text"}]}}], "usageMetadata": {}}
            return _Body(json.dumps(payload).encode("utf-8"))

        provider = GeminiProvider(api_key="g", model="gemini-4-hydrogen", temperature=0.1, fallback_models=(), opener=opener)
        result = provider.generate_vision("sys", "Transcribe", ["QUJD"])
        parts = sent["body"]["contents"][0]["parts"]
        self.assertEqual(parts[1], {"inlineData": {"mimeType": "image/png", "data": "QUJD"}})
        self.assertNotIn("responseMimeType", sent["body"]["generationConfig"])
        self.assertEqual(result.content, "1. text")


class PriceOverrideTest(unittest.TestCase):
    def test_env_price_wins_for_the_configured_model(self) -> None:
        ai, ocr = _configs(
            {"AI_PROVIDER": "openai", "AI_MODEL": "gpt-6.2-sol", "AI_PRICE_INPUT_PER_MILLION": "2", "AI_PRICE_OUTPUT_PER_MILLION": "10"}
        )
        fake = dataclasses.replace(get_settings(), ai=ai, ocr=ocr)
        with mock.patch("app.core.config.get_settings", return_value=fake):
            rates = rates_for_model("gpt-6.2-sol-2026-12-01")
            self.assertEqual((rates.input_per_million, rates.output_per_million), (2.0, 10.0))
            self.assertEqual(rates_for_model("qwen4-max").output_per_million, 4.275)


if __name__ == "__main__":
    unittest.main()
