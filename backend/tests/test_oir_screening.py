import json
import unittest
import uuid

from app.screening.oir_sets import (
    OIR_SETS,
    get_oir_set,
    list_oir_sets,
    score_oir_set,
)


class TestOirSets(unittest.TestCase):
    def test_ten_sets_with_progressive_difficulty(self) -> None:
        meta = list_oir_sets()
        self.assertEqual(len(meta), 10)
        self.assertEqual(meta[0]["difficulty"], "Moderate")
        self.assertEqual(meta[3]["difficulty"], "Moderate–Hard")
        self.assertEqual(meta[9]["difficulty"], "Hard")
        for m in meta:
            self.assertEqual(m["total_questions"], 100)
            self.assertEqual(m["booklet_1_count"], 50)
            self.assertEqual(m["booklet_2_count"], 50)

    def test_all_questions_have_unique_options_and_valid_keys(self) -> None:
        for s in OIR_SETS:
            seen_ids: set[str] = set()
            all_q = s["booklet_1"] + s["booklet_2"]
            self.assertEqual(len(all_q), 100)
            for q in all_q:
                self.assertNotIn(q["id"], seen_ids)
                seen_ids.add(q["id"])
                self.assertEqual(len(q["options"]), 4)
                self.assertTrue(0 <= q["correct_index"] < 4)
                self.assertTrue(q["explanation"].strip())
                if "option_visuals" in q:
                    self.assertEqual(len(q["option_visuals"]), 4)
                    keys = [json.dumps(v, sort_keys=True) for v in q["option_visuals"]]
                    self.assertEqual(len(set(keys)), 4, f"Duplicate visual in {q['id']}")
                else:
                    self.assertEqual(len(set(q["options"])), 4, f"Duplicate option in {q['id']}")

    def test_strip_answers_hides_keys(self) -> None:
        public = get_oir_set(1, include_answers=False)
        assert public is not None
        for q in public["booklet_1"] + public["booklet_2"]:
            self.assertNotIn("correct_index", q)
            self.assertNotIn("explanation", q)

    def test_scoring_and_review_snapshot(self) -> None:
        raw = get_oir_set(5, include_answers=True)
        assert raw is not None
        all_q = raw["booklet_1"] + raw["booklet_2"]
        # Answer first 10 correctly, next 5 incorrectly, rest unanswered
        answers: dict[str, int] = {}
        for q in all_q[:10]:
            answers[q["id"]] = q["correct_index"]
        for q in all_q[10:15]:
            answers[q["id"]] = (q["correct_index"] + 1) % 4

        result = score_oir_set(5, answers)
        assert result is not None
        self.assertEqual(result["correct"], 10)
        self.assertEqual(result["incorrect"], 5)
        self.assertEqual(result["unanswered"], 85)
        self.assertEqual(result["difficulty"], "Moderate–Hard")
        self.assertEqual(len(result["review"]), 100)
        self.assertEqual(result["review"][0]["selected_index"], all_q[0]["correct_index"])
        self.assertTrue(result["review"][0]["is_correct"])
        self.assertIsNone(result["review"][99]["selected_index"])

    def test_dice_and_cube_net_present(self) -> None:
        cats = {q["category"] for q in OIR_SETS[0]["booklet_2"]}
        self.assertIn("Dice & Cubes", cats)
        self.assertIn("Cube Net Folding", cats)
        self.assertIn("Paper Folding & Cutting", cats)
        self.assertIn("Dual-Rule Series", cats)
        self.assertIn("Clock Mirror Image", cats)

    def test_persistence_model_if_sqlalchemy_available(self) -> None:
        try:
            from sqlalchemy import create_engine, select
            from sqlalchemy.orm import Session
            from app.database.base import Base
            import app.database.models  # noqa: F401
            from app.database.models.identity import User
            from app.database.models.screening import OirAttempt
        except ImportError:
            self.skipTest("SQLAlchemy not installed in this Python environment")

        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        uid_a = uuid.uuid4()
        uid_b = uuid.uuid4()
        scored = score_oir_set(8, {})
        assert scored is not None

        with Session(engine) as db:
            db.add(User(id=uid_a, email="a@example.com", hashed_password="x"))
            db.add(User(id=uid_b, email="b@example.com", hashed_password="x"))
            attempt = OirAttempt(
                user_id=uid_a,
                set_number=scored["set_number"],
                title=scored["title"],
                difficulty=scored["difficulty"],
                total=scored["total"],
                correct=scored["correct"],
                incorrect=scored["incorrect"],
                unanswered=scored["unanswered"],
                booklet_1_score=scored["booklet_1_score"],
                booklet_1_total=scored["booklet_1_total"],
                booklet_2_score=scored["booklet_2_score"],
                booklet_2_total=scored["booklet_2_total"],
                percentage=scored["percentage"],
                oir_band=scored["oir_band"],
                band_note=scored["band_note"],
                duration_seconds=1200,
                answers={},
                category_breakdown=scored["category_breakdown"],
                review=scored["review"],
            )
            db.add(attempt)
            db.commit()
            db.refresh(attempt)

            # User A sees it; User B cannot.
            found_a = db.execute(
                select(OirAttempt).where(OirAttempt.id == attempt.id, OirAttempt.user_id == uid_a)
            ).scalar_one_or_none()
            found_b = db.execute(
                select(OirAttempt).where(OirAttempt.id == attempt.id, OirAttempt.user_id == uid_b)
            ).scalar_one_or_none()
            self.assertIsNotNone(found_a)
            self.assertIsNone(found_b)
            self.assertEqual(len(found_a.review), 100)


if __name__ == "__main__":
    unittest.main()
