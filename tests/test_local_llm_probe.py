"""Offline checks for the local diagnostic and its resource lifecycle."""

from copy import deepcopy
import io
import json
import unittest
from unittest.mock import Mock

from scripts import check_local_llm as probe


class LocalLLMProbeTests(unittest.TestCase):
    def setUp(self):
        self.suite = json.loads(
            (probe.ROOT / "data/local-llm-evaluation.json").read_text(encoding="utf-8")
        )
        self.client = Mock()

        def respond(path, body=None):
            if path == "tags":
                return {"models": [{"name": "test:local", "digest": "test-digest"}]}
            if path == "ps":
                return {"models": []}
            return {}

        self.client.json.side_effect = respond
        self.client.chat.return_value = {"text": '{"text":"Hello {user}"}', "wall_seconds": 1}

    def test_history_and_cleanup(self):
        result = probe.run_probe(self.client, "test:local", self.suite)
        self.assertEqual(len(result["results"]), 6)
        self.assertTrue(result["unload_confirmed"])
        history = result["results"][-1]["input"]
        self.assertEqual(
            [item["role"] for item in history],
            ["system", "user", "assistant", "user", "assistant", "user"],
        )
        self.assertEqual(history[1]["content"], self.suite["conversations"][0]["turns"][0])
        self.assertIn(
            unittest.mock.call(
                "chat", {"model": "test:local", "messages": [], "keep_alive": 0, "stream": False}
            ),
            self.client.json.call_args_list,
        )

    def test_cleanup_on_generation_failure(self):
        self.client.chat.side_effect = ValueError("Broken stream")
        with self.assertRaisesRegex(ValueError, "Broken stream"):
            probe.run_probe(self.client, "test:local", self.suite)
        self.assertEqual(self.client.json.call_args_list[-2].args[0], "chat")

    def test_missing_and_remote_models_never_generate(self):
        with self.assertRaisesRegex(ValueError, "exact installed"):
            probe.run_probe(self.client, "missing", self.suite)
        self.client.chat.assert_not_called()
        self.client.json.side_effect = [
            {"models": [{"name": "test:local"}]},
            {"remote_host": "https://example.com"},
        ]
        with self.assertRaisesRegex(ValueError, "Cloud models"):
            probe.run_probe(self.client, "test:local", self.suite)
        self.client.chat.assert_not_called()

    def test_placeholder_counts_and_invalid_outputs(self):
        cases = [
            ('{"text":"{user} {user}"}', "{user} {user}", True),
            ('{"text":"{user}"}', "{user} {user}", False),
            ('{"text":"{name}"}', "{user}", False),
            ('{"text":null}', "{user}", False),
            ("[]", "{user}", False),
            ("not json", "{user}", False),
        ]
        for text, source, expected in cases:
            with self.subTest(text=text):
                self.assertEqual(
                    probe.check_conversion(text, source)["placeholders_preserved"], expected
                )

    def test_stream_metrics_and_cpu_request(self):
        client = probe.Ollama()
        events = [
            {"message": {"content": "Hello"}, "done": False},
            {"done": True, "done_reason": "length", "eval_count": 2, "eval_duration": 1000000000},
        ]
        client.request = Mock(
            return_value=io.BytesIO(b"\n".join(json.dumps(event).encode() for event in events))
        )
        messages = [{"role": "user", "content": "Test"}]
        result = client.chat("test:local", deepcopy(messages), False, True)
        self.assertEqual(result["text"], "Hello")
        self.assertEqual(result["tokens_per_second"], 2)
        self.assertTrue(result["truncated"])
        body = client.request.call_args.args[1]
        self.assertEqual(body["options"]["num_gpu"], 0)
        self.assertEqual(body["format"], "json")
        self.assertEqual(body["messages"], messages)

    def test_incomplete_stream_is_rejected(self):
        client = probe.Ollama()
        client.request = Mock(return_value=io.BytesIO(b'{"message":{"content":"partial"}}'))
        with self.assertRaisesRegex(ValueError, "no completed"):
            client.chat("test:local", [], False)

    def test_thinking_is_disabled_only_for_capable_models(self):
        original = self.client.json.side_effect

        def respond(path, body=None):
            if path == "show":
                return {"capabilities": ["completion", "thinking"]}
            return original(path, body)

        self.client.json.side_effect = respond
        result = probe.run_probe(self.client, "test:local", self.suite)
        self.assertIs(result["think"], False)
        for call in self.client.chat.call_args_list:
            self.assertIs(call.kwargs["think"], False)

        client = probe.Ollama()
        client.request = Mock(
            side_effect=lambda *args: io.BytesIO(b'{"message":{"content":"Hello"},"done":true}')
        )
        client.chat("test:local", [], False, think=False)
        self.assertIs(client.request.call_args.args[1]["think"], False)
        client.chat("test:local", [], False)
        self.assertNotIn("think", client.request.call_args.args[1])

    def test_redirects_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "Redirects"):
            probe.NoRedirect().redirect_request(
                None, None, 302, "Redirect", {}, "https://example.com"
            )


if __name__ == "__main__":
    unittest.main()
