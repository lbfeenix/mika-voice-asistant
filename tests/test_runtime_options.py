"""Configurable runtime limits, persistence and resource-boundary regression tests."""

import base64
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import wave

from mika.attachments import decode_attachments, model_input
from mika.config_defaults import load_defaults
from mika.runtime_options import RUNTIME_OPTIONS
from mika.speech import add_audio_lead_in
from mika.storage import Store, recent_context


def encoded(name, data):
    return {"name": name, "data": base64.b64encode(data).decode("ascii")}


class RuntimeOptions(unittest.TestCase):
    def test_idle_limit_uses_existing_exchange_dates_after_database_upgrade(self):
        with tempfile.TemporaryDirectory() as folder:
            store = Store(folder)
            identifier = store.active()
            turn = store.begin_turn(identifier, "Earlier question", "test-model")
            store.finish_turn(turn, "Earlier answer", [])
            with store.connection() as db:
                db.execute(
                    "UPDATE messages SET created_at='2000-01-01T10:00:00+00:00' WHERE turn_id=?",
                    (turn,),
                )
                db.execute("ALTER TABLE conversations DROP COLUMN last_exchange_at")
            upgraded = Store(folder)
            upgraded.rename(identifier, "Old conversation")
            self.assertTrue(upgraded.conversation_is_idle(identifier, 120))
            self.assertFalse(upgraded.conversation_is_idle(identifier, 0))
            self.assertEqual(len(upgraded.messages(identifier)), 2)

    def test_clause_minimum_zero_is_preserved_and_invalid_values_are_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            defaults = load_defaults()
            path = Path(folder) / "defaults.json"
            path.write_text(json.dumps(defaults), encoding="utf-8")
            store = Store(Path(folder) / "user", defaults_path=path)
            store.patch_settings({"speechClauseMinChars": 0})
            original = store.config_path.read_bytes()
            defaults["settings"]["speechClauseMinChars"] = 48
            path.write_text(json.dumps(defaults), encoding="utf-8")
            reloaded = Store(Path(folder) / "user", defaults_path=path)
            self.assertEqual(reloaded.effective_settings()["speechClauseMinChars"], 0)
            for value in (-1, 4001, True, "0", 1.5):
                with self.subTest(value=value), self.assertRaises(ValueError):
                    reloaded.patch_settings({"speechClauseMinChars": value})
                self.assertEqual(reloaded.config_path.read_bytes(), original)

    def test_sparse_overrides_restart_and_resource_relations(self):
        with tempfile.TemporaryDirectory() as folder:
            defaults = load_defaults()
            path = Path(folder) / "defaults.json"
            path.write_text(json.dumps(defaults), encoding="utf-8")
            store = Store(Path(folder) / "user", defaults_path=path)
            store.patch_settings(
                {
                    "contextMaxMessages": 0,
                    "conversationIdleMinutes": 0,
                    "locationHighAccuracy": False,
                    "speechBufferPerAnswer": 1,
                    "speechBufferTotal": 1,
                }
            )
            self.assertEqual(
                set(store.settings()["values"]),
                {
                    "contextMaxMessages",
                    "conversationIdleMinutes",
                    "locationHighAccuracy",
                    "speechBufferPerAnswer",
                    "speechBufferTotal",
                },
            )
            defaults["settings"]["chatTimeoutSeconds"] = 240
            path.write_text(json.dumps(defaults), encoding="utf-8")
            reloaded = Store(Path(folder) / "user", defaults_path=path)
            self.assertEqual(reloaded.effective_settings()["contextMaxMessages"], 0)
            self.assertEqual(reloaded.effective_settings()["conversationIdleMinutes"], 0)
            self.assertFalse(reloaded.effective_settings()["locationHighAccuracy"])
            self.assertEqual(reloaded.effective_settings()["chatTimeoutSeconds"], 240)
            self.assertEqual(
                set(reloaded.public_settings()["runtimeOptions"]), set(RUNTIME_OPTIONS)
            )
            original = reloaded.config_path.read_bytes()
            for invalid in (
                {"speechBufferPerAnswer": 2},
                {"attachmentMaxFileMiB": 11},
                {"attachmentMaxFiles": 17},
                {"chatTimeoutSeconds": True},
                {"locationHighAccuracy": 1},
                {"backupRetentionCount": 0},
                {"contextMaxChars": 1.5},
                {"conversationIdleMinutes": -1},
                {"conversationIdleMinutes": 43201},
            ):
                with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                    reloaded.patch_settings(invalid)
                self.assertEqual(reloaded.config_path.read_bytes(), original)

    def test_configured_context_retains_complete_pairs(self):
        history = [
            {"role": role, "content": "abc"} for _ in range(4) for role in ("user", "assistant")
        ]
        self.assertEqual(len(recent_context(history, 2, 100)), 2)
        self.assertEqual(len(recent_context(history, 48, 6)), 2)
        self.assertEqual(recent_context(history, 0, 100000), [])
        self.assertEqual(recent_context(history, 48, 0), [])

    def test_configured_backup_retention(self):
        with tempfile.TemporaryDirectory() as folder:
            store = Store(folder)
            store.patch_settings({"backupRetentionCount": 2})
            backups = Path(folder) / "backups"
            for day in range(1, 5):
                (backups / f"2000-01-0{day}.sqlite3").write_bytes(b"old backup")
            store.backup()
            self.assertEqual(
                len(list(backups.glob("*.zip"))) + len(list(backups.glob("*.sqlite3"))), 2
            )
            self.assertTrue((backups / "2000-01-04.sqlite3").exists())

    def test_attachment_counts_sizes_and_text_limits(self):
        limits = load_defaults()["settings"]
        limits["attachmentMaxFiles"] = 1
        with self.assertRaises(ValueError):
            decode_attachments([encoded("a.txt", b"a"), encoded("b.txt", b"b")], limits)
        large = encoded("test.pdf", b"%PDF-" + b"x" * (6 * 1048576))
        with self.assertRaises(ValueError):
            decode_attachments([large], limits)
        limits["attachmentMaxFileMiB"] = 8
        self.assertEqual(decode_attachments([large], limits)[0]["kind"], "pdf")
        limits.update(attachmentMaxTextChars=3, attachmentMaxTotalTextChars=5)
        with self.assertRaises(ValueError):
            decode_attachments([encoded("a.txt", b"abcd")], limits)
        self.assertEqual(
            decode_attachments([encoded("a.txt", b"abc")], limits)[0]["text_content"], "abc"
        )
        limits["attachmentMaxFiles"] = 2
        with self.assertRaises(ValueError):
            decode_attachments([encoded("a.txt", b"abc"), encoded("b.txt", b"abc")], limits)

    def test_context_attachment_budget_covers_previous_messages(self):
        limits = load_defaults()["settings"]
        limits["contextAttachmentTextChars"] = 5
        history = [
            {"role": "user", "content": "Read", "attachments": [{"id": str(i)}]} for i in range(2)
        ]
        item = {"kind": "text", "data": b"abc", "text_content": "abc", "name": "a.txt"}
        with self.assertRaises(ValueError):
            model_input(history, lambda identifier: item, limits)
        self.assertEqual(len(model_input(history[:1], lambda identifier: item, limits)), 1)

    def test_custom_lead_in_preserves_original_audio(self):
        original = io.BytesIO()
        pcm = b"\x12\x34" * 100
        with wave.open(original, "wb") as audio:
            audio.setnchannels(1)
            audio.setsampwidth(2)
            audio.setframerate(16000)
            audio.writeframes(pcm)
        for milliseconds in (0, 500):
            with wave.open(
                io.BytesIO(add_audio_lead_in(original.getvalue(), milliseconds)), "rb"
            ) as audio:
                frames = audio.readframes(audio.getnframes())
                self.assertEqual(frames, b"\0\0" * (16000 * milliseconds // 1000) + pcm)
