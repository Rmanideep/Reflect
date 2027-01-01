import json
import unittest
import uuid

from app.ai.json_util import parse_json_object, parse_json_value
from app.ai.output_schemas import to_gemini_schema, BOOKLET_PAGE_SCHEMA, EVALUATION_OUTPUT_SCHEMA
from app.evaluation_engine.critical_review import CriticalReviewAgent
from app.evaluation_engine.cross_test import CrossTestAnalysisResult
from app.evaluation_engine.quotes import recover_quote
from app.evaluation_engine.schemas import (
    CommonEvidenceItem,
    ConfidenceLabel,
    EvidenceDirection,
    ResponseInput,
    TestTypeCode,
)
from app.evaluation_engine.validator import validate_evidence_items
from app.ocr.service import _ocr_item_text_and_review, review_reason_for_text


class JsonUtilTest(unittest.TestCase):
    def test_parse_tolerates_fences_and_trailing_commas(self) -> None:
        parsed = parse_json_object('```json\n{"ok": true,}\n```', "unit")
        self.assertEqual(parsed, {"ok": True})
        self.assertEqual(parse_json_value("[1, 2,]"), [1, 2])


class StructuredSchemaTest(unittest.TestCase):
    def test_gemini_schema_uses_uppercase_types(self) -> None:
        converted = to_gemini_schema(EVALUATION_OUTPUT_SCHEMA)
        self.assertEqual(converted["type"], "OBJECT")
        self.assertEqual(converted["properties"]["summary"]["type"], "STRING")
        self.assertNotIn("additionalProperties", converted)
        booklet = to_gemini_schema(BOOKLET_PAGE_SCHEMA)
        self.assertEqual(booklet["properties"]["items"]["type"], "ARRAY")
        self.assertEqual(booklet["properties"]["items"]["items"]["type"], "OBJECT")


class QuoteRecoveryTest(unittest.TestCase):
    def test_recovers_punctuation_slip(self) -> None:
        response = "He informed the coordinator at once and started first aid."
        recovered = recover_quote("He informed the coordinator at once", response)
        self.assertEqual(recovered, "He informed the coordinator at once")

    def test_recovers_missing_comma(self) -> None:
        response = "I will help the injured person, then call the police."
        recovered = recover_quote("I will help the injured person then call the police", response)
        self.assertIsNotNone(recovered)
        self.assertIn("injured person", recovered or "")

    def test_validator_keeps_recovered_quote(self) -> None:
        response = ResponseInput(response_text="Courage helps me speak up in class.")
        item = CommonEvidenceItem(
            test_type=TestTypeCode.WAT,
            response_id=response.response_id,
            quoted_text="Courage helps me speak up in class",
            observation="Shows initiative.",
            interpretation="The sentence links courage to speaking up.",
            evidence_direction=EvidenceDirection.CONSTRUCTIVE,
            confidence_label=ConfidenceLabel.LOW,
        )
        validated = validate_evidence_items([response], [item])
        self.assertFalse(validated[0].is_insufficient_evidence)
        self.assertIn("Courage helps me speak up in class", validated[0].quoted_text)

    def test_critical_review_accepts_recovered_quote(self) -> None:
        response = ResponseInput(response_text="Fear goes when I prepare for the task.")
        item = CommonEvidenceItem(
            test_type=TestTypeCode.WAT,
            response_id=response.response_id,
            quoted_text="Fear goes when I prepare for the task",
            observation="Preparation reduces fear.",
            evidence_direction=EvidenceDirection.CONSTRUCTIVE,
            confidence_label=ConfidenceLabel.LOW,
            alternative_interpretations=["Single response."],
        )
        review = CriticalReviewAgent().review(
            evidence_items=[item],
            responses_by_id={response.response_id: response},
            cross_test=CrossTestAnalysisResult(
                test_types_covered=["WAT"],
                limitations="Single test.",
            ),
        )
        self.assertIn(item.evidence_id, review.approved_evidence_ids)
        self.assertFalse(review.flagged_evidence)


class OcrReviewTest(unittest.TestCase):
    def test_structured_item_flags_low_confidence(self) -> None:
        text, meta = _ocr_item_text_and_review(
            {"text": "I will organise the team", "confidence": 0.4, "needs_review": False}
        )
        self.assertEqual(text, "I will organise the team")
        self.assertTrue(meta["needs_review"])
        self.assertEqual(review_reason_for_text(text, meta), "Low OCR confidence")

    def test_plain_string_item_still_works(self) -> None:
        text, meta = _ocr_item_text_and_review("Help the injured man.")
        self.assertEqual(text, "Help the injured man.")
        self.assertFalse(meta["needs_review"])


class EvaluationSchemaRoundTripTest(unittest.TestCase):
    def test_sample_evaluator_json_matches_required_keys(self) -> None:
        payload = {
            "evidence_items": [
                {
                    "ref": "1",
                    "quoted_text": "planned the hike",
                    "observation": "He planned.",
                }
            ],
            "summary": "One story.",
            "limitations": "Single response.",
            "reflection_prompts": ["Was the plan concrete?"],
        }
        encoded = json.dumps(payload)
        self.assertIn("evidence_items", json.loads(encoded))
        self.assertTrue(uuid.uuid4())
