from datetime import datetime, timedelta, timezone
from tempfile import TemporaryDirectory
import threading
import unittest
from unittest.mock import Mock

from mika.calendar_reminders import (
    GOOGLE_SOURCE,
    GoogleCalendarSync,
    event_reminders,
    upcoming_events,
)
from mika.google_agenda import GoogleAgendaError
from mika.reminders import ReminderScheduler


class CalendarReminderTests(unittest.TestCase):
    def setUp(self):
        self.directory = self.enterContext(TemporaryDirectory())
        self.scheduler = ReminderScheduler(self.directory)
        self.now = datetime.now(timezone.utc)

    def event(self, **overrides):
        return {
            "id": "event-instance",
            "iCalUID": "meeting@calendar",
            "start": self.now + timedelta(minutes=5),
            "summary": "Review\n agenda",
            "reminderMinutes": [2, 10, 20],
            **overrides,
        }

    def test_fetch_updates_cancellations_failures_and_only_selected_sources(self):
        connection = Mock(lock=threading.RLock())
        connection.status.return_value = {"connected": True}
        connection.connection_id.return_value = "account"
        agenda = connection.agenda.return_value
        agenda.events.return_value = [self.event()]
        settings = {
            "googleCalendarSyncSeconds": 30,
            "googleAgendaSources": {"connectionId": "account", "calendarIds": ["only"]},
        }
        sync = GoogleCalendarSync(
            self.scheduler, connection, lambda: settings, clock=lambda: self.now
        )
        self.assertEqual(sync.sync(), 30)
        self.assertEqual(agenda.events.call_args.args[0], "only")
        due = self.scheduler.due_items()
        self.assertEqual(len(due), 1)
        self.assertEqual(due[0]["text"], "Review agenda")

        agenda.events.return_value = [self.event(start=self.now + timedelta(minutes=40))]
        sync.sync()
        self.assertEqual(self.scheduler.due_items(), [])
        agenda.events.return_value = [self.event()]
        sync.sync()
        agenda.events.side_effect = GoogleAgendaError("Unavailable")
        sync.sync()
        self.assertEqual(self.scheduler.due_items(), [])
        agenda.events.side_effect = None
        sync.sync()
        self.assertEqual(self.scheduler.due_items()[0]["id"], due[0]["id"])
        agenda.events.return_value = []
        sync.sync()
        self.assertEqual(self.scheduler.due_items(), [])
        agenda.events.reset_mock()
        connection.connection_id.return_value = "changed-account"
        sync.sync()
        agenda.events.assert_not_called()

    def test_worker_refreshes_at_start_and_wakes_before_the_interval(self):
        connection = Mock(lock=threading.RLock())
        connection.status.return_value = {"connected": True}
        connection.connection_id.return_value = "account"
        settings = {
            "googleCalendarSyncSeconds": 3600,
            "googleAgendaSources": {"connectionId": "account", "calendarIds": ["only"]},
        }
        requested = threading.Event()

        def events(*args):
            requested.set()
            return [self.event()]

        connection.agenda.return_value.events.side_effect = events
        sync = GoogleCalendarSync(self.scheduler, connection, lambda: settings)
        sync.start()
        self.addCleanup(sync.close)
        self.assertTrue(requested.wait(3))
        requested.clear()
        sync.refresh(invalidate=False)
        self.assertTrue(requested.wait(3))

    def test_upcoming_lists_untimed_and_unalerted_events_with_partial_calendar_errors(self):
        agenda = Mock()
        today = self.now.date()
        normal = self.event(reminderMinutes=[])
        past = self.event(iCalUID="past", start=self.now - timedelta(minutes=1))
        all_day = self.event(iCalUID="all-day", start=today, summary="Holiday")
        agenda.events.side_effect = [
            [normal, past, all_day],
            [normal],
            GoogleAgendaError("Unavailable"),
        ]

        result = upcoming_events(agenda, ["first", "second", "unavailable"], self.now, today)

        self.assertEqual(result["unavailable"], 1)
        self.assertEqual(
            result["events"],
            [
                {"start": normal["start"].isoformat(), "allDay": False, "title": "Review agenda"},
                {"start": today.isoformat(), "allDay": True, "title": "Holiday"},
            ],
        )
        self.assertEqual(agenda.events.call_args_list[0].args[-1], self.now + timedelta(days=29))

    def test_deliver_one_copy_and_keep_acknowledgement_across_restart(self):
        for source in ("one", "two"):
            rows = event_reminders("account", source, [self.event()], self.now)
            self.scheduler.google.replace(source, rows)
        (item,) = self.scheduler.due_items()
        self.assertEqual(item["source"], GOOGLE_SOURCE)
        self.assertEqual(self.scheduler.list(), [])

        claim = self.scheduler.claim_google(item["id"])
        self.assertIsNone(self.scheduler.claim_google(item["id"]))
        sender = Mock()
        self.assertFalse(self.scheduler.deliver(item["id"], sender))
        sender.assert_not_called()
        self.scheduler.finish_google(item["id"], claim["token"], False)
        claim = self.scheduler.claim_google(item["id"])
        self.scheduler.finish_google(item["id"], claim["token"], True)
        self.assertEqual(self.scheduler.due_items(), [])
        self.assertEqual(self.scheduler.notifications.browse()["items"][0]["text"], item["text"])

        restarted = ReminderScheduler(self.directory)
        self.assertEqual(restarted.due_items(), [])
        rows = event_reminders("account", "one", [self.event()], self.now)
        restarted.google.retain(["one"])
        restarted.google.replace("one", rows)
        self.assertEqual(restarted.due_items(), [])
        later = restarted.google.due(self.now + timedelta(minutes=4))
        self.assertEqual(len(later), 1)
        self.assertNotEqual(later[0]["id"], item["id"])

    def test_today_at_start_windows_delivery_and_expiration(self):
        events = [self.event(start=self.now, reminderMinutes=[0, 10])]
        rows = event_reminders("account", "one", events, self.now)
        self.scheduler.google.replace("one", rows)
        (item,) = self.scheduler.due_items()
        sender = Mock()
        self.assertTrue(self.scheduler.deliver(item["id"], sender))
        sender.assert_called_once_with(item)
        self.assertEqual(self.scheduler.google.due(self.now + timedelta(minutes=1)), [])
        self.assertEqual(self.scheduler.due_items(), [])
