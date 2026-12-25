import threading
import unittest
from unittest.mock import Mock, patch

from mika import weather
from mika.config_defaults import load_defaults
from mika.daily_briefing import briefing_command, compose_briefing
from mika.google_agenda import GoogleAgendaError
from mika.time_context import validate_clock


class BriefingTest(unittest.TestCase):
    def setUp(self):
        self.settings = load_defaults()["settings"]
        self.settings.update(
            {
                "dailyBriefingDate": False,
                "weatherEnabled": False,
                "googleAgendaSources": {
                    "connectionId": "account",
                    "calendarIds": ["events"],
                    "taskListIds": ["inbox", "archive"],
                },
            }
        )
        self.connection = Mock(lock=threading.RLock())
        self.connection.connection_id.return_value = "account"
        self.agenda = self.connection.agenda.return_value
        self.clock = validate_clock(
            {
                "timezone": "Europe/Prague",
                "offset_minutes": 60,
                "utc": "2026-12-09T08:30:00Z",
            }
        )

    def compose(self, **options):
        return compose_briefing(self.connection, lambda: self.settings, self.clock, None, **options)

    def test_command_uses_enabled_phrases_from_the_current_language(self):
        question = "Miko, přečti mi přehled dne."
        self.assertEqual(briefing_command(question, self.settings), "briefing")
        event = next(
            item for item in self.settings["eventReactions"] if item["event"] == "daily-briefing"
        )
        event["phrases"] = {"cs": ["co mě čeká"], "en": ["read my schedule"]}
        self.assertIsNone(briefing_command(question, self.settings))
        self.assertEqual(briefing_command("Miko, co me ceka?", self.settings), "briefing")
        self.assertIsNone(briefing_command("read my schedule", self.settings))
        self.settings["communicationLanguage"] = "en"
        self.assertEqual(briefing_command("read my schedule", self.settings), "briefing")
        event["phrases"]["en"] = []
        self.assertIsNone(briefing_command("read my schedule", self.settings))
        event["enabled"] = False
        self.settings["communicationLanguage"] = "cs"
        self.assertIsNone(briefing_command("co mě čeká", self.settings))
        self.assertEqual(briefing_command("Google úkoly", self.settings), "tasks")

    @patch("mika.weather._read")
    def test_daily_forecast_with_text_refresh_interval(self, read):
        self.addCleanup(weather._daily_conditions.cache_clear)
        self.settings.update(
            weatherEnabled=True,
            weatherProvider="open-meteo",
            weatherRefreshMinutes="10",
            dailyBriefingCalendar=False,
            dailyBriefingTasks=False,
        )
        read.return_value = {
            "daily": {
                "time": ["2026-12-09"],
                "temperature_2m_min": [-2],
                "temperature_2m_max": [4],
                "weather_code": [3],
            }
        }
        location = {"mode": "browser", "latitude": 50.08, "longitude": 14.42}
        result = compose_briefing(self.connection, lambda: self.settings, self.clock, location)

        self.assertEqual(result["text"], "Počasí dnes: zataženo, -2 až 4 °C.")
        self.assertTrue(result["hasContent"])

    def test_partial_failures_keep_available_data_without_claiming_an_empty_calendar(self):
        self.agenda.events.side_effect = GoogleAgendaError("Unavailable")
        self.agenda.open_tasks.side_effect = [
            [{"title": "Read the article", "due": None}],
            GoogleAgendaError("Unavailable"),
        ]
        result = self.compose(markdown=True)
        self.assertTrue(result["hasContent"])
        self.assertIn("Read the article", result["text"])
        self.assertIn("Některé kalendáře se nepodařilo načíst.", result["text"])
        self.assertIn("Některé seznamy úkolů Google se nepodařilo načíst.", result["text"])
        self.assertNotIn("V kalendáři je dnes volno.", result["text"])

    def test_task_request_works_when_tasks_are_disabled_in_the_briefing(self):
        self.settings["dailyBriefingTasks"] = False
        self.agenda.open_tasks.return_value = [{"title": "Undated", "due": None}]
        result = self.compose(kind="tasks")
        self.assertIn("Undated", result["text"])
        self.agenda.events.assert_not_called()
