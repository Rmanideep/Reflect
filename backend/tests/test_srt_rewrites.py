import csv
import re
import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.database.base import Base
import app.database.models  # noqa: F401
from app.database.models.test_engine import TestContent
from app.test_engine import service
from app.test_engine.practice_sets import load_practice_sets

SRT_DIR = service.BACKEND_ROOT / "data" / "annotated" / "srt"
GENDERED = re.compile(r"\b(he|she|his|her|him|himself|herself)\b", re.I)


def _pairs() -> list[tuple[str, str]]:
    with (SRT_DIR / "srt_rewrites.csv").open(encoding="utf-8", newline="") as fh:
        return [(row["original"], row["situation"]) for row in csv.DictReader(fh)]


def _srt_sets(db: Session) -> list[list[str]]:
    return [[item.prompt_text for item in s.items] for s in load_practice_sets(db, "SRT", None)]


class SrtRewriteTests(unittest.TestCase):
    def setUp(self) -> None:
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        self.db = Session(engine)

    def tearDown(self) -> None:
        self.db.close()

    def test_existing_database_is_reworded_without_changing_sets(self) -> None:
        srt_type = service.ensure_default_test_types(self.db)["SRT"]
        for original, _ in _pairs():
            self.db.add(TestContent(test_type_id=srt_type.id, prompt_text=original, is_active=True))
        self.db.commit()
        before = _srt_sets(self.db)

        self.assertEqual(service.apply_srt_rewrites(self.db, SRT_DIR / "srt_rewrites.csv"), 300)

        reworded = dict(_pairs())
        self.assertEqual(_srt_sets(self.db), [[reworded[t] for t in s] for s in before])
        self.assertEqual(service.apply_srt_rewrites(self.db, SRT_DIR / "srt_rewrites.csv"), 0)

    def test_fresh_seed_gets_the_same_sets_as_a_reworded_database(self) -> None:
        service.seed_annotated_stimuli_if_empty(self.db)
        fresh = _srt_sets(self.db)

        other = Session(create_engine("sqlite:///:memory:"))
        Base.metadata.create_all(other.get_bind())
        srt_type = service.ensure_default_test_types(other)["SRT"]
        for original, _ in _pairs():
            other.add(TestContent(test_type_id=srt_type.id, prompt_text=original, is_active=True))
        other.commit()
        service.apply_srt_rewrites(other, SRT_DIR / "srt_rewrites.csv")
        self.assertEqual(fresh[: len(_srt_sets(other))], _srt_sets(other))
        other.close()

    def test_reworded_situations_are_second_person_and_gender_neutral(self) -> None:
        for _, text in _pairs():
            self.assertTrue(text.endswith("You..."), text)
            self.assertIsNone(GENDERED.search(text), text)


if __name__ == "__main__":
    unittest.main()
