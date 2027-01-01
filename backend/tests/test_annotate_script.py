import json
from pathlib import Path
import tempfile
import unittest

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.ai.providers.base import LLMResponse
from app.database.base import Base
import app.database.models  # noqa: F401
from app.database.models.test_engine import TestContent
from scripts.annotate_stimuli import (
    sync_srt_stimuli,
    sync_tat_stimuli,
    sync_wat_stimuli,
)


class _MockWatProvider:
    provider_name = "gemini"

    def generate_json(self, system_prompt: str, user_prompt: str, json_schema=None) -> LLMResponse:
        words = [w.strip() for w in user_prompt.replace("Words:", "").splitlines() if w.strip()]
        mapping = {}
        for w in words:
            lw = w.lower()
            mapping[w] = (
                "positive"
                if lw in {"courage", "team"}
                else "negative"
                if lw == "fear"
                else "neutral"
            )
        return LLMResponse(
            content=json.dumps(mapping),
            model_provider="gemini",
            model_identifier="mock",
        )


class AnnotateScriptTest(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine)

    def test_sync_tat_wat_srt_folders_and_idempotency(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            tat_dir = root / "tat"
            annotated_tat_dir = root / "annotated" / "tat"
            wat_dir = root / "wat"
            srt_dir = root / "srt"
            tat_dir.mkdir()
            wat_dir.mkdir()
            srt_dir.mkdir()

            (tat_dir / "img_01.jpg").write_bytes(b"fake-jpg-1")
            (tat_dir / "img_02.png").write_bytes(b"fake-png-2")
            # Duplicate image bytes under a different filename should be ignored
            (tat_dir / "img_01_copy.jpg").write_bytes(b"fake-jpg-1")
            (wat_dir / "words.txt").write_text(
                "COURAGE\ncourage\n  Courage  \nTABLE\nFEAR\n",
                encoding="utf-8",
            )
            (srt_dir / "situations.txt").write_text(
                "You miss the last train before an exam.\n"
                "you miss  the last train before an exam.\n"
                "A teammate falls ill.\n",
                encoding="utf-8",
            )

            with Session(self.engine) as db:
                tat_map = {"img_01.jpg": "normal", "img_02.png": ("hazy", "female")}
                t_added = sync_tat_stimuli(
                    db,
                    tat_dir=tat_dir,
                    annotated_tat_dir=annotated_tat_dir,
                    tag_resolver=lambda p: tat_map[p.name],
                )
                annotated_wat_dir = Path(tmp) / "annotated_wat"
                annotated_srt_dir = Path(tmp) / "annotated_srt"
                w_added = sync_wat_stimuli(
                    db,
                    wat_dir=wat_dir,
                    annotated_wat_dir=annotated_wat_dir,
                    use_ai=True,
                    provider=_MockWatProvider(),
                )
                s_added = sync_srt_stimuli(
                    db,
                    srt_dir=srt_dir,
                    annotated_srt_dir=annotated_srt_dir,
                )

                self.assertEqual(t_added, 2)
                self.assertEqual(w_added, 3)
                self.assertEqual(s_added, 2)
                self.assertTrue((annotated_tat_dir / "tat_001.jpg").is_file())
                self.assertTrue((annotated_tat_dir / "tat_002.png").is_file())
                self.assertFalse((annotated_tat_dir / "tat_003.jpg").exists())
                self.assertFalse((tat_dir / "img_01.jpg").exists())
                self.assertFalse((tat_dir / "img_01_copy.jpg").exists())

                # Re-running with a re-uploaded duplicate image should add 0
                (tat_dir / "reupload.jpg").write_bytes(b"fake-jpg-1")

                # Re-running should add 0 duplicates
                self.assertEqual(
                    sync_tat_stimuli(
                        db,
                        tat_dir=tat_dir,
                        annotated_tat_dir=annotated_tat_dir,
                        tag_resolver=lambda _: "moderate",
                    ),
                    0,
                )
                self.assertEqual(
                    sync_wat_stimuli(
                        db,
                        wat_dir=wat_dir,
                        annotated_wat_dir=annotated_wat_dir,
                        use_ai=True,
                        provider=_MockWatProvider(),
                    ),
                    0,
                )
                self.assertEqual(
                    sync_srt_stimuli(
                        db,
                        srt_dir=srt_dir,
                        annotated_srt_dir=annotated_srt_dir,
                    ),
                    0,
                )

                all_rows = db.scalars(select(TestContent)).all()
                self.assertEqual(len(all_rows), 7)
                tags = [r.annotation_tags for r in all_rows if r.annotation_tags]
                self.assertIn({"category": "normal", "gender_focus": "neutral"}, tags)
                self.assertIn({"category": "hazy", "gender_focus": "female"}, tags)
                self.assertIn({"category": "positive"}, tags)
                self.assertIn({"category": "neutral"}, tags)
                self.assertIn({"category": "negative"}, tags)

    def test_tat_images_are_fitted_to_standard_size_and_near_duplicates_dropped(self) -> None:
        from PIL import Image, ImageDraw

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            tat_dir = root / "tat"
            annotated_tat_dir = root / "annotated" / "tat"
            tat_dir.mkdir()

            portrait = Image.new("RGB", (800, 1200), (236, 234, 230))
            draw = ImageDraw.Draw(portrait)
            draw.ellipse((200, 300, 600, 900), fill=(60, 60, 60))
            draw.rectangle((100, 950, 700, 1100), fill=(120, 120, 120))
            portrait.save(tat_dir / "a_portrait.png")
            portrait.resize((600, 900)).save(tat_dir / "b_resized_copy.jpg", quality=80)

            with Session(self.engine) as db:
                added = sync_tat_stimuli(
                    db,
                    tat_dir=tat_dir,
                    annotated_tat_dir=annotated_tat_dir,
                    tag_resolver=lambda _: ("normal", "male"),
                )

            self.assertEqual(added, 1)
            out = annotated_tat_dir / "tat_001.jpg"
            self.assertTrue(out.is_file())
            self.assertEqual(list(tat_dir.iterdir()), [])
            with Image.open(out) as img:
                self.assertEqual(img.size, (1200, 900))
                # Side padding takes the paper tone instead of stark white
                self.assertLess(max(img.getpixel((20, 450))), 245)
            csv_text = (annotated_tat_dir / "annotated_tat.csv").read_text(encoding="utf-8")
            self.assertIn("tat_001.jpg,/media/tat/tat_001.jpg,normal,male,true", csv_text)


if __name__ == "__main__":
    unittest.main()
