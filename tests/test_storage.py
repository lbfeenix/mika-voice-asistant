import json
from contextlib import closing
from pathlib import Path
import sqlite3
import zipfile
import tempfile
import unittest
from unittest.mock import patch

from mika.storage import Store, StorageError, recent_context, validated_settings


class Persistence(unittest.TestCase):
    def test_jarvis_motion_replies_persistence(self):
        for key in ("jarvisMotionRepliesCs", "jarvisMotionRepliesEn"):
            for text in ("First reply\nSecond reply", ""):
                self.store.patch_settings({key: text})
                self.assertEqual(Store(self.root).settings()["values"][key], text)
            for invalid in (None, [], True, "x" * 40040):
                with self.assertRaises(ValueError):
                    validated_settings({key: invalid})

    def test_avatar_ground_persistence(self):
        for mode in ("none", "pedestal", "floor", "custom"):
            self.store.patch_settings({"avatarGround": mode})
            self.assertEqual(Store(self.root).settings()["values"]["avatarGround"], mode)
        for value in (True, None, "room", 1):
            with self.assertRaises(ValueError):
                validated_settings({"avatarGround": value})
        self.store.patch_settings({"avatarGroundAppearance": {"color": "#aabbcc"}})
        self.assertEqual(
            Store(self.root).settings()["values"]["avatarGroundAppearance"], {"color": "#aabbcc"}
        )
        for value in ({"color": "red"}, {"floorRadius": 0}, {"pedestalHeight": True}):
            with self.assertRaises(ValueError):
                validated_settings({"avatarGroundAppearance": value})

    def test_chat_visibility_persistence(self):
        for value in (False, True):
            self.store.patch_settings({"chatVisible": value})
            self.assertEqual(Store(self.root).settings()["values"]["chatVisible"], value)
        for value in ("false", 0, None):
            with self.assertRaises(ValueError):
                validated_settings({"chatVisible": value})

    def test_avatar_lighting_brightness_persistence(self):
        for value in (0.25, 1, 2):
            self.store.patch_settings({"avatarLightingBrightness": value})
            self.assertEqual(
                Store(self.root).settings()["values"]["avatarLightingBrightness"], value
            )
        for value in (0, 2.1, True, "1", float("nan")):
            with self.assertRaises(ValueError):
                validated_settings({"avatarLightingBrightness": value})

    def test_avatar_shadow_contrast_persistence(self):
        for value in (0, 0.55, 1):
            self.store.patch_settings({"avatarShadowContrast": value})
            self.assertEqual(Store(self.root).settings()["values"]["avatarShadowContrast"], value)
        for value in (-0.1, 1.1, True, "0.5", float("nan")):
            with self.assertRaises(ValueError):
                validated_settings({"avatarShadowContrast": value})

    def test_avatar_shadow_persistence(self):
        for value in ("none", "left", "right"):
            self.store.patch_settings({"avatarShadows": value})
            self.assertEqual(Store(self.root).settings()["values"]["avatarShadows"], value)
        for value in ("true", "invalid", True, False, 1, None):
            with self.assertRaises(ValueError):
                validated_settings({"avatarShadows": value})

    def test_avatar_lighting_persistence(self):
        profiles = [{"id": "custom", "label": {"en": "Custom"}, "lights": []}]
        self.store.patch_settings(
            {"avatarLightingStyle": "custom", "avatarLightingProfiles": profiles}
        )
        values = Store(self.root).settings()["values"]
        self.assertEqual(values["avatarLightingStyle"], "custom")
        self.assertEqual(values["avatarLightingProfiles"], profiles)
        self.store.patch_settings({"avatarLightingProfiles": []})
        self.assertEqual(Store(self.root).settings()["values"]["avatarLightingProfiles"], [])
        with self.assertRaises(ValueError):
            validated_settings({"avatarLightingProfiles": [{"id": "bad"}]})

    def test_avatar_frame_limit_persistence(self):
        for value in (False, True):
            self.store.patch_settings({"avatarLimitFps": value})
            self.assertEqual(Store(self.root).settings()["values"]["avatarLimitFps"], value)
        with self.assertRaises(ValueError):
            validated_settings({"avatarLimitFps": "false"})

    def test_listening_start_pause_persistence(self):
        self.assertEqual(self.store.effective_settings()["listenStartSilence"], "2000")
        for value in ("5000", "0"):
            self.store.patch_settings({"listenStartSilence": value})
            self.assertEqual(Store(self.root).settings()["values"]["listenStartSilence"], value)
        with self.assertRaises(ValueError):
            validated_settings({"listenStartSilence": "6000"})

    def test_retired_event_settings_are_rejected(self):
        for values in (
            {"wakePhrase": "Hello"},
            {"stopPhrase": "Goodbye"},
            {"memoryCommandsByLanguage": {"en": []}},
            {"eventSchemaVersion": 9},
            {"avatarAutoGestures": True},
            {"avatarGestureIntensity": "1"},
            {"languageProfiles": {"en": {"wakePhrase": "Hello"}}},
        ):
            with self.subTest(values=values), self.assertRaises(ValueError):
                validated_settings(values)

    def test_obsolete_settings_are_rejected(self):
        for values in (
            {"avatarBackground": "transparent"},
            {"avatarBorder": "none"},
            {"avatarCameras": {}},
            {"followupMode": True},
            {"remarksEnabled": False},
            {"doNotDisturb": True},
            {"remarksSnoozedUntil": 0},
            {"remarkCommands": {}},
            {"avatarShadows": True},
            {"listenSilence": "1400"},
            {"listenSilence": "2800"},
            {"avatarCamera": {"view": "body", "position": [0, 1, 3], "target": [0, 1, 0]}},
        ):
            with self.subTest(values=values), self.assertRaises(ValueError):
                self.store.patch_settings(values)

    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.store = Store(self.root)

    def test_vr_audio_settings(self):
        defaults = self.store.vr_audio_settings()
        self.assertEqual(defaults["vrAudioReserveMs"], 200)
        self.assertEqual(defaults["vrAudioLimitMs"], 250)
        for invalid in [
            {"vrAudioReserveMs": 49},
            {"vrAudioReserveMs": True},
            {"vrAudioLimitMs": 1201},
            {"vrAudioLimitMs": 209},
            {"vrAudioReserveMs": 241},
            {"vrAudioReserveMs": 1001, "vrAudioLimitMs": 1200},
        ]:
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                self.store.patch_settings(invalid)
            self.assertEqual(self.store.vr_audio_settings(), defaults)
        patch = {"vrAudioReserveMs": 300, "vrAudioLimitMs": 310}
        self.store.patch_settings(patch)
        self.assertEqual(Store(self.root).vr_audio_settings(), defaults | patch)

    def test_settings_atomic_patch_and_restart(self):
        self.store.patch_settings({"speechSpeed": "1.15"})
        self.assertEqual(self.store.settings()["values"]["speechSpeed"], "1.15")
        self.store.patch_settings({"model": "large-v3"})
        reloaded = Store(self.root)
        self.assertEqual(
            reloaded.settings()["values"], {"speechSpeed": "1.15", "model": "large-v3"}
        )
        for values in [
            {"microphone": None},
            {"browserLocation": True},
            {"device": "invalid"},
            {"listenThreshold": float("nan")},
        ]:
            with self.subTest(values=values), self.assertRaises(ValueError):
                self.store.patch_settings(values)
        original = self.store.config_path.read_bytes()
        with patch("mika.storage.os.replace", side_effect=OSError), self.assertRaises(StorageError):
            self.store.patch_settings({"speechSpeed": "0.85"})
        self.assertEqual(self.store.config_path.read_bytes(), original)
        self.assertEqual(self.store.settings()["values"]["speechSpeed"], "1.15")

    def test_volume_settings_preserve_mute_and_validate(self):
        self.assertEqual(self.store.defaults["settings"]["speechVolume"], 100)
        self.assertEqual(self.store.defaults["settings"]["remarkVolume"], 50)
        self.assertEqual(self.store.defaults["settings"]["reactionVolume"], 65)
        self.store.patch_settings({"speechVolume": 0, "remarkVolume": 27, "reactionVolume": 42})
        self.assertEqual(
            Store(self.root).settings()["values"],
            {"speechVolume": 0, "remarkVolume": 27, "reactionVolume": 42},
        )
        for key in ("speechVolume", "remarkVolume", "reactionVolume"):
            for value in (-1, 101, True, "50", 1.5, None):
                with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                    self.store.patch_settings({key: value})

    def test_automatic_framing_threshold_survives_restart(self):
        self.assertEqual(self.store.defaults["settings"]["avatarAutoMinDuration"], 4)
        for value in (8.5, 0, 3600):
            self.store.patch_settings({"avatarAutoMinDuration": value})
            self.assertEqual(Store(self.root).settings()["values"]["avatarAutoMinDuration"], value)
        for value in (-1, 3601, True, "4", None, float("nan"), float("inf")):
            with self.subTest(value=value), self.assertRaises(ValueError):
                self.store.patch_settings({"avatarAutoMinDuration": value})

    def test_automatic_framing_selection_survives_restart(self):
        self.store.patch_settings({"avatarView": "auto"})
        self.assertEqual(Store(self.root).settings()["values"]["avatarView"], "auto")
        with self.assertRaises(ValueError):
            self.store.patch_settings({"avatarView": "unknown"})

    def test_avatar_animation_settings_survive_restart(self):
        values = {"assistantAddress": "Miko", "avatarLookAt": True}
        self.store.patch_settings(values)
        self.assertEqual(Store(self.root).settings()["values"], values)
        for invalid in (
            {"assistantAddress": ""},
            {"assistantAddress": "x" * 81},
            {"avatarAutoGestures": "true"},
            {"avatarGestureIntensity": "9"},
        ):
            with self.assertRaises(ValueError):
                self.store.patch_settings(invalid)

    def test_music_preferences_survive_restart(self):
        values = {
            "musicDance": True,
            "musicDanceRandomTurning": True,
            "musicDanceIntensity": "2",
            "musicDanceRhythm": "every",
            "musicBpmTolerance": 15,
            "musicTempoHold": 12.5,
            "musicTempoFade": 4.2,
            "musicDanceAttack": 0.6,
            "musicDanceRelease": 10,
        }
        self.store.patch_settings(values)
        self.assertEqual(Store(self.root).settings()["values"], values)
        self.store.patch_settings({"musicDanceRhythm": "half", "musicDance": False})
        self.assertEqual(Store(self.root).settings()["values"]["musicDanceRhythm"], "half")
        self.store.patch_settings({"musicDanceRhythm": "auto"})
        self.assertEqual(Store(self.root).settings()["values"]["musicDanceRhythm"], "auto")
        for invalid in (
            {"musicDance": "true"},
            {"musicDanceRandomTurning": "true"},
            {"musicDanceIntensity": "9"},
            {"musicDanceRhythm": "bad"},
            {"musicSource": "microphone"},
            {"musicOutput": "speakers"},
        ):
            with self.subTest(values=invalid), self.assertRaises(ValueError):
                self.store.patch_settings(invalid)
        for invalid in (-1, 51, True, 1.5, "10"):
            with self.subTest(tolerance=invalid), self.assertRaises(ValueError):
                self.store.patch_settings({"musicBpmTolerance": invalid})
        for value in (0, 50):
            self.store.patch_settings({"musicBpmTolerance": value})
            self.assertEqual(Store(self.root).settings()["values"]["musicBpmTolerance"], value)
        for key, low, high in [
            ("musicTempoHold", 0, 60),
            ("musicTempoFade", 0.1, 30),
            ("musicDanceAttack", 0.1, 5),
            ("musicDanceRelease", 0.1, 60),
        ]:
            for invalid in (low - 1, high + 1, True, "1", float("nan"), float("inf")):
                with self.subTest(key=key, value=invalid), self.assertRaises(ValueError):
                    self.store.patch_settings({key: invalid})

    def test_system_animation_rules_validation_and_restart(self):
        rules = {
            "bow": {
                "name": "Bow",
                "description": "Greeting",
                "repeatCount": 3,
                "heightOffsetCm": 5,
                "intensity": 2,
            }
        }
        self.store.patch_settings({"systemAnimationRules": rules})
        self.assertEqual(Store(self.root).settings()["values"]["systemAnimationRules"], rules)
        for field, value in [
            ("events", []),
            ("commands", []),
            ("commandsByLanguage", {"en": []}),
            ("idleEnabled", False),
            ("cooldown", 0),
            ("clickEnabled", False),
            ("clickParts", []),
        ]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                self.store.patch_settings(
                    {"systemAnimationRules": {"bow": {**rules["bow"], field: value}}}
                )
        for value in ({"bad": rules["bow"]}, {"bow": {"name": ""}}, []):
            with self.subTest(value=value), self.assertRaises(ValueError):
                self.store.patch_settings({"systemAnimationRules": value})

    def test_extended_voice_inactivity_timeouts(self):
        for seconds in ("0", "45", "60", "90", "120", "180", "300", "600", "900", "1800"):
            self.store.patch_settings({"listenTimeout": seconds})
            self.assertEqual(Store(self.root).settings()["values"]["listenTimeout"], seconds)
        with self.assertRaises(ValueError):
            self.store.patch_settings({"listenTimeout": "1801"})

    def test_corrupt_config_is_not_silently_overwritten(self):
        self.store.config_path.write_text("{broken", encoding="utf-8")
        with self.assertRaises(StorageError):
            Store(self.root)
        self.assertEqual(self.store.config_path.read_text(), "{broken")

    def test_complete_and_crashed_turns_survive_restart(self):
        identifier = self.store.new_conversation()
        turn = self.store.begin_turn(identifier, "Jak se máš?", "test-model")
        self.store.finish_turn(turn, "Dobře.", [{"url": "https://example.com", "title": "Zdroj"}])
        second = self.store.begin_turn(identifier, "A zítra?", "test-model")
        self.store.checkpoint(second, "Rozpracováno", [])
        reloaded = Store(self.root)
        self.assertEqual(reloaded.active(), identifier)
        messages = reloaded.messages(identifier)
        self.assertEqual(
            [m["status"] for m in messages], ["complete", "complete", "interrupted", "interrupted"]
        )
        self.assertEqual(messages[-1]["content"], "Rozpracováno")
        self.assertEqual(
            len(reloaded.history(identifier)),
            2,
            "Unfinished exchanges must never enter model context",
        )
        self.assertEqual(messages[1]["sources"][0]["title"], "Zdroj")
        self.assertEqual(messages[1]["model"], "test-model")

    def test_conversations_exports_delete_and_bounded_backups(self):
        identifier = self.store.new_conversation()
        turn = self.store.begin_turn(identifier, "Česká otázka", "test-model")
        self.store.finish_turn(turn, "Česká odpověď", [])
        self.store.rename(identifier, "Můj rozhovor")
        self.assertEqual(self.store.list_conversations()[0]["title"], "Můj rozhovor")
        for format in ("json", "md"):
            name, content = self.store.export(identifier, format)
            self.assertIn("Česká odpověď", content.decode())
            self.assertTrue((self.root / "exports" / name).is_file())
        backups = self.root / "backups"
        for day in range(1, 10):
            (backups / f"2020-01-{day:02}.sqlite3").write_bytes(b"old")
            (backups / f"2020-01-{day:02}.config.json").write_text("{}")
        name = self.store.backup()
        self.assertEqual(len(list(backups.glob("*.sqlite3"))) + len(list(backups.glob("*.zip"))), 7)
        with zipfile.ZipFile(backups / name) as archive:
            extracted = archive.read("conversations.sqlite3")
        database = self.root / "backup-check.sqlite3"
        database.write_bytes(extracted)
        with closing(sqlite3.connect(database)) as db:
            self.assertEqual(db.execute("PRAGMA integrity_check").fetchone()[0], "ok")
            self.assertEqual(db.execute("SELECT COUNT(*) FROM messages").fetchone()[0], 2)
        self.store.delete(identifier)
        self.assertEqual(self.store.list_conversations(), [])
        with self.assertRaises(ValueError):
            self.store.messages(identifier)
        self.assertNotEqual(self.store.active(), identifier)

    def test_context_window_keeps_recent_complete_exchanges(self):
        history = [
            {"role": role, "content": str(i)} for i in range(35) for role in ("user", "assistant")
        ]
        recent = recent_context(history)
        self.assertEqual(len(recent), 48)
        self.assertEqual(recent[0], {"role": "user", "content": "11"})
        self.assertEqual(recent[-1], history[-1])
        self.assertEqual(len(history), 70)
