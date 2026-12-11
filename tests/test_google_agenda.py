from datetime import date, datetime, timezone
from io import BytesIO
import json
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit

from mika.google_agenda import GoogleAgenda, GoogleAgendaError, valid_sources


def page(**payload):
    return BytesIO(json.dumps(payload).encode())


class GoogleAgendaTests(unittest.TestCase):
    def setUp(self):
        self.agenda = GoogleAgenda("test-token")
        self.start = datetime(2026, 11, 27, tzinfo=timezone.utc)
        self.end = datetime(2026, 11, 29, tzinfo=timezone.utc)

    def test_calendar_roles_are_exclusive_and_old_selections_are_valid(self):
        selection = {"connectionId": "a" * 32, "calendarIds": ["work"], "taskListIds": ["work"]}
        self.assertTrue(valid_sources(selection))
        self.assertTrue(
            valid_sources(
                {**selection, "holidayCalendarIds": ["public"], "nameDayCalendarIds": ["names"]}
            )
        )
        self.assertFalse(valid_sources({**selection, "holidayCalendarIds": ["work"]}))
        self.assertFalse(
            valid_sources(
                {**selection, "holidayCalendarIds": ["same"], "nameDayCalendarIds": ["same"]}
            )
        )

    def test_calendar_colors_must_be_full_hex_colors(self):
        selection = {"connectionId": "a" * 32, "calendarIds": ["work"], "taskListIds": []}
        self.assertTrue(valid_sources({**selection, "calendarColors": {"work": "#ABC123"}}))
        for invalid in ([], {"work": "red"}, {"work": "#123"}, {"work": 123}, {"": "#ABC123"}):
            with self.subTest(invalid=invalid):
                self.assertFalse(valid_sources({**selection, "calendarColors": invalid}))

    @patch("mika.google_agenda.urlopen")
    def test_event_iterator_pages_without_an_ending_date(self, urlopen):
        event = {"id": "future", "start": {"date": "2027-01-14"}, "end": {"date": "2027-01-15"}}
        urlopen.side_effect = [page(nextPageToken="more"), page(items=[event])]
        (future,) = self.agenda.iter_events("calendar", self.start)
        self.assertEqual(future["start"], date(2027, 1, 14))
        first, second = [call.args[0] for call in urlopen.call_args_list]
        parameters = parse_qs(urlsplit(first.full_url).query)
        self.assertNotIn("timeMax", parameters)
        self.assertEqual(parameters["orderBy"], ["startTime"])
        self.assertEqual(parse_qs(urlsplit(second.full_url).query)["pageToken"], ["more"])

    @patch("mika.google_agenda.urlopen")
    def test_calendars_read_all_pages(self, urlopen):
        urlopen.side_effect = [
            page(nextPageToken="a+b", items=[{"id": "1"}]),
            page(items=[{"id": "2"}]),
        ]

        self.assertEqual(self.agenda.calendars(), [{"id": "1"}, {"id": "2"}])
        first, second = [call.args[0] for call in urlopen.call_args_list]
        self.assertEqual(first.get_method(), "GET")
        self.assertEqual(first.get_header("Authorization"), "Bearer test-token")
        self.assertEqual(parse_qs(urlsplit(second.full_url).query)["pageToken"], ["a+b"])

    @patch("mika.google_agenda.urlopen")
    def test_events_keep_date_only_values_and_recurring_occurrences(self, urlopen):
        occurrence = {"dateTime": "2026-11-27T08:30:00+01:00"}
        urlopen.return_value = page(
            items=[
                {
                    "id": "series_instance",
                    "originalStartTime": occurrence,
                    "start": {"dateTime": "2026-11-27T10:00:00+01:00"},
                    "end": {"dateTime": "2026-11-27T11:00:00+01:00"},
                },
                {"id": "all-day", "start": {"date": "2026-11-27"}, "end": {"date": "2026-11-28"}},
                {"id": "removed", "status": "cancelled"},
            ]
        )

        timed, all_day = self.agenda.events("team/a@example.com", self.start, self.end)
        self.assertEqual(timed["originalStartTime"], occurrence)
        self.assertEqual(timed["start"], datetime(2026, 11, 27, 9, tzinfo=timezone.utc))
        self.assertEqual(all_day["start"], date(2026, 11, 27))
        self.assertEqual(all_day["end"], date(2026, 11, 28))
        url = urlsplit(urlopen.call_args.args[0].full_url)
        self.assertTrue(url.path.endswith("/team%2Fa%40example.com/events"))
        parameters = parse_qs(url.query)
        self.assertEqual(parameters["singleEvents"], ["true"])
        self.assertEqual(parameters["timeMin"], [self.start.isoformat()])
        self.assertEqual(parameters["timeMax"], [self.end.isoformat()])

    @patch("mika.google_agenda.urlopen")
    def test_events_resolve_each_override_default_and_disabled_reminder(self, urlopen):
        timing = {
            "start": {"dateTime": "2026-11-27T15:00:00Z"},
            "end": {"dateTime": "2026-11-27T16:00:00Z"},
        }
        urlopen.side_effect = [
            page(
                defaultReminders=[{"minutes": 30}, {"minutes": 5}],
                nextPageToken="next",
                items=[
                    {
                        **timing,
                        "id": "custom",
                        "reminders": {
                            "useDefault": False,
                            "overrides": [{"minutes": 1440}, {"minutes": 10}, {"minutes": 10}],
                        },
                    },
                    {**timing, "id": "disabled", "reminders": {"useDefault": False}},
                ],
            ),
            page(items=[{**timing, "id": "default", "reminders": {"useDefault": True}}]),
        ]

        events = self.agenda.events("calendar", self.start, self.end)
        self.assertEqual(
            {entry["id"]: entry["reminderMinutes"] for entry in events},
            {"custom": [10, 1440], "disabled": [], "default": [5, 30]},
        )
        request = urlopen.call_args_list[0].args[0]
        fields = parse_qs(urlsplit(request.full_url).query)["fields"][0]
        self.assertIn("defaultReminders(minutes)", fields)
        self.assertIn("reminders(useDefault,overrides(minutes))", fields)

    @patch("mika.google_agenda.urlopen")
    def test_failed_later_page_does_not_return_a_partial_snapshot(self, urlopen):
        error = HTTPError(
            "https://www.googleapis.com/", 503, "unavailable", {}, BytesIO(b"private")
        )
        urlopen.side_effect = [page(nextPageToken="next", items=[{"id": "1"}]), error]

        with self.assertRaises(GoogleAgendaError) as caught:
            self.agenda.calendars()
        self.assertEqual(caught.exception.status, 503)
        self.assertNotIn("private", str(caught.exception))

    @patch("mika.google_agenda.urlopen")
    def test_tasks_keep_only_open_due_dates(self, urlopen):
        urlopen.side_effect = [
            page(items=[{"id": "list/1"}]),
            page(
                nextPageToken="next",
                items=[
                    {"id": "overdue", "status": "needsAction", "due": "2026-11-26T00:00:00.000Z"},
                    {"id": "undated", "status": "needsAction"},
                    {"id": "complete", "status": "completed", "due": "2026-11-27T00:00:00Z"},
                ],
            ),
            page(
                items=[
                    {"id": "today", "status": "needsAction", "due": "2026-11-27T00:00:00Z"},
                    {"id": "tomorrow", "status": "needsAction", "due": "2026-11-28T00:00:00Z"},
                ]
            ),
        ]

        self.assertEqual(self.agenda.task_lists(), [{"id": "list/1"}])
        tasks = self.agenda.due_tasks("list/1", date(2026, 11, 27))
        self.assertEqual(
            [(task["id"], task["due"]) for task in tasks],
            [("overdue", date(2026, 11, 26)), ("today", date(2026, 11, 27))],
        )
        url = urlsplit(urlopen.call_args.args[0].full_url)
        self.assertEqual(url.path, "/tasks/v1/lists/list%2F1/tasks")
        self.assertEqual(parse_qs(url.query)["showCompleted"], ["false"])

    @patch("mika.google_agenda.urlopen")
    def test_open_tasks_include_future_and_undated_items(self, urlopen):
        urlopen.return_value = page(
            items=[
                {"id": "future", "status": "needsAction", "due": "2026-12-30T00:00:00Z"},
                {"id": "undated", "status": "needsAction"},
                {"id": "removed", "status": "needsAction", "deleted": True},
                {"id": "complete", "status": "completed"},
            ]
        )
        self.assertEqual(
            [(item["id"], item["due"]) for item in self.agenda.open_tasks("inbox")],
            [("future", date(2026, 12, 30)), ("undated", None)],
        )
