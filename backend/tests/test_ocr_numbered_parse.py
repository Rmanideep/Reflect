import unittest

from app.ocr.service import _parse_numbered_items_from_text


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
