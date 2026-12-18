"""OAuth security, Windows credential protection, and real SSE parsing with fixtures.

All test identities/tokens are synthetic. These tests do not log in or contact OpenAI.
"""

import base64
import hashlib
import io
import json
import os
from pathlib import Path
import tempfile
import time
import threading
import socket
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from mika.chatgpt import ChatGPT, ConnectionError, ISSUER, RESOURCE, PLAN_SCOPE, sse_events


@unittest.skipUnless(os.name == "nt", "Windows DPAPI storage")
class ConnectionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.private = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        cls.jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(cls.private.public_key()))
        cls.jwk.update(kid="test-key", alg="RS256", use="sig")

    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.auth = ChatGPT(self.directory.name)
        self.auth.metadata = {
            "issuer": ISSUER,
            "authorization_endpoint": ISSUER + "/api/accounts/authorize",
            "token_endpoint": ISSUER + "/api/accounts/oauth/token",
            "revocation_endpoint": ISSUER + "/api/accounts/oauth/revoke",
            "jwks_uri": ISSUER + "/.well-known/jwks.json",
        }

    def prepare(self):
        path = self.auth.begin("http://127.0.0.1:8765/auth/callback")
        ticket = parse_qs(urlparse(path).query)["ticket"][0]
        url = self.auth.launch(ticket)
        return parse_qs(urlparse(url).query)

    def tokens(self, **claims):
        identity = {
            "iss": ISSUER,
            "aud": "oaiapp_test",
            "sub": "test-subject",
            "exp": time.time() + 3600,
            "iat": time.time(),
            "nonce": self.auth.pending["nonce"],
            "email": "synthetic@example.test",
        }
        identity.update(claims)
        encoded = jwt.encode(identity, self.private, algorithm="RS256", headers={"kid": "test-key"})
        return {
            "access_token": "synthetic-access",
            "refresh_token": "synthetic-refresh",
            "id_token": encoded,
            "token_type": "Bearer",
            "expires_in": 3600,
            "scope": "openid profile email offline_access resource.invoke " + PLAN_SCOPE,
        }

    def finish(self, tokens):
        state = self.auth.pending["state"]
        with patch("mika.chatgpt.json_request", side_effect=[tokens, {"keys": [self.jwk]}]):
            self.auth.callback(
                {"state": [state], "code": ["test-code"], "client_id": ["oaiapp_test"]}
            )

    def test_pkce_host_reuse_and_one_time_launch(self):
        query = self.prepare()
        challenge = (
            base64.urlsafe_b64encode(
                hashlib.sha256(self.auth.pending["verifier"].encode()).digest()
            )
            .rstrip(b"=")
            .decode()
        )
        self.assertEqual(query["code_challenge"], [challenge])
        self.assertEqual(query["client_id"], ["dynamic_agent_client"])
        self.assertEqual(query["agent_name_hint"], ["Mika"])
        self.assertEqual(query["resource"], [RESOURCE])
        self.assertIn(PLAN_SCOPE, query["scope"][0])
        self.assertEqual(ChatGPT(self.directory.name).store["host_id"], self.auth.store["host_id"])
        with self.assertRaises(ConnectionError):
            self.auth.launch("not-a-ticket")

    def test_invalid_state_never_exchanges_code(self):
        self.prepare()
        with patch("mika.chatgpt.json_request") as network, self.assertRaises(ConnectionError):
            self.auth.callback({"state": ["wrong"], "code": ["do-not-exchange"]})
        network.assert_not_called()

    def test_signed_login_encrypted_persistence_and_public_status(self):
        self.prepare()
        self.finish(self.tokens())
        status = self.auth.public_status()
        self.assertTrue(status["connected"] and status["plan_enabled"])
        self.assertNotIn("synthetic-access", json.dumps(status))
        stored = (Path(self.directory.name) / "connections.dpapi").read_bytes()
        self.assertNotIn(b"synthetic-access", stored)
        self.assertNotIn(b"synthetic-refresh", stored)
        self.assertEqual(ChatGPT(self.directory.name).account()["subject"], "test-subject")
        with self.assertRaises(ConnectionError):
            self.auth.callback({"state": ["already-consumed"]})

    def test_wrong_nonce_audience_and_expiration_rejected(self):
        for claim in ({"nonce": "other"}, {"aud": "other-client"}, {"exp": time.time() - 120}):
            with self.subTest(claim=claim):
                self.prepare()
                tokens = self.tokens(**claim)
                with self.assertRaises(ConnectionError):
                    self.finish(tokens)
                self.assertFalse(self.auth.public_status()["connected"])

    def test_identity_without_plan_scope_cannot_infer(self):
        self.prepare()
        tokens = self.tokens()
        tokens["scope"] = "openid email profile"
        self.finish(tokens)
        self.assertTrue(self.auth.public_status()["connected"])
        self.assertFalse(self.auth.public_status()["plan_enabled"])
        with self.assertRaises(ConnectionError):
            self.auth.token()

    def test_returning_client_and_refresh_rotation(self):
        self.prepare()
        self.finish(self.tokens())
        client_id = self.auth.store["active"]
        path = self.auth.begin("http://127.0.0.1:8765/auth/callback", client_id)
        query = parse_qs(
            urlparse(self.auth.launch(parse_qs(urlparse(path).query)["ticket"][0])).query
        )
        self.assertEqual(query["client_id"], [client_id])
        self.assertNotIn("agent_name_hint", query)
        self.auth.pending = None
        self.auth.account()["expires_at"] = 0
        replacement = {
            "access_token": "rotated-access",
            "refresh_token": "rotated-refresh",
            "token_type": "Bearer",
            "expires_in": 3600,
        }
        with patch("mika.chatgpt.json_request", return_value=replacement) as network:
            self.assertEqual(self.auth.token(), "rotated-access")
            self.assertEqual(network.call_args.kwargs["form"]["client_id"], client_id)
        self.assertEqual(ChatGPT(self.directory.name).account()["refresh_token"], "rotated-refresh")

    def test_logout_clears_credentials_when_revocation_unavailable(self):
        self.prepare()
        self.finish(self.tokens())
        with (
            patch("mika.chatgpt.request", side_effect=ConnectionError("offline")),
            patch("mika.chatgpt.time.sleep"),
        ):
            message = self.auth.logout()
        self.assertIn("was not confirmed", message)
        restored = ChatGPT(self.directory.name)
        self.assertFalse(restored.public_status()["connected"])
        self.assertNotIn("refresh_token", restored.account())
        self.assertEqual(restored.account()["client_id"], "oaiapp_test")

    def test_explicit_follow_up_is_sent_as_reference_data(self):
        self.auth.token = lambda: "synthetic-token"
        self.auth.catalog = [{"id": "test-model", "name": "Test"}]
        question = {"role": "user", "content": "Explain the earlier answer."}
        source = {"id": 9, "role": "assistant", "content": "Historical answer to explain."}
        events = [
            {"type": "response.output_text.delta", "delta": "Answer"},
            {"type": "response.completed", "response": {"usage": {}}},
        ]
        stream = "".join(f"data: {json.dumps(event)}\n\n" for event in events).encode()
        with patch("mika.chatgpt.request", return_value=io.BytesIO(stream)) as network:
            self.auth.answer(
                "test-model",
                [question],
                lambda _: None,
                reference_context={"selected_message": source},
            )
        body = network.call_args.kwargs["body"]
        self.assertNotIn(source["content"], body["instructions"])
        self.assertEqual(body["input"][0]["role"], "user")
        self.assertEqual(
            json.loads(body["input"][0]["content"]),
            {"conversation_reference_data": {"selected_message": source}},
        )
        self.assertEqual(body["input"][-1], question)

    def test_streamed_answer_requires_terminal_success(self):
        self.auth.token = lambda: "synthetic-token"
        self.auth.catalog = [{"id": "test-model", "name": "Test"}]
        history = [{"role": "user", "content": "Ahoj"}]
        events = [
            {"type": "response.web_search_call.searching"},
            {"type": "response.output_text.delta", "delta": "Dobrý "},
            {"type": "response.output_text.delta", "delta": "den ([Zdroj](https://exa"},
            {"type": "response.output_text.delta", "delta": "mple.com?utm_source=chatgpt.com))."},
            {
                "type": "response.output_text.annotation.added",
                "annotation": {
                    "type": "url_citation",
                    "url": "https://example.com",
                    "title": "Zdroj",
                },
            },
            {"type": "response.completed", "response": {"usage": {}}},
        ]
        data = "".join("data: " + json.dumps(e) + "\n\n" for e in events).encode()
        chunks = []
        web_events = []

        def on_web(event):
            if event.get("annotations"):
                self.assertEqual("".join(chunks), "Dobrý den")
            web_events.append(event)

        with patch("mika.chatgpt.request", return_value=io.BytesIO(data)) as network:
            answer, _ = self.auth.answer(
                "test-model",
                history,
                chunks.append,
                web_search=True,
                on_web=on_web,
                location={"mode": "static", "text": "Brno", "timezone": "Europe/Prague"},
                profile={"address": "Anno", "language": "čeština"},
                persona={"name": "Mika", "role": "Virtuální společnice"},
                client_clock={
                    "local": "2026-11-06T13:30:00+14:00",
                    "timezone": "Pacific/Kiritimati",
                },
                network_timeout=45,
            )
            sent = network.call_args.kwargs["body"]
            self.assertEqual(network.call_args.kwargs["timeout"], 45)
        self.assertEqual(answer, "Dobrý den.")
        self.assertEqual("".join(chunks), answer)
        self.assertIs(sent["store"], False)
        self.assertIs(sent["stream"], True)
        self.assertEqual(sent["input"], history)
        self.assertNotIn("previous_response_id", sent)
        self.assertEqual(
            sent["tools"],
            [
                {
                    "type": "web_search",
                    "user_location": {"type": "approximate", "timezone": "Pacific/Kiritimati"},
                }
            ],
        )
        self.assertIn("2026-11-06T13:30", sent["instructions"])
        self.assertIn("Brno", sent["instructions"])
        self.assertIn("without asking again", sent["instructions"])
        self.assertIn("Anno", sent["instructions"])
        self.assertIn("Mika", sent["instructions"])
        self.assertIn("not the user", sent["instructions"])
        self.assertIn(
            "A specific request in the current question takes priority", sent["instructions"]
        )
        self.assertEqual(sent["tool_choice"], "auto")
        self.assertTrue(any(e.get("state") == "searching" for e in web_events))
        self.assertTrue(any(e.get("annotations") for e in web_events))
        incomplete = "data: " + json.dumps(events[0]) + "\n\n"
        with (
            patch("mika.chatgpt.request", return_value=io.BytesIO(incomplete.encode())),
            self.assertRaises(ConnectionError),
        ):
            self.auth.answer("test-model", history, lambda _: None)
        failure = {
            "type": "response.failed",
            "response": {"error": {"code": "subscription_sharing_usage_limit_exceeded"}},
        }
        data = ("data: " + json.dumps(failure) + "\n\n").encode()
        with (
            patch("mika.chatgpt.request", return_value=io.BytesIO(data)),
            self.assertRaisesRegex(ConnectionError, "limit"),
        ):
            self.auth.answer("test-model", history, lambda _: None)
        cancel = threading.Event()
        stream = io.BytesIO("".join("data: " + json.dumps(e) + "\n\n" for e in events).encode())
        with (
            patch("mika.chatgpt.request", return_value=stream),
            self.assertRaisesRegex(ConnectionError, "interrupted"),
        ):
            self.auth.answer("test-model", history, lambda _: cancel.set(), cancel_event=cancel)
        self.assertTrue(stream.closed)

    def test_web_final_answer_streams_with_local_tools_before_sources_arrive(self):
        self.auth.token = lambda: "synthetic-token"
        self.auth.catalog = [{"id": "test-model"}]
        citation = {"type": "url_citation", "url": "https://example.com", "title": "Source"}
        events = [
            {
                "type": "response.output_item.added",
                "output_index": 0,
                "item": {"type": "message", "phase": "commentary"},
            },
            {"type": "response.output_text.delta", "output_index": 0, "delta": "Searching."},
            {
                "type": "response.output_item.added",
                "output_index": 1,
                "item": {"type": "web_search_call"},
            },
            {
                "type": "response.output_item.added",
                "output_index": 2,
                "item": {"type": "message", "phase": "final_answer"},
            },
            {
                "type": "response.output_text.delta",
                "output_index": 2,
                "delta": "It will rain. ",
            },
            {"type": "response.output_text.delta", "output_index": 2, "delta": "Take an umbrella."},
            {
                "type": "response.completed",
                "response": {
                    "output": [
                        {"type": "message", "phase": "commentary"},
                        {"type": "web_search_call"},
                        {
                            "type": "message",
                            "phase": "final_answer",
                            "content": [
                                {
                                    "type": "output_text",
                                    "text": "It will rain. Take an umbrella.",
                                    "annotations": [citation],
                                },
                            ],
                        },
                    ],
                },
            },
        ]
        chunks = []
        annotations = []

        def stream(_response):
            for event in events:
                yield event
                if event is events[4]:
                    self.assertEqual(chunks, ["It will rain. "])
                    self.assertEqual(annotations, [])

        with (
            patch("mika.chatgpt.request", return_value=io.BytesIO()),
            patch("mika.chatgpt.sse_events", side_effect=stream),
        ):
            answer, _ = self.auth.answer(
                "test-model",
                [{"role": "user", "content": "Weather?"}],
                chunks.append,
                web_search=True,
                on_web=lambda event: annotations.extend(event.get("annotations", [])),
                mcp_tools=SimpleNamespace(definitions=[]),
            )
        self.assertEqual(answer, "It will rain. Take an umbrella.")
        self.assertEqual("".join(chunks), answer)
        self.assertEqual(annotations, [citation])

    def test_stream_read_error_preserves_safe_failure_detail(self):
        class BrokenStream(io.BytesIO):
            def __iter__(self):
                yield b'data: {"type":"response.output_text.delta","delta":"Partial"}\n\n'
                raise socket.timeout("synthetic timeout")

        with self.assertRaisesRegex(ConnectionError, "timed out|timeout") as error:
            list(sse_events(BrokenStream()))
        self.assertIsInstance(error.exception.__cause__, socket.timeout)


if __name__ == "__main__":
    unittest.main()
