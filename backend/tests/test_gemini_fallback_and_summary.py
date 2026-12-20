import io
import json
import unittest
import urllib.error
import uuid

from app.ai.providers.gemini_models import ordered_models, should_try_next_model
from app.ai.providers.gemini_provider import GeminiProvider
from app.evaluation_engine.cross_test import CrossTestAnalysisResult, RecurringOLQ, SkippedStimulusFlag
from app.evaluation_engine.marking import advice_for_response, length_summary, paint_sentences, thought_mark
from app.evaluation_engine.pdf_report import short_answer_notes
from app.evaluation_engine.reports import EvidenceHighlight, calling_name, readable_candidate_summary, resolve_candidate_name
from app.evaluation_engine.schemas import ConfidenceLabel, EvidenceDirection


class _Body:
    def __init__(self, raw: bytes) -> None:
        self.raw = raw

    def read(self) -> bytes:
        return self.raw

    def __enter__(self) -> "_Body":
        return self

    def __exit__(self, *args: object) -> bool:
        return False


def _http_error(code: int, body: str) -> urllib.error.HTTPError:
    return urllib.error.HTTPError(
        url="https://example.test",
        code=code,
        msg="error",
        hdrs=None,
        fp=io.BytesIO(body.encode("utf-8")),
    )


class GeminiFallbackTest(unittest.TestCase):
    def test_blank_model_starts_at_the_top_of_the_priority_list(self) -> None:
        chain = ordered_models(None)
        self.assertEqual(chain[0], "gemini-3.8-flash")
        self.assertEqual(chain[-1], "gemma-4-26b-a4b-it")

    def test_primary_model_stays_first_and_backups_are_unique(self) -> None:
        chain = ordered_models("gemini-2.0-flash")
        self.assertEqual(chain[0], "gemini-2.0-flash")
        self.assertEqual(len(chain), len(set(chain)))
        self.assertLess(chain.index("gemini-3.8-flash"), chain.index("gemini-3.5-flash-lite"))
        self.assertLess(chain.index("gemini-3.5-flash-lite"), chain.index("gemma-4-31b-it"))
        self.assertEqual(chain[-1], "gemma-4-26b-a4b-it")

    def test_quota_and_missing_model_switch_but_a_bad_key_does_not(self) -> None:
        self.assertTrue(should_try_next_model(429, ""))
        self.assertTrue(should_try_next_model(404, "not found"))
        self.assertTrue(should_try_next_model(403, "quota exceeded"))
        self.assertFalse(should_try_next_model(401, "invalid api key"))

    def test_exhausted_primary_model_uses_the_next_model(self) -> None:
        seen: list[str] = []

        def opener(request: urllib.request.Request, timeout: float) -> _Body:
            model = request.full_url.split("/models/")[1].split(":")[0]
            seen.append(model)
            if model == "gemini-3.5-flash-lite":
                raise _http_error(429, '{"error":"quota"}')
            payload = {
                "candidates": [{"content": {"parts": [{"text": "{\"ok\":true}"}]}}],
                "usageMetadata": {"promptTokenCount": 3, "candidatesTokenCount": 2},
            }
            return _Body(json.dumps(payload).encode("utf-8"))

        provider = GeminiProvider(
            api_key="test-key",
            model="gemini-3.5-flash-lite",
            opener=opener,
        )
        result = provider.generate_json("system", "user")
        self.assertEqual(seen[0], "gemini-3.5-flash-lite")
        self.assertEqual(result.model_identifier, "gemini-3.8-flash")
        self.assertEqual(result.content, '{"ok":true}')

    def test_thinking_tokens_count_as_output(self) -> None:
        def opener(request: urllib.request.Request, timeout: float) -> _Body:
            payload = {
                "candidates": [{"content": {"parts": [{"text": "{}"}]}}],
                "usageMetadata": {
                    "promptTokenCount": 100,
                    "candidatesTokenCount": 40,
                    "thoughtsTokenCount": 60,
                },
            }
            return _Body(json.dumps(payload).encode("utf-8"))

        provider = GeminiProvider(api_key="test-key", model="gemini-3.5-flash-lite", opener=opener)
        result = provider.generate_json("system", "user")
        self.assertEqual(result.input_tokens, 100)
        self.assertEqual(result.output_tokens, 100)


class ReadableSummaryTest(unittest.TestCase):
    def test_summary_names_only_supported_qualities(self) -> None:
        highlight = EvidenceHighlight(
            evidence_id=uuid.uuid4(),
            test_type="WAT",
            response_id=uuid.uuid4(),
            quoted_text="I started the work.",
            evidence_direction=EvidenceDirection.CONSTRUCTIVE,
            observation="The line names an action.",
            confidence_label=ConfidenceLabel.MODERATE,
            is_insufficient_evidence=False,
        )
        cross = CrossTestAnalysisResult(
            test_types_covered=["WAT", "SRT"],
            recurring_olqs=[
                RecurringOLQ(olq="Initiative", constructive_count=2, test_types=["WAT", "SRT"]),
                RecurringOLQ(olq="Courage", constructive_count=0, test_types=["SRT"]),
            ],
            skipped_flags=[
                SkippedStimulusFlag(
                    test_type="SRT",
                    stimulus_text="A fire starts.",
                    interpretation="Left blank.",
                ),
            ],
            limitations="Short lines stay unmarked.",
        )
        text = readable_candidate_summary([highlight], cross, "WAT, SRT")
        self.assertIn("Initiative", text)
        self.assertNotIn("Courage", text)
        self.assertIn("1 written response", text)
        self.assertIn("left blank", text)
        self.assertNotIn("teamwork", text.lower())
        self.assertNotIn("dependable", text.lower())

    def test_short_answers_and_name_order(self) -> None:
        notes = short_answer_notes([
            {"test_type": "WAT", "stimulus_text": "FEAR", "response_text": "I ran away"},
            {"test_type": "SRT", "stimulus_text": "A fire started.", "response_text": "He called for help"},
            {"test_type": "TAT", "stimulus_text": "A bridge.", "response_text": " ".join(["word"] * 40)},
            {"test_type": "WAT", "stimulus_text": "HELP", "response_text": "He stopped and walked the child to his parents"},
        ])
        joined = " ".join(notes)
        self.assertIn("FEAR", joined)
        self.assertIn("SRT", joined)
        self.assertIn("TAT", joined)
        self.assertNotIn("HELP", joined)
        self.assertEqual(resolve_candidate_name("Vana Chanikya", {"name": "Other"}), "Vana Chanikya")
        self.assertEqual(resolve_candidate_name("", {"candidate_name": "Chanikya"}), "Chanikya")
        self.assertEqual(calling_name("Vana Chanikya"), "Chanikya")
        marks = paint_sentences(
            "He stayed and called for help. He felt unsure and walked away.",
            "green",
            "He stayed and called for help.",
        )
        self.assertEqual(marks[0][1], "green")
        self.assertEqual(marks[1][1], "red")
        self.assertEqual(thought_mark("He lost his temper at the word."), "red")
        self.assertEqual(thought_mark("Noise."), "yellow")
        self.assertEqual(thought_mark("Win means the score was higher."), "yellow")
        self.assertEqual(thought_mark("He stopped and walked the child to his parents."), "green")
        self.assertEqual(thought_mark(""), "red")
        rows = length_summary([
            {"test_type": "TAT", "response_text": " ".join(["word"] * 120)},
            {"test_type": "TAT", "response_text": " ".join(["word"] * 40)},
            {"test_type": "WAT", "response_text": "He kept his place and finished the turn."},
            {"test_type": "WAT", "response_text": "Noise."},
            {"test_type": "SRT", "response_text": "He called the warden and stayed until the light came back."},
            {"test_type": "SDT", "response_text": "My mother says I look after the house, cook the evening meal, and finish the work she sets before I study."},
        ])
        self.assertEqual(rows, [
            ["TAT", "1", "1"],
            ["WAT", "1", "1"],
            ["SRT", "1", "0"],
            ["SDT", "1", "0"],
        ])
        confirmed = paint_sentences(
            "The path was stony and the load had slipped. He then checked the knot.",
            "green",
            "The path was stony and the load had slipped.",
        )
        self.assertEqual(confirmed[0][1], "green")
        self.assertEqual(confirmed[1][1], "green")
        self.assertEqual(
            advice_for_response("TAT", " ".join(["acted"] * 120), "Add a hero.", "green"),
            "",
        )
        tied = advice_for_response("WAT", "He lost his temper at the referee.", "Stay with the same word and name the next step.", "red")
        self.assertIn("lost his temper", tied.lower())
        self.assertIn("Stay with the same word", tied)
        self.assertIn("blank", advice_for_response("SRT", "", "", "red"))


if __name__ == "__main__":
    unittest.main()
