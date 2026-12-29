"""Recurring schedule execution and delivery tests."""

from datetime import datetime, timezone
import tempfile
import unittest
from threading import Event
from unittest.mock import Mock, patch

from mika import server
from mika.storage import Store

from mika.reminders import ReminderScheduler
from mika.schedules import next_occurrence


def utc(value):
    return datetime.fromisoformat(value).replace(tzinfo=timezone.utc)


class ScheduleTests(unittest.TestCase):
    def test_weekly_wall_clock_across_dst_and_monthly_anchor(self):
        self.assertEqual(
            next_occurrence("2026-03-23T08:00", "Europe/Prague", "weekly", utc("2026-03-23T07:00")),
            utc("2026-03-30T06:00"),
        )
        self.assertEqual(
            next_occurrence(
                "2026-01-31T08:00", "Europe/Prague", "monthly", utc("2026-01-31T07:00")
            ),
            utc("2026-02-28T07:00"),
        )
        self.assertEqual(
            next_occurrence(
                "2026-01-31T08:00", "Europe/Prague", "monthly", utc("2026-02-28T07:00")
            ),
            utc("2026-03-31T06:00"),
        )

    @patch("mika.reminders.datetime")
    def test_recurring_runs_survive_restart_and_deliver_separately(self, reminder_time):
        reminder_time.now.return_value = utc("2026-12-21T07:05")
        with tempfile.TemporaryDirectory() as directory:
            scheduler = ReminderScheduler(directory)
            plan = dict(
                title="Weekly",
                prompt="Hello",
                anchor="2026-12-21T08:00",
                zone="Europe/Prague",
                repeat="weekly",
                kind="reminder",
                historyDays=0,
                webSearch=False,
            )
            identifier = scheduler.schedules.save(plan, utc("2026-12-20T08:00"))
            item = scheduler.schedules.claim(reminder_time.now.return_value)
            self.assertEqual(item["id"], identifier)
            scheduler.schedules.finish(item, "First result")
            scheduler = ReminderScheduler(directory)
            saved = scheduler.schedules.list()[0]
            self.assertEqual(saved["lastDue"], "2026-12-21T07:00:00+00:00")
            self.assertEqual(saved["lastStartedAt"], "2026-12-21T07:05:00+00:00")
            self.assertEqual(saved["next_due"], "2026-12-28T07:00:00+00:00")
            due = scheduler.due_items()[0]
            self.assertEqual(due["text"], "First result")
            self.assertTrue(scheduler.deliver(due["id"], lambda _: None))
            self.assertEqual(scheduler.due_items(), [])
            reminder_time.now.return_value = utc("2026-12-28T07:00")
            second = scheduler.schedules.claim(reminder_time.now.return_value)
            self.assertNotEqual(item["runId"], second["runId"])
            scheduler.schedules.finish(second, "Second result")
            self.assertEqual(scheduler.due_items()[0]["text"], "Second result")
            self.assertEqual(scheduler.notifications.summary()["unread"], 2)

    def test_pause_resume_skips_missed_occurrences(self):
        with tempfile.TemporaryDirectory() as directory:
            schedules = ReminderScheduler(directory).schedules
            body = dict(
                title="Daily",
                prompt="",
                anchor="2026-12-21T08:00",
                zone="Europe/Prague",
                repeat="daily",
                kind="reminder",
                historyDays=0,
                webSearch=False,
            )
            identifier = schedules.save(body, utc("2026-12-20T08:00"))
            schedules.enable(identifier, False, utc("2026-12-20T09:00"))
            self.assertIsNone(schedules.claim(utc("2026-12-22T09:00")))
            schedules.enable(identifier, True, utc("2026-12-22T09:00"))
            self.assertEqual(schedules.list()[0]["next_due"], "2026-12-23T07:00:00+00:00")
            self.assertIsNone(schedules.claim(utc("2026-12-22T09:00")))

    def test_ai_task_uses_previous_complete_days_and_web_sources(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            store.patch_settings(
                {
                    "onlineAccess": "adult",
                    "chatgptBackgroundConsent": True,
                    "llmProvider": "chatgpt",
                    "chatModel": "test-model",
                    "llmEnabled": True,
                }
            )
            conversation = store.new_conversation()
            turn = store.begin_turn(conversation, "Worked on project", "test-model")
            store.finish_turn(turn, "Project complete", [])
            with store.connection() as db:
                db.execute(
                    "UPDATE messages SET created_at='2026-12-15T12:00:00+00:00' WHERE turn_id=?",
                    (turn,),
                )
            provider = Mock()
            provider.catalog = [{"id": "test-model"}]

            def answer(model, history, delta, **options):
                self.assertEqual(model, "test-model")
                self.assertIn("Summarize", history[0]["content"])
                self.assertTrue(options["web_search"])
                messages = options["reference_context"]["scheduled_history"]["messages"]
                self.assertEqual(
                    [message["content"] for message in messages],
                    ["Worked on project", "Project complete"],
                )
                options["on_web"](
                    {"annotations": [{"url": "https://example.com/news", "title": "News"}]}
                )
                return "Summary", {}

            provider.answer.side_effect = answer
            item = {
                "kind": "ai",
                "prompt": "Summarize",
                "zone": "Europe/Prague",
                "next_due": "2026-12-21T07:00:00+00:00",
                "historyDays": 7,
                "webSearch": 1,
            }
            with (
                patch.object(server, "data_store", return_value=store),
                patch.object(server, "model_provider", return_value=provider),
            ):
                self.assertIn("https://example.com/news", server.scheduled_answer(item, Event()))
                store.patch_settings({"chatgptBackgroundConsent": False})
                with self.assertRaisesRegex(ValueError, "Background AI requests"):
                    server.scheduled_answer(item, Event())

    def test_existing_reminders_merge_into_schedules_and_keep_notification_identity(self):
        with tempfile.TemporaryDirectory() as directory:
            scheduler = ReminderScheduler(directory)
            with scheduler.notifications.connection() as db:
                db.execute("DELETE FROM metadata WHERE key='local_reminders_scheduled'")
                db.execute("ALTER TABLE schedules DROP COLUMN created_at")
                db.execute(
                    "INSERT INTO schedules VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                    (
                        "existing",
                        "Weekly task",
                        "Text",
                        "2030-01-07T08:00",
                        "Europe/Prague",
                        "weekly",
                        "reminder",
                        0,
                        0,
                        "2030-01-07T07:00:00+00:00",
                        1,
                    ),
                )
                db.execute(
                    "INSERT INTO reminders VALUES (?,?,?,?,?,0)",
                    (
                        "legacy",
                        "Old reminder",
                        "2020-01-01T08:00:00+00:00",
                        "pending",
                        "2019-12-31T08:00:00+00:00",
                    ),
                )
                db.execute(
                    "INSERT INTO notifications(reminder_id,text,fired_at,read_at) VALUES (?,?,?,?)",
                    (
                        "legacy",
                        "Old reminder",
                        "2020-01-01T08:00:00+00:00",
                        "2020-01-02T08:00:00+00:00",
                    ),
                )
            scheduler = ReminderScheduler(directory)
            schedules = {item["id"]: item for item in scheduler.schedules.list()}
            self.assertEqual(schedules["legacy"]["repeat"], "once")
            self.assertEqual(schedules["existing"]["repeat"], "weekly")
            with scheduler.notifications.connection() as db:
                self.assertEqual(
                    db.execute("SELECT COUNT(*) FROM reminders WHERE deleted=0").fetchone()[0], 0
                )
            self.assertTrue(scheduler.deliver("legacy", lambda _: None))
            self.assertEqual(scheduler.notifications.summary(), {"latest": 1, "unread": 0})
            scheduler = ReminderScheduler(directory)
            self.assertEqual(len(scheduler.schedules.list()), 2)
            self.assertEqual(scheduler.due_items(), [])
            created = scheduler.create("Voice reminder", "2030-01-01T08:00:00+01:00")
            item = next(item for item in scheduler.schedules.list() if item["id"] == created["id"])
            self.assertEqual(item["repeat"], "once")
            self.assertEqual(item["next_due"], "2030-01-01T07:00:00+00:00")
            scheduler.delete(created["id"])
            self.assertEqual(len(scheduler.schedules.list()), 2)

    def test_existing_run_without_start_time_keeps_unknown_start(self):
        with tempfile.TemporaryDirectory() as directory:
            scheduler = ReminderScheduler(directory)
            plan = dict(
                title="Old schedule",
                prompt="Hello",
                anchor="2026-12-21T08:00",
                zone="UTC",
                repeat="once",
                kind="reminder",
                historyDays=0,
                webSearch=False,
            )
            scheduler.schedules.save(plan, utc("2026-12-20T08:00"))
            item = scheduler.schedules.claim(utc("2026-12-21T08:05"))
            scheduler.schedules.finish(item, "Old result")
            with scheduler.notifications.connection() as db:
                db.execute("ALTER TABLE scheduled_runs DROP COLUMN started_at")
            restored = ReminderScheduler(directory).schedules.list()[0]
            self.assertEqual(restored["lastDue"], "2026-12-21T08:00:00+00:00")
            self.assertIsNone(restored["lastStartedAt"])
