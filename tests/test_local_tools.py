"""Local action schemas and real streaming transport with synthetic model responses."""

from copy import deepcopy
import io
import json
import threading
import unittest
from unittest.mock import Mock, patch

from mika.chatgpt import ChatGPT, ConnectionError, RequestCancelled
from mika.config_defaults import load_defaults
from mika.local_tools import LocalAction, LocalTools
from mika.conversation_memory import forget_command


class LocalToolTests(unittest.TestCase):
    def setUp(self):
        self.values = load_defaults()["settings"]
        self.ids = [item["id"] for item in self.values["eventReactions"]]
        self.memories = [{"id": "astronomy", "content": "I like astronomy"}]
        self.tools = LocalTools(self.values, self.memories, self.ids)
        self.client = ChatGPT.__new__(ChatGPT)
        self.client.online_allowed = lambda: True
        self.client.catalog = [{"id": "test"}]
        self.client.token = lambda: "synthetic-token"

    def call(self, name, **args):
        return {
            "type": "function_call",
            "name": name,
            "call_id": "call-local",
            "arguments": json.dumps(args),
        }

    def test_phone_keeps_server_tools_without_waiting_for_a_desktop_editor(self):
        values = deepcopy(self.values)
        values["developmentProjectPath"] = "test-project"
        for item in values["eventReactions"]:
            if item["event"] == "development-draft":
                item.update(enabled=True, modelCallable=True)
        desktop = LocalTools(values, self.memories, self.ids)
        phone = LocalTools(values, self.memories, [], allow_development_draft=False)
        self.assertIn("draft_development_task", desktop.names)
        self.assertNotIn("draft_development_task", phone.names)
        self.assertIn("create_reminder", phone.names)
        self.assertIn("save_memory", phone.names)

    def test_catalog_reads_only_the_current_language(self):
        values = deepcopy(self.values)
        values["communicationLanguage"] = "en"
        for item in values["eventReactions"]:
            item["phrases"]["en"] = []
        self.assertEqual(LocalTools(values, self.memories, self.ids).events, {})
        event = next(item for item in values["eventReactions"] if item["event"] == "dance-stop")
        event["phrases"]["en"] = ["stop dancing"]
        tools = LocalTools(values, self.memories, self.ids)
        self.assertEqual(set(tools.events), {event["id"]})
        catalog = next(tool for tool in tools.tools if tool["name"] == "run_local_event")
        self.assertIn('"en": ["stop dancing"]', catalog["description"])
        self.assertNotIn('"cs":', catalog["description"])

    def response(self, events, **options):
        data = "".join("data: " + json.dumps(event) + "\n\n" for event in events).encode()
        chunks = []
        with patch("mika.chatgpt.request", return_value=io.BytesIO(data)) as request:
            result, _ = self.client.answer(
                "test",
                [{"role": "user", "content": "A current request"}],
                chunks.append,
                local_tools=self.tools,
                **options,
            )
        self.assertEqual(request.call_count, 1, "No preliminary classification request is made")
        return result, chunks, request.call_args.kwargs["body"]

    def test_catalog_only_contains_enabled_explicit_available_events(self):
        catalog = next(tool for tool in self.tools.tools if tool["name"] == "run_local_event")
        allowed = catalog["parameters"]["properties"]["event_id"]["enum"]
        self.assertIn("dance-stop", allowed)
        self.assertNotIn("thinking", allowed)
        self.assertNotIn("memory-save", allowed)
        for tool in self.tools.tools:
            self.assertTrue(tool["strict"])
            self.assertFalse(tool["parameters"]["additionalProperties"])
        disabled = deepcopy(self.values)
        for event in disabled["eventReactions"]:
            event["enabled"] = False
        for tools in (
            LocalTools(disabled, self.memories, self.ids),
            LocalTools(self.values, self.memories, []),
        ):
            self.assertEqual(tools.events, {})
            self.assertEqual(
                tools.names,
                {
                    "create_reminder",
                    "forget_memory",
                    "link_knowledge",
                    "list_reminders",
                    "save_memory",
                    "set_knowledge_bubble",
                },
                "Server-owned operations remain available without browser reactions",
            )

    def test_memory_catalog_obeys_memory_use_setting(self):
        disabled = {**self.values, "memoryEnabled": False}
        tools = LocalTools(disabled, self.memories, self.ids)
        self.assertNotIn("forget_memory", tools.names)
        self.assertNotIn("I like astronomy", json.dumps(tools.tools))
        self.assertIn("save_memory", tools.names)

    def test_event_metadata_controls_catalog_without_a_second_allowlist(self):
        values = deepcopy(self.values)
        for item in values["eventReactions"]:
            item["enabled"] = True
            item["phrases"]["cs"] = [item["event"]]
        tools = LocalTools(values, self.memories, self.ids)
        for event in (
            "photo-open",
            "photo-capture",
            "photo-cancel",
            "repeat",
            "speech-stop",
        ):
            self.assertIn(event, tools.events)
        for event in ("thinking", "error", "person-present", "reminder-fired"):
            self.assertNotIn(event, tools.events)
        photo = next(item for item in values["eventReactions"] if item["event"] == "photo-open")
        photo.update(id="authored-camera", modelDescription="Open my camera preview")
        ids = self.ids + [photo["id"]]
        tools = LocalTools(values, self.memories, ids)
        catalog = next(tool for tool in tools.tools if tool["name"] == "run_local_event")
        self.assertIn("Open my camera preview", catalog["description"])
        self.assertEqual(
            tools.validate_call(self.call("run_local_event", event_id=photo["id"])).event,
            "photo-open",
        )
        photo["modelCallable"] = False
        self.assertNotIn(photo["id"], LocalTools(values, self.memories, ids).events)
        photo["modelCallable"] = True
        self.assertNotIn(photo["id"], LocalTools(values, self.memories, self.ids).events)

    def test_call_validation_rejects_unknown_targets_and_extra_arguments(self):
        for call in [
            self.call("run_local_event", event_id="not-listed"),
            self.call("run_local_event", event_id="memory-save"),
            self.call("forget_memory", memory_id="not-listed"),
            self.call("save_memory", text="x", extra=True),
            self.call("save_memory", text="x" * 1001),
            self.call("save_memory", text=""),
            self.call("set_knowledge_bubble", kind="topic", title="Camera", pinned="true"),
            self.call(
                "link_knowledge",
                source_kind="message",
                source_title="1",
                target_kind="topic",
                target_title="Camera",
            ),
            {**self.call("save_memory", text="x"), "arguments": "broken"},
        ]:
            with self.subTest(call=call), self.assertRaises(ValueError):
                self.tools.validate_call(call)
        self.assertEqual(
            self.tools.validate_call(
                self.call("save_memory", text="A concise preference")
            ).memory_text,
            "A concise preference",
        )
        self.assertEqual(
            self.tools.validate_call(self.call("forget_memory", memory_id="astronomy")).memory_id,
            "astronomy",
        )

    def test_local_call_is_not_executed_or_spoken_during_streaming(self):
        call = self.call("run_local_event", event_id="dance-stop")
        events = [
            {
                "type": "response.output_item.added",
                "item": {"type": "message", "phase": "commentary"},
                "output_index": 0,
            },
            {"type": "response.output_text.delta", "delta": "Already stopped!", "output_index": 0},
            {"type": "response.output_item.done", "item": call, "output_index": 1},
            {"type": "response.completed", "response": {}},
        ]
        result, chunks, body = self.response(events)
        self.assertIsInstance(result, LocalAction)
        self.assertEqual(result.event, "dance-stop")
        self.assertEqual(chunks, [])
        self.assertFalse(body["parallel_tool_calls"])
        self.assertNotIn("You have no memory-writing", body["instructions"])

    def test_ordinary_final_answer_streams_without_a_classification_round(self):
        chunks = []

        def events(_response):
            yield {
                "type": "response.output_item.added",
                "item": {"type": "message", "phase": "final_answer"},
                "output_index": 0,
            }
            yield {
                "type": "response.output_text.delta",
                "delta": "An ordinary answer",
                "output_index": 0,
            }
            self.assertEqual(chunks, ["An ordinary answer"])
            yield {"type": "response.completed", "response": {}}

        with (
            patch("mika.chatgpt.request", return_value=io.BytesIO()) as request,
            patch("mika.chatgpt.sse_events", side_effect=events),
        ):
            text, _ = self.client.answer(
                "test",
                [{"role": "user", "content": "Why do people dance?"}],
                chunks.append,
                local_tools=self.tools,
            )
        self.assertEqual(text, "An ordinary answer")
        self.assertEqual(request.call_count, 1)

    def test_unphased_normal_text_and_text_done_are_not_lost(self):
        for event in (
            {"type": "response.output_text.delta", "delta": "Normal text"},
            {"type": "response.output_text.done", "text": "Normal text"},
        ):
            text, chunks, _ = self.response([event, {"type": "response.completed", "response": {}}])
            self.assertEqual(text, "Normal text")
            self.assertEqual(chunks, ["Normal text"])

    def test_mixed_tool_batch_cannot_execute_home_or_local_actions(self):
        home = Mock()
        output = [
            self.call("run_local_event", event_id="dance-stop"),
            self.call("home_assistant.test", device="light"),
        ]
        with self.assertRaises(ConnectionError):
            self.response(
                [{"type": "response.completed", "response": {"output": output}}],
                home_client=home,
                home_tools=[{"type": "namespace", "name": "home_assistant", "tools": []}],
            )
        home.execute.assert_not_called()
        home.validate_call.assert_not_called()

    def test_incomplete_and_cancelled_tool_streams_never_produce_an_action(self):
        call = self.call("forget_memory", memory_id="astronomy")
        with self.assertRaises(ConnectionError):
            self.response([{"type": "response.output_item.done", "item": call}])
        cancel = threading.Event()
        cancel.set()
        with self.assertRaises(RequestCancelled):
            self.response(
                [{"type": "response.completed", "response": {"output": [call]}}],
                cancel_event=cancel,
            )

    def test_exact_forget_is_local_but_ambiguous_or_paraphrased_requests_are_not_guessed(self):
        values = {**self.values, "assistantAddress": "Miko", "communicationLanguage": "en"}
        self.assertEqual(
            forget_command("Miko, forget that I like astronomy", values, self.memories), "astronomy"
        )
        self.assertIsNone(forget_command("forget that I like astronmy", values, self.memories))
        self.assertIsNone(forget_command("forget that I like astronomy", values, self.memories * 2))


if __name__ == "__main__":
    unittest.main()
