"""Distribution defaults and user overrides must remain independent."""

import json
from copy import deepcopy
from pathlib import Path
import tempfile
import unittest

from mika.config_defaults import load_defaults
from mika.storage import Store, StorageError
from mika.animation_library import AnimationLibrary


class DistributionDefaults(unittest.TestCase):
    def test_conversation_vocals_preserve_empty_groups_and_validate_delays(self):
        store = self.store()
        self.assertEqual(store.effective_settings()["recordingPlaybackMode"], "speakers")
        values = {
            "waitingVocalEnabled": True,
            "waitingVocalDelay": 3.5,
            "waitingVocalGroup": [],
            "monologueVocalEnabled": False,
            "monologueVocalDelay": 15,
            "monologueVocalGroup": ["custom-group", "another-group"],
            "recordingPlaybackMode": "headphones",
        }
        store.patch_settings(values)
        restored = self.store().effective_settings()
        for key, value in values.items():
            self.assertEqual(restored[key], value)
        for value in ("automatic", "", True, None):
            with self.subTest(value=value), self.assertRaises(ValueError):
                store.patch_settings({"recordingPlaybackMode": value})
        for key in ("waitingVocalDelay", "monologueVocalDelay"):
            for value in (0, -1, 3601, True, float("nan"), "2"):
                with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                    store.patch_settings({key: value})

    def test_vocal_group_arrays_and_legacy_selection_migration(self):
        store = self.store()
        config = json.loads(store.config_path.read_text(encoding="utf-8"))
        config["values"].update({"waitingVocalGroup": "saved-group", "monologueVocalGroup": ""})
        store.config_path.write_text(json.dumps(config), encoding="utf-8")
        migrated = self.store()
        self.assertEqual(migrated.effective_settings()["waitingVocalGroup"], ["saved-group"])
        self.assertEqual(migrated.effective_settings()["monologueVocalGroup"], [])
        saved = migrated.config_path.read_bytes()
        self.store()
        self.assertEqual(migrated.config_path.read_bytes(), saved)
        for key in ("waitingVocalGroup", "monologueVocalGroup"):
            for value in ([""], ["same", "same"], [None], [["nested"]], ["../invalid"], True):
                with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                    migrated.patch_settings({key: value})
            migrated.patch_settings({key: []})
            self.assertEqual(self.store().effective_settings()[key], [])

    def test_media_selections_and_names_persist_with_explicit_defaults(self):
        store = self.store()
        selections = {
            "microphone": "browser-microphone-id",
            "microphoneLabel": "USB microphone",
            "cameraDevice": "browser-camera-id",
            "cameraDeviceLabel": "USB camera",
        }
        store.patch_settings(selections)
        restored = self.store().effective_settings()
        for key, value in selections.items():
            self.assertEqual(restored[key], value)
            for invalid in (None, True, "x" * 257):
                with self.subTest(key=key, value=invalid), self.assertRaises(ValueError):
                    store.patch_settings({key: invalid})
        empty = dict.fromkeys(selections, "")
        store.patch_settings(empty)
        restored = self.store().settings()["values"]
        for key in empty:
            self.assertEqual(restored[key], "")

    def test_picture_frame_selection_and_explicit_empty_persist(self):
        store = self.store()
        self.assertEqual(store.effective_settings()["avatarPictureFrame"], "")
        store.patch_settings({"avatarPictureFrame": "01"})
        self.assertEqual(self.store().effective_settings()["avatarPictureFrame"], "01")
        store.patch_settings({"avatarPictureFrame": ""})
        self.assertEqual(self.store().effective_settings()["avatarPictureFrame"], "")
        for value in ("../01", "/01", True, None, "x" * 65):
            with self.subTest(value=value), self.assertRaises(ValueError):
                store.patch_settings({"avatarPictureFrame": value})

    def test_avatar_color_adjustments_preserve_zero_and_validate_bounds(self):
        store = self.store()
        self.assertEqual(store.effective_settings()["avatarColorContrast"], 1)
        self.assertEqual(store.effective_settings()["avatarColorSaturation"], 1)
        store.patch_settings({"avatarColorContrast": 1.4, "avatarColorSaturation": 0})
        self.assertEqual(self.store().effective_settings()["avatarColorContrast"], 1.4)
        self.assertEqual(self.store().effective_settings()["avatarColorSaturation"], 0)
        for key in ("avatarColorContrast", "avatarColorSaturation"):
            for value in (-0.1, 2.1, True, "1", float("nan")):
                with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                    store.patch_settings({key: value})

    def test_shadow_quality_defaults_and_partial_overrides(self):
        store = self.store()
        self.assertEqual(store.effective_settings()["avatarShadowQuality"]["mapSize"], 4096)
        store.patch_settings({"avatarShadowQuality": {"filterRadius": 0, "mapSize": 2048}})
        quality = self.store().effective_settings()["avatarShadowQuality"]
        self.assertEqual(quality["filterRadius"], 0)
        self.assertEqual(quality["mapSize"], 2048)
        self.assertEqual(quality["boundsPadding"], 0.1)
        for value in (
            {"mapSize": 3000},
            {"mapSize": True},
            {"filterRadius": -1},
            {"filterRadius": float("nan")},
            {"boundsPadding": 0},
            {"unknown": 1},
        ):
            with self.subTest(value=value), self.assertRaises(ValueError):
                store.patch_settings({"avatarShadowQuality": value})

    def test_removed_automatic_conversation_preference_is_cleaned_on_load(self):
        store = self.store()
        self.assertNotIn("autoStartConversation", store.effective_settings())
        config = store.settings()
        config["values"].update(
            autoStartConversation=True, autoStartListening=True, listenTimeout="300"
        )
        store.config_path.write_text(json.dumps(config), encoding="utf-8")

        restarted = self.store()
        self.assertNotIn("autoStartConversation", restarted.settings()["values"])
        self.assertNotIn("autoStartConversation", restarted.effective_settings())
        self.assertTrue(restarted.effective_settings()["autoStartListening"])
        self.assertEqual(restarted.effective_settings()["listenTimeout"], "300")
        saved = json.loads(store.config_path.read_text(encoding="utf-8"))
        self.assertNotIn("autoStartConversation", saved["values"])
        self.assertEqual(saved["revision"], config["revision"] + 1)
        self.assertEqual(self.store().settings()["revision"], saved["revision"])
        with self.assertRaises(ValueError):
            restarted.patch_settings({"autoStartConversation": True})

    def test_tts_switches_preserve_explicit_false_and_reload(self):
        store = self.store()
        self.assertTrue(store.effective_settings()["splitSpeechClauses"])
        self.assertFalse(store.effective_settings()["xttsAudioStreaming"])
        self.assertFalse(store.effective_settings()["speechWholeResponse"])
        store.patch_settings(
            {"splitSpeechClauses": False, "xttsAudioStreaming": True, "speechWholeResponse": True}
        )
        self.assertTrue(self.store().effective_settings()["speechWholeResponse"])
        self.assertFalse(self.store().effective_settings()["splitSpeechClauses"])
        self.assertTrue(self.store().effective_settings()["xttsAudioStreaming"])
        store.patch_settings({"xttsAudioStreaming": False})
        self.assertFalse(self.store().effective_settings()["xttsAudioStreaming"])
        for key in ("splitSpeechClauses", "xttsAudioStreaming", "speechWholeResponse"):
            with self.assertRaises(ValueError):
                store.patch_settings({key: "true"})

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.path = self.root / "config.defaults.json"
        self.document = load_defaults()
        self.write()

    def write(self):
        self.path.write_text(json.dumps(self.document), encoding="utf-8")

    def store(self):
        return Store(self.root / "user", defaults_path=self.path)

    def test_changed_defaults_apply_after_restart_without_materializing(self):
        store = self.store()
        store.patch_settings(
            {
                "webSearch": False,
                "musicTempoHold": 0,
                "assistantName": "",
                "languageProfiles": {"en": {"assistantAddress": "Welcome"}},
            }
        )
        original = store.config_path.read_bytes()
        self.document["settings"].update(
            webSearch=True, musicTempoHold=20, assistantName="Example", listenTimeout="90"
        )
        self.document["settings"]["languageProfiles"]["en"]["speechVoice"] = "Bye"
        self.write()
        reloaded = self.store()
        values = reloaded.effective_settings()
        self.assertEqual(values["listenTimeout"], "90")
        self.assertEqual(values["languageProfiles"]["en"]["assistantAddress"], "Welcome")
        self.assertEqual(values["languageProfiles"]["en"]["speechVoice"], "Bye")
        self.assertIs(values["webSearch"], False)
        self.assertEqual(values["musicTempoHold"], 0)
        self.assertEqual(values["assistantName"], "")
        self.assertEqual(reloaded.config_path.read_bytes(), original)
        values["languageProfiles"]["en"]["speechVoice"] = "Mutated"
        self.assertEqual(
            reloaded.effective_settings()["languageProfiles"]["en"]["speechVoice"], "Bye"
        )

    def test_remark_gestures_preserve_explicit_false(self):
        store = self.store()
        self.assertIs(store.effective_settings()["remarkGestures"], True)
        store.patch_settings({"remarkGestures": False})
        self.assertIs(self.store().effective_settings()["remarkGestures"], False)
        with self.assertRaises(ValueError):
            store.patch_settings({"remarkGestures": "false"})

    def test_remark_automatic_switch_persists(self):
        store = self.store()
        self.assertIs(store.effective_settings()["remarksAutomatic"], False)
        store.patch_settings({"remarksAutomatic": True})
        self.assertIs(self.store().effective_settings()["remarksAutomatic"], True)
        store.patch_settings({"remarksAutomatic": False})
        self.assertIs(self.store().effective_settings()["remarksAutomatic"], False)
        with self.assertRaises(ValueError):
            store.patch_settings({"remarksAutomatic": "true"})

    def test_remark_library_defaults_overrides_and_empty_survive_restart(self):
        store = self.store()
        original = store.config_path.read_bytes()
        self.assertEqual(
            store.effective_settings()["remarkLibrary"], self.document["settings"]["remarkLibrary"]
        )
        self.assertNotIn("remarkLibrary", store.settings()["values"])
        self.assertEqual(store.config_path.read_bytes(), original)
        custom = deepcopy(self.document["settings"]["remarkLibrary"][0])
        custom.update(id="custom-remark", text={"cs": "Vlastní hláška.", "en": "Custom remark."})
        store.patch_settings({"remarkLibrary": [custom]})
        self.document["settings"]["remarkLibrary"].append({**deepcopy(custom), "id": "new-default"})
        self.write()
        self.assertEqual(self.store().effective_settings()["remarkLibrary"], [custom])
        store.patch_settings({"remarkLibrary": []})
        self.assertEqual(self.store().effective_settings()["remarkLibrary"], [])
        self.assertEqual(self.store().public_settings()["values"]["remarkLibrary"], [])

    def test_remark_timing_and_quiet_hours_persist(self):
        store = self.store()
        settings = {
            "remarksAutomatic": True,
            "remarkIntervalMin": 2,
            "remarkIntervalMax": 4,
            "remarkRepeatMinutes": 180,
            "remarkQuietHours": True,
            "remarkQuietStart": "23:00",
            "remarkQuietEnd": "07:00",
        }
        store.patch_settings(settings)
        for key, value in settings.items():
            self.assertEqual(self.store().effective_settings()[key], value)
        original = store.config_path.read_bytes()
        for invalid in (
            {"remarkIntervalMin": 5},
            {"remarkIntervalMax": 0},
            {"remarkRepeatMinutes": 0},
            {"remarkQuietStart": "24:00"},
            {"remarksAutomatic": "true"},
        ):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                store.patch_settings(invalid)
            self.assertEqual(store.config_path.read_bytes(), original)

    def test_remark_library_validation_does_not_overwrite_saved_values(self):
        store = self.store()
        item = deepcopy(self.document["settings"]["remarkLibrary"][0])
        original = store.config_path.read_bytes()
        invalid = [
            None,
            {},
            [item, item],
            [{**item, "id": "../invalid"}],
            [{**item, "text": {"cs": "Missing translation."}}],
            [
                {
                    **item,
                    "text": {
                        "cs": "{assistantGender, select, female {Unclosed}",
                        "en": "Invalid template.",
                    },
                }
            ],
            [{**item, "gesture": "unknown"}],
            [{**item, "emotion": {}}],
            [{**item, "mood": "unknown"}],
            [{**item, "extra": True}],
        ]
        for library in invalid:
            with self.subTest(library=library), self.assertRaises(ValueError):
                store.patch_settings({"remarkLibrary": library})
            self.assertEqual(store.config_path.read_bytes(), original)
        self.document["settings"]["remarkLibrary"] = [item, item]
        self.write()
        with self.assertRaises(StorageError):
            self.store()
        self.assertEqual(store.config_path.read_bytes(), original)

    def test_missing_invalid_and_incomplete_defaults_fail_without_writing(self):
        store = self.store()
        original = store.config_path.read_bytes()
        for section, key, value in [
            ("settings", "speechSpeed", "99"),
            ("settings", "webSearch", None),
            ("device", "browserLocation", "true"),
            ("server", "port", 0),
            ("animationRules", "cooldown", -1),
            ("homeAssistant", "token", "secret"),
        ]:
            with self.subTest(section=section, key=key):
                self.document = load_defaults()
                self.document[section][key] = value
                self.write()
                with self.assertRaises(StorageError):
                    self.store()
                self.assertEqual(store.config_path.read_bytes(), original)
        self.document = load_defaults()
        del self.document["settings"]["webSearch"]
        self.write()
        with self.assertRaises(StorageError):
            self.store()
        self.path.write_text("{broken", encoding="utf-8")
        with self.assertRaises(StorageError):
            self.store()
        self.path.unlink()
        with self.assertRaises(StorageError):
            self.store()

    def test_public_settings_separate_defaults_from_overrides_and_credentials(self):
        store = self.store()
        public = store.public_settings()
        self.assertEqual(public["values"], {})
        self.assertEqual(public["defaults"], self.document["settings"])
        self.assertEqual(public["deviceDefaults"], self.document["device"])
        self.assertNotIn("homeAssistant", public)
        self.assertEqual(store.settings()["values"], {})

    def test_uploaded_animation_inherits_distribution_rules(self):
        self.document["animationRules"]["repeatCount"] = 7
        self.write()
        store = self.store()
        with store.connection() as db:
            db.execute(
                "INSERT INTO avatar_animations VALUES (?,?,?,?,?,?,?)",
                (
                    "a" * 32,
                    "Example",
                    "unused.vrma",
                    10,
                    "checksum",
                    json.dumps({"duration": 1, "rules": {"heightOffsetCm": 0}}),
                    "2026-01-01",
                ),
            )
        item = AnimationLibrary(store).catalog()["items"][0]
        self.assertEqual(item["rules"]["repeatCount"], 7)
        self.assertEqual(item["rules"]["heightOffsetCm"], 0)

    def test_recognition_tuning_reaches_browser_after_restart(self):
        self.document["speechRecognition"]["preRollMs"] = 900
        self.document["speechRecognition"]["microphone"]["listener"]["autoGainControl"] = True
        self.write()
        public = self.store().public_settings()
        self.assertEqual(public["speechRecognition"]["preRollMs"], 900)
        self.assertTrue(public["speechRecognition"]["microphone"]["listener"]["autoGainControl"])
        self.assertNotIn("speechRecognition", public["values"])

    def test_shared_recognition_overrides_are_sparse_merged_and_validated(self):
        store = self.store()
        store.patch_settings(
            {
                "speechRecognition": {
                    "preRollMs": 900,
                    "microphone": {"listener": {"noiseSuppression": False}},
                }
            }
        )
        store.patch_settings(
            {
                "speechRecognition": {
                    "startMs": 600,
                    "qualityLevels": {"strict": {"wordNoSpeech": 0.4}},
                }
            }
        )
        restarted = self.store()
        options = restarted.recognition_settings()
        self.assertEqual(options["startMs"], 600)
        self.assertFalse(options["microphone"]["listener"]["noiseSuppression"])
        self.assertTrue(options["microphone"]["listener"]["echoCancellation"])
        self.assertEqual(options["qualityLevels"]["strict"]["wordNoSpeech"], 0.4)
        self.assertEqual(
            options["qualityLevels"]["normal"],
            self.document["speechRecognition"]["qualityLevels"]["normal"],
        )
        self.assertNotIn("beamSize", restarted.settings()["values"]["speechRecognition"])
        self.document["speechRecognition"]["beamSize"] = 3
        self.write()
        self.assertEqual(self.store().recognition_settings()["beamSize"], 3)
        original = restarted.config_path.read_bytes()
        for patch in (
            {"preRollMs": 100},
            {"beamSize": 2.5},
            {"automaticVad": "false"},
            {"microphone": {"listener": {"unknown": False}}},
            {"qualityLevels": {"strict": {"logprob": 1}}},
        ):
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                restarted.patch_settings({"speechRecognition": patch})
            self.assertEqual(restarted.config_path.read_bytes(), original)
        self.assertEqual(restarted.public_settings()["speechRecognition"], options)

    def test_invalid_recognition_tuning_fails_before_storage_changes(self):
        store = self.store()
        original = store.config_path.read_bytes()
        for key, value in [
            ("beamSize", True),
            ("beamSize", 1.5),
            ("temperature", float("nan")),
            ("vadThreshold", 1.1),
            ("startMs", 0),
            ("preRollMs", 100),
            ("continuationMs", -1),
            ("automaticVad", "true"),
            ("commandContext", "true"),
            ("commandContextMaxSeconds", 0),
            ("microphone", {}),
            ("qualityLevels", {}),
            ("unknown", 1),
        ]:
            with self.subTest(key=key, value=value):
                self.document = load_defaults()
                self.document["speechRecognition"][key] = value
                self.write()
                with self.assertRaises(StorageError):
                    self.store()
                self.assertEqual(store.config_path.read_bytes(), original)
        self.document = load_defaults()
        self.document["speechRecognition"]["qualityLevels"]["strict"]["logprob"] = 1
        self.write()
        with self.assertRaises(StorageError):
            self.store()
