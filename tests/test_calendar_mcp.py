from copy import deepcopy
from datetime import date, datetime, timedelta, timezone
from io import BytesIO
import json
from tempfile import TemporaryDirectory
import threading
import unittest
from unittest.mock import Mock, patch
from zoneinfo import ZoneInfo

from mika.calendar_mcp import (
    CALENDAR_RANGE_TOOL,
    CALENDAR_TOOL,
    RELATIVE_CALENDAR_TOOL,
    CalendarQuery,
    calendar_range,
    relative_calendar_events,
)
from mika.calendar_questions import calendar_answer, calendar_request
from mika.chatgpt import ChatGPT
from mika.google_agenda import GoogleAgendaError
from mika.mcp_tools import McpToolClient, McpToolServer
from mika.ollama import Ollama


NAME = CALENDAR_TOOL["name"]
ARGUMENTS = {"date": "2026-10-25", "time_zone": "Europe/Prague"}


def mcp_client(handler):
    return McpToolClient(McpToolServer(((CALENDAR_TOOL, handler),)).rpc)


def stream(events):
    return BytesIO("".join(f"data: {json.dumps(event)}\n\n" for event in events).encode())


class CalendarMcpTests(unittest.TestCase):
    def test_week_resolution_and_partial_or_failed_answer(self):
        clock = {"utc": "2026-11-29T23:15:00+00:00", "timezone": "Europe/Prague"}
        request = calendar_request("Miko, co mám tento týden v kalendáři?", clock)
        query = Mock(side_effect=lambda arguments: arguments)
        arguments = relative_calendar_events(request, query, clock)["periods"][0]
        self.assertEqual(arguments["date"], "2026-11-30")
        self.assertEqual(arguments["end_date"], "2026-12-06")
        self.assertIsNone(calendar_request("Zruš schůzku příští týden v kalendáři.", clock))
        next_week = calendar_request("What's on my calendar next week?", clock)
        self.assertEqual(
            relative_calendar_events(next_week, query, clock)["periods"][0]["date"], "2026-12-07"
        )
        self.assertIn("nepodařilo načíst", calendar_answer({"isError": True}, "cs"))
        partial = calendar_answer(
            {
                "periods": [
                    {
                        "date": "2026-11-30",
                        "endDate": "2026-12-06",
                        "events": [],
                        "unavailableCalendars": 1,
                        "truncated": False,
                    }
                ]
            },
            "cs",
        )
        self.assertIn("V dostupných kalendářích", partial)
        self.assertIn("Některé vybrané kalendáře", partial)

    def test_weekends_tool_resolves_local_saturday_and_sunday_separately(self):
        clock = {"utc": "2026-11-27T23:40:00+00:00", "timezone": "Europe/Prague"}
        request = calendar_request(
            "A tento víkend. nebo příští víkend. něco v kalendáři mám?", clock
        )
        self.assertEqual(request["direction"], "both")
        query = Mock(
            side_effect=[
                ValueError("Unavailable"),
                {"date": "2026-12-05", "endDate": "2026-12-06", "events": []},
            ]
        )
        server = McpToolServer(
            (
                (
                    RELATIVE_CALENDAR_TOOL,
                    lambda arguments: relative_calendar_events(arguments, query, clock),
                ),
            )
        )
        tool = McpToolClient(server.rpc)
        result = json.loads(
            tool.execute(
                {
                    "name": RELATIVE_CALENDAR_TOOL["name"],
                    "arguments": json.dumps(request),
                }
            )
        )
        self.assertEqual(
            query.call_args_list[0].args[0],
            {"date": "2026-11-28", "end_date": "2026-11-29", "time_zone": "Europe/Prague"},
        )
        self.assertEqual(
            query.call_args_list[1].args[0],
            {"date": "2026-12-05", "end_date": "2026-12-06", "time_zone": "Europe/Prague"},
        )
        self.assertTrue(result["periods"][0]["isError"])
        self.assertEqual(result["periods"][1]["events"], [])
        self.assertIsNone(calendar_request("Zruš schůzku tento víkend.", clock))
        self.assertEqual(
            calendar_request("Co mám příští víkend v kalendáři?", clock)["direction"],
            "next",
        )

    def test_synonyms_and_counts_use_consecutive_calendar_units(self):
        clock = {"utc": "2026-11-27T23:40:00+00:00", "timezone": "Europe/Prague"}
        query = Mock(side_effect=lambda arguments: arguments)
        for question in (
            "Co mám v kalendáři během dalších tří týdnů?",
            "Co mám na další tři týdny v kalendáři?",
            "Co mám v následujících třech týdnech?",
            "Co mám na příští 3 týdny?",
        ):
            request = calendar_request(question, clock)
            self.assertEqual(
                request,
                {"direction": "next", "unit": "week", "count": 3, "time_zone": "Europe/Prague"},
            )
            period = relative_calendar_events(request, query, clock)["periods"][0]
            self.assertEqual((period["date"], period["end_date"]), ("2026-11-30", "2026-12-20"))
        previous = calendar_request("Jaké mám události v předchozích dvou víkendech?", clock)
        spans = relative_calendar_events(previous, query, clock)["periods"]
        self.assertEqual(
            [(p["date"], p["end_date"]) for p in spans],
            [("2026-11-14", "2026-11-15"), ("2026-11-21", "2026-11-22")],
        )
        days = calendar_request("Co mám v kalendáři na poslední 3 dny?", clock)
        span = relative_calendar_events(days, query, clock)["periods"][0]
        self.assertEqual((span["date"], span["end_date"]), ("2026-11-25", "2026-11-27"))
        oversized = relative_calendar_events({**previous, "unit": "week", "count": 5}, query, clock)
        self.assertTrue(oversized["rangeTooLong"])

    def test_mcp_range_keeps_dates_inclusive_and_rejects_oversized_ranges(self):
        connection = Mock(lock=threading.RLock())
        connection.connection_id.return_value = "account"
        agenda = connection.agenda.return_value
        agenda.events.return_value = []
        selection = {"googleAgendaSources": {"connectionId": "account", "calendarIds": ["one"]}}
        client = McpToolClient(
            McpToolServer(
                ((CALENDAR_RANGE_TOOL, CalendarQuery(connection, lambda: selection)),)
            ).rpc
        )
        arguments = {"date": "2026-11-30", "end_date": "2026-12-06", "time_zone": "Europe/Prague"}
        result = json.loads(
            client.execute(
                {"name": CALENDAR_RANGE_TOOL["name"], "arguments": json.dumps(arguments)}
            )
        )
        self.assertEqual(
            (result["date"], result["endDate"]), (arguments["date"], arguments["end_date"])
        )
        arguments["end_date"] = "2026-12-31"
        rejected = json.loads(
            client.execute(
                {"name": CALENDAR_RANGE_TOOL["name"], "arguments": json.dumps(arguments)}
            )
        )
        self.assertTrue(rejected["isError"])
        self.assertEqual(agenda.events.call_count, 1)

    def test_calendar_day_handles_midnight_multiday_and_repeated_hour(self):
        day = date(2026, 10, 25)
        zone = ZoneInfo("Europe/Prague")
        agenda = Mock()

        def timed(identifier, start, minutes=30):
            when = datetime.fromisoformat(start)
            return {
                "id": identifier,
                "summary": identifier,
                "start": when,
                "end": when + timedelta(minutes=minutes),
            }

        agenda.events.side_effect = [
            [
                {"id": "all-day", "start": day - timedelta(days=1), "end": day + timedelta(days=1)},
                timed("second", "2026-10-25T02:00:00+01:00"),
                timed("first", "2026-10-25T02:30:00+02:00"),
                timed("ongoing", "2026-10-24T23:45:00+02:00"),
                timed("ended", "2026-10-24T23:30:00+02:00"),
                timed("next-day", "2026-10-26T00:00:00+01:00"),
            ],
            GoogleAgendaError("Calendar not available."),
        ]
        result = calendar_range(agenda, ["one", "two"], day, day, zone)
        self.assertEqual(
            [item["title"] for item in result["events"]], ["", "ongoing", "first", "second"]
        )
        self.assertEqual(result["events"][2]["start"], "2026-10-25T02:30:00+02:00")
        self.assertEqual(result["unavailableCalendars"], 1)
        _, start, end = agenda.events.call_args_list[0].args
        self.assertEqual(end - start, timedelta(days=5, hours=1))

    def test_only_selected_calendars_are_read_for_valid_dates(self):
        connection = Mock(lock=threading.RLock())
        connection.connection_id.return_value = "current-account"
        agenda = connection.agenda.return_value
        agenda.events.return_value = []
        selection = {
            "connectionId": "current-account",
            "calendarIds": ["selected"],
            "taskListIds": ["other"],
        }
        client = mcp_client(CalendarQuery(connection, lambda: {"googleAgendaSources": selection}))
        self.assertEqual([entry["name"] for entry in client.definitions], [NAME])
        call = {"name": NAME, "arguments": json.dumps(ARGUMENTS)}
        self.assertEqual(json.loads(client.execute(call))["events"], [])
        self.assertEqual(agenda.events.call_args.args[0], "selected")
        agenda.events.reset_mock()
        invalid = {**call, "arguments": json.dumps({**ARGUMENTS, "date": "2026-02-29"})}
        self.assertTrue(json.loads(client.execute(invalid))["isError"])
        selection["connectionId"] = "stale-account"
        self.assertTrue(json.loads(client.execute(call))["isError"])
        agenda.events.assert_not_called()

    def test_chatgpt_receives_calendar_tool_result_before_final_reply(self):
        auth = ChatGPT(self.enterContext(TemporaryDirectory()))
        auth.catalog = [{"id": "test"}]
        callback = Mock(return_value={"events": [{"title": "Review"}]})
        client = mcp_client(callback)
        tool_call = {
            "type": "function_call",
            "name": NAME,
            "call_id": "call",
            "arguments": json.dumps(ARGUMENTS),
        }
        responses = [
            stream([{"type": "response.completed", "response": {"output": [tool_call]}}]),
            stream(
                [
                    {"type": "response.output_text.delta", "delta": "Review at 10."},
                    {"type": "response.completed", "response": {}},
                ]
            ),
        ]
        requests = []

        def request(_url, **kwargs):
            requests.append(deepcopy(kwargs["body"]))
            return responses.pop(0)

        chunks = []
        with (
            patch.object(auth, "token", return_value="test-token"),
            patch("mika.chatgpt.request", side_effect=request),
        ):
            answer, _ = auth.answer(
                "test",
                [{"role": "user", "content": "Calendar tomorrow?"}],
                chunks.append,
                mcp_tools=client,
                web_search=True,
            )
        self.assertEqual(answer, "Review at 10.")
        self.assertEqual(chunks, [answer])
        callback.assert_called_once_with(ARGUMENTS)
        self.assertEqual([tool.get("name") for tool in requests[1]["tools"]], [NAME])
        self.assertIn("Review", requests[1]["input"][-1]["output"])

    def test_ollama_receives_calendar_tool_result_before_final_reply(self):
        model = Ollama()
        model.catalog = [{"id": "test", "name": "test", "cloud": False}]
        callback = Mock(return_value={"events": [{"title": "Review"}]})
        client = mcp_client(callback)
        first = {
            "role": "assistant",
            "content": "",
            "tool_calls": [{"function": {"name": NAME, "arguments": ARGUMENTS}}],
        }
        replies = [(first, {}), ({"role": "assistant", "content": "Review at 10."}, {})]
        requests = []

        def chat_round(body, *_args):
            requests.append(deepcopy(body))
            return replies.pop(0)

        with (
            patch.object(model, "show", return_value={"capabilities": ["tools"]}),
            patch("mika.ollama.chat_round", side_effect=chat_round),
        ):
            answer, _ = model.answer("test", [], lambda _: None, mcp_tools=client)
        self.assertEqual(answer, "Review at 10.")
        callback.assert_called_once_with(ARGUMENTS)
        self.assertEqual(requests[1]["messages"][-1]["tool_name"], NAME)
        self.assertIn("Review", requests[1]["messages"][-1]["content"])
