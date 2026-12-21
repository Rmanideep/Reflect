import csv
import unittest

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.database.base import Base
import app.database.models  # noqa: F401
from app.database.models.test_engine import TestContent
from app.test_engine import service
from app.test_engine.practice_sets import load_practice_sets

ANNOTATED = service.BACKEND_ROOT / "data" / "annotated"


def _set_texts(db: Session, code: str) -> list[list[str]]:
    return [[item.prompt_text for item in s.items] for s in load_practice_sets(db, code, None)]


def _seed_first_batch_only(db: Session) -> None:
    """A database seeded before the second batch existed: first-batch rows, no set_label."""
    types_map = service.ensure_default_test_types(db)
    for code, folder, field in (("WAT", "wat", "word"), ("SRT", "srt", "situation")):
        with (ANNOTATED / folder / f"annotated_{folder}.csv").open(encoding="utf-8", newline="") as fh:
            for row in csv.DictReader(fh):
                if row.get("set_label"):
                    continue
                category = (row.get("category") or "").strip()
                db.add(
                    TestContent(
                        test_type_id=types_map[code].id,
                        prompt_text=row[field].strip(),
                        annotation_tags={"category": category} if category else None,
                        is_active=True,
                    )
                )
    db.commit()
    service.apply_srt_rewrites(db, ANNOTATED / "srt" / "srt_rewrites.csv")


class PracticeSetBatchTests(unittest.TestCase):
    def setUp(self) -> None:
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        self.db = Session(engine)

    def tearDown(self) -> None:
        self.db.close()

    def test_new_batch_adds_ten_sets_without_changing_the_first_five(self) -> None:
        _seed_first_batch_only(self.db)
        before = {code: _set_texts(self.db, code) for code in ("WAT", "SRT")}
        self.assertEqual(len(before["WAT"]), 5)
        self.assertEqual(len(before["SRT"]), 5)

        added = service.seed_annotated_stimuli_if_empty(self.db)
        self.assertEqual(added["WAT"], 590)
        self.assertEqual(added["SRT"], 600)

        for code in ("WAT", "SRT"):
            after = _set_texts(self.db, code)
            self.assertEqual(len(after), 15)
            self.assertEqual(after[:5], before[code])
            old_items = {text for s in before[code] for text in s}
            for new_set in after[5:]:
                self.assertEqual(len(new_set), 60)
                self.assertFalse(old_items & set(new_set))

        # A second startup adds nothing.
        self.assertEqual(service.seed_annotated_stimuli_if_empty(self.db).get("WAT"), None)
        self.assertEqual(service.seed_annotated_stimuli_if_empty(self.db).get("SRT"), None)

    def test_fresh_database_gets_all_fifteen_sets_with_balanced_wat(self) -> None:
        service.seed_annotated_stimuli_if_empty(self.db)
        wat_sets = load_practice_sets(self.db, "WAT", None)
        self.assertEqual(len(wat_sets), 15)
        self.assertEqual(len(load_practice_sets(self.db, "SRT", None)), 15)
        for practice_set in wat_sets:
            self.assertEqual(len(practice_set.items), 60)
            self.assertLessEqual(practice_set.composition().get("negative", 0), 20)
            unique = {item.prompt_text for item in practice_set.items}
            self.assertEqual(len(unique), 59)

    def test_new_srts_are_second_person_and_gender_neutral(self) -> None:
        service.seed_annotated_stimuli_if_empty(self.db)
        srt_type = service._get_test_type(self.db, "SRT")
        new_srts = self.db.scalars(
            select(TestContent.prompt_text).where(
                TestContent.test_type_id == srt_type.id, TestContent.set_label == "set-02"
            )
        ).all()
        self.assertEqual(len(new_srts), 600)
        gendered = {"he", "she", "his", "her", "him", "himself", "herself"}
        for text in new_srts:
            self.assertTrue(text.endswith("You..."), text)
            words = {w.strip(".,'").lower() for w in text.split()}
            self.assertFalse(words & gendered, text)


if __name__ == "__main__":
    unittest.main()
