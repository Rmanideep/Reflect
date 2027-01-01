import json
import unittest
import uuid

from pydantic import ValidationError

from app.ai.prompts.registry import PROMPT_FILES, get_prompt
from app.ai.providers.base import LLMProviderError, LLMResponse
from app.evaluation_engine.evaluators.sdt import SDTEvaluator, SDTInput
from app.evaluation_engine.evaluators.srt import SRTEvaluator, SRTInput
from app.evaluation_engine.evaluators.tat import TATEvaluator, TATInput
from app.evaluation_engine.evaluators.wat import WATEvaluator, WATInput
from app.evaluation_engine.schemas import (
    CommonEvidenceItem,
    ConfidenceLabel,
    PIQContextInput,
    ResponseInput,
    TestTypeCode,
)


class _MockProvider:
    provider_name = "gemini"

    def __init__(self, raw_content: str) -> None:
        self.raw_content = raw_content

    def generate_json(self, system_prompt: str, user_prompt: str, json_schema=None) -> LLMResponse:
        return LLMResponse(
            content=self.raw_content,
            model_provider="gemini",
            model_identifier="synthetic-model",
            input_tokens=100,
            output_tokens=50,
            processing_time_ms=15,
        )


class EvaluatorsTest(unittest.TestCase):
    def test_markdown_prompts_exist_for_all_seven_components(self) -> None:
        for key in PROMPT_FILES:
            loaded = get_prompt(key)
            self.assertIn("Never invent OLQ numerical scores", loaded.system_prompt)
            self.assertTrue(len(loaded.task_prompt) > 20)

    def test_each_evaluator_runs_independently(self) -> None:
        tat_out = TATEvaluator().evaluate_tat(
            TATInput(
                responses=[
                    ResponseInput(
                        stimulus_id="TAT-SYN-01",
                        stimulus_text="Synthetic: Two students preparing notes in a library.",
                        response_text="Asha noticed her classmate struggling with the syllabus and organised a study group.",
                    )
                ]
            )
        )
        self.assertEqual(tat_out.test_type, TestTypeCode.TAT)
        self.assertFalse(tat_out.evidence_items[0].is_insufficient_evidence)

        wat_out = WATEvaluator().evaluate_wat(
            WATInput(
                responses=[
                    ResponseInput(
                        stimulus_id="WAT-SYN-01",
                        stimulus_text="COURAGE",
                        response_text="Courage helps a person speak honestly.",
                    )
                ]
            )
        )
        self.assertEqual(wat_out.test_type, TestTypeCode.WAT)
        self.assertFalse(wat_out.evidence_items[0].is_insufficient_evidence)

        srt_out = SRTEvaluator().evaluate_srt(
            SRTInput(
                responses=[
                    ResponseInput(
                        stimulus_id="SRT-SYN-01",
                        stimulus_text="Synthetic: A team member falls ill before a deadline.",
                        response_text="He redistributed tasks calmly and informed the coordinator.",
                    )
                ]
            )
        )
        self.assertEqual(srt_out.test_type, TestTypeCode.SRT)
        self.assertFalse(srt_out.evidence_items[0].is_insufficient_evidence)

        sdt_out = SDTEvaluator().evaluate_sdt(
            SDTInput(
                responses=[
                    ResponseInput(
                        stimulus_id="SDT-SYN-01",
                        stimulus_text="Synthetic: Peers' opinion.",
                        response_text="My classmates rely on me to stay calm and finish group work on time.",
                    )
                ]
            )
        )
        self.assertEqual(sdt_out.test_type, TestTypeCode.SDT)
        self.assertFalse(sdt_out.evidence_items[0].is_insufficient_evidence)

    def test_missing_responses_and_missing_stimuli_handled(self) -> None:
        empty_tat = TATEvaluator().evaluate_tat(TATInput(responses=[]))
        self.assertEqual(empty_tat.evidence_items, [])
        self.assertIn("Insufficient data", empty_tat.limitations)

        no_stimulus = SRTEvaluator().evaluate_srt(
            SRTInput(
                responses=[
                    ResponseInput(
                        stimulus_text=None,
                        response_text="I checked the schedule and informed everyone immediately.",
                    )
                ]
            )
        )
        self.assertIn("Original stimulus text was not provided", no_stimulus.evidence_items[0].limitations or "")

    def test_short_refs_replace_ids_in_prompt_and_reply(self) -> None:
        first = ResponseInput(stimulus_id="WAT-01", stimulus_text="COURAGE", response_text="Courage helps me speak up in class.")
        second = ResponseInput(stimulus_id="WAT-02", stimulus_text="FEAR", response_text="Fear goes when I prepare for the task.")
        reply = json.dumps(
            {
                "evidence_items": [
                    {
                        "ref": 2,
                        "quoted_text": "Fear goes when I prepare",
                        "observation": "He links fear to preparation.",
                        "evidence_direction": "constructive",
                        "confidence_label": "low",
                    }
                ]
            }
        )
        seen_prompts: list[str] = []

        class _RecordingProvider(_MockProvider):
            def generate_json(self, system_prompt: str, user_prompt: str, json_schema=None) -> LLMResponse:
                seen_prompts.append(user_prompt)
                return super().generate_json(system_prompt, user_prompt)

        out = WATEvaluator(provider=_RecordingProvider(reply)).evaluate_wat(
            WATInput(responses=[first, second]),
            use_ai=True,
        )
        self.assertNotIn(str(first.response_id), seen_prompts[0])
        self.assertNotIn("WAT-01", seen_prompts[0])
        self.assertEqual(out.evidence_items[0].response_id, second.response_id)
        self.assertEqual(out.evidence_items[0].stimulus_id, "WAT-02")

    def test_unknown_ref_triggers_a_retry_then_fails(self) -> None:
        reply = json.dumps(
            {"evidence_items": [{"ref": "9", "quoted_text": "x", "observation": "x"}]}
        )
        with self.assertRaises(LLMProviderError):
            SRTEvaluator(provider=_MockProvider(reply), max_retries=1).evaluate_srt(
                SRTInput(responses=[ResponseInput(response_text="He informed the coordinator at once.")]),
                use_ai=True,
            )

    def test_common_evidence_schema_and_piq_lock(self) -> None:
        item = CommonEvidenceItem(
            test_type=TestTypeCode.TAT,
            response_id=uuid.uuid4(),
            stimulus_id="TAT-SYN-01",
            quoted_text="organised a study group",
            observation="Candidate wrote about organising a study group.",
            potential_dimensions=["initiative"],
            potential_olqs=["organising_ability"],
            confidence_label=ConfidenceLabel.LOW,
            alternative_interpretations=["Single synthetic story."],
        )
        self.assertIsNotNone(item.evidence_id)

        with self.assertRaises(ValidationError):
            PIQContextInput(is_verified=True)  # type: ignore[arg-type]

    def test_invalid_ai_output_raises_clear_error(self) -> None:
        bad_provider = _MockProvider("{not valid json")
        evaluator = TATEvaluator(provider=bad_provider, max_retries=1)
        with self.assertRaises(LLMProviderError):
            evaluator.evaluate_tat(
                TATInput(
                    responses=[
                        ResponseInput(response_text="He planned the hike carefully with his friends.")
                    ]
                ),
                use_ai=True,
            )

    def test_retried_attempts_keep_their_tokens(self) -> None:
        response = ResponseInput(response_text="He planned the hike carefully with his friends.")
        valid = json.dumps(
            {
                "evidence_items": [
                    {
                        "response_id": str(response.response_id),
                        "quoted_text": "planned the hike carefully",
                        "observation": "He planned the hike.",
                        "evidence_direction": "constructive",
                        "confidence_label": "low",
                    }
                ]
            }
        )

        class _FlakyProvider(_MockProvider):
            def __init__(self) -> None:
                self.replies = ["{not valid json", valid]

            def generate_json(self, system_prompt: str, user_prompt: str, json_schema=None) -> LLMResponse:
                self.raw_content = self.replies.pop(0)
                return super().generate_json(system_prompt, user_prompt)

        out = TATEvaluator(provider=_FlakyProvider(), max_retries=1).evaluate_tat(
            TATInput(responses=[response]),
            use_ai=True,
        )
        self.assertEqual(out.retry_count, 1)
        self.assertEqual(out.input_tokens, 200)
        self.assertEqual(out.output_tokens, 100)

if __name__ == "__main__":
    unittest.main()
