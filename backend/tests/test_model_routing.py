import dataclasses
import json
import os
import unittest
from unittest import mock

from app.ai.providers.base import LLMProviderError, LLMResponse
from app.ai.providers.registry import get_escalation_provider, get_stage_provider
from app.ai.usage_cost import estimate_cost_usd
from app.core.config import _load_model_config, _load_routing, get_settings
from app.evaluation_engine.evaluators.tat import TATEvaluator, TATInput
from app.evaluation_engine.evaluators.wat import WATEvaluator, WATInput
from app.evaluation_engine.orchestrator import EvaluationOrchestrator
from app.evaluation_engine.schemas import EvidenceDirection, ResponseInput, TestTypeCode

_ROUTED_ENV = {
    "AI_PROVIDER": "openrouter",
    "AI_MODEL": "qwen/qwen4-max",
    "AI_API_KEY": "sk-or",
    "AI_ENABLE_THINKING": "true",
    "AI_WAT_MODEL": "qwen/qwen4-35b-a3b",
    "AI_WAT_ENABLE_THINKING": "false",
    "AI_SRT_PROVIDER": "gemini",
    "AI_SRT_MODEL": "gemini-3.5-flash-lite",
    "GEMINI_API_KEY": "gm-key",
    "AI_ESCALATION_MODEL": "qwen/qwen4-max",
}


def _routing(env: dict[str, str]):
    with mock.patch.dict(os.environ, env, clear=True):
        ai = _load_model_config("AI_")
        stages, escalation, _practice = _load_routing(ai)
    return ai, stages, escalation


def _practice(env: dict[str, str]):
    with mock.patch.dict(os.environ, env, clear=True):
        return _load_routing(_load_model_config("AI_"))[2]


class _ScriptedProvider:
    provider_name = "fake"

    def __init__(self, model: str, replies: list[str | Exception], tokens: tuple[int, int] = (1000, 1000)) -> None:
        self.model = model
        self.replies = list(replies)
        self.tokens = tokens
        self.prompts: list[str] = []

    def generate_json(self, system_prompt: str, user_prompt: str, json_schema=None) -> LLMResponse:
        self.prompts.append(user_prompt)
        reply = self.replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return LLMResponse(
            content=reply,
            model_provider="fake",
            model_identifier=self.model,
            input_tokens=self.tokens[0],
            output_tokens=self.tokens[1],
        )


def _tat_reply(ref: str, quote: str) -> str:
    return json.dumps(
        {
            "evidence_items": [
                {
                    "ref": ref,
                    "quoted_text": quote,
                    "observation": "He plans with friends.",
                    "evidence_direction": "constructive",
                    "confidence_label": "low",
                }
            ]
        }
    )


class RoutingConfigTest(unittest.TestCase):
    def test_unset_stages_inherit_the_main_model(self) -> None:
        ai, stages, escalation = _routing(
            {"AI_PROVIDER": "openrouter", "AI_MODEL": "qwen/qwen4-max", "AI_API_KEY": "sk-or"}
        )
        self.assertIsNone(escalation)
        for stage in ("tat", "wat", "srt", "sdt", "synthesis"):
            self.assertEqual(stages[stage], ai)

    def test_stage_overrides_model_provider_and_thinking(self) -> None:
        ai, stages, escalation = _routing(_ROUTED_ENV)
        self.assertEqual(stages["tat"].model, "qwen/qwen4-max")
        self.assertTrue(stages["tat"].enable_thinking)
        wat = stages["wat"]
        self.assertEqual((wat.provider, wat.model, wat.api_key), ("openrouter", "qwen/qwen4-35b-a3b", "sk-or"))
        self.assertFalse(wat.enable_thinking)
        srt = stages["srt"]
        self.assertEqual((srt.provider, srt.model, srt.api_key), ("gemini", "gemini-3.5-flash-lite", "gm-key"))
        self.assertIsNotNone(escalation)
        self.assertEqual(escalation.model, "qwen/qwen4-max")

    def test_price_override_is_not_inherited_by_a_different_model(self) -> None:
        env = {**_ROUTED_ENV, "AI_PRICE_INPUT_PER_MILLION": "9", "AI_PRICE_OUTPUT_PER_MILLION": "9"}
        _, stages, _ = _routing(env)
        self.assertEqual(stages["tat"].input_price_per_million, 9.0)
        self.assertIsNone(stages["wat"].input_price_per_million)

    def test_registry_builds_one_provider_per_stage(self) -> None:
        ai, stages, escalation = _routing(_ROUTED_ENV)
        cfg = dataclasses.replace(get_settings(), ai=ai, stage_models=stages, escalation=escalation)
        self.assertEqual(get_stage_provider("wat", cfg).model, "qwen/qwen4-35b-a3b")
        self.assertEqual(get_stage_provider("srt", cfg).provider_name, "gemini")
        self.assertEqual(get_escalation_provider(cfg).model, "qwen/qwen4-max")
        no_escalation = dataclasses.replace(cfg, escalation=None)
        self.assertIsNone(get_escalation_provider(no_escalation))

    def test_practice_model_is_separate_and_optional(self) -> None:
        practice = _practice({**_ROUTED_ENV, "AI_PRACTICE_MODEL": "qwen/qwen4-30b"})
        self.assertEqual((practice.provider, practice.model, practice.api_key), ("openrouter", "qwen/qwen4-30b", "sk-or"))
        gemini = {"AI_PROVIDER": "gemini", "GEMINI_API_KEY": "gm-key"}
        self.assertIsNone(_practice(gemini))

    def test_practice_and_ocr_use_qwen_when_gemini_is_the_main_provider(self) -> None:
        env = {
            "AI_PROVIDER": "gemini",
            "GEMINI_API_KEY": "gm-key",
            "OPENROUTER_API_KEY": "sk-or",
        }
        with mock.patch.dict(os.environ, env, clear=True):
            ai = _load_model_config("AI_")
            practice = _load_routing(ai)[2]
            from app.core.config import _ocr_model_config

            ocr = _ocr_model_config(ai)
        self.assertEqual((practice.provider, practice.model, practice.api_key), ("openrouter", "qwen/qwen4-35b-a3b", "sk-or"))
        self.assertEqual((ocr.provider, ocr.model, ocr.api_key), ("openrouter", "qwen/qwen3.8-flash", "sk-or"))
        self.assertFalse(practice.enable_thinking)
        self.assertFalse(ocr.enable_thinking)

    def test_practice_defaults_to_the_cheap_qwen_model_instead_of_max(self) -> None:
        practice = _practice(_ROUTED_ENV)
        self.assertEqual((practice.provider, practice.model, practice.api_key), ("openrouter", "qwen/qwen4-35b-a3b", "sk-or"))
        self.assertEqual(practice.fallback_models, ())
        self.assertIsNone(practice.input_price_per_million)

        direct = _practice({"AI_PROVIDER": "qwen", "QWEN_API_KEY": "dash"})
        self.assertEqual((direct.provider, direct.model), ("qwen", "qwen4-35b-a3b"))
        self.assertFalse(direct.enable_thinking)

        cfg = dataclasses.replace(get_settings(), practice=practice)
        with mock.patch("app.ai.providers.registry.get_settings", return_value=cfg):
            from app.ai.providers.registry import get_practice_provider

            self.assertEqual(get_practice_provider().model, "qwen/qwen4-35b-a3b")

    def test_practice_evaluators_use_the_practice_model(self) -> None:
        env = {**_ROUTED_ENV, "AI_PRACTICE_MODEL": "qwen/qwen4-35b-a3b"}
        ai, stages, escalation = _routing(env)
        cfg = dataclasses.replace(
            get_settings(), ai=ai, stage_models=stages, escalation=escalation, practice=_practice(env)
        )
        with mock.patch("app.ai.providers.registry.get_settings", return_value=cfg):
            practice = EvaluationOrchestrator()._build_evaluators(use_ai=True, practice=True)
            full = EvaluationOrchestrator()._build_evaluators(use_ai=True)
        self.assertEqual({e.provider.model for e in practice.values()}, {"qwen/qwen4-35b-a3b"})
        self.assertEqual(full[TestTypeCode.TAT].provider.model, "qwen/qwen4-max")
        self.assertEqual(practice[TestTypeCode.TAT].escalation_provider.model, "qwen/qwen4-max")


class EscalationTest(unittest.TestCase):
    def setUp(self) -> None:
        self.response = ResponseInput(response_text="He planned the hike carefully with his friends.")

    def test_invalid_cheap_answer_is_retried_on_the_escalation_model(self) -> None:
        cheap = _ScriptedProvider("qwen4-35b-a3b", ["{not json"])
        strong = _ScriptedProvider("qwen4-max", [_tat_reply("1", "planned the hike carefully")])
        out = TATEvaluator(provider=cheap, escalation_provider=strong).evaluate_tat(
            TATInput(responses=[self.response]), use_ai=True
        )
        self.assertEqual(out.model_identifier, "qwen4-max")
        self.assertEqual(out.retry_count, 1)
        self.assertEqual((out.input_tokens, out.output_tokens), (2000, 2000))
        expected = estimate_cost_usd(model="qwen4-35b-a3b", input_tokens=1000, output_tokens=1000) + estimate_cost_usd(
            model="qwen4-max", input_tokens=1000, output_tokens=1000
        )
        self.assertAlmostEqual(out.estimated_cost_usd, expected)

    def test_provider_error_on_cheap_model_escalates(self) -> None:
        cheap = _ScriptedProvider("qwen4-35b-a3b", [LLMProviderError("503 overloaded")])
        strong = _ScriptedProvider("qwen4-max", [_tat_reply("1", "planned the hike carefully")])
        out = TATEvaluator(provider=cheap, escalation_provider=strong).evaluate_tat(
            TATInput(responses=[self.response]), use_ai=True
        )
        self.assertEqual(out.model_identifier, "qwen4-max")
        self.assertEqual((out.input_tokens, out.output_tokens), (1000, 1000))

    def test_provider_error_without_escalation_is_raised(self) -> None:
        cheap = _ScriptedProvider("qwen4-max", [LLMProviderError("401 bad key")])
        with self.assertRaises(LLMProviderError):
            TATEvaluator(provider=cheap).evaluate_tat(TATInput(responses=[self.response]), use_ai=True)

    def test_synthesis_falls_back_to_escalation_model(self) -> None:
        cheap = _ScriptedProvider("qwen4-35b-a3b", ["not json"])
        strong = _ScriptedProvider(
            "qwen4-max",
            [json.dumps({"personality_narrative": "Two paragraphs.", "piq_contradictions": ["A clash."]})],
        )
        narrative, contradictions, tokens_in, tokens_out, model, cost = (
            EvaluationOrchestrator()._synthesize_piq_and_personality(
                provider=cheap,
                escalation=strong,
                evaluator_outputs=[],
                cross_test_result=None,
                piq_context=None,
            )
        )
        self.assertEqual(narrative, "Two paragraphs.")
        self.assertEqual(contradictions, ["A clash."])
        self.assertEqual((tokens_in, tokens_out, model), (2000, 2000, "qwen4-max"))
        self.assertGreater(cost, 0)


class BlankAnswerTest(unittest.TestCase):
    def test_blank_answers_are_not_sent_to_the_model(self) -> None:
        written = ResponseInput(stimulus_text="COURAGE", response_text="Courage helps me speak up in class.")
        blank = ResponseInput(stimulus_text="FEAR", response_text="   ")
        reply = json.dumps(
            {
                "evidence_items": [
                    {
                        "ref": "1",
                        "quoted_text": "Courage helps me speak up",
                        "observation": "He links courage to speaking.",
                        "evidence_direction": "constructive",
                        "confidence_label": "low",
                    },
                    {"ref": "2", "quoted_text": "", "observation": "Blank."},
                ]
            }
        )
        provider = _ScriptedProvider("qwen4-35b-a3b", [reply])
        out = WATEvaluator(provider=provider).evaluate_wat(WATInput(responses=[written, blank]), use_ai=True)

        sent = provider.prompts[0]
        self.assertIn('"ref": "1"', sent)
        self.assertNotIn('"ref": "2"', sent)
        self.assertIn("1 of 2 items were left blank", sent)
        self.assertEqual([i.response_id for i in out.evidence_items], [written.response_id, blank.response_id])
        self.assertEqual(out.evidence_items[1].evidence_direction, EvidenceDirection.INSUFFICIENT_EVIDENCE)

    def test_all_blank_test_makes_no_model_call(self) -> None:
        provider = _ScriptedProvider("qwen4-max", [])
        out = WATEvaluator(provider=provider).evaluate_wat(
            WATInput(responses=[ResponseInput(stimulus_text="FEAR", response_text="")]), use_ai=True
        )
        self.assertEqual(provider.prompts, [])
        self.assertEqual(out.model_provider, "deterministic")
        self.assertTrue(out.evidence_items[0].is_insufficient_evidence)


if __name__ == "__main__":
    unittest.main()
