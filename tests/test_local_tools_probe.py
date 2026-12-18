"""Offline tests for the isolated tool diagnostic; never contact a provider."""

from copy import deepcopy
import io
import json
import unittest
from unittest.mock import Mock, patch

from scripts import check_local_tools as probe


def message(text):
    return {
        "type": "message",
        "role": "assistant",
        "content": [{"type": "output_text", "text": text}],
    }


CALL = {
    "type": "function_call",
    "name": "get_test_temperature",
    "namespace": "mika_diagnostic",
    "call_id": "call_test",
    "arguments": "{}",
}


class ProbeTests(unittest.TestCase):
    def test_roundtrip_preserves_reasoning_and_uses_matching_call_id(self):
        requests = []
        reasoning = {
            "type": "reasoning",
            "id": "reason_test",
            "summary": [],
            "encrypted_content": "synthetic-reasoning",
        }

        def respond(auth, model, history):
            requests.append(deepcopy(history))
            if len(requests) == 1:
                return [reasoning, deepcopy(CALL)]
            if len(requests) == 2:
                result = json.loads(history[-1]["output"])
                return [message(f"{result['temperature_c']} C; {result['receipt']}")]
            return [message("Ice is less dense than water.")]

        with patch.object(probe, "stream_response", side_effect=respond):
            result = probe.run_probe(Mock(), "test-model")
        self.assertEqual(len(requests), 3)
        self.assertEqual(requests[1][1:3], [reasoning, CALL])
        self.assertEqual(requests[1][-1]["call_id"], CALL["call_id"])
        self.assertFalse(result["home_assistant_contacted"])

    def test_invalid_calls_never_execute_or_continue(self):
        cases = [[], [CALL, CALL]]
        for key, value in [
            ("name", "turn_on"),
            ("namespace", "other"),
            ("call_id", ""),
            ("arguments", "{"),
            ("arguments", '{"code":"do something"}'),
            ("arguments", "[]"),
        ]:
            cases.append([{**CALL, key: value}])
        for output in cases:
            with (
                self.subTest(output=output),
                patch.object(probe, "stream_response", return_value=output) as stream,
            ):
                with self.assertRaises(probe.ProbeError):
                    probe.run_probe(Mock(), "test-model")
                self.assertEqual(stream.call_count, 1)

    def test_claimed_success_without_receipt_is_rejected(self):
        with patch.object(
            probe, "stream_response", side_effect=[[CALL], [message("It is 22 C.")]]
        ) as stream:
            with self.assertRaises(probe.ProbeError):
                probe.run_probe(Mock(), "test-model")
            self.assertEqual(stream.call_count, 2)

    def test_general_question_must_not_call_sensor(self):
        def respond(auth, model, history):
            if history[-1].get("type") == "function_call_output":
                result = json.loads(history[-1]["output"])
                return [message(f"{result['temperature_c']}; {result['receipt']}")]
            return [CALL]

        with patch.object(probe, "stream_response", side_effect=respond):
            with self.assertRaisesRegex(probe.ProbeError, "general question"):
                probe.run_probe(Mock(), "test-model")

    def test_sse_request_and_completion(self):
        completed = {"type": "response.completed", "response": {"output": [CALL]}}
        data = ("data: " + json.dumps(completed) + "\n\ndata: [DONE]\n\n").encode()
        auth = Mock()
        auth.token.return_value = "synthetic-token"
        with patch.object(probe, "request", return_value=io.BytesIO(data)) as request:
            self.assertEqual(probe.stream_response(auth, "test-model", []), [CALL])
        body = request.call_args.kwargs["body"]
        self.assertFalse(body["store"])
        self.assertTrue(body["stream"])
        self.assertEqual(body["tools"][0]["type"], "namespace")
        self.assertEqual(body["include"], ["reasoning.encrypted_content"])
        self.assertNotIn("previous_response_id", body)

    def test_incomplete_or_failed_stream_never_passes(self):
        for event in [
            None,
            {"type": "response.incomplete"},
            {"type": "response.failed", "response": {"error": {"code": "test_error"}}},
        ]:
            data = b"" if event is None else ("data: " + json.dumps(event) + "\n\n").encode()
            with (
                self.subTest(event=event),
                patch.object(probe, "request", return_value=io.BytesIO(data)),
            ):
                with self.assertRaises((probe.ProbeError, probe.ConnectionError)):
                    probe.stream_response(Mock(), "test-model", [])

    def test_live_requests_require_explicit_flag(self):
        with patch.object(probe, "ChatGPT") as auth, patch("sys.stderr", new_callable=io.StringIO):
            with self.assertRaises(SystemExit):
                probe.main([])
        auth.assert_not_called()


if __name__ == "__main__":
    unittest.main()
