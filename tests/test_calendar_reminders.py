from datetime import date, datetime, timedelta, timezone
from tempfile import TemporaryDirectory
import threading
import unittest
from unittest.mock import Mock
from zoneinfo import ZoneInfo

from mika.calendar_reminders import (
    GOOGLE_SOURCE,
    GOOGLE_TASK_SOURCE,
    GoogleCalendarSync,
    event_reminders,
    sidebar_agenda,
    task_reminders,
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
        start = overrides.get("start", self.now + timedelta(minutes=5))
        duration = timedelta(hours=1) if isinstance(start, datetime) else timedelta(days=1)
        return {
            "id": "event-instance",
            "iCalUID": "meeting@calendar",
            "start": start,
            "end": start + duration,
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

    def test_task_reminders_claim_once_per_task_and_day(self):
        today = self.now.astimezone().date()
        agenda = Mock()
        agenda.due_tasks.return_value = [{"id": "task", "title": "Pay bill", "due": today}]
        earlier = self.now.astimezone().replace(hour=0, minute=0, second=0, microsecond=0)
        tomorrow = earlier + timedelta(days=1)
        rows = task_reminders(agenda, "account", "inbox", "source", today, earlier, tomorrow)
        self.scheduler.google.replace("source", rows)
        agenda.due_tasks.assert_called_once_with("inbox", today)
        due = self.scheduler.due_items()
        self.assertEqual(due[0]["source"], GOOGLE_TASK_SOURCE)
        claim = self.scheduler.claim_google(due[0]["id"])
        self.assertIsNotNone(claim)
        self.assertEqual(self.scheduler.due_items(), [])
        self.scheduler.finish_google(due[0]["id"], claim["token"], False)
        claim = self.scheduler.claim_google(due[0]["id"])
        self.scheduler.finish_google(due[0]["id"], claim["token"], True)
        self.scheduler.google.replace("source", rows)
        self.assertEqual(self.scheduler.due_items(), [])
        next_day = task_reminders(
            agenda,
            "account",
            "inbox",
            "source",
            today + timedelta(days=1),
            tomorrow,
            tomorrow + timedelta(days=1),
        )
        self.assertNotEqual(rows[0][1], next_day[0][1])

    def test_task_sync_fetches_fresh_data_at_the_configured_local_time(self):
        connection = Mock(lock=threading.RLock())
        connection.status.return_value = {"connected": True}
        connection.connection_id.return_value = "account"
        agenda = connection.agenda.return_value
        today = self.now.astimezone().date()
        local_now = datetime.combine(today, datetime.min.time()).astimezone() + timedelta(hours=8)
        settings = {
            "googleCalendarSyncSeconds": 3600,
            "googleAgendaSources": {
                "connectionId": "account",
                "calendarIds": [],
                "taskListIds": ["inbox"],
            },
            "googleTaskReminders": True,
            "googleTaskReminderTime": "08:30",
        }
        sync = GoogleCalendarSync(
            self.scheduler, connection, lambda: settings, clock=lambda: local_now
        )
        self.assertEqual(sync.sync(), 1800)
        agenda.due_tasks.assert_not_called()
        local_now += timedelta(minutes=30)
        agenda.due_tasks.return_value = [{"id": "task", "title": "Pay bill", "due": today}]
        sync.sync()
        agenda.due_tasks.assert_called_once_with("inbox", today)
        self.assertEqual(self.scheduler.google.due(local_now)[0]["text"], "Pay bill")
        settings["googleTaskReminders"] = False
        sync.sync()
        self.assertEqual(self.scheduler.google.due(local_now), [])

    def test_upcoming_lists_untimed_and_unalerted_events_with_partial_calendar_errors(self):
        agenda = Mock()
        today = self.now.date()
        normal = self.event(reminderMinutes=[])
        past = self.event(iCalUID="past", start=self.now - timedelta(hours=2))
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

    def test_calendar_displays_keep_ongoing_events_until_the_end(self):
        zone = ZoneInfo("Europe/Prague")
        now = datetime(2026, 12, 2, 14, 38, tzinfo=zone)
        today = now.date()
        start = now.replace(hour=8, minute=0)
        end = now.replace(hour=18, minute=0)
        ongoing = self.event(iCalUID="appointment", start=start, end=end, summary="Appointment")
        multi_day = self.event(
            iCalUID="multi-day",
            start=date(2026, 12, 1),
            end=date(2026, 12, 3),
            summary="Multi-day event",
        )
        finished = self.event(
            iCalUID="finished", start=date(2026, 12, 1), summary="Finished all-day event"
        )
        entries = [multi_day, finished, ongoing]
        agenda = Mock()
        agenda.calendars.return_value = []
        agenda.events.return_value = entries
        agenda.iter_events.side_effect = lambda *_: iter(entries)
        selection = {"calendarIds": ["selected"]}

        for stamp, titles in (
            (now, ["Multi-day event", "Appointment"]),
            (end, ["Multi-day event"]),
            (datetime(2026, 12, 3, 0, tzinfo=zone), []),
        ):
            with self.subTest(stamp=stamp):
                utc_stamp = stamp.astimezone(timezone.utc)
                upcoming = upcoming_events(
                    agenda, selection["calendarIds"], utc_stamp, stamp.date()
                )
                sidebar = sidebar_agenda(agenda, selection, utc_stamp, stamp.date(), zone)
                self.assertEqual([row["title"] for row in upcoming["events"]], titles)
                self.assertEqual([row["title"] for row in sidebar["events"]], titles)

    def test_sidebar_orders_five_future_events_and_reads_only_todays_special_sources(self):
        now = datetime(2026, 12, 2, 12, tzinfo=timezone.utc)
        today = date(2026, 12, 2)
        zone = ZoneInfo("Europe/Prague")
        series = [
            self.event(iCalUID=str(day), start=now + timedelta(days=day), summary=f"Event {day}")
            for day in (-1, 1, 30, 40, 50, 60)
        ]
        all_day = self.event(iCalUID="all-day", start=today, summary="All day")
        agenda = Mock()
        agenda.calendars.return_value = [
            {"id": "personal", "summaryOverride": "Personal"},
            {"id": "shared", "summary": "Family"},
        ]
        agenda.iter_events.side_effect = [iter(series), iter([all_day, series[1]])]
        agenda.events.side_effect = [
            [],
            [
                {"summary": "Blanka", "start": today, "end": date(2026, 12, 3)},
                {"summary": "Tomorrow", "start": date(2026, 12, 3), "end": date(2026, 12, 4)},
            ],
        ]
        selection = {
            "calendarColors": {"personal": "#f97316"},
            "calendarIds": ["personal", "shared"],
            "nameDayCalendarIds": ["names"],
            "holidayCalendarIds": ["holidays"],
        }

        result = sidebar_agenda(agenda, selection, now, today, zone)

        self.assertEqual(result["holidays"], [])
        self.assertEqual(result["nameDays"], ["Blanka"])
        self.assertEqual(
            [row["title"] for row in result["events"]],
            ["All day", "Event 1", "Event 30", "Event 40", "Event 50"],
        )
        self.assertEqual(
            result["events"][1]["calendars"],
            [{"name": "Family", "color": None}, {"name": "Personal", "color": "#f97316"}],
        )
        self.assertEqual(
            [call.args[0] for call in agenda.iter_events.call_args_list], ["personal", "shared"]
        )
        self.assertEqual(
            [call.args[0] for call in agenda.events.call_args_list], ["holidays", "names"]
        )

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
