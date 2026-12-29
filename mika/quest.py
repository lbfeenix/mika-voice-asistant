"""Opt-in Quest companion. Only the local process can access Mika's full API."""

import argparse
import datetime as dt
import ipaddress
import json
import re
import secrets
import socket
import ssl
import subprocess
import tempfile
import textwrap
import threading
import time
from http.client import HTTPConnection, HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlencode

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID

from mika.animation_interactions import HEADSET_TARGETS
from mika.config_defaults import load_defaults, merge_defaults
from mika.http_requests import discard_small_request_body
from mika.recognition_reference import write_pcm

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
NETWORKS = [
    ipaddress.ip_network(block) for block in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")
]


class QuestError(Exception):
    pass


class Mika:
    def __init__(self, port):
        self.port = port
        self.token = ""
        self.deadline = 0
        self.default_chat_model = None
        self.recent = {}
        self.previous = None
        self.reaction = None
        self.emoji_mappings = []

    def request(self, path, body=None):
        headers = {"X-Local-Token": self.token}
        if isinstance(body, dict):
            body = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        elif body is not None:
            headers["Content-Type"] = "audio/wav"
        connection = HTTPConnection("127.0.0.1", self.port, timeout=180)
        try:
            connection.request("GET" if body is None else "POST", path, body, headers)
            response = connection.getresponse()
            data = response.read()
            if response.getheader("Content-Type", "").startswith("application/json"):
                data = json.loads(data)
            if response.status >= 400:
                raise QuestError(
                    data.get("error", "Mika request failed.")
                    if isinstance(data, dict)
                    else "Mika request failed."
                )
            return data
        finally:
            connection.close()

    def avatar(self):
        catalog = self.request("/api/avatars")
        for item in catalog["items"]:
            if item["id"] == catalog["selectedAvatar"]:
                path = item["url"]
                if path.startswith(("/assets/avatars/", "/api/avatars/model?")):
                    return self.request(path)
        raise QuestError("Select a VRM avatar in Mika.")

    def configure(self, *, audio_only=False):
        config = self.request("/api/settings")
        self.token = config["csrf"]
        values = merge_defaults(config["defaults"], config["values"])
        self.language = values["uiLanguage"]
        if not audio_only and not (
            values["recognitionEnabled"] and values["speechEnabled"] and values["llmEnabled"]
        ):
            raise QuestError(
                "Enable speech recognition, the language model and speech playback in Mika."
            )
        profile = values["languageProfiles"].get(values["communicationLanguage"], {})
        voice = profile.get("speechVoices", {}).get(
            profile.get("speechEngine"), values["speechVoice"]
        )
        if not voice and "speechVoice" not in config["values"]:
            voice = profile.get("speechVoice")
        if not voice and not audio_only:
            raise QuestError("Select a speech voice in Mika first.")
        self.voice = {"voice": voice, "speed": float(values["speechSpeed"])}
        if audio_only:
            return
        provider = values["llmProvider"]
        models = self.request("/api/chat/models?" + urlencode({"provider": provider}))["models"]
        if not models:
            raise QuestError("Load and select a conversation model in Mika first.")
        self.default_chat_model = models[0]["id"] if provider == "chatgpt" else ""
        selected = self.select_model(config, values)
        if not any(item["id"] == selected["model"] for item in models):
            self.default_chat_model = None
            raise QuestError("Load and select a conversation model in Mika first.")

    def select_model(self, config, values):
        provider = values["llmProvider"]
        key = "ollamaModel" if provider == "ollama" else "chatModel"
        model = values[key]
        if provider == "chatgpt" and not model and key not in config["values"]:
            if not self.default_chat_model:
                models = self.request("/api/chat/models")["models"]
                self.default_chat_model = models[0]["id"] if models else ""
            model = self.default_chat_model
        return {"provider": provider, "model": model}

    def wait(self, path, key, expected):
        deadline = time.monotonic() + 300
        while time.monotonic() < deadline:
            state = self.request(path)
            if state.get(key) != expected:
                raise QuestError("Another conversation or recording took over. Please try again.")
            if state["phase"] == "done":
                return state
            if state["phase"] in ("error", "cancelled", "idle"):
                raise QuestError(state["message"])
            time.sleep(0.25)
        raise QuestError("Mika timed out. Check the conversation on the PC.")

    def route(self, text, started):
        config = self.request("/api/settings")
        values = merge_defaults(config["defaults"], config["values"])
        language = values["communicationLanguage"]
        profile = values["languageProfiles"].get(language, {})
        address = profile.get("assistantAddress", values["assistantAddress"])
        timeout = float(values["listenTimeout"])
        self.emoji_mappings = values["emojiMappings"]
        definitions = config["eventDefinitions"]
        payload = {
            "text": text,
            "language": language,
            "address": address,
            "timeoutMs": timeout * 1000,
            "active": started < self.deadline,
            "definitions": definitions,
            "previous": self.previous,
            "model": self.select_model(config, values) if values["llmEnabled"] else None,
            "webSearch": values["webSearch"],
            "staticLocation": values["staticLocation"],
        }
        # Share the desktop routing code. Keep transcripts out of process arguments.
        output = subprocess.run(
            ["node", "web/quest-routing.mjs"],
            cwd=ROOT,
            input=json.dumps(payload).encode(),
            stdout=subprocess.PIPE,
            check=True,
            timeout=10,
        )
        route = json.loads(output.stdout)
        self.timeout = (timeout or float("inf")) if route["active"] else 0
        if route["kind"] == "ignore":
            raise QuestError("Start with the configured address.")
        if route["kind"] == "question" and not route.get("id"):
            return route["request"]
        definition = next((item for item in definitions if item["id"] == route.get("id")), None)
        self.reaction = {"motions": [], "timing": "together"}
        if definition:
            self.previous = definition["id"]
            self.reaction = self.prepare_reaction(definition, language, values)
        return None

    def activity_packet(self, event):
        packet = {
            key: event[key]
            for key in ("id", "kind", "emotion", "gesture", "volume")
            if key in event
        }
        if "definition" in event:
            config = self.request("/api/settings")
            values = merge_defaults(config["defaults"], config["values"])
            language = values["communicationLanguage"]
            definition = next(
                (
                    item
                    for item in config["eventDefinitions"]
                    if item["id"] == event["definition"] and item["enabled"]
                ),
                None,
            )
            if not definition:
                return packet
            if "lines" in event:
                definition["text"][language] = event["lines"]
            response = self.prepare_reaction(definition, language, values)
            line = response.pop("text")
            if event.get("event") == "reminder-fired" and not line:
                line = next((text for text in event.get("lines", []) if text.strip()), "")
            event["text"] = "" if event.get("silent") else line
            packet["reaction"] = response
        packet["speech"] = bool(event.get("text"))
        return packet

    def animation_settings(self):
        config = self.request("/api/settings")
        values = merge_defaults(config["defaults"], config["values"])
        events = {
            item["event"]: {key: item[key] for key in ("id", "animations", "selection", "cooldown")}
            for item in config["eventDefinitions"]
            if item["enabled"]
            and item["event"]
            in (
                "idle",
                "thinking",
                "speaking",
                "question-input-completed",
                "music-dance",
                "person-present",
                "person-absent",
                "reminder-fired",
                "reminder-created",
                "reminder-cancelled",
                "error",
                "rejection",
            )
        }
        ids = {identifier for event in events.values() for identifier in event["animations"]}
        ids.update(
            rule["animation"]
            for rule in values["emojiMappings"]
            if rule["enabled"] and rule.get("animation")
        )
        states = values["companionStates"]
        ids.update(
            state[key]
            for state in states
            for key in ("entryAnimation", "animation", "exitAnimation")
            if state.get(key)
        )
        return {
            "states": states,
            "dance": {
                "intensity": float(values["musicDanceIntensity"]),
                "rhythm": values["musicDanceRhythm"],
                "randomTurning": values["musicDanceRandomTurning"],
                "tolerance": values["musicBpmTolerance"],
                "timing": {
                    "hold": values["musicTempoHold"],
                    "fade": values["musicTempoFade"],
                    "attack": values["musicDanceAttack"],
                    "release": values["musicDanceRelease"],
                },
            },
            "idle": values["avatarIdle"],
            "lookAt": values["avatarLookAt"],
            "emotions": values["avatarEmotions"],
            "enabled": values["avatarRandomIdle"],
            "min": values["avatarIdleMin"],
            "max": values["avatarIdleMax"],
            "events": events,
            "motions": self.motions(sorted(ids), values, assigned_only=True),
        }

    def prepare_reaction(self, definition, language, values):
        def choose(items, last):
            return secrets.choice([item for item in items if item != last] or items)

        key = definition["id"]
        last, last_text, last_motion = self.recent.get(key, (-float("inf"), None, None))
        lines = [text for text in definition["text"][language] if text.strip()]
        now = time.monotonic()
        text = ""
        if lines and now - last >= definition["cooldown"]:
            text = choose(lines, last_text)
            last, last_text = now, text
        ids = definition["animations"]
        if ids and definition["selection"] == "random":
            ids = [choose(ids, last_motion)]
        motions = self.motions(ids, values)
        self.recent[key] = (last, last_text, ids[-1] if ids else None)
        return {"id": key, "motions": motions, "timing": definition["timing"], "text": text}

    def motions(self, ids, values, *, assigned_only=False):
        motions = []
        imported = {}
        if any(not identifier.startswith("system-") for identifier in ids):
            imported = {
                item["id"]: item["rules"] for item in self.request("/api/animations")["items"]
            }
        for identifier in ids:
            if identifier.startswith("system-"):
                rules = values["systemAnimationRules"].get(identifier[7:], {})
            else:
                if assigned_only and identifier not in imported:
                    continue
                rules = imported.get(identifier, {})
            motions.append(
                {
                    "id": identifier,
                    "rules": {
                        name: rules[name]
                        for name in ("repeatCount", "heightOffsetCm", "intensity", "danceBpm")
                        if name in rules
                    },
                }
            )
        return motions

    def answer(self, pcm):
        if self.default_chat_model is None:
            self.configure()
        self.reaction = None
        started = time.monotonic() - len(pcm) / 32000
        job = self.request("/api/transcribe", write_pcm(pcm))
        result = self.wait("/api/status", "job_id", job["job_id"])
        question = result["result"]["text"].strip()
        if not question:
            raise QuestError("No speech detected. Please try again.")
        request = self.route(question, started)
        try:
            if self.reaction is not None:
                text = self.reaction.pop("text", "")
                return [text] if text else []
            return self.chat(request)
        finally:
            self.deadline = time.monotonic() + self.timeout if self.timeout else 0

    def chat(self, request):
        current = self.request("/api/chat/status")
        if current["phase"] in ("answering", "cancelling"):
            raise QuestError("Mika is still answering.")
        conversation = current["conversation_id"]
        turn = self.request("/api/chat/send", {**request, "conversation_id": conversation})
        chat = self.wait("/api/chat/status", "turn", turn["turn"])
        history = chat["history"]
        if (
            (
                chat["conversation_id"] != conversation
                and chat.get("automatic_conversation_from") != conversation
            )
            or not history
            or history[-1]["role"] != "assistant"
        ):
            raise QuestError("No spoken answer available. Check Mika on the PC.")
        return textwrap.wrap(history[-1]["content"], width=420, replace_whitespace=False)


class Session:
    """Retain one turn so retrying the same upload never submits another question."""

    def __init__(self, mika):
        self.mika = mika
        self.lock = threading.Lock()
        self.code = f"{secrets.randbelow(10**8):08d}"
        self.attempts = 5
        self.persist = None
        self.token = None
        self.number = 0
        self.busy = False
        self.parts = []
        self.cues = []
        self.animation_ids = set()
        self.room_id = secrets.token_hex(16)
        self.activity = None
        self.activity_packet = None
        self.activity_audio = None
        self.activity_lock = threading.Lock()
        self.error = ""
        self.audio = None

    def pair(self, code):
        with self.lock:
            if not self.attempts or self.token:
                raise QuestError("Pairing locked. Disable the connection and enable pairing again.")
            self.attempts -= 1
            if not secrets.compare_digest(self.code.encode(), code):
                raise QuestError("Incorrect pairing code.")
            token = secrets.token_urlsafe(32)
            if self.persist:
                self.persist(token)
            self.token = token
            return token

    def submit(self, number, pcm):
        if not 9600 <= len(pcm) <= 60 * 32000 or len(pcm) % 2:
            raise QuestError("Record between 0.3 and 60 seconds.")
        with self.lock:
            if number == self.number:
                return
            if self.busy or number != self.number + 1:
                raise QuestError("Unexpected recording. Check the current conversation.")
            self.number = number
            self.busy = True
            self.parts = []
            self.cues = []
            self.error = ""
            self.audio = None
            threading.Thread(target=self.process, args=(pcm,), daemon=True).start()

    def process(self, pcm):
        try:
            self.parts = self.mika.answer(pcm)
            if self.parts:
                payload = {"parts": self.parts, "mappings": self.mika.emoji_mappings}
                parsed = subprocess.run(
                    ["node", "web/quest-expressions.mjs"],
                    cwd=ROOT,
                    input=json.dumps(payload).encode(),
                    stdout=subprocess.PIPE,
                    check=True,
                    timeout=10,
                )
                segments = json.loads(parsed.stdout)
                self.parts = [segment["text"] for segment in segments]
                self.cues = [segment["cues"] for segment in segments]
            if not self.parts and self.mika.reaction is None:
                raise QuestError("The response was empty.")
        except QuestError as exc:
            self.error = str(exc)
        except Exception as exc:
            print("Quest conversation failed:", type(exc).__name__)
            self.error = "Check that Mika is running on the PC."
        finally:
            with self.lock:
                self.busy = False

    def status(self):
        with self.lock:
            return {
                "turn": self.number,
                "busy": self.busy,
                "error": self.error,
                "count": len(self.parts),
                "cues": self.cues if not self.busy else [],
                "reaction": None if self.busy else self.mika.reaction,
            }

    def animation_settings(self):
        settings = self.mika.animation_settings()
        with self.lock:
            self.animation_ids = {
                item["id"] for item in settings["motions"] if not item["id"].startswith("system-")
            }
        return settings

    def room(self, data):
        if not isinstance(data, dict) or data.get("source", "off") not in ("off", "pc"):
            raise QuestError("Invalid room update.")
        result = data.get("result")
        if result is not None and (
            not isinstance(result, dict) or not isinstance(result.get("id"), str)
        ):
            raise QuestError("Invalid event receipt.")
        interaction = data.get("interaction")
        if interaction is not None and (
            not isinstance(interaction, str) or interaction not in HEADSET_TARGETS
        ):
            raise QuestError("Invalid headset interaction.")
        # Pass only headset state. Event content always originates on the authenticated PC.
        status = {
            key: data.get(key) is True for key in ("ready", "busy", "music", "quiet", "leave")
        }
        status.update(
            role="headset",
            interaction=interaction,
            key=self.room_id,
            source=data.get("source", "off"),
            result=result,
        )
        update = self.mika.request("/api/quest/link", status)
        event = update.get("event")
        with self.activity_lock:
            if not event or not self.activity or self.activity["id"] != event["id"]:
                self.activity_packet = self.mika.activity_packet(event) if event else None
                self.activity = event
                self.activity_audio = None
            if event:
                update["event"] = self.activity_packet
        return update

    def activity_speech(self, identifier):
        with self.activity_lock:
            event = self.activity
            if not event or event["id"] != identifier or not event.get("text"):
                raise QuestError("This event is unavailable.")
            if self.activity_audio is not None:
                return self.activity_audio
        data = self.mika.request(
            "/api/speech/synthesize", {**self.mika.voice, "text": event["text"]}
        )
        with self.activity_lock:
            if self.activity is not event:
                raise QuestError("This event has expired.")
            self.activity_audio = data
            return data

    def animation(self, identifier):
        with self.lock:
            if identifier not in self.animation_ids:
                raise QuestError("This animation is unavailable.")
        return self.mika.request("/api/animations/file?" + urlencode({"id": identifier}))

    def motion(self, number, index):
        with self.lock:
            if self.busy or number != self.number or not self.mika.reaction:
                raise QuestError("This animation is unavailable.")
            motions = self.mika.reaction["motions"]
            if not 0 <= index < len(motions) or motions[index]["id"].startswith("system-"):
                raise QuestError("This animation is unavailable.")
            path = "/api/animations/file?" + urlencode({"id": motions[index]["id"]})
        return self.mika.request(path)

    def speech(self, number, index):
        with self.lock:
            if self.busy or number != self.number or not 0 <= index < len(self.parts):
                raise QuestError("This answer is unavailable.")
            if not self.parts[index]:
                # Match the desktop's 1.6-second silent expression at 16 kHz, mono PCM16.
                return write_pcm(bytes(16000 * 2 * 16 // 10))
            if not self.audio or self.audio[0] != index:
                data = self.mika.request(
                    "/api/speech/synthesize", {**self.mika.voice, "text": self.parts[index]}
                )
                self.audio = (index, data)
            return self.audio[1]


class QuestHandler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, body, mime="application/json", status=200):
        if isinstance(body, dict):
            body = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; connect-src 'self' blob:; img-src 'self' blob: data:; "
            "media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        )
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        try:
            self.dispatch()
        except QuestError as exc:
            self.reply({"error": str(exc)}, status=409)
        except (OSError, HTTPException):
            self.reply({"error": "Mika is unavailable. Check the PC."}, status=503)

    do_POST = do_GET

    def dispatch(self):
        if getattr(self.server, "revoked", False):
            discard_small_request_body(self)
            return self.reply({"error": "Pair the headset again."}, status=401)
        host = self.server.authority
        session = self.server.session
        if (
            self.headers.get("Host") != host
            or self.headers.get("Origin", self.server.origin) != self.server.origin
        ):
            discard_small_request_body(self)
            return self.reply({"error": "Invalid origin."}, status=403)
        if self.command == "GET" and self.path in self.server.assets:
            return self.reply(*self.server.assets[self.path])
        if self.command == "POST" and self.path == "/pair":
            return self.reply(
                {"token": session.pair(self.read_body(8)), "language": session.mika.language}
            )
        token = self.headers.get("Authorization", "").encode()
        paired = session.token
        if not paired or not secrets.compare_digest(token, b"Bearer " + paired.encode()):
            discard_small_request_body(self)
            return self.reply({"error": "Pair the headset again."}, status=401)
        if self.command == "POST" and self.path == "/connect":
            try:
                payload = json.loads(self.read_body(32000))
                if not isinstance(payload, dict):
                    raise QuestError("Invalid headset connection.")
                return self.reply(self.server.link(session, payload))
            except (ValueError, UnicodeError) as error:
                raise QuestError("Invalid headset connection.") from error
        if self.command == "GET":
            if self.path == "/speakers" and hasattr(self.server, "speakers"):
                return self.server.speakers(self, session)
            if self.path == "/avatar/selection":
                selection = session.mika.request("/api/avatars?selection=1")
                return self.reply({"id": selection["selectedAvatar"]})
            activity = re.fullmatch(r"/event-audio/([a-f0-9]{32})", self.path)
            if activity:
                return self.reply(session.activity_speech(activity[1]), "audio/wav")
            if self.path == "/animations":
                return self.reply(session.animation_settings())
            animation = re.fullmatch(r"/animation/([a-zA-Z0-9_-]{1,128})", self.path)
            if animation:
                return self.reply(session.animation(animation[1]), "model/gltf-binary")
            if self.path == "/avatar":
                return self.reply(session.mika.avatar(), "model/gltf-binary")
            if self.path == "/status":
                return self.reply(session.status())
            motion = re.fullmatch(r"/motion/(\d{1,9})/(\d{1,6})", self.path)
            if motion:
                return self.reply(session.motion(*map(int, motion.groups())), "model/gltf-binary")
            audio = re.fullmatch(r"/audio/(\d{1,9})/(\d{1,6})", self.path)
            if audio:
                return self.reply(session.speech(*map(int, audio.groups())), "audio/wav")
        else:
            if self.path == "/room":
                try:
                    return self.reply(session.room(json.loads(self.read_body(1024))))
                except (ValueError, UnicodeError) as error:
                    raise QuestError("Invalid room update.") from error
            turn = re.fullmatch(r"/turn/([1-9]\d{0,8})", self.path)
            if turn:
                session.submit(int(turn[1]), self.read_body(60 * 32000))
                return self.reply({"accepted": True})
        discard_small_request_body(self)
        self.reply({"error": "Not found."}, status=404)

    def read_body(self, maximum):
        size = self.headers.get("Content-Length", "")
        if not re.fullmatch(r"\d{1,8}", size) or not 0 < int(size) <= maximum:
            raise QuestError("Invalid request size.")
        data = self.rfile.read(int(size))
        if len(data) != int(size):
            raise QuestError("Incomplete upload.")
        return data


def tls_context(address, directory=None):
    if directory is None:
        with tempfile.TemporaryDirectory() as temporary:
            return tls_context(address, Path(temporary))
    pem = directory / f"{address}.pem"
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    now = dt.datetime.now(dt.UTC)
    if pem.exists():
        certificate = x509.load_pem_x509_certificate(pem.read_bytes())
        if certificate.not_valid_after_utc > now + dt.timedelta(days=7):
            context.load_cert_chain(pem)
            return context, certificate.fingerprint(hashes.SHA256()).hex(":")
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Mika Quest")])
    certificate = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - dt.timedelta(minutes=5))
        .not_valid_after(now + dt.timedelta(days=365))
        .add_extension(x509.SubjectAlternativeName([x509.IPAddress(address)]), critical=False)
        .sign(key, hashes.SHA256())
    )
    with tempfile.NamedTemporaryFile(dir=directory, delete=False) as output:
        output.write(certificate.public_bytes(serialization.Encoding.PEM))
        output.write(
            key.private_bytes(
                serialization.Encoding.PEM,
                serialization.PrivateFormat.PKCS8,
                serialization.NoEncryption(),
            )
        )
    Path(output.name).replace(pem)
    context.load_cert_chain(pem)
    return context, certificate.fingerprint(hashes.SHA256()).hex(":")


class QuestServer(ThreadingHTTPServer):
    allow_reuse_address = False

    def handle_error(self, request, client_address):
        import sys

        error = sys.exc_info()[1]
        if isinstance(error, ssl.SSLError) and error.reason == "SSLV3_ALERT_CERTIFICATE_UNKNOWN":
            print("Quest browser rejected the certificate. Verify its fingerprint on the PC.")
            return
        super().handle_error(request, client_address)

    def get_request(self):
        client, peer = super().get_request()
        client.settimeout(20)
        if self.context:
            client = self.context.wrap_socket(
                client, server_side=True, do_handshake_on_connect=False
            )
        return client, peer

    def verify_request(self, request, peer):
        address = ipaddress.ip_address(peer[0])
        return address.is_loopback or any(address in network for network in NETWORKS)


def load_assets():
    bundle = subprocess.check_output(
        [
            "node",
            "-e",
            "const {buildSync} = require('esbuild'); "
            "const result = buildSync({entryPoints:['web/quest.js'], bundle:true, format:'esm', "
            "minify:true, legalComments:'inline', write:false}); "
            "process.stdout.write(result.outputFiles[0].contents);",
        ],
        cwd=ROOT,
        timeout=30,
    )
    return {
        "/": ((WEB / "quest.html").read_bytes(), "text/html; charset=utf-8"),
        "/quest.js": (bundle, "text/javascript"),
        "/quest-mic.js": ((WEB / "quest-mic.js").read_bytes(), "text/javascript"),
        "/quest-output.js": ((WEB / "quest-output.js").read_bytes(), "text/javascript"),
        "/quest-stream.js": ((WEB / "quest-stream.js").read_bytes(), "text/javascript"),
        "/quest.css": ((WEB / "styles/quest.css").read_bytes(), "text/css"),
        "/styles/style.css": ((WEB / "styles/style.css").read_bytes(), "text/css"),
        "/styles/theme.css": ((WEB / "styles/theme.css").read_bytes(), "text/css"),
        "/i18n.js": ((WEB / "i18n.js").read_bytes(), "text/javascript"),
        "/locales/cs.json": ((WEB / "locales/cs.json").read_bytes(), "application/json"),
        "/locales/en.json": ((WEB / "locales/en.json").read_bytes(), "application/json"),
        "/favicon.ico": ((WEB / "assets/favicon/favicon-avatar.ico").read_bytes(), "image/x-icon"),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--address", type=ipaddress.IPv4Address)
    parser.add_argument("--port", type=int, default=8766)
    parser.add_argument("--mika-port", type=int, default=load_defaults()["server"]["port"])
    args = parser.parse_args()
    address = args.address
    if not address:
        addresses = sorted(
            {
                ipaddress.ip_address(ip)
                for ip in socket.gethostbyname_ex(socket.gethostname())[2]
                if any(ipaddress.ip_address(ip) in network for network in NETWORKS)
            }
        )
        if not addresses:
            raise QuestError("No private IPv4 address found. Check Wi-Fi or use --address.")
        for index, ip in enumerate(addresses, 1):
            print(f"{index}. {ip}")
        selection = 1 if len(addresses) == 1 else int(input("Select the LAN adapter number: "))
        if not 1 <= selection <= len(addresses):
            raise QuestError("Select one of the listed adapters.")
        address = addresses[selection - 1]
    mika = Mika(args.mika_port)
    mika.configure(audio_only=True)
    state = mika.request(
        "/api/quest/settings", {"action": "enable", "address": str(address), "port": args.port}
    )
    if not state.get("url"):
        raise QuestError(state.get("error") or "Enable local pairing in VR headset settings.")
    print("Certificate SHA-256:", state["fingerprint"])
    print("Quest Browser:", state["url"])
    if state["code"]:
        print("One-time pairing code:", state["code"])
    print("Manage the connection in Mika settings under VR headset.")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
    except (OSError, HTTPException, QuestError, ValueError, IndexError) as error:
        raise SystemExit(
            f"Quest: {error}. Check that Mika is running and npm ci has completed."
        ) from error
