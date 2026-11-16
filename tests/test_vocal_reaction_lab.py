"""Check reaction lab data and resume behavior without loading speech models."""

import json
import hashlib
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from scripts import vocal_reaction_lab as lab


class ReactionLabTests(unittest.TestCase):
    def setUp(self):
        output = lab.ROOT / "test-output"
        output.mkdir(exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(dir=output)
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)

    def test_empty_user_values_are_preserved_without_rewriting_config(self):
        defaults = {
            "vocalReactionLab": {"device": "cpu", "seeds": [1]},
            "settings": {"speechVoice": "default-voice", "speechSpeed": "1"},
        }
        (self.root / "config.defaults.json").write_text(json.dumps(defaults), encoding="utf-8")
        (self.root / ".local").mkdir()
        config = self.root / ".local/config.json"
        original = b'{"values":{"speechVoice":""},"vocalReactionLab":{"seeds":[]}}'
        config.write_bytes(original)
        with patch.object(lab, "ROOT", self.root):
            options, values = lab.settings()
        self.assertEqual(options["seeds"], [])
        self.assertEqual(values["speechVoice"], "")
        self.assertEqual(config.read_bytes(), original)

    def test_empty_sample_library_creates_no_jobs(self):
        (self.root / "samples.json").write_text('{"samples": []}', encoding="utf-8")
        with patch.object(lab, "ROOT", self.root):
            self.assertEqual(lab.planned_jobs({"samplesFile": "samples.json", "seeds": [41]}), [])

    def test_followup_selection_can_be_explicitly_empty(self):
        sample = {"id": "laugh", "text": "[laughter]", "purpose": "Fixture"}
        (self.root / "samples.json").write_text(json.dumps({"samples": [sample]}), encoding="utf-8")
        with patch.object(lab, "ROOT", self.root):
            self.assertEqual(
                lab.planned_jobs({"samplesFile": "samples.json", "sampleIds": [], "seeds": [44]}),
                [],
            )

    def followup_fixture(self):
        source = self.root / "baseline"
        source.mkdir()
        reference = b"voice reference fixture"
        (source / "reference.wav").write_bytes(reference)
        (source / "laugh-41.wav").write_bytes(b"clip fixture")
        report = {
            "voice": "fixture-voice",
            "speed": "1.15",
            "language": "en",
            "reference_text": "Reference",
            "reference_sha256": hashlib.sha256(reference).hexdigest(),
            "reference_metrics": {},
            "clips": [
                {
                    "id": "laugh-41",
                    "text": "[laughter]",
                    "file": "laugh-41.wav",
                    "purpose": "Baseline",
                    "audio_seconds": 1,
                    "generation_seconds": 1,
                    "bytes": 12,
                }
            ],
        }
        (source / "report.json").write_text(json.dumps(report), encoding="utf-8")
        sample = {"id": "laugh", "text": "[laughter]", "purpose": "Fixture"}
        (self.root / "samples.json").write_text(json.dumps({"samples": [sample]}), encoding="utf-8")
        experiment = self.root / "experiment.json"
        experiment.write_text(
            json.dumps(
                {
                    "referenceDirectory": "baseline",
                    "sampleIds": ["laugh"],
                    "seeds": [44],
                    "comparisonClipIds": ["laugh-41"],
                }
            ),
            encoding="utf-8",
        )
        target = self.root / "followup"
        target.mkdir()
        return source, target, experiment

    def test_followup_preserves_reference_and_copies_comparison_without_changing_source(self):
        source, target, experiment = self.followup_fixture()
        before = {p.name: p.read_bytes() for p in source.iterdir()}
        with (
            patch.object(lab, "ROOT", self.root),
            patch.object(
                lab,
                "settings",
                return_value=(
                    {"samplesFile": "samples.json"},
                    {"speechVoice": "fixture-voice", "speechSpeed": "1.15"},
                ),
            ),
        ):
            lab.prepare_followup(target, experiment)
        report = lab.read_json(target / "report.json")
        self.assertEqual(report["generation_options"], {"sampleIds": ["laugh"], "seeds": [44]})
        self.assertEqual((target / "reference.wav").read_bytes(), before["reference.wav"])
        self.assertEqual(
            (target / report["comparisons"][0]["file"]).read_bytes(), before["laugh-41.wav"]
        )
        self.assertEqual(before, {p.name: p.read_bytes() for p in source.iterdir()})

    def test_followup_rejects_reference_from_a_different_selected_voice(self):
        _, target, experiment = self.followup_fixture()
        with (
            patch.object(lab, "ROOT", self.root),
            patch.object(
                lab,
                "settings",
                return_value=(
                    {"samplesFile": "samples.json"},
                    {"speechVoice": "other-voice", "speechSpeed": "1.15"},
                ),
            ),
        ):
            with self.assertRaisesRegex(ValueError, "selected voice"):
                lab.prepare_followup(target, experiment)
        self.assertFalse((target / "reference.wav").exists())

    def test_followup_rejects_tampered_reference(self):
        source, target, experiment = self.followup_fixture()
        (source / "reference.wav").write_bytes(b"changed")
        with (
            patch.object(lab, "ROOT", self.root),
            patch.object(
                lab,
                "settings",
                return_value=(
                    {"samplesFile": "samples.json"},
                    {"speechVoice": "fixture-voice", "speechSpeed": "1.15"},
                ),
            ),
        ):
            with self.assertRaisesRegex(ValueError, "checksum"):
                lab.prepare_followup(target, experiment)

    def test_resume_requires_matching_inputs_revisions_and_existing_file(self):
        sample = {"id": "laugh", "text": "[laughter]"}
        options = {"modelRevision": "model-a", "sourceRevision": "source-a"}
        report = {
            "model_revision": "model-a",
            "source_revision": "source-a",
            "clips": [{"id": "laugh-41", "text": "[laughter]", "file": "laugh-41.wav"}],
        }
        self.assertFalse(lab.clip_ready(report, self.root, sample, 41, options))
        (self.root / "laugh-41.wav").write_bytes(b"fixture")
        self.assertTrue(lab.clip_ready(report, self.root, sample, 41, options))
        self.assertFalse(
            lab.clip_ready(report, self.root, {**sample, "text": "[breath]"}, 41, options)
        )
        self.assertFalse(
            lab.clip_ready(report, self.root, sample, 41, {**options, "modelRevision": "model-b"})
        )

    def test_duplicate_sample_ids_are_rejected(self):
        sample = {"id": "laugh", "text": "[laughter]", "purpose": "Fixture"}
        (self.root / "samples.json").write_text(
            json.dumps({"samples": [sample, sample]}), encoding="utf-8"
        )
        with patch.object(lab, "ROOT", self.root), self.assertRaisesRegex(ValueError, "unique"):
            lab.planned_jobs({"samplesFile": "samples.json", "seeds": [41]})

    def test_report_escapes_voice_and_failure_messages(self):
        lab.save_report(
            self.root,
            {
                "voice": "<script>voice</script>",
                "reference_text": "Reference",
                "status": "failed",
                "error": "<script>error</script>",
                "clips": [],
            },
        )
        page = (self.root / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("<script>", page)
        self.assertIn("&lt;script&gt;voice", page)


if __name__ == "__main__":
    unittest.main()
