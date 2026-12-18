"""Local Google desktop OAuth with PKCE and Windows-protected credentials."""

import base64
import hashlib
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import re
import secrets
import threading
import time
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import Request, urlopen

from mika.chatgpt import protect, write_atomic
from mika.google_agenda import GoogleAgenda, GoogleAgendaError, READ_SCOPES
from mika.online_policy import ONLINE_DISABLED


AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN = "https://oauth2.googleapis.com/token"
REVOKE = "https://oauth2.googleapis.com/revoke"
INVALID_CLIENT = "Choose a Google OAuth JSON file for a Desktop app."
SIGN_IN_FAILED = "Could not finish Google sign-in. Try again."
RECONNECT = "Google sign-in expired. Connect the account again."


def _post(url, values):
    request = Request(
        url,
        data=urlencode(values).encode(),
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    try:
        with urlopen(request, timeout=15) as response:
            return json.load(response) if url == TOKEN else None
    except HTTPError as error:
        with error:
            if url == TOKEN and error.code == 400:
                # The response may contain credentials. Only inspect the known error code.
                try:
                    failure = json.loads(error.read(4096))
                except (OSError, ValueError):
                    failure = None
                if isinstance(failure, dict) and failure.get("error") == "invalid_grant":
                    raise GoogleAgendaError(RECONNECT) from None
        raise GoogleAgendaError("Google rejected the sign-in request.", status=error.code) from None
    except (OSError, ValueError):
        raise GoogleAgendaError("Could not reach Google sign-in services.") from None


def _client(document):
    value = document.get("installed") if isinstance(document, dict) else None
    if not isinstance(value, dict):
        raise ValueError(INVALID_CLIENT)
    client_id, secret = value.get("client_id"), value.get("client_secret")
    if not (
        isinstance(client_id, str)
        and re.fullmatch(r"[A-Za-z0-9_-]{1,200}\.apps\.googleusercontent\.com", client_id)
        and isinstance(secret, str)
        and re.fullmatch(r"[A-Za-z0-9_-]{1,200}", secret)
    ):
        raise ValueError(INVALID_CLIENT)
    return {"client_id": client_id, "client_secret": secret}


class OAuthCallback(BaseHTTPRequestHandler):
    def setup(self):
        self.request.settimeout(2)
        super().setup()

    def log_message(self, fmt, *args):
        pass

    def do_GET(self):
        path = urlsplit(self.path)
        parameters = parse_qs(path.query)
        state = parameters.get("state", [])
        if (
            self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}"
            or path.path != "/oauth2/callback"
            or len(state) != 1
            or not secrets.compare_digest(state[0].encode(), self.server.state.encode())
        ):
            self._reply(400, "Invalid sign-in callback.")
            return
        code = parameters.get("code", [])
        self.server.completed = True
        success = self.server.complete(
            code[0] if len(code) == 1 and "error" not in parameters else ""
        )
        message = (
            "Google account connected. Return to Mika."
            if success
            else "Sign-in cancelled or failed. Return to Mika."
        )
        self._reply(200, message)

    def _reply(self, status, message):
        body = message.encode()
        self.send_response(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        self.wfile.write(body)


class GoogleConnection:
    def __init__(self, directory, *, online_allowed=lambda: True):
        self.online_allowed = online_allowed
        self.path = directory / "google-oauth.dpapi"
        self.lock = threading.RLock()
        self.pending = None
        self.access = None
        self.message = ""

    def _read(self):
        try:
            encrypted = self.path.read_bytes()
        except FileNotFoundError:
            return {}
        return json.loads(protect(encrypted, decrypt=True))

    def _save(self, value):
        write_atomic(self.path, protect(json.dumps(value).encode()))

    def status(self):
        with self.lock:
            value = self._read()
            return {
                "configured": bool(value.get("client")),
                "connected": bool(value.get("refresh")),
                "pending": self.pending is not None,
                "message": self.message,
            }

    def import_client(self, document):
        client = _client(document)
        with self.lock:
            value = self._read()
            if value.get("refresh") and value.get("client") != client:
                raise ValueError("Disconnect the Google account before changing its OAuth client.")
            if value.get("client") != client:
                self._save({"client": client})
                self.pending = None
                self.access = None
            self.message = ""
            return self.status()

    def start(self):
        if not self.online_allowed():
            raise GoogleAgendaError(ONLINE_DISABLED)
        with self.lock:
            value = self._read()
            client = value.get("client")
            if not client:
                raise ValueError(INVALID_CLIENT)
            if value.get("refresh"):
                raise ValueError("Disconnect the Google account before signing in again.")
            if self.pending is not None:
                return self.pending.authorization_url
            verifier = secrets.token_urlsafe(48)
            challenge = (
                base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
                .decode()
                .rstrip("=")
            )
            server = HTTPServer(("127.0.0.1", 0), OAuthCallback)
            server.timeout = 0.5
            server.state = secrets.token_urlsafe(32)
            server.completed = False
            redirect = f"http://127.0.0.1:{server.server_port}/oauth2/callback"
            query = urlencode(
                {
                    "client_id": client["client_id"],
                    "redirect_uri": redirect,
                    "response_type": "code",
                    "access_type": "offline",
                    "prompt": "consent select_account",
                    "scope": " ".join(READ_SCOPES),
                    "state": server.state,
                    "code_challenge": challenge,
                    "code_challenge_method": "S256",
                }
            )
            server.authorization_url = f"{AUTHORIZE}?{query}"
            server.complete = lambda code: self._complete(server, client, redirect, verifier, code)
            self.pending = server
            self.message = ""
            threading.Thread(target=self._listen, args=(server,), daemon=True).start()
            return server.authorization_url

    def _listen(self, server):
        deadline = time.monotonic() + 300
        with server:
            while self.pending is server and not server.completed and time.monotonic() < deadline:
                server.handle_request()
        with self.lock:
            if self.pending is server:
                self.pending = None
                self.message = "Google sign-in timed out. Try again."

    def _complete(self, server, client, redirect, verifier, code):
        with self.lock:
            if self.pending is not server:
                return False
            try:
                if not self.online_allowed():
                    raise GoogleAgendaError(ONLINE_DISABLED)
                if not code:
                    raise GoogleAgendaError("Google sign-in was cancelled.")
                value = _post(
                    TOKEN,
                    {
                        **client,
                        "code": code,
                        "redirect_uri": redirect,
                        "code_verifier": verifier,
                        "grant_type": "authorization_code",
                    },
                )
                access = self._token(value)
                refresh = value.get("refresh_token")
                if not isinstance(refresh, str) or not refresh:
                    raise GoogleAgendaError(SIGN_IN_FAILED)
                self._save(
                    {"client": client, "refresh": refresh, "connectionId": secrets.token_hex(16)}
                )
                self.access = access
                return True
            except (OSError, RuntimeError, ValueError) as error:
                self.message = (
                    str(error) if isinstance(error, GoogleAgendaError) else SIGN_IN_FAILED
                )
                return False
            finally:
                self.pending = None

    @staticmethod
    def _token(value):
        if not isinstance(value, dict):
            raise GoogleAgendaError(SIGN_IN_FAILED)
        token, expires = value.get("access_token"), value.get("expires_in")
        if not isinstance(token, str) or not token or type(expires) is not int or expires <= 0:
            raise GoogleAgendaError(SIGN_IN_FAILED)
        scope = value.get("scope")
        if scope is not None and (
            not isinstance(scope, str) or not set(READ_SCOPES) <= set(scope.split())
        ):
            raise GoogleAgendaError("Allow read access to both Google Calendar and Google Tasks.")
        return token, time.monotonic() + max(0, expires - 60)

    def connection_id(self):
        """Bind local preferences to one grant, including grants created before this field."""
        with self.lock:
            value = self._read()
            if not value.get("refresh"):
                raise GoogleAgendaError("Connect your Google account first.")
            identifier = value.get("connectionId")
            if not identifier:
                identifier = secrets.token_hex(16)
                self._save({**value, "connectionId": identifier})
            return identifier

    def agenda(self):
        if not self.online_allowed():
            raise GoogleAgendaError(ONLINE_DISABLED)
        with self.lock:
            value = self._read()
            if not value.get("refresh"):
                raise GoogleAgendaError("Connect your Google account first.")
            if self.access is None or self.access[1] <= time.monotonic():
                try:
                    result = _post(
                        TOKEN,
                        {
                            **value["client"],
                            "refresh_token": value["refresh"],
                            "grant_type": "refresh_token",
                        },
                    )
                except GoogleAgendaError as error:
                    if str(error) == RECONNECT:
                        self._save({"client": value["client"]})
                        self.access = None
                        self.message = RECONNECT
                    raise
                access = self._token(result)
                if isinstance(result.get("refresh_token"), str) and result["refresh_token"]:
                    self._save({**value, "refresh": result["refresh_token"]})
                self.access = access
            return GoogleAgenda(self.access[0])

    def cancel(self):
        with self.lock:
            self.pending = None
            self.message = ""
            return self.status()

    def disconnect(self):
        with self.lock:
            value = self._read()
            refresh = value.get("refresh")
            self.message = ""
            if refresh:
                self._save({"client": value["client"]})
                self.access = None
                try:
                    _post(REVOKE, {"token": refresh})
                except GoogleAgendaError as error:
                    if error.status != 400:
                        self.message = "Disconnected locally. Remove Mika's access in your Google Account if needed."
            return self.status()
