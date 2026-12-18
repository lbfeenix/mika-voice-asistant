"""Editable sources, gender selection and saved audio playback."""

import io
import json
from pathlib import Path
import tempfile
import unittest
import wave

from mika.vocal_library import VocalLibrary
from mika.vocal_reactions import VocalReactions

ROOT = Path(__file__).resolve().parents[1]


def wav(value=1000, channels=1, rate=16000, seconds=0.25):
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as output:
        output.setparams((channels, 2, rate, 0, "NONE", "not compressed"))
        output.writeframes(
            int(value).to_bytes(2, "little", signed=True) * channels * round(seconds * rate)
        )
    return buffer.getvalue()


class VocalLibraryTests(unittest.TestCase):
    def setUp(self):
        (ROOT / "test-output").mkdir(exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(dir=ROOT / "test-output")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.defaults = {
            "settings": {"assistantGender": "feminine", "speechSpeed": "1.0"},
            "vocalReactions": {
                "directory": "old-packs",
                "libraryDirectory": "library",
                "libraryDefaultsFile": "library-defaults.json",
            },
        }
        self.save_defaults()
        self.library = VocalLibrary(self.root)
        self.group = self.library.create("Laughter")
        self.female = self.library.upload(self.group, "female.wav", "feminine", wav())
        self.male = self.library.upload(self.group, "male.wav", "masculine", wav(1200))

    def save_defaults(self):
        (self.root / "config.defaults.json").write_text(json.dumps(self.defaults))

    def user(self, values=None, options=None):
        (self.root / ".local").mkdir(exist_ok=True)
        path = self.root / ".local/config.json"
        path.write_text(json.dumps({"values": values or {}, "vocalReactions": options or {}}))
        return path

    def test_gender_selects_sources_and_playback_uses_uploaded_audio(self):
        catalog = self.library.catalog("voice-a")
        self.assertEqual([item["id"] for item in catalog["clips"]], [self.female])
        self.assertTrue(catalog["clips"][0]["original"])
        self.assertEqual(VocalReactions(self.root).read(self.female)[0], wav())
        self.user({"assistantGender": "masculine"})
        self.assertEqual(
            [item["id"] for item in self.library.catalog("voice-a")["clips"]], [self.male]
        )
        self.user({"assistantGender": "neutral"})
        self.assertEqual(
            [item["id"] for item in self.library.catalog("voice-a")["clips"]], [self.female]
        )

    def test_upload_downmixes_stereo_without_amplifying_it(self):
        identifier = self.library.upload(self.group, "stereo.wav", "feminine", wav(120, channels=2))
        data, _ = self.library.read(identifier)
        self.assertEqual(data, wav(120))

    def test_deleted_groups_and_empty_libraries_stay_empty(self):
        self.library.delete(self.group)
        self.assertEqual(VocalLibrary(self.root).catalog("voice-a")["groups"], [])

    def test_disabled_directory_and_user_empty_values_are_preserved(self):
        path = self.user(options={"libraryDirectory": ""})
        original = path.read_bytes()
        with self.assertRaisesRegex(ValueError, "disabled"):
            self.library.catalog("voice-a")
        self.assertEqual(path.read_bytes(), original)
        path = self.user(options={"libraryDirectory": ""})
        original = path.read_bytes()
        self.assertEqual(VocalReactions(self.root).catalog("voice-a")["clips"], [])
        with self.assertRaisesRegex(ValueError, "disabled"):
            self.library.catalog("voice-a")
        self.assertEqual(path.read_bytes(), original)

    def test_bad_uploads_and_traversal_ids_are_rejected(self):
        for data in (wav(0), b"not audio", wav()[:-100], wav(rate=8000)):
            with self.subTest(size=len(data)), self.assertRaises(ValueError):
                self.library.upload(self.group, "bad.wav", "feminine", data)
        with self.assertRaises(ValueError):
            self.library.delete(self.group, "../outside")


if __name__ == "__main__":
    unittest.main()
