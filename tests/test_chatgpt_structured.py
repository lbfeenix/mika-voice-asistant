"""Structured jobs consume final answer items, never intermediate JSON commentary."""

import io
import json
import unittest
from unittest.mock import patch

from mika.chatgpt import ChatGPT


class StructuredResponses(unittest.TestCase):
    def setUp(self):
        self.client = ChatGPT.__new__(ChatGPT)
        self.client.online_allowed = lambda: True
        self.client.catalog = [{"id": "test-model"}]
        self.client.token = lambda: "synthetic-token"

    def answer(self, events, **options):
        stream = io.BytesIO(
            "".join("data: " + json.dumps(event) + "\n\n" for event in events).encode()
        )
        chunks = []
        with patch("mika.chatgpt.request", return_value=stream) as request:
            answer, _ = self.client.answer(
                "test-model",
                [{"role": "user", "content": "Translate JSON"}],
                chunks.append,
                task_instructions="Return JSON only.",
                **options,
            )
        return answer, chunks, request.call_args.kwargs["body"]

    def test_commentary_and_final_json_are_not_concatenated(self):
        events = []
        for index, phase, text in (
            (0, "commentary", '{"draft": ["Old"]}'),
            (1, "final_answer", '{"item": ["Final"]}'),
        ):
            events.extend(
                [
                    {
                        "type": "response.output_item.added",
                        "output_index": index,
                        "item": {"type": "message", "phase": phase},
                    },
                    {
                        "type": "response.output_text.delta",
                        "output_index": index,
                        "content_index": 0,
                        "delta": text,
                    },
                    {
                        "type": "response.output_text.done",
                        "output_index": index,
                        "content_index": 0,
                        "text": text,
                    },
                ]
            )
        events.append({"type": "response.completed", "response": {"usage": {"total_tokens": 20}}})
        answer, chunks, body = self.answer(events, text_format={"type": "json_object"})
        self.assertEqual(json.loads(answer), {"item": ["Final"]})
        self.assertEqual(chunks, [answer])
        self.assertEqual(body["text"], {"format": {"type": "json_object"}})
        self.assertNotIn("tools", body)

    def test_terminal_items_without_deltas_choose_only_final_answer(self):
        events = [
            {
                "type": "response.completed",
                "response": {
                    "output": [
                        {
                            "type": "message",
                            "phase": "commentary",
                            "content": [{"type": "output_text", "text": '{"draft": true}'}],
                        },
                        {
                            "type": "message",
                            "phase": "final_answer",
                            "content": [{"type": "output_text", "text": '{"final": true}'}],
                        },
                    ]
                },
            }
        ]
        answer, chunks, _ = self.answer(events)
        self.assertEqual(json.loads(answer), {"final": True})
        self.assertEqual(chunks, [answer])

    def test_unlabelled_stream_keeps_single_json_response(self):
        answer, chunks, _ = self.answer(
            [
                {"type": "response.output_text.delta", "delta": '{"item":'},
                {"type": "response.output_text.delta", "delta": ' ["Hello"]}'},
                {"type": "response.completed", "response": {}},
            ]
        )
        self.assertEqual(json.loads(answer), {"item": ["Hello"]})
        self.assertEqual(chunks, [answer])


if __name__ == "__main__":
    unittest.main()
