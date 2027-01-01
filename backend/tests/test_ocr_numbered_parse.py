import unittest

from app.ocr.service import (
    _ingest_booklet_items,
    _parse_numbered_items_from_text,
    _recover_numbered_booklet_items,
)


class OCRNumberedParseTest(unittest.TestCase):
    def test_srt_sheet_keeps_padded_numbers_across_pages(self) -> None:
        text = """
--- Page 1 ---
01. I will help the injured person.
02. Inform the nearest police station.
--- Page 2 ---
31) Take charge and organise the group.
32 I will start first aid.
"""
        items = _parse_numbered_items_from_text(text)
        self.assertEqual(items["1"], "I will help the injured person.")
        self.assertEqual(items["2"], "Inform the nearest police station.")
        self.assertEqual(items["31"], "Take charge and organise the group.")
        self.assertEqual(items["32"], "I will start first aid.")
        self.assertNotIn("page", " ".join(items.values()).lower())

    def test_paragraph_gaps_stay_inside_one_numbered_story(self) -> None:
        text = """
01. Arjun saw the flooded road.

He organised two classmates and cleared the drain.

02. Meera made dosage cards for the rural camp.
"""
        items = _parse_numbered_items_from_text(text)
        self.assertEqual(
            items["1"],
            "Arjun saw the flooded road.\n\nHe organised two classmates and cleared the drain.",
        )
        self.assertEqual(items["2"], "Meera made dosage cards for the rural camp.")

    def test_sentence_starting_with_a_number_does_not_split_a_story(self) -> None:
        text = """
01. The rescue started at dawn.
2 hours later the team reached the village and began first aid.
02. The next story starts here.
"""
        items = _parse_numbered_items_from_text(text)
        self.assertIn("2 hours later", items["1"])
        self.assertEqual(items["2"], "The next story starts here.")

    def test_recover_splits_merged_numbered_blob(self) -> None:
        merged = {
            "1": "01. First reaction stays here.\n\n02. Second reaction stays separate.",
        }
        items = _recover_numbered_booklet_items(merged)
        self.assertEqual(items["1"], "First reaction stays here.")
        self.assertEqual(items["2"], "Second reaction stays separate.")

    def test_ocr_comma_after_blank_number_does_not_invent_an_answer(self) -> None:
        text = """
31.
32.
43.
44,
45.
"""
        items = _parse_numbered_items_from_text(text)
        self.assertEqual(items["31"], "")
        self.assertEqual(items["32"], "")
        self.assertEqual(items["43"], "")
        self.assertEqual(items["44"], "")
        self.assertEqual(items["45"], "")

    def test_blank_number_stays_blank_and_does_not_take_the_next_answer(self) -> None:
        text = """
31.
32. Inform the nearest police station.
33.
34. Take charge and organise the group.
"""
        items = _parse_numbered_items_from_text(text)
        self.assertEqual(items["31"], "")
        self.assertEqual(items["32"], "Inform the nearest police station.")
        self.assertEqual(items["33"], "")
        self.assertEqual(items["34"], "Take charge and organise the group.")

    def test_ingest_keeps_blank_numbered_items(self) -> None:
        items, _meta = _ingest_booklet_items(
            [
                {"number": 31, "text": ""},
                {"number": 32, "text": "I will start first aid."},
            ]
        )
        self.assertEqual(items["31"], "")
        self.assertEqual(items["32"], "I will start first aid.")

    def test_recover_keeps_blank_numbers_from_a_merged_blob(self) -> None:
        items = _recover_numbered_booklet_items(
            {"31": "31.\n32. Second reaction stays separate."}
        )
        self.assertEqual(items["31"], "")
        self.assertEqual(items["32"], "Second reaction stays separate.")

    def test_sdt_heading_is_stripped_from_the_answer(self) -> None:
        items = _recover_numbered_booklet_items(
            {"1": "Parents' Opinion My parents consider me dependable."}
        )
        self.assertEqual(items["1"], "My parents consider me dependable.")

    def test_array_schema_items_keep_written_numbers(self) -> None:
        items, _meta = _ingest_booklet_items(
            [
                {"number": 21, "text": "Preparation keeps the group ready."},
                {"number": 22, "text": "I will start first aid."},
            ]
        )
        self.assertEqual(items["21"], "Preparation keeps the group ready.")
        self.assertEqual(items["22"], "I will start first aid.")
