import dataclasses
import io
import json
import unittest
import urllib.error
import urllib.request

from app.ai.providers.base import LLMProviderError
from app.ai.providers.qwen_provider import QwenProvider
from app.ai.providers.registry import get_llm_provider
from app.ai.usage_cost import rates_for_model
from app.core.config import get_settings


class _Body:
    def __init__(self, raw: bytes) -> None:
        self.raw = raw

    def read(self) -> bytes:
        return self.raw

    def __enter__(self) -> "_Body":
        return self

    def __exit__(self, *args: object) -> bool:
        return False


def _reply(content: str, finish_reason: str = "stop") -> bytes:
    return json.dumps(
        {
            "model": "qwen4-max",
            "choices": [{"message": {"role": "assistant", "content": content}, "finish_reason": finish_reason}],
            "usage": {"prompt_tokens": 120, "completion_tokens": 340, "total_tokens": 460},
        }
    ).encode("utf-8")


class QwenProviderTest(unittest.TestCase):
    def test_sends_json_mode_and_reads_usage(self) -> None:
        sent: dict[str, object] = {}

        def opener(request: urllib.request.Request, timeout: float) -> _Body:
            sent["url"] = request.full_url
            sent["auth"] = request.get_header("Authorization")
            sent["body"] = json.loads(request.data.decode("utf-8"))
            return _Body(_reply('{"ok": true}'))

        provider = QwenProvider(api_key="sk-test", base_url="https://example.test/compatible-mode/v1/", opener=opener)
        result = provider.generate_json("Return JSON.", "user")

        self.assertEqual(sent["url"], "https://example.test/compatible-mode/v1/chat/completions")
        self.assertEqual(sent["auth"], "Bearer sk-test")
        body = sent["body"]
        self.assertEqual(body["model"], "qwen4-max")
        self.assertEqual(body["response_format"], {"type": "json_object"})
        self.assertTrue(body["enable_thinking"])
        self.assertNotIn("temperature", body)
        self.assertEqual(result.content, '{"ok": true}')
        self.assertEqual(result.model_provider, "qwen")
        self.assertEqual(result.input_tokens, 120)
        self.assertEqual(result.output_tokens, 340)

    def test_thinking_off_uses_low_temperature(self) -> None:
        sent: dict[str, object] = {}

        def opener(request: urllib.request.Request, timeout: float) -> _Body:
            sent["body"] = json.loads(request.data.decode("utf-8"))
            return _Body(_reply("{}"))

        QwenProvider(api_key="sk-test", enable_thinking=False, opener=opener).generate_json("JSON", "u")
        self.assertFalse(sent["body"]["enable_thinking"])
        self.assertEqual(sent["body"]["temperature"], 0.2)

    def test_strips_code_fence(self) -> None:
        provider = QwenProvider(api_key="sk-test", opener=lambda r, timeout: _Body(_reply('```json\n{"a": 1}\n```')))
        self.assertEqual(provider.generate_json("JSON", "u").content, '{"a": 1}')

    def test_errors_raise_provider_error(self) -> None:
        def http_error(request: urllib.request.Request, timeout: float) -> _Body:
            raise urllib.error.HTTPError(
                url="https://example.test", code=401, msg="error", hdrs=None,
                fp=io.BytesIO(b'{"error": {"code": "invalid_api_key"}}'),
            )

        with self.assertRaises(LLMProviderError) as ctx:
            QwenProvider(api_key="sk-test", opener=http_error).generate_json("JSON", "u")
        self.assertIn("401", str(ctx.exception))

        empty = QwenProvider(api_key="sk-test", opener=lambda r, timeout: _Body(_reply("", "length")))
        with self.assertRaises(LLMProviderError) as ctx:
            empty.generate_json("JSON", "u")
        self.assertIn("length", str(ctx.exception))

    def test_missing_key_is_rejected(self) -> None:
        with self.assertRaises(LLMProviderError):
            QwenProvider(api_key="")

    def test_registry_selects_qwen(self) -> None:
        cfg = dataclasses.replace(get_settings(), ai_provider="qwen", qwen_api_key="sk-test")
        provider = get_llm_provider(cfg)
        self.assertIsInstance(provider, QwenProvider)
        self.assertEqual(provider.model, cfg.qwen_model)

    def test_qwen_rates(self) -> None:
        rates = rates_for_model("qwen4-max")
        self.assertEqual((rates.input_per_million, rates.output_per_million), (1.425, 4.275))


if __name__ == "__main__":
    unittest.main()
