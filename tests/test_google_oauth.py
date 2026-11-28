import base64
import hashlib
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import urlopen

from mika.google_agenda import GoogleAgendaError, READ_SCOPES
from mika.google_oauth import GoogleConnection, RECONNECT, REVOKE, TOKEN


CLIENT = {"client_id": "test-id.apps.googleusercontent.com", "client_secret": "test-client-secret"}


class GoogleOAuthTests(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(TemporaryDirectory())
        self.directory = Path(directory)
        self.connection = GoogleConnection(self.directory)
        self.enterContext(
            patch("mika.google_oauth.protect", side_effect=lambda data, **_: data[::-1])
        )
        self.post = self.enterContext(patch("mika.google_oauth._post"))
        self.addCleanup(self.connection.cancel)
        self.post.return_value = {
            "access_token": "test-access-secret",
            "expires_in": 3600,
            "refresh_token": "test-refresh-secret",
            "scope": " ".join(READ_SCOPES),
        }

    def start(self):
        self.connection.import_client(
            {"installed": {**CLIENT, "token_uri": "https://example.com/"}}
        )
        url = urlsplit(self.connection.start())
        self.assertEqual(url.hostname, "accounts.google.com")
        return {key: value[0] for key, value in parse_qs(url.query).items()}

    def callback(self, query, **parameters):
        result = {"code": "test-code", "state": query["state"], **parameters}
        with urlopen(query["redirect_uri"] + "?" + urlencode(result), timeout=5) as response:
            return response.read().decode()

    def test_import_requires_a_desktop_client(self):
        with self.assertRaises(ValueError):
            self.connection.import_client({"web": CLIENT})
        self.assertFalse(self.connection.status()["configured"])
        self.post.assert_not_called()

    def test_source_selection_identity_is_stable_after_migrating_an_existing_connection(self):
        self.connection._save({"client": CLIENT, "refresh": "existing-refresh"})
        identifier = self.connection.connection_id()
        self.assertRegex(identifier, r"^[0-9a-f]{32}$")
        restarted = GoogleConnection(self.directory)
        self.assertEqual(restarted.connection_id(), identifier)
        self.assertFalse(restarted.disconnect()["connected"])
        self.callback(self.start())
        self.assertNotEqual(self.connection.connection_id(), identifier)

    def test_callback_exchange_refresh_and_revoke(self):
        query = self.start()
        self.assertEqual(query["scope"].split(), list(READ_SCOPES))
        self.assertEqual(query["access_type"], "offline")
        self.assertEqual(query["code_challenge_method"], "S256")
        self.assertNotIn("client_secret", query)
        with self.assertRaises(HTTPError) as rejected:
            self.callback(query, state="other")
        self.assertEqual(rejected.exception.code, 400)
        rejected.exception.close()
        self.post.assert_not_called()
        self.assertTrue(self.connection.status()["pending"])

        self.assertIn("connected", self.callback(query))
        endpoint, exchange = self.post.call_args.args
        self.assertEqual(endpoint, TOKEN)
        self.assertEqual(exchange["code"], "test-code")
        digest = hashlib.sha256(exchange["code_verifier"].encode()).digest()
        self.assertEqual(
            query["code_challenge"], base64.urlsafe_b64encode(digest).decode().rstrip("=")
        )
        self.assertNotIn("test-refresh-secret", str(self.connection.status()))
        self.assertNotIn(b"test-access-secret"[::-1], self.connection.path.read_bytes())

        restarted = GoogleConnection(self.directory)
        self.post.return_value = {"access_token": "renewed-access", "expires_in": 3600}
        restarted.agenda()
        self.post.assert_called_with(
            TOKEN,
            {
                **CLIENT,
                "refresh_token": "test-refresh-secret",
                "grant_type": "refresh_token",
            },
        )
        self.assertFalse(restarted.disconnect()["connected"])
        self.post.assert_called_with(REVOKE, {"token": "test-refresh-secret"})
        self.assertTrue(restarted.status()["configured"])

    def test_partial_permissions_do_not_complete_sign_in(self):
        query = self.start()
        self.post.return_value["scope"] = READ_SCOPES[0]
        self.assertIn("failed", self.callback(query))
        status = self.connection.status()
        self.assertFalse(status["connected"])
        self.assertFalse(status["pending"])
        self.assertIn("Allow read access", status["message"])

    def test_expired_grant_keeps_client_for_reconnection(self):
        self.callback(self.start())
        restarted = GoogleConnection(self.directory)
        self.post.side_effect = GoogleAgendaError(RECONNECT)
        with self.assertRaises(GoogleAgendaError):
            restarted.agenda()
        self.assertTrue(restarted.status()["configured"])
        self.assertFalse(restarted.status()["connected"])
