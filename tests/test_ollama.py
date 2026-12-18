import io
import json
import threading
import unittest
from contextlib import contextmanager
from copy import deepcopy
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest.mock import Mock, patch

from mika.chatgpt import ConnectionError, RequestCancelled
from mika import ollama
from mika.local_tools import resources
from mika.ollama import Ollama
from mika.web_search import search


class OllamaTests(unittest.TestCase):
    def setUp(self):
        self.client = Ollama()
        self.requests = []
        self.details = {
            "chat:latest": {"capabilities": ["completion", "vision"]},
            "embed:latest": {"capabilities": ["embedding"]},
            "remote:latest": {"capabilities": ["completion"], "remote_host": "ollama.com"},
        }
        self.events = [
            {"message": {"thinking": "Private reasoning", "content": "Good "}},
            {"message": {"content": "night {name}."}},
            {"done": True, "prompt_eval_count": 8, "eval_count": 4},
        ]

        @contextmanager
        def fake_response(path, body=None, timeout=120, cancel_event=None):
            self.requests.append((path, body))
            if path == "tags":
                payload = [
                    {"models": [{"name": name, "size": 8_100_000_000} for name in self.details]}
                ]
            elif path == "show":
                payload = [self.details[body["model"]]]
            elif "arguments" in body.get("format", {}).get("properties", {}):
                payload = [
                    {"message": {"content": '{"name":"none","arguments":{}}'}},
                    {"done": True},
                ]
            else:
                payload = self.events
            yield io.BytesIO(b"".join(json.dumps(event).encode() + b"\n" for event in payload))

        self.real_response = ollama.response
        transport = patch("mika.ollama.response", fake_response)
        transport.start()
        self.addCleanup(transport.stop)
        self.client.models()

    def test_cloud_and_local_ids_are_distinct_and_embedding_models_are_omitted(self):
        self.assertEqual(
            [item["id"] for item in self.client.catalog], ["chat:latest", "cloud://remote:latest"]
        )
        self.details["chat:latest"]["remote_host"] = "ollama.com"
        with self.assertRaisesRegex(ConnectionError, "model changed"):
            self.client.answer("chat:latest", [], lambda _: None)
        self.client.models()
        with self.assertRaisesRegex(ConnectionError, "Select an available model"):
            self.client.answer("chat:latest", [], lambda _: None)
        self.assertNotIn("chat", [path for path, _ in self.requests])

    def test_catalog_includes_model_size_and_ordered_capabilities(self):
        model = self.client.catalog[0]
        self.assertEqual(model["size"], 8_100_000_000)
        self.assertEqual(model["capabilities"], ["completion", "vision"])

    def test_refresh_reloads_details_for_every_installed_model(self):
        self.requests.clear()
        self.details["chat:latest"].update(capabilities=["completion", "tools"])
        self.details["remote:latest"]["capabilities"].append("vision")

        models = self.client.models()

        shown = [body["model"] for path, body in self.requests if path == "show"]
        self.assertEqual(shown, list(self.details))
        self.assertEqual(models[0]["capabilities"], ["completion", "tools"])
        self.assertEqual(models[0]["size"], 8_100_000_000)
        self.assertEqual(models[1]["capabilities"], ["completion", "vision"])

    def test_model_retention_uses_server_default_or_seconds_for_local_models(self):
        model = "chat:latest"
        self.client.answer(model, [], lambda _: None)
        self.assertNotIn("keep_alive", self.requests[-1][1])

        self.client.keep_alive = Mock(side_effect=["0", "30"])
        for seconds in (0, 30):
            self.client.answer(model, [], lambda _: None, task_instructions="Translate.")
            self.assertEqual(self.requests[-1][1]["keep_alive"], seconds)

        self.client.answer("cloud://remote:latest", [], lambda _: None)
        self.assertNotIn("keep_alive", self.requests[-1][1])

    def test_streaming_context_images_and_structured_output(self):
        history = [
            {"role": "user", "content": "Previous question"},
            {"role": "assistant", "content": "Previous answer"},
            {
                "role": "user",
                "content": [
                    {"type": "input_text", "text": "Current question"},
                    {"type": "input_image", "image_url": "data:image/png;base64,YWJj"},
                ],
            },
        ]
        chunks = []
        progress = Mock()
        answer, usage = self.client.answer(
            "chat:latest", history, chunks.append, on_progress=progress
        )
        self.assertEqual(chunks, ["Good ", "night {name}."])
        self.assertEqual(
            [entry.args for entry in progress.call_args_list],
            [
                ("Checking the Ollama model…",),
                ("Waiting for Ollama to send data…",),
                ("Ollama returned thinking output…", "Private reasoning"),
                ("Receiving response…",),
            ],
        )
        self.assertEqual(answer, "".join(chunks))
        self.assertEqual(usage["total_tokens"], 12)
        request = self.requests[-1][1]
        self.assertIs(request["think"], False)
        self.assertEqual(request["options"], {"num_gpu": 0})
        self.assertEqual(request["messages"][1:3], history[:2])
        self.assertEqual(request["messages"][-1]["images"], ["YWJj"])
        schema = {"type": "object"}
        self.client.answer(
            "chat:latest",
            history,
            lambda _: None,
            task_instructions="Translate.",
            max_output_tokens=32,
            text_format={"type": "json_schema", "schema": schema},
        )
        request = self.requests[-1][1]
        self.assertIs(request["think"], False)
        self.assertEqual(request["options"], {"num_gpu": 0, "num_predict": 32})
        self.assertEqual(request["format"], schema)
        self.assertTrue(request["messages"][0]["content"].startswith("Translate."))

    def test_explicit_follow_up_is_quoted_outside_system_instructions(self):
        question = {"role": "user", "content": "Explain the earlier answer."}
        source = {"id": 9, "role": "assistant", "content": "Historical answer to explain."}
        self.client.answer(
            "chat:latest",
            [question],
            lambda _: None,
            reference_context={"selected_message": source, "summary": "Existing summary"},
        )
        messages = self.requests[-1][1]["messages"]
        self.assertIn("Existing summary", messages[0]["content"])
        self.assertNotIn(source["content"], messages[0]["content"])
        self.assertEqual(messages[1]["role"], "user")
        self.assertEqual(json.loads(messages[1]["content"]), {"selected_message": source})
        self.assertEqual(messages[-1], question)

    def test_cancellation_and_unfinished_stream(self):
        cancelled = threading.Event()
        with self.assertRaises(RequestCancelled):
            self.client.answer("chat:latest", [], lambda _: cancelled.set(), cancel_event=cancelled)
        self.events.pop()
        with self.assertRaisesRegex(ConnectionError, "before it finished"):
            self.client.answer("chat:latest", [], lambda _: None)

    def test_local_timeout_disconnects_only_after_stream_goes_idle(self):
        disconnected = threading.Event()
        stop = threading.Event()

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_args):
                pass

            def do_POST(self):
                self.rfile.read(int(self.headers["Content-Length"]))
                self.send_response(200)
                self.end_headers()
                if self.path == "/api/show":
                    self.wfile.write(b'{"capabilities":["completion"]}')
                    return
                try:
                    for _ in range(8):
                        self.wfile.write(b'{"message":{"content":"word "}}\n')
                        if stop.wait(0.07):
                            return
                    self.connection.settimeout(3)
                    if not self.connection.recv(1):
                        disconnected.set()
                except ConnectionResetError:
                    disconnected.set()

        def connect(_host, _port, timeout):
            return HTTPConnection("127.0.0.1", server.server_port, timeout=timeout)

        with HTTPServer(("127.0.0.1", 0), Handler) as server:
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()
            try:
                chunks = []
                with (
                    patch("mika.ollama.response", self.real_response),
                    patch("mika.ollama.HTTPConnection", connect),
                    self.assertRaisesRegex(ConnectionError, "The request was closed"),
                ):
                    self.client.answer("chat:latest", [], chunks.append, network_timeout=0.3)
                self.assertEqual(chunks, ["word "] * 8)
                self.assertTrue(disconnected.wait(2))
            finally:
                stop.set()
                server.shutdown()
                worker.join()

    def test_model_receives_available_tools_and_full_history_and_can_reply_without_tools(self):
        self.details["chat:latest"]["capabilities"].append("tools")
        self.client.models()
        home = Mock()
        definitions = [
            {"name": name, "description": "", "parameters": {}}
            for name in ("DescribeRoom", "StartScene")
        ]
        instructions = {**resources(), "common_instructions": "Shared tool rules."}
        local_tool = {"name": "run_local_event", "description": "", "parameters": {}}
        local = Mock(tools=[local_tool], data=instructions)
        history = [{"role": "user", "content": "An older message."}] + [
            {"role": "user", "content": "A context message."}
        ] * 4
        options = {
            "home_client": home,
            "home_tools": [{"tools": definitions}],
            "local_tools": local,
        }
        reply, usage = self.client.answer("chat:latest", history, lambda _: None, **options)
        selection, request = [body for path, body in self.requests if path == "chat"]
        self.assertNotIn(history[0], selection["messages"])
        self.assertEqual(selection["messages"][1:], history[-3:])
        self.assertEqual(request["messages"][1:], history)
        catalog = [tool["function"] for tool in request["tools"]]
        self.assertEqual(
            [tool["name"] for tool in catalog],
            ["run_local_event", "home_assistant_DescribeRoom", "home_assistant_StartScene"],
        )
        ordered_instructions = [
            instructions[key]
            for key in (
                "common_instructions",
                "instructions",
                "home_assistant_instructions",
                "ollama_home_assistant_instructions",
            )
        ]
        self.assertEqual(
            selection["messages"][0]["content"],
            "\n\n".join(
                [
                    *ordered_instructions,
                    json.dumps(catalog, ensure_ascii=False),
                    instructions["ollama_tool_selection"],
                ]
            ),
        )
        self.assertTrue(request["messages"][0]["content"].endswith(" ".join(ordered_instructions)))
        self.assertEqual(reply, "Good night {name}.")
        self.assertEqual(usage["total_tokens"], 12)
        home.execute.assert_not_called()

    def test_home_tools_require_a_local_model_with_tool_support(self):
        home = Mock()
        home_tools = [{"tools": [{"name": "status", "description": "", "parameters": {}}]}]
        self.details["remote:latest"]["capabilities"].append("tools")
        self.client.models()
        for model in ("chat:latest", "cloud://remote:latest"):
            with self.subTest(model=model):
                self.assertFalse(self.client.supports_home_tools(model))
                self.client.answer(
                    model, [], lambda _: None, home_client=home, home_tools=home_tools
                )
                self.assertNotIn("tools", self.requests[-1][1])
        home.execute.assert_not_called()

    def test_web_results_are_passed_to_the_model_without_action_tools(self):
        self.details["chat:latest"]["capabilities"].append("tools")
        self.client.models()
        call = {"name": "web_search", "arguments": {"query": "weather Prague"}}
        results = [{"url": "https://example.org", "title": "Weather", "content": "Rain"}]
        sent = []

        def fake_round(body, *_args):
            sent.append(deepcopy(body))
            if len(sent) == 1:
                return {"content": "", "tool_calls": [{"function": call}]}, {}
            return {
                "content": "Rain. [Dashboard](https://other.example)\n\n"
                "**Sources:**\n- [Weather](https://example.org)"
            }, {}

        local = Mock(
            tools=[{"name": "run_local_event", "description": "", "parameters": {}}],
            data=resources(),
        )
        on_web = Mock()
        on_delta = Mock()
        key = "test-ollama-key-123"
        settings = {"provider": "ollama", "key": key}
        with (
            patch("mika.ollama.chat_round", side_effect=fake_round),
            patch("mika.ollama.search", return_value=results) as search,
        ):
            reply, _ = self.client.answer(
                "chat:latest",
                [{"role": "user", "content": "Weather today?"}],
                on_delta,
                local_tools=local,
                web_search=settings,
                on_web=on_web,
            )
        self.assertEqual(reply, "Rain. [Dashboard](https://other.example)")
        on_delta.assert_called_once_with(reply)
        self.assertNotIn(key, json.dumps(sent))
        self.assertIn("tools", sent[0])
        self.assertNotIn("tools", sent[1])
        self.assertEqual(json.loads(sent[1]["messages"][-1]["content"]), {"results": results})
        search.assert_called_once_with(settings, call["arguments"], 120, None)
        on_web.assert_called_with({"state": "completed", "annotations": results})
        local.validate_call.assert_not_called()

    def test_web_search_billing_error_stops_before_answer_generation(self):
        self.details["chat:latest"]["capabilities"].append("tools")
        self.client.models()
        self.events = [
            {
                "message": {
                    "tool_calls": [
                        {"function": {"name": "web_search", "arguments": {"query": "Brno weather"}}}
                    ]
                }
            },
            {"done": True},
        ]
        on_web = Mock()
        on_delta = Mock()
        with patch("mika.web_search.HTTPSConnection") as connect:
            response = connect.return_value.getresponse.return_value.__enter__.return_value
            response.status = 402
            with self.assertRaisesRegex(
                ConnectionError, "requires usage credits or a subscription"
            ):
                self.client.answer(
                    "chat:latest",
                    [],
                    on_delta,
                    web_search={"provider": "ollama", "key": "test-key"},
                    on_web=on_web,
                )
        self.assertEqual(len([path for path, _ in self.requests if path == "chat"]), 1)
        on_delta.assert_not_called()
        on_web.assert_called_with({"state": "failed"})

    def test_ddgs_uses_selected_region_and_normalizes_results(self):
        with patch("ddgs.DDGS") as ddgs:
            ddgs.return_value.text.return_value = [
                {"href": "https://example.org", "title": "Example", "body": "A result"},
                {"href": "file:///private", "title": "Invalid", "body": "Ignore"},
            ]
            results = search(
                {"provider": "ddgs", "region": "cz-cs"}, {"query": "  Prague  "}, 30, None
            )
        self.assertEqual(
            results, [{"url": "https://example.org", "title": "Example", "content": "A result"}]
        )
        ddgs.assert_called_once_with(timeout=5)
        ddgs.return_value.text.assert_called_once_with(
            "Prague", region="cz-cs", max_results=5, backend="auto"
        )

    def test_mixed_or_invalid_tool_batches_do_not_execute_home_actions(self):
        self.details["chat:latest"]["capabilities"].append("tools")
        self.client.models()
        definition = {"name": "status", "description": "", "parameters": {}}
        local = Mock(
            tools=[{**definition, "name": "run_local_event"}],
            data=resources(),
            names={"run_local_event"},
        )
        home = Mock()
        options = {
            "home_client": home,
            "home_tools": [{"tools": [definition]}],
            "local_tools": local,
        }
        valid = {"function": {"name": "home_assistant_status", "arguments": {}}}
        for name in ("run_local_event", "unknown"):
            with self.subTest(name=name):
                self.events = [
                    {"message": {"tool_calls": [valid, {"function": {"name": name}}]}},
                    {"done": True},
                ]
                with self.assertRaisesRegex(ConnectionError, "unsupported set"):
                    self.client.answer("chat:latest", [], lambda _: None, **options)
                home.validate_call.assert_not_called()
                local.validate_call.assert_not_called()
        invalid = {"function": {"name": "home_assistant_status", "arguments": {"invalid": True}}}
        self.events[0]["message"]["tool_calls"] = [valid, invalid]
        home.validate_call.side_effect = [None, ConnectionError("Invalid home arguments.")]
        with self.assertRaisesRegex(ConnectionError, "Invalid home arguments"):
            self.client.answer("chat:latest", [], lambda _: None, **options)
        home.execute.assert_not_called()
