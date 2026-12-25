"""Validation and HTTP boundary checks; no microphone or model download."""

import io
import base64
from contextlib import contextmanager
from datetime import timedelta
import json
import re
import threading
import time
import unittest
import tempfile
from unittest.mock import Mock, patch
from urllib.error import HTTPError
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen
import wave

from mika import server
from tests.test_home_assistant import McpFixture


def silence(seconds=1):
    output = io.BytesIO()
    with wave.open(output, "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(16000)
        audio.writeframes(b"\0\0" * int(seconds * 16000))
    return output.getvalue()


class AudioValidation(unittest.TestCase):
    def test_production_listener_prevents_a_second_server_on_the_same_port(self):
        first = server.LocalHTTPServer(("127.0.0.1", 0), server.Handler)
        self.addCleanup(first.server_close)
        with self.assertRaises(OSError):
            server.LocalHTTPServer(("127.0.0.1", first.server_port), server.Handler)

    def test_valid_pcm_and_duration(self):
        self.assertEqual(server.validate_wav(silence(2)), 2)

    def test_invalid_and_truncated_audio(self):
        for data in (b"not audio", silence()[:-200], silence(0.1), silence(66)):
            with self.subTest(size=len(data)), self.assertRaises(ValueError):
                server.validate_wav(data)


class HttpBoundary(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.directory = tempfile.TemporaryDirectory()
        cls.storage_patch = patch.object(server, "DATA", server.Store(cls.directory.name))
        cls.storage_patch.start()
        cls.original_chat = dict(server.CHAT)
        server.CHAT.pop("conversation_id", None)
        cls.http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=cls.http.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.http.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.http.server_close()
        cls.storage_patch.stop()
        server.CHAT.clear()
        server.CHAT.update(cls.original_chat)
        cls.directory.cleanup()

    def test_page_and_status(self):
        with urlopen(self.url + "/") as response:
            self.assertEqual(response.status, 200)
            self.assertEqual(response.geturl(), self.url + "/")
            self.assertIn(b'id="openSettings"', response.read())
        with urlopen(self.url + "/?auth=returned") as response:
            self.assertEqual(response.geturl(), self.url + "/?auth=returned")
        with urlopen(self.url + "/conversation?auth=returned") as response:
            self.assertEqual(response.geturl(), self.url + "/?auth=returned")
        with urlopen(self.url + "/api/status") as response:
            self.assertEqual(json.load(response)["phase"], "idle")

    def test_help_serves_documentation_markdown(self):
        for path in (
            "/README.cs.md",
            "/FUTURE_WORK.cs.md",
            "/FUTURE_WORK.md",
            "/docs/getting-started.cs.md",
        ):
            with self.subTest(path=path), urlopen(self.url + path) as response:
                self.assertEqual(response.headers.get_content_type(), "text/markdown")
                self.assertEqual(response.read(), (server.ROOT / path[1:]).read_bytes())
        for path in ("/docs/base-install-measurement.json", "/docs/missing.cs.md"):
            with self.subTest(path=path), self.assertRaises(HTTPError) as error:
                urlopen(self.url + path)
            self.assertEqual(error.exception.code, 404)
            error.exception.close()

    def test_jarvis_satellite_catalog_requires_local_token(self):
        url = self.url + "/api/jarvis/satellites"
        with patch.object(server.SATELLITE_CATALOG, "read", return_value=b"catalog") as read:
            with self.assertRaises(HTTPError) as error:
                urlopen(url)
            self.assertEqual(error.exception.code, 403)
            error.exception.close()
            read.assert_not_called()
            request = Request(url, headers={"X-Local-Token": server.APP_TOKEN})
            with urlopen(request) as response:
                self.assertEqual(response.headers["Content-Encoding"], "gzip")
                self.assertEqual(response.read(), b"catalog")
            read.assert_called_once()

    def test_mcp_discovery_requires_local_authorization(self):
        path = self.url + "/mcp"
        request = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}
        credentials = {
            "Authorization": f"Bearer {server.APP_TOKEN}",
            "Content-Type": "application/json",
        }
        for headers, status in (({}, 401), ({**credentials, "Origin": "https://example.com"}, 403)):
            with self.subTest(status=status), self.assertRaises(HTTPError) as error:
                urlopen(Request(path, data=json.dumps(request).encode(), headers=headers))
            self.assertEqual(error.exception.code, status)
            error.exception.close()
        with urlopen(
            Request(path, data=json.dumps(request).encode(), headers=credentials)
        ) as response:
            result = json.load(response)
        self.assertEqual(result["id"], 1)
        tools = result["result"]["tools"]
        self.assertEqual(
            sorted(tool["name"] for tool in tools),
            [
                "list_calendar_events",
                "list_calendar_events_in_range",
                "list_relative_calendar_events",
            ],
        )
        self.assertTrue(all(tool["annotations"]["readOnlyHint"] for tool in tools))

    def test_recognition_readiness_reports_actual_model_completion(self):
        route = self.url + "/api/recognition/status?model=turbo&device=cpu"
        with (
            patch.object(server, "MODEL", None),
            patch.object(server, "MODEL_KEY", None),
            patch.object(server, "MODEL_LOCK", threading.Lock()),
            patch.object(server, "RECOGNITION_PREPARATION", {}),
            patch.object(server.RECOGNITION, "suspended", False),
        ):

            def phase():
                with urlopen(route) as response:
                    return json.load(response)["phase"]

            self.assertEqual(phase(), "unavailable")
            with server.MODEL_LOCK:
                self.assertEqual(phase(), "loading")
            server.MODEL = object()
            server.MODEL_KEY = ("turbo", "cpu")
            self.assertEqual(phase(), "ready")
            server.MODEL_KEY = ("large-v3", "cpu")
            self.assertEqual(phase(), "unavailable")
            server.RECOGNITION_PREPARATION[("turbo", "cpu")] = "error"
            self.assertEqual(phase(), "error")
            server.RECOGNITION.suspended = True
            self.assertEqual(phase(), "paused")
        with self.assertRaises(HTTPError) as error:
            urlopen(self.url + "/api/recognition/status?model=unknown&device=cpu")
        self.assertEqual(error.exception.code, 400)

    def test_recognition_preparation_failure_is_visible_and_releases_lock(self):
        with (
            patch.object(server, "RECOGNITION_PREPARATION", {}),
            patch.object(server, "MODEL_LOCK", threading.Lock()),
            patch.object(server, "load_recognition_model", side_effect=RuntimeError("failure")),
        ):
            server.MODEL_LOCK.acquire()
            server.prepare_recognition("turbo", "cpu")
            self.assertFalse(server.MODEL_LOCK.locked())
            self.assertEqual(server.RECOGNITION_PREPARATION[("turbo", "cpu")], "error")

    def test_reject_foreign_origin_and_invalid_audio(self):
        cases = [({"Origin": "https://example.com"}, 403), ({}, 400)]
        for headers, code in cases:
            req = Request(self.url + "/api/transcribe", data=b"not audio", headers=headers)
            with self.assertRaises(HTTPError) as error:
                urlopen(req)
            self.assertEqual(error.exception.code, code)

    def test_conversation_and_shared_assets(self):
        with urlopen(self.url + "/conversation") as response:
            self.assertEqual(response.status, 200)
            page = response.read()
            self.assertIn(b'<body class="conversation-page">', page)
            self.assertIn(b'id="chatMessages"', page)
            self.assertIn(b'id="sharedSettings"></div>', page)
            self.assertNotIn(b'id="speechEnabled"', page)
        with urlopen(self.url + "/settings.html") as response:
            self.assertEqual(response.headers.get_content_type(), "text/html")
            fragment = response.read()
            self.assertIn(b"Continue with ChatGPT", fragment)
            self.assertIn(b'id="speechEnabled"', fragment)
            self.assertNotIn(b'id="chatMessages"', fragment)
        for route, kind in [
            ("/assets/favicon/favicon-avatar.ico", "image/vnd.microsoft.icon"),
            ("/assets/favicon/favicon-avatar.png", "image/png"),
            ("/assets/favicon/favicon-jarvis.ico", "image/vnd.microsoft.icon"),
            ("/assets/favicon/favicon-jarvis.png", "image/png"),
            ("/assets/jarvis/earth-countries.json", "application/json"),
            ("/music-timing.mjs", "text/javascript"),
            ("/music-periodicity.mjs", "text/javascript"),
            ("/music-continuous-tempo.mjs", "text/javascript"),
            ("/music-tempo.mjs", "text/javascript"),
            ("/music-ui.mjs", "text/javascript"),
            ("/music-input.mjs", "text/javascript"),
            ("/music-analysis.mjs", "text/javascript"),
            ("/i18n.js", "text/javascript"),
            ("/locales/en.json", "application/json"),
            ("/locales/cs.json", "application/json"),
            ("/settings.js", "text/javascript"),
            ("/time.js", "text/javascript"),
            ("/attachments.js", "text/javascript"),
            ("/boot.js", "text/javascript"),
            ("/library.js", "text/javascript"),
            ("/conversation.js", "text/javascript"),
            ("/dialogs.js", "text/javascript"),
            ("/conversation-vocals.js", "text/javascript"),
            ("/remarks.js", "text/javascript"),
            ("/microphone-indicator.js", "text/javascript"),
            ("/speech-detector.js", "text/javascript"),
            ("/theme.js", "text/javascript"),
            ("/styles/style.css", "text/css"),
            ("/styles/theme.css", "text/css"),
            ("/styles/components.css", "text/css"),
            ("/styles/desktop.css", "text/css"),
            ("/vendor/avatar.bundle.js", "text/javascript"),
            ("/vendor/markdown.bundle.js", "text/javascript"),
            ("/vendor/phosphor/light/Phosphor-Light.woff2", "font/woff2"),
            ("/vendor/phosphor/light/style.css", "text/css"),
            ("/assets/avatars/avatar.vrm", "model/gltf-binary"),
            ("/assets/avatars/catalog.json", "application/json"),
        ]:
            with self.subTest(route=route), urlopen(self.url + route) as response:
                self.assertEqual(response.headers.get_content_type(), kind)
                self.assertGreater(len(response.read()), 100)
        for route in (
            "/.local/connections.dpapi",
            "/web/avatar.js",
            "/assets/../server.py",
            "/assets/avatars/missing.vrm",
            "/assets/avatars/../avatar.vrm",
        ):
            with self.subTest(route=route), self.assertRaises(HTTPError) as error:
                urlopen(self.url + route)
            self.assertEqual(error.exception.code, 404)

    def test_viewport_breakpoints_are_shared_by_styles_and_javascript(self):
        with urlopen(self.url + "/breakpoints.mjs") as response:
            self.assertEqual(response.headers.get_content_type(), "text/javascript")
            source = response.read().decode()
        module = re.fullmatch(r"export const BREAKPOINTS = Object\.freeze\((.*)\);\n", source)
        self.assertIsNotNone(module)
        self.assertEqual(
            json.loads(module[1]),
            {"big": 2800, "medium": 1900, "mobile": 600, "small": 1600, "tablet": 900},
        )

        styles = {
            "style": {
                "(width <= 600px)",
                "(width <= 900px)",
                "(width > 900px)",
                "(width >= 1600px)",
                "(900px < width)",
                "(width >= 2800px)",
            },
            "theme": {"(width <= 600px)"},
        }
        for name, queries in styles.items():
            with self.subTest(name=name), urlopen(self.url + f"/styles/{name}.css") as response:
                self.assertEqual(response.headers.get_content_type(), "text/css")
                css = response.read().decode()
                self.assertNotIn("--breakpoint-", css)
                self.assertEqual(
                    set(re.findall(r"^@media (\([^\n]*width[^\n]*\))", css, re.M)), queries
                )
                if name == "style":
                    self.assertIn("@container (min-width: 90px)", css)

    def test_boot_module_dependencies_are_served(self):
        with urlopen(self.url + "/boot.js") as response:
            boot = response.read().decode("utf-8")
        pending = re.findall(r"script\('([^']+)'\s*[,)]", boot)
        controllers = re.search(r"for\s*\(const name of \[([^\]]+)\]\s*\)", boot)
        self.assertIsNotNone(controllers, "Check every controller loaded by boot.js")
        pending.extend("/" + name + ".js" for name in re.findall(r"'([^']+)'", controllers[1]))
        visited = set()
        while pending:
            route = pending.pop()
            if route in visited:
                continue
            visited.add(route)
            with self.subTest(route=route), urlopen(self.url + route) as response:
                self.assertEqual(response.headers.get_content_type(), "text/javascript")
                source = response.read().decode("utf-8")
            for dependency in re.findall(
                r"^import\s+[^;]*?\bfrom\s+[\'\"]([^\'\"]+)[\'\"]", source, re.MULTILINE
            ):
                self.assertTrue(
                    dependency.startswith("."), "Browser modules must use local dependencies"
                )
                pending.append(urlparse(urljoin(self.url + route, dependency)).path)

    def test_profile_geocoding_reuses_the_locality_lookup(self):
        def geocode(body, token=""):
            return urlopen(
                Request(
                    self.url + "/api/location/geocode",
                    data=json.dumps(body).encode(),
                    headers={"Content-Type": "application/json", "X-Local-Token": token},
                )
            )

        body = {"location": {"mode": "static", "text": "Street 8, Praha, CZ"}, "language": "en"}
        with self.assertRaises(HTTPError) as error:
            geocode(body)
        self.assertEqual(error.exception.code, 403)
        with patch("mika.weather._find_place", return_value=(50.08, 14.42, "Prague")) as lookup:
            with patch.object(server, "online_access_allowed", return_value=False):
                with self.assertRaises(HTTPError) as error:
                    geocode(body, server.APP_TOKEN)
                self.assertEqual(error.exception.code, 400)
                error.exception.close()
                lookup.assert_not_called()
            with patch.object(server, "online_access_allowed", return_value=True):
                with geocode(body, server.APP_TOKEN) as response:
                    self.assertEqual(
                        json.load(response), {"location": {"latitude": 50.08, "longitude": 14.42}}
                    )
        self.assertEqual(lookup.call_args.args[:2], ("Praha, CZ", "en"))
        with self.assertRaises(HTTPError) as error:
            geocode(
                {"location": {"mode": "browser", "latitude": 0, "longitude": 0}}, server.APP_TOKEN
            )
        self.assertEqual(error.exception.code, 400)

    def test_reject_concurrent_job_without_loading_model(self):
        server.JOB_LOCK.acquire()
        try:
            with self.assertRaises(HTTPError) as error:
                urlopen(Request(self.url + "/api/transcribe", data=silence()))
            self.assertEqual(error.exception.code, 409)
        finally:
            server.JOB_LOCK.release()

    def test_reject_invalid_voice_vocabulary(self):
        with self.assertRaises(HTTPError) as error:
            urlopen(
                Request(
                    self.url + "/api/transcribe?automatic=true",
                    data=silence(),
                    headers={"X-STT-Hints": "%7B%7D"},
                )
            )
        self.assertEqual(error.exception.code, 400)

    def test_reject_unknown_recognition_language(self):
        with self.assertRaises(HTTPError) as error:
            urlopen(Request(self.url + "/api/transcribe?language=invalid", data=silence()))
        self.assertEqual(error.exception.code, 400)

    def test_reject_unknown_recognition_strictness(self):
        with self.assertRaises(HTTPError) as error:
            urlopen(
                Request(self.url + "/api/transcribe?automatic=true&quality=invalid", data=silence())
            )
        self.assertEqual(error.exception.code, 400)


class ChatHttpFlow(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        storage_patch = patch.object(server, "DATA", server.Store(directory.name))
        storage_patch.start()
        self.addCleanup(storage_patch.stop)
        home_patch = patch.object(
            server, "HOME_SETTINGS", server.ConnectionSettings(directory.name)
        )
        home_patch.start()
        self.addCleanup(home_patch.stop)
        self.enterContext(
            patch.object(server, "WEB_SEARCH_SETTINGS", server.SearchSettings(directory.name))
        )
        self.fake = Mock()
        self.fake.catalog = [{"id": "test-model", "name": "Test"}]
        self.fake.public_status.return_value = {
            "connected": True,
            "plan_enabled": True,
            "pending": False,
        }
        self.auth_patch = patch.object(server, "AUTH", self.fake)
        self.auth_patch.start()
        self.addCleanup(self.auth_patch.stop)
        server.reset_chat()
        self.http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.http.server_port}"
        self.addCleanup(self.http.server_close)
        self.addCleanup(self.http.shutdown)

    def post(self, path, data, token=True):
        headers = {"Content-Type": "application/json"}
        if token:
            headers["X-Local-Token"] = server.APP_TOKEN
        with urlopen(
            Request(self.url + path, data=json.dumps(data).encode(), headers=headers)
        ) as response:
            return response.status, json.load(response)

    def wait(self):
        for _ in range(100):
            with urlopen(self.url + "/api/chat/status") as response:
                state = json.load(response)
            if state["phase"] != "answering":
                return state
            time.sleep(0.01)
        self.fail("Chat worker did not finish")

    def wait_for_summary(self):
        for _ in range(100):
            with server.CHAT_STATE_LOCK:
                if server.AUTO_SUMMARY_CANCEL is None:
                    return
            time.sleep(0.01)
        self.fail("Background summary did not finish")

    def test_web_search_settings_never_return_the_api_key(self):
        route = "/api/ollama/web-search"
        key = "test-ollama-key-123"
        ollama = {"provider": "ollama", "region": "auto"}
        ddgs = {"provider": "ddgs", "region": "cz-cs"}
        with (
            tempfile.TemporaryDirectory() as directory,
            patch.object(server, "WEB_SEARCH_SETTINGS", server.SearchSettings(directory)),
            patch("mika.web_search.protect", side_effect=lambda data, **_: data[::-1]),
        ):
            with self.assertRaises(HTTPError) as error:
                self.post(route, {**ollama, "key": key}, token=False)
            self.assertEqual(error.exception.code, 403)
            server.WEB_SEARCH_SETTINGS.path.write_bytes(
                json.dumps({"enabled": True, "key": key}).encode()[::-1]
            )
            with urlopen(self.url + route) as response:
                self.assertEqual(json.load(response), {**ollama, "has_key": True})
            self.assertEqual(
                self.post(route, {**ollama, "key": key}), (200, {**ollama, "has_key": True})
            )
            with patch.object(server.WEB_SEARCH_SETTINGS, "snapshot") as snapshot:
                self.assertEqual(self.post(route, ddgs), (200, {**ddgs, "has_key": True}))
                with urlopen(self.url + route) as response:
                    self.assertEqual(json.load(response), {**ddgs, "has_key": True})
                self.assertEqual(
                    self.post(route, {**ddgs, "key": ""}), (200, {**ddgs, "has_key": False})
                )
                snapshot.assert_not_called()
            values = server.data_store().effective_settings()
            self.assertEqual(values["localWebSearchProvider"], "ddgs")
            self.assertEqual(values["ddgsSearchRegion"], "cz-cs")
            self.assertTrue(values["webSearch"])

    def test_last30days_bluesky_settings_never_return_password(self):
        route = "/api/last30days"
        credentials = {"handle": "mika.example", "password": "aaaa-bbbb-cccc-dddd"}
        with (
            tempfile.TemporaryDirectory() as directory,
            patch.object(server, "RECENT_RESEARCH", server.RecentResearch(directory)),
            patch("mika.recent_research.protect", side_effect=lambda data, **_: data[::-1]),
        ):
            with self.assertRaises(HTTPError) as error:
                self.post(route, credentials, token=False)
            self.assertEqual(error.exception.code, 403)
            error.exception.close()
            code, status = self.post(route, credentials)
            self.assertEqual(code, 200)
            self.assertTrue(status["connected"])
            self.assertNotIn("password", status)
            self.assertIn("bluesky", status["sources"])
            with urlopen(self.url + route) as response:
                self.assertEqual(json.load(response), status)
            self.assertNotIn(
                credentials["password"].encode(),
                server.RECENT_RESEARCH.credentials_path.read_bytes(),
            )
            code, status = self.post(route, {"handle": "", "password": ""})
            self.assertEqual(code, 200)
            self.assertFalse(status["connected"])
            self.assertNotIn("bluesky", status["sources"])

    def test_csrf_and_dns_rebinding_rejected(self):
        with self.assertRaises(HTTPError) as error:
            self.post("/api/chat/send", {"question": "Ahoj", "model": "test-model"}, token=False)
        self.assertEqual(error.exception.code, 403)
        with self.assertRaises(HTTPError) as error:
            urlopen(Request(self.url + "/api/app", headers={"Host": "attacker.example"}))
        self.assertEqual(error.exception.code, 403)

    def test_google_sources_require_a_local_request_token(self):
        route = "/api/google-agenda"
        connection = Mock()
        connection.lock = threading.RLock()
        connection.connection_id.return_value = "a" * 32
        connection.status.return_value = {"configured": True, "connected": True, "pending": False}
        agenda = connection.agenda.return_value
        agenda.calendars.return_value = [{"id": "calendar"}]
        agenda.task_lists.return_value = [{"id": "tasks"}]
        with patch.object(server, "GOOGLE_CONNECTION", connection):
            with urlopen(self.url + route) as response:
                status = json.load(response)
            self.assertEqual(
                status,
                {
                    **connection.status.return_value,
                    "csrf": server.APP_TOKEN,
                    "syncSeconds": 60,
                },
            )
            self.assertEqual(
                self.post(route + "/interval", {"syncSeconds": 30}), (200, {"syncSeconds": 30})
            )
            with self.assertRaises(HTTPError) as invalid_interval:
                self.post(route + "/interval", {"syncSeconds": 45})
            self.assertEqual(invalid_interval.exception.code, 400)
            invalid_interval.exception.close()
            with urlopen(self.url + route) as response:
                self.assertEqual(json.load(response)["syncSeconds"], 30)
            with self.assertRaises(HTTPError) as error:
                self.post(route + "/sources", {}, token=False)
            self.assertEqual(error.exception.code, 403)
            error.exception.close()
            connection.agenda.assert_not_called()
            status_code, sources = self.post(route + "/sources", {})
            self.assertEqual(status_code, 200)
            self.assertEqual(sources["calendars"], [{"id": "calendar"}])
            self.assertEqual(sources["taskLists"], [{"id": "tasks"}])
            empty = sources["selection"]
            self.assertEqual(empty["calendarIds"], [])
            selected = {**empty, "calendarIds": ["calendar"], "taskListIds": ["tasks"]}
            self.assertEqual(self.post(route + "/selection", selected), (200, selected))
            start = server.datetime.now(server.timezone.utc).date()
            agenda.events.return_value = [
                {
                    "id": "day",
                    "summary": "Holiday",
                    "start": start,
                    "end": start + timedelta(days=1),
                }
            ]
            with self.assertRaises(HTTPError) as error:
                self.post(route + "/events", {"today": start.isoformat()}, token=False)
            self.assertEqual(error.exception.code, 403)
            error.exception.close()
            agenda.events.assert_not_called()
            code, upcoming = self.post(route + "/events", {"today": start.isoformat()})
            self.assertEqual(code, 200)
            self.assertEqual(
                upcoming["events"],
                [{"start": start.isoformat(), "allDay": True, "title": "Holiday"}],
            )
            self.assertEqual(agenda.events.call_args.args[0], "calendar")
            self.assertEqual(self.post(route + "/sources", {})[1]["selection"], selected)
            self.assertEqual(self.post(route + "/selection", empty), (200, empty))
            self.assertEqual(self.post(route + "/sources", {})[1]["selection"], empty)
            self.post(route + "/selection", selected)
            connection.connection_id.return_value = "b" * 32
            with self.assertRaises(HTTPError) as error:
                self.post(route + "/selection", selected)
            self.assertEqual(error.exception.code, 400)
            error.exception.close()
            self.assertEqual(self.post(route + "/sources", {})[1]["selection"]["calendarIds"], [])

    def test_ollama_and_chatgpt_continue_the_same_conversation(self):
        local = Mock()
        local.catalog = [
            {"id": "model:latest", "name": "model:latest", "vision": False, "cloud": False}
        ]
        local.answer.return_value = ("Local answer.", None)
        local.supports_home_tools.return_value = False
        self.fake.answer.return_value = ("Cloud answer.", None)
        identifier = server.DATA.active()
        with (
            patch.object(server, "OLLAMA", local),
            patch.object(
                server.HOME_SETTINGS, "snapshot", side_effect=ValueError("Unreadable")
            ) as home,
        ):
            status, _ = self.post(
                "/api/chat/send",
                {"provider": "ollama", "model": "model:latest", "question": "Local question."},
            )
            self.assertEqual(status, 202)
            self.assertEqual(self.wait()["phase"], "done")
            self.fake.answer.assert_not_called()
            home.assert_not_called()
        status, _ = self.post("/api/chat/send", {"model": "test-model", "question": "Continue."})
        self.assertEqual(status, 202)
        self.assertEqual(self.wait()["phase"], "done")
        self.assertEqual(
            [item["content"] for item in self.fake.answer.call_args.args[1]],
            ["Local question.", "Local answer.", "Continue."],
        )
        self.assertEqual(server.DATA.active(), identifier)
        self.assertEqual(
            [item["model"] for item in server.DATA.messages(identifier)],
            ["ollama:model:latest", "ollama:model:latest", "test-model", "test-model"],
        )

    def test_map_command_after_restart_uses_same_conversation_after_cloud_error(self):
        store = server.DATA
        original = store.active()
        turn = store.begin_turn(original, "Which bridge?", "ollama:local")
        store.finish_turn(turn, "Charles Bridge, Prague", [])
        failed = store.begin_turn(original, "Show it", "test-model")
        store.finish_turn(failed, "", [], status="error")
        server.load_conversation(original)
        request = {
            "model": "test-model",
            "question": "Show it on the map",
            "conversation_id": original,
        }

        def locate(model, history, delta, **options):
            return options["local_tools"].validate_call(
                {
                    "name": "show_world_place",
                    "arguments": json.dumps({"place": "Charles Bridge, Prague"}),
                }
            ), None

        self.fake.answer.side_effect = locate
        self.post("/api/chat/send", {**request, "local_event_ids": ["visual-world"]})
        pending = self.pending_local_action()
        _, claimed = self.post("/api/chat/local-action/claim", pending)
        self.assertEqual(claimed["place"], "Charles Bridge, Prague")
        self.post("/api/chat/local-action/complete", {**pending, "ok": True})
        state = self.wait()
        self.assertEqual(state["phase"], "done", state["message"])
        self.assertEqual(state["conversation_id"], original)
        self.assertEqual(len(store.messages(original)), 4)
        self.assertEqual(
            [message["content"] for message in self.fake.answer.call_args.args[1]],
            ["Which bridge?", "Charles Bridge, Prague", "Show it on the map"],
        )
        self.assertEqual(store.active(), original)

    def test_ddgs_preference_is_only_used_for_local_ollama_chat(self):
        local = Mock()
        model = "model:latest"
        local.catalog = [{"id": model, "name": model, "vision": False, "cloud": False}]
        local.supports_home_tools.return_value = True
        local.answer.return_value = ("Local answer.", None)
        self.fake.answer.return_value = ("ChatGPT answer.", None)
        self.post("/api/ollama/web-search", {"provider": "ddgs", "region": "auto"})
        with (
            patch.object(server, "OLLAMA", local),
            patch.object(server.WEB_SEARCH_SETTINGS, "snapshot") as credentials,
        ):
            status, _ = self.post(
                "/api/chat/send",
                {"provider": "ollama", "model": model, "question": "Local question."},
            )
            self.assertEqual(status, 202)
            self.assertEqual(self.wait()["phase"], "done")
            self.assertEqual(
                local.answer.call_args.kwargs["web_search"], {"provider": "ddgs", "region": "cz-cs"}
            )
            credentials.assert_not_called()
        for enabled in (False, True):
            status, _ = self.post(
                "/api/chat/send",
                {"model": "test-model", "question": "ChatGPT question.", "web_search": enabled},
            )
            self.assertEqual(status, 202)
            self.assertEqual(self.wait()["phase"], "done")
            self.assertEqual(self.fake.answer.call_args.kwargs.get("web_search", False), enabled)

    def test_provider_model_catalogs_remain_independent(self):
        local = Mock()
        local.catalog = [{"id": "local-model", "name": "Local"}]
        original_chatgpt_catalog = list(self.fake.catalog)
        with patch.object(server, "OLLAMA", local):
            self.assertIs(server.model_provider("ollama"), local)
            self.assertEqual(server.model_provider("ollama").catalog, local.catalog)
            self.assertEqual(self.fake.catalog, original_chatgpt_catalog)
            self.assertIs(server.model_provider("chatgpt"), self.fake)
            self.assertEqual(self.fake.catalog[0]["id"], "test-model")

    def test_ollama_routes_home_tools_and_mika_events_in_normal_chat(self):
        status, _ = self.post("/api/settings", {"values": {"ollamaKeepAliveSeconds": "30"}})
        self.assertEqual(status, 200)
        fixture = server.ThreadingHTTPServer(("127.0.0.1", 0), McpFixture)
        fixture.received = []
        fixture.sse = True
        fixture.fail = False
        threading.Thread(target=fixture.serve_forever, daemon=True).start()
        self.addCleanup(fixture.server_close)
        self.addCleanup(fixture.shutdown)
        settings = {
            "enabled": True,
            "url": f"http://127.0.0.1:{fixture.server_port}",
            "token": "synthetic-secret",
            "timeoutSeconds": server.DATA.effective_settings()["homeTimeoutSeconds"],
        }
        cache = server.AssistConnectionCache()
        self.addCleanup(cache.close)
        cache.prepare(settings)
        deadline = time.monotonic() + 2
        while cache.pending and time.monotonic() < deadline:
            time.sleep(0.01)
        self.assertIsNotNone(cache.entry)

        @contextmanager
        def model_response(path, body=None, *_args, **_options):
            if path == "tags":
                events = [{"models": [{"name": "local"}]}]
            elif path == "show":
                events = [{"capabilities": ["completion", "tools"]}]
            elif "arguments" in body.get("format", {}).get("properties", {}):
                self.assertNotIn(settings["token"], json.dumps(body))
                self.assertIs(body["think"], False)
                self.assertEqual(body["keep_alive"], 30)
                self.assertEqual(body["options"]["num_gpu"], 0)
                names = body["format"]["properties"]["name"]["enum"]
                self.assertIn("home_assistant_HassTurnOn", names)
                self.assertIn("run_local_event", names)
                self.assertEqual(server.CHAT["ollama_progress"]["tools"], names[1:])
                question = body["messages"][-1]["content"]
                if question in (
                    "Could you lower your head as a greeting?",
                    "Miko, ukloň se",
                    "Miko, můžeš se prosím ukloňit",
                ):
                    name, arguments = "run_local_event", {"event_id": "command-bow"}
                elif question == "How about moving to some music?":
                    name, arguments = "run_local_event", {"event_id": "dance-start"}
                else:
                    name, arguments = "home_assistant_HassTurnOn", {"name": "Kitchen"}
                decision = {"name": name, "arguments": arguments}
                events = [{"message": {"content": json.dumps(decision)}}, {"done": True}]
            else:
                self.assertNotIn(settings["token"], json.dumps(body))
                self.assertIs(body["think"], False)
                self.assertEqual(body["keep_alive"], 30)
                self.assertEqual(body["options"]["num_gpu"], 0)
                self.assertEqual(
                    server.CHAT["ollama_progress"]["message"], "Waiting for Ollama to send data…"
                )
                last = body["messages"][-1]
                names = [item["function"]["name"] for item in body["tools"]]
                self.assertIn("home_assistant_HassTurnOn", names)
                self.assertIn("run_local_event", names)
                self.assertEqual(server.CHAT["ollama_progress"]["tools"], sorted(names))
                self.assertEqual(last["role"], "tool")
                self.assertEqual(
                    server.CHAT["ollama_progress"]["selected_tools"],
                    ["home_assistant_HassTurnOn"],
                )
                self.assertEqual(last["tool_name"], "home_assistant_HassTurnOn")
                self.assertIn("success", last["content"])
                events = [{"message": {"content": "The kitchen light is on."}}, {"done": True}]
            yield io.BytesIO(b"".join(json.dumps(event).encode() + b"\n" for event in events))

        with (
            patch.object(server.OLLAMA, "catalog", []),
            patch.object(server, "HOME_CONNECTION", cache),
            patch.object(server.HOME_SETTINGS, "snapshot", return_value=settings),
            patch("mika.ollama.response", model_response),
        ):
            server.OLLAMA.models()
            request = {
                "provider": "ollama",
                "model": "local",
                "local_event_ids": ["command-bow", "dance-start"],
            }
            self.post("/api/chat/send", {**request, "question": "Switch on the kitchen light."})
            state = self.wait()
            self.assertEqual(state["phase"], "done", state["message"])
            self.assertIsNone(state["ollama_progress"])
            self.assertEqual(state["history"][-1]["content"], "The kitchen light is on.")
            for event_id, question in (
                ("command-bow", "Could you lower your head as a greeting?"),
                ("command-bow", "Miko, ukloň se"),
                ("command-bow", "Miko, můžeš se prosím ukloňit"),
                ("dance-start", "How about moving to some music?"),
            ):
                with self.subTest(event=event_id):
                    self.post("/api/chat/send", {**request, "question": question})
                    pending = self.pending_local_action()
                    _, claimed = self.post("/api/chat/local-action/claim", pending)
                    self.assertEqual(claimed["event_id"], event_id)
                    self.post("/api/chat/local-action/complete", {**pending, "ok": True})
                    state = self.wait()
                    self.assertEqual(state["phase"], "done", state["message"])
                    self.assertEqual(state["reaction"]["id"], event_id)
        self.assertEqual(
            [body["params"] for _, body in fixture.received if body["method"] == "tools/call"],
            [{"name": "HassTurnOn", "arguments": {"name": "Kitchen"}}],
        )
        self.fake.answer.assert_not_called()

    def test_configured_context_and_network_timeout_reach_answer(self):
        server.DATA.patch_settings({"contextMaxMessages": 0, "chatTimeoutSeconds": 45})
        received = []

        def reply(model, history, on_delta, **options):
            received.append((history, options))
            on_delta("Answer")
            return "Answer", None

        self.fake.answer.side_effect = reply
        for question in ("First", "Second"):
            self.post("/api/chat/send", {"question": question, "model": "test-model"})
            self.assertEqual(self.wait()["phase"], "done")
        self.assertEqual([len(history) for history, options in received], [1, 1])
        self.assertEqual(received[-1][1]["network_timeout"], 45)
        self.assertEqual(len(server.DATA.history(server.DATA.active())), 4)

    def test_home_discovery_cannot_delay_a_general_answer(self):
        server.DATA.patch_settings({"onlineAccess": "adult"})
        entered, finish = threading.Event(), threading.Event()
        client = Mock()

        def discover():
            entered.set()
            finish.wait(5)
            return [{"type": "namespace", "name": "home_assistant", "tools": []}]

        client.discover.side_effect = discover
        settings = {"enabled": True, "url": "http://fixture", "token": "synthetic"}

        def reply(model, history, on_delta, **options):
            self.assertTrue(options["home_unavailable"])
            self.assertNotIn("home_client", options)
            on_delta("General answer")
            return "General answer", None

        self.fake.answer.side_effect = reply
        cache = server.AssistConnectionCache()
        with (
            patch.object(server, "HOME_CONNECTION", cache),
            patch.object(server.HOME_SETTINGS, "snapshot", return_value=settings),
            patch("mika.home_assistant.AssistClient", return_value=client),
        ):
            try:
                self.post("/api/chat/send", {"question": "Hello", "model": "test-model"})
                self.assertTrue(entered.wait(1))
                self.assertEqual(self.wait()["phase"], "done")
                self.assertFalse(finish.is_set())
                client.execute.assert_not_called()
            finally:
                finish.set()
                deadline = time.monotonic() + 2
                while cache.pending and time.monotonic() < deadline:
                    time.sleep(0.001)

    def test_remember_command_is_local_and_persists_with_source(self):
        self.post(
            "/api/chat/send", {"question": "Miko, zapamatuj si, mám rád astronomii", "model": ""}
        )
        state = self.wait()
        self.assertEqual(state["phase"], "done", state["message"])
        self.fake.answer.assert_not_called()
        memory = server.DATA.memories()[0]
        self.assertEqual(memory["content"], "mám rád astronomii")
        self.assertEqual(memory["conversation_id"], state["conversation_id"])
        self.assertEqual(memory["message_id"], state["saved_messages"][0]["id"])
        self.assertEqual(state["response_kind"], "knowledge-command")
        self.assertEqual(state["reaction"]["event"], "knowledge-changed")
        self.assertEqual(state["reaction"]["text"], state["saved_messages"][-1]["content"])
        self.post(
            "/api/chat/send", {"question": "Miko, zapamatuj si, mám rád astronomii", "model": ""}
        )
        self.assertIsNone(self.wait()["reaction"])
        self.assertEqual(len(server.DATA.memories()), 1)

    def test_llm_switch_blocks_both_providers_and_leaves_local_memory_available(self):
        with (
            patch.object(server, "OLLAMA") as ollama,
            patch.object(server, "MESSAGE_TRANSLATION", None),
        ):
            self.post("/api/settings", {"values": {"llmEnabled": False}})
            for path, body in (
                ("/api/chat/send", {"question": "Write a poem", "model": "test-model"}),
                ("/api/chat/send", {"question": "Write a poem", "provider": "ollama"}),
                ("/api/chat/summary/rebuild", {"model": "test-model"}),
                ("/api/chat/topics/recompute", {"mode": "all", "confirmed": True}),
                ("/api/settings/translation", {"source": "cs", "model": "test-model"}),
            ):
                with self.subTest(path=path, body=body), self.assertRaises(HTTPError) as error:
                    self.post(path, body)
                self.assertIn("Only local commands", json.load(error.exception)["error"])
                error.exception.close()

            with self.assertRaises(HTTPError) as error:
                urlopen(self.url + "/api/chat/models")
            self.assertIn("Only local commands", json.load(error.exception)["error"])
            error.exception.close()
            code, _ = self.post(
                "/api/chat/send",
                {"question": "Miko, zapamatuj si, mám rád astronomii", "local_only": True},
            )
            self.assertEqual(code, 202)
            self.assertEqual(self.wait()["phase"], "done")
            self.fake.answer.assert_not_called()
            self.fake.models.assert_not_called()
            self.assertEqual(ollama.mock_calls, [])

            self.post("/api/settings", {"values": {"llmEnabled": True}})
            self.fake.answer.return_value = ("Answer", None)
            self.post("/api/chat/send", {"question": "Write a poem", "model": "test-model"})
            self.assertEqual(self.wait()["phase"], "done")
            self.fake.answer.assert_called_once()

    def test_disabling_llm_cancels_an_active_model_answer(self):
        entered = threading.Event()

        def answer(_model, _history, _on_delta, *, cancel_event, **_options):
            entered.set()
            if cancel_event.wait(3):
                raise server.RequestCancelled("Request cancelled.")
            return "Answer", None

        self.fake.answer.side_effect = answer
        self.post("/api/chat/send", {"question": "Write a poem", "model": "test-model"})
        self.assertTrue(entered.wait(2))
        self.post("/api/settings", {"values": {"llmEnabled": False}})
        self.assertEqual(self.wait()["phase"], "cancelled")

    def test_memories_reach_new_chats_and_can_be_disabled(self):
        self.post("/api/chat/memory/save", {"content": "I study astronomy"})
        self.fake.answer.return_value = ("Answer", None)
        self.post("/api/chat/reset", {})
        self.post("/api/chat/send", {"question": "Astronomy", "model": "test-model"})
        self.assertEqual(self.wait()["phase"], "done")
        reference = self.fake.answer.call_args.kwargs["reference_context"]
        self.assertEqual(reference["memories"][0]["content"], "I study astronomy")
        self.post("/api/settings", {"values": {"memoryEnabled": False}})
        self.post("/api/chat/send", {"question": "Astronomy again", "model": "test-model"})
        self.assertEqual(self.wait()["phase"], "done")
        self.assertNotIn("reference_context", self.fake.answer.call_args.kwargs)
        self.assertEqual(len(server.DATA.memories()), 1)

    def test_on_demand_memory_is_sent_only_for_an_explicit_search(self):
        self.post("/api/settings", {"values": {"localCommandsLLM": True}})
        self.post(
            "/api/chat/memory/save",
            {"content": "Camera setup uses a narrow lens", "usage_mode": "on-demand"},
        )
        self.fake.answer.return_value = ("Answer", None)
        request = {"question": "Camera setup", "model": "test-model"}
        self.post("/api/chat/send", request)
        self.assertEqual(self.wait()["phase"], "done")
        options = self.fake.answer.call_args.kwargs
        self.assertNotIn("reference_context", options)
        self.assertNotIn("Camera setup uses a narrow lens", str(options["local_tools"].tools))

        self.post("/api/settings", {"values": {"memoryEnabled": False}})
        self.post("/api/chat/send", {**request, "search_saved_memory": True})
        self.assertEqual(self.wait()["phase"], "done")
        reference = self.fake.answer.call_args.kwargs["reference_context"]
        self.assertNotIn("memories", reference)
        self.assertEqual(
            [item["content"] for item in reference["on_demand_memories"]],
            ["Camera setup uses a narrow lens"],
        )
        self.post(
            "/api/chat/send",
            {**request, "question": "Astronomy", "search_saved_memory": True},
        )
        self.assertEqual(self.wait()["phase"], "done")
        reference = self.fake.answer.call_args.kwargs["reference_context"]
        self.assertEqual(reference["on_demand_memories"], [])

    def age_conversation(self, identifier, minutes):
        then = server.datetime.now(server.timezone.utc) - timedelta(minutes=minutes)
        with server.DATA.connection() as db:
            db.execute(
                "UPDATE conversations SET last_exchange_at=? WHERE id=?",
                (then.isoformat(), identifier),
            )

    def test_inactive_conversation_moves_only_the_new_exchange_and_attachments(self):
        store = server.DATA
        old = store.active()
        self.post(
            "/api/settings",
            {
                "values": {
                    "conversationIdleMinutes": 30,
                    "topicsEnabled": False,
                    "summaryEnabled": False,
                }
            },
        )
        self.fake.answer.return_value = ("Answer.", None)
        request = {"model": "test-model", "conversation_id": old}
        self.post("/api/chat/send", {**request, "question": "Original question."})
        self.assertEqual(self.wait()["conversation_id"], old)
        self.age_conversation(old, 29)
        self.post("/api/chat/send", {**request, "question": "Question before the limit."})
        self.assertEqual(self.wait()["conversation_id"], old)
        self.assertEqual(len(self.fake.answer.call_args.args[1]), 3)
        self.age_conversation(old, 31)
        archived = store.messages(old)
        self.post(
            "/api/chat/send",
            {
                **request,
                "question": "Question after the limit.",
                "attachments": [{"name": "note.txt", "data": base64.b64encode(b"Note").decode()}],
            },
        )
        state = self.wait()
        self.assertEqual(state["phase"], "done")
        new = state["conversation_id"]
        self.assertNotEqual(new, old)
        self.assertEqual(state["automatic_conversation_from"], old)
        self.assertEqual(store.active(), new)
        self.assertEqual(store.messages(old), archived)
        self.assertEqual(len(self.fake.answer.call_args.args[1]), 1)
        self.assertEqual(len(state["history"]), 2)
        self.assertEqual(state["saved_messages"], store.messages(new))
        file_id = state["saved_messages"][0]["attachments"][0]["id"]
        self.assertEqual(store.attachment(file_id)["conversation_id"], new)
        self.assertEqual(store.attachment(file_id)["data"], b"Note")
        self.post("/api/chat/send", {"model": "test-model", "question": "Continue."})
        self.assertEqual(self.wait()["conversation_id"], new)

    def test_idle_limit_respects_active_topic_open_and_message_reference(self):
        store = server.DATA
        identifier = store.active()
        self.post("/api/settings", {"values": {"conversationIdleMinutes": 30}})
        self.fake.answer.return_value = ("Answer.", None)
        self.post("/api/chat/send", {"model": "test-model", "question": "Original question."})
        state = self.wait()
        source_id = state["saved_messages"][-1]["id"]
        topic = store.change_topic("create", title="Active topic")

        with self.subTest("message"):
            self.age_conversation(identifier, 31)
            self.post(
                "/api/chat/send",
                {
                    "model": "test-model",
                    "question": "Explain the answer.",
                    "reference_message_id": source_id,
                },
            )
            self.assertEqual(self.wait()["conversation_id"], identifier)
        with self.subTest("topic"):
            self.age_conversation(identifier, 31)
            store.change_topic("resume", topic=topic)
            self.post("/api/chat/send", {"model": "test-model", "question": "Continue the topic."})
            self.assertEqual(self.wait()["conversation_id"], identifier)
            self.post("/api/chat/topics/change", {"action": "clear-resume"})
        with self.subTest("open"):
            self.age_conversation(identifier, 31)
            self.post("/api/chat/open", {"id": identifier})
            self.post(
                "/api/chat/send", {"model": "test-model", "question": "Continue this conversation."}
            )
            self.assertEqual(self.wait()["conversation_id"], identifier)
        with self.subTest("disabled"):
            self.post("/api/settings", {"values": {"conversationIdleMinutes": 0}})
            self.age_conversation(identifier, 31)
            self.post("/api/chat/send", {"model": "test-model", "question": "Continue."})
            self.assertEqual(self.wait()["conversation_id"], identifier)
        self.assertEqual(len(store.list_conversations()), 1)

    def test_idle_conversation_stays_active_for_local_commands_and_failed_questions(self):
        store = server.DATA
        identifier = store.active()
        self.post("/api/settings", {"values": {"conversationIdleMinutes": 30}})
        self.fake.answer.return_value = ("Answer.", None)
        self.post("/api/chat/send", {"model": "test-model", "question": "Original question."})
        self.wait()
        self.age_conversation(identifier, 31)
        self.post("/api/chat/send", {"model": "", "question": "Zapamatuj si, mám rád hudbu"})
        self.assertEqual(self.wait()["conversation_id"], identifier)
        self.assertTrue(store.conversation_is_idle(identifier, 30))

        def action(_model, _history, _delta, **options):
            return options["local_tools"].validate_call(
                {"name": "list_reminders", "arguments": "{}"}
            ), None

        self.fake.answer.side_effect = action
        self.post("/api/chat/send", {"model": "test-model", "question": "List reminders."})
        self.assertEqual(self.wait()["conversation_id"], identifier)
        self.assertTrue(store.conversation_is_idle(identifier, 30))
        self.fake.answer.side_effect = server.ChatGPTError("Model unavailable.")
        self.post("/api/chat/send", {"model": "test-model", "question": "A new question."})
        self.assertEqual(self.wait()["phase"], "error")
        self.assertEqual(store.active(), identifier)
        self.assertEqual(len(store.list_conversations()), 1)
        self.fake.answer.side_effect = None
        self.post("/api/chat/send", {"model": "test-model", "question": "A new question."})
        self.assertNotEqual(self.wait()["conversation_id"], identifier)

    def test_message_follow_up_uses_visible_source_for_one_turn(self):
        source_conversation = server.DATA.active()
        source_turn = server.DATA.begin_turn(source_conversation, "Archived question", "old-model")
        original = "A" * 6000 + "omitted" + "B" * 6000
        server.DATA.finish_turn(source_turn, original, [])
        source = server.DATA.messages(source_conversation)[-1]
        self.post("/api/chat/reset", {})
        target = server.DATA.active()
        self.post("/api/settings", {"values": {"contextMaxMessages": 0, "topicsEnabled": False}})
        self.fake.answer.return_value = ("Answer", None)
        request = {
            "question": "Can you explain the ending?",
            "model": "test-model",
            "conversation_id": target,
            "reference_message_id": source["id"],
        }
        self.assertEqual(self.post("/api/chat/send", request)[0], 202)
        self.assertEqual(self.wait()["phase"], "done")
        args, kwargs = self.fake.answer.call_args
        self.assertEqual(args[1], [{"role": "user", "content": request["question"]}])
        selected = kwargs["reference_context"]["selected_message"]
        self.assertEqual(selected["id"], source["id"])
        self.assertEqual(selected["role"], "assistant")
        self.assertTrue(selected["content_truncated"])
        self.assertEqual(
            selected["content"], "A" * 6000 + "\n[Middle omitted from this excerpt]\n" + "B" * 6000
        )
        self.assertEqual(server.DATA.active(), target)
        self.assertEqual(server.DATA.messages(target)[0]["content"], request["question"])

        self.post("/api/chat/send", {"question": "Another question", "model": "test-model"})
        self.assertEqual(self.wait()["phase"], "done")
        self.assertNotIn(
            "selected_message", self.fake.answer.call_args.kwargs.get("reference_context", {})
        )

        server.DATA.delete(source_conversation)
        self.fake.answer.reset_mock()
        for invalid in (source["id"], True, str(source["id"]), 2**63):
            with self.subTest(reference=invalid), self.assertRaises(HTTPError) as error:
                self.post("/api/chat/send", {**request, "reference_message_id": invalid})
            self.assertEqual(error.exception.code, 400)
            error.exception.close()
        self.fake.answer.assert_not_called()
        self.assertEqual(len(server.DATA.messages(target)), 4)

    def test_memory_command_survives_disabled_reaction_and_failed_save_has_no_success_event(self):
        events = server.DATA.effective_settings()["eventReactions"]
        reaction = next(item for item in events if item["event"] == "knowledge-changed")
        reaction["enabled"] = False
        self.post("/api/settings", {"values": {"eventReactions": events}})
        self.post("/api/chat/send", {"question": "Zapamatuj si: Custom fact", "model": ""})
        state = self.wait()
        self.assertEqual(state["phase"], "done")
        self.assertEqual(state["reaction"]["text"], "Uložila jsem to do paměti.")
        memory = server.DATA.memories()[0]
        detail = server.DATA.knowledge_detail("memory", memory["id"])
        self.assertEqual(detail["content"], "Custom fact")
        self.assertEqual(detail["author"], "assistant")
        self.fake.answer.assert_not_called()
        with patch.object(server.DATA, "_save_memory", side_effect=ValueError("Disk full")):
            self.post("/api/chat/send", {"question": "Zapamatuj si: Unsaved fact", "model": ""})
            state = self.wait()
        self.assertEqual(state["phase"], "error")
        self.assertIsNone(state["reaction"])
        self.assertEqual(len(server.DATA.memories()), 1)

    def test_knowledge_commands_link_single_items_and_toggle_bubbles(self):
        store = server.DATA
        conversation = store.active()
        archive = store.new_conversation()
        store.rename(archive, "Kamera v pokoji")
        self.post("/api/chat/open", {"id": conversation})
        self.post("/api/settings", {"values": {"topicsEnabled": False, "summaryEnabled": False}})
        topic = store.change_topic("create", title="Pohyb avatara")
        project = store.change_knowledge({"action": "save", "kind": "project", "title": "Mika"})[
            "id"
        ]

        def send(question, name, **args):
            def answer(_model, _history, _delta, **options):
                tool = {"name": name, "arguments": json.dumps(args)}
                return options["local_tools"].validate_call(tool), None

            self.fake.answer.side_effect = answer
            self.assertEqual(
                self.post("/api/chat/send", {"question": question, "model": "test-model"})[0], 202
            )
            result = self.wait()
            self.assertEqual(result["phase"], "done", result["message"])
            return result

        command = {
            "source_kind": "current_conversation",
            "source_title": "",
            "target_kind": "topic",
            "target_title": "Pohyb avatara",
        }
        state = send("K tématu Pohyb avatara přidej tento rozhovor.", "link_knowledge", **command)
        self.assertEqual(state["reaction"]["event"], "knowledge-changed")
        self.assertIn("Pohyb avatara", state["saved_messages"][-1]["content"])
        self.assertEqual(
            store.knowledge_detail("conversation", conversation)["related"][0]["id"], topic
        )
        self.assertTrue(store.knowledge_detail("topic", topic)["related"][0]["direct"])
        self.assertEqual(store.knowledge_detail("topic", topic)["items"], [])
        self.assertIsNone(
            send("Přiřaď znovu tento rozhovor k tématu.", "link_knowledge", **command)["reaction"]
        )

        for kind, title, identifier in [
            ("conversation", "Kamera v pokoji", archive),
            ("topic", "Pohyb avatara", topic),
        ]:
            send(
                f"Přidej {title} do projektu Mika.",
                "link_knowledge",
                source_kind=kind,
                source_title=title,
                target_kind="project",
                target_title="Mika",
            )
            self.assertEqual(store.knowledge_detail(kind, identifier)["projects"][0]["id"], project)

        send(
            "Připni téma Pohyb avatara.",
            "set_knowledge_bubble",
            kind="topic",
            title="pohyb avatara",
            pinned=True,
        )
        self.assertEqual(store.knowledge_pins()[0]["id"], topic)
        send(
            "Zruš bublinu Pohyb avatara.",
            "set_knowledge_bubble",
            kind="topic",
            title="Pohyb avatara",
            pinned=False,
        )
        self.assertEqual(store.knowledge_pins(), [])

        memory = store.change_knowledge(
            {
                "action": "save",
                "kind": "memory",
                "title": "Postup pro kameru",
                "content": "Nastavení",
            }
        )["id"]
        state = send(
            "Připni postup pro kameru.",
            "set_knowledge_bubble",
            kind="memory",
            title="Postup pro kameru",
            pinned=True,
        )
        self.assertIn("„Postup pro kameru“", state["saved_messages"][-1]["content"])
        self.assertEqual(store.knowledge_pins()[0]["id"], memory)
        state = send(
            "Zruš bublinu postupu pro kameru.",
            "set_knowledge_bubble",
            kind="memory",
            title="Postup pro kameru",
            pinned=False,
        )
        self.assertIn("„Postup pro kameru“", state["saved_messages"][-1]["content"])
        self.assertEqual(store.knowledge_pins(), [])

        store.change_knowledge({"action": "save", "kind": "project", "title": "MIKA"})
        state = send(
            "Přidej tento rozhovor do projektu Mika.",
            "link_knowledge",
            **{**command, "target_kind": "project", "target_title": "Mika"},
        )
        self.assertIsNone(state["reaction"])
        self.assertIn("Kterou máš na mysli?", state["saved_messages"][-1]["content"])
        self.assertEqual(store.knowledge_detail("conversation", conversation)["projects"], [])
        self.assertEqual(store.active(), conversation)

        self.post(
            "/api/chat/knowledge",
            {
                "action": "unlink-conversation-topic",
                "id": conversation,
                "target": topic,
            },
        )
        self.assertEqual(store.knowledge_detail("topic", topic)["related"], [])

    def test_model_memory_save_and_semantic_forget_share_the_normal_request(self):
        ids = [item["id"] for item in server.DATA.effective_settings()["eventReactions"]]

        def reply(model, history, delta, **options):
            tools = options["local_tools"]
            if "forget" in history[-1]["content"]:
                name, args = "forget_memory", {"memory_id": server.DATA.memories()[0]["id"]}
            else:
                name, args = "save_memory", {"text": "I prefer plain explanations."}
            return tools.validate_call({"name": name, "arguments": json.dumps(args)}), None

        self.fake.answer.side_effect = reply
        self.post(
            "/api/chat/send",
            {
                "question": "Please keep my preference for plain explanations",
                "model": "test-model",
                "local_event_ids": ids,
            },
        )
        state = self.wait()
        self.assertEqual(state["phase"], "done", state["message"])
        self.assertEqual(server.DATA.memories()[0]["content"], "I prefer plain explanations.")
        self.assertEqual(server.DATA.memories()[0]["author"], "assistant")
        self.assertEqual(self.fake.answer.call_count, 1)
        self.post(
            "/api/chat/send",
            {
                "question": "Please forget my explanation preference",
                "model": "test-model",
                "local_event_ids": ids,
            },
        )
        state = self.wait()
        self.assertEqual(state["phase"], "done", state["message"])
        self.assertEqual(state["reaction"]["event"], "knowledge-changed")
        self.assertEqual(server.DATA.memories(), [])
        self.assertEqual(self.fake.answer.call_count, 2)

    def test_exact_forget_does_not_call_model(self):
        server.DATA.patch_settings({"communicationLanguage": "en", "assistantAddress": "Mika"})
        server.DATA.save_memory(None, "I like astronomy")
        self.post("/api/chat/send", {"question": "Mika, forget that I like astronomy", "model": ""})
        state = self.wait()
        self.assertEqual(state["phase"], "done", state["message"])
        self.assertEqual(state["response_kind"], "knowledge-command")
        self.assertEqual(server.DATA.memories(), [])
        self.fake.answer.assert_not_called()

    def pending_local_action(self):
        def cleanup():
            server.CHAT_CANCEL.set()
            for _ in range(100):
                if not server.CHAT_LOCK.locked():
                    break
                time.sleep(0.01)

        self.addCleanup(cleanup)
        for _ in range(100):
            with urlopen(self.url + "/api/chat/status") as response:
                state = json.load(response)
            if state.get("pending_local_action"):
                return state["pending_local_action"]
            time.sleep(0.01)
        self.fail("The model did not offer a local action: " + state.get("message", ""))

    def start_model_event(self):
        def reply(model, history, delta, **options):
            return options["local_tools"].validate_call(
                {"name": "run_local_event", "arguments": json.dumps({"event_id": "dance-stop"})}
            ), None

        self.fake.answer.side_effect = reply
        self.post(
            "/api/chat/send",
            {
                "question": "Please stop moving around",
                "model": "test-model",
                "local_event_ids": ["dance-stop"],
            },
        )
        return self.pending_local_action()

    def test_model_event_requires_single_claim_and_success_acknowledgment(self):
        pending = self.start_model_event()
        self.assertEqual(server.DATA.history(server.DATA.active()), [])
        with self.assertRaises(HTTPError):
            self.post("/api/chat/local-action/claim", {**pending, "turn": pending["turn"] + 1})
        _, claimed = self.post("/api/chat/local-action/claim", pending)
        self.assertEqual(claimed["event_id"], "dance-stop")
        with self.assertRaises(HTTPError) as error:
            self.post("/api/chat/local-action/claim", pending)
        self.assertEqual(error.exception.code, 409)
        self.post("/api/chat/local-action/complete", {**pending, "ok": True})
        state = self.wait()
        self.assertEqual(state["phase"], "done", state["message"])
        self.assertEqual(state["reaction"]["id"], "dance-stop")
        self.assertEqual(state["history"], [])
        self.assertEqual(server.DATA.messages(server.DATA.active()), [])
        self.assertEqual(server.DATA.history(server.DATA.active()), [])
        self.assertEqual(self.fake.answer.call_count, 1)
        with self.assertRaises(HTTPError):
            self.post("/api/chat/local-action/complete", {**pending, "ok": True})

    def test_development_fallback_delivers_original_draft_without_running_an_agent(self):
        question = "Miko, popros kodex, ať opraví ukládání a spustí testy."
        self.post("/api/settings", {"values": {"developmentProjectPath": str(server.ROOT)}})

        self.fake.answer.return_value = ("Previous answer.", None)
        self.post("/api/chat/send", {"question": "First question.", "model": "test-model"})
        previous = self.wait()["history"]
        self.assertEqual(previous[-1]["content"], "Previous answer.")
        self.fake.answer.reset_mock()

        def reply(model, history, delta, **options):
            return options["local_tools"].validate_call(
                {"name": "draft_development_task", "arguments": '{"agent": "codex"}'}
            ), None

        self.fake.answer.side_effect = reply
        with patch.object(server, "DEVELOPMENT_TASKS") as tasks:
            self.post("/api/chat/send", {"question": question, "model": "test-model"})
            pending = self.pending_local_action()
            self.assertEqual(pending["event"], "development-draft")
            self.assertEqual(server.CHAT["response_kind"], "development-draft")
            self.assertNotIn("draft", pending)
            _, claimed = self.post("/api/chat/local-action/claim", pending)
            self.assertEqual(claimed["draft"], question)
            self.assertEqual(claimed["agent"], "codex")
            self.post("/api/chat/local-action/complete", {**pending, "ok": True})
            state = self.wait()
            self.assertEqual(state["phase"], "done", state["message"])
            self.assertEqual(state["response_kind"], "development-draft")
            self.assertEqual(state["history"], previous)
            self.assertEqual(server.DATA.history(server.DATA.active()), previous)
            self.fake.answer.assert_called_once()
            tasks.start.assert_not_called()

    def test_model_event_failure_never_commits_success(self):
        pending = self.start_model_event()
        self.post("/api/chat/local-action/claim", pending)
        self.post(
            "/api/chat/local-action/complete",
            {**pending, "ok": False, "kind": "rejection", "error": "Permission denied"},
        )
        state = self.wait()
        self.assertEqual(state["phase"], "error")
        self.assertEqual(state["local_error_kind"], "rejection")
        self.assertIsNone(state["reaction"])
        self.assertEqual(server.DATA.history(server.DATA.active()), [])

    def test_event_disabled_before_claim_is_rejected_without_execution(self):
        pending = self.start_model_event()
        events = server.DATA.effective_settings()["eventReactions"]
        next(item for item in events if item["id"] == pending["event_id"])["enabled"] = False
        self.post("/api/settings", {"values": {"eventReactions": events}})
        with self.assertRaises(HTTPError):
            self.post("/api/chat/local-action/claim", pending)
        state = self.wait()
        self.assertEqual(state["phase"], "error")
        self.assertEqual(state["local_error_kind"], "rejection")
        self.assertIsNone(state["reaction"])

    def test_cancelled_model_event_cannot_be_claimed_later(self):
        pending = self.start_model_event()
        self.post("/api/chat/interrupt", {})
        for _ in range(100):
            if server.CHAT["phase"] == "cancelled":
                break
            time.sleep(0.01)
        self.assertEqual(server.CHAT["phase"], "cancelled")
        with self.assertRaises(HTTPError):
            self.post("/api/chat/local-action/claim", pending)
        self.assertEqual(server.DATA.history(server.DATA.active()), [])

    def test_local_model_commands_can_be_disabled_without_disabling_normal_answers(self):
        server.DATA.patch_settings({"localCommandsLLM": False})
        self.fake.answer.return_value = ("Normal answer", None)
        self.post(
            "/api/chat/send",
            {
                "question": "A normal question",
                "model": "test-model",
                "local_event_ids": ["dance-stop"],
            },
        )
        self.assertEqual(self.wait()["phase"], "done")
        self.assertNotIn("local_tools", self.fake.answer.call_args.kwargs)

    def test_memory_crud_rejects_csrf_and_exposes_summary_sources(self):
        with self.assertRaises(HTTPError) as error:
            self.post("/api/chat/memory/save", {"content": "Unauthorized"}, token=False)
        self.assertEqual(error.exception.code, 403)
        _, created = self.post("/api/chat/memory/save", {"content": "Original"})
        self.post("/api/chat/memory/save", {"id": created["id"], "content": "Corrected"})
        with urlopen(self.url + "/api/chat/memory?id=" + server.DATA.active()) as response:
            data = json.load(response)
        self.assertEqual(data["memories"][0]["content"], "Corrected")
        self.assertEqual(data["memories"][0]["author"], "user")
        self.assertIsNone(data["summary"])
        self.post("/api/chat/memory/delete", created)
        self.assertEqual(server.DATA.memories(), [])

    def test_summary_is_separate_from_question_and_failure_does_not_fail_answer(self):
        server.DATA.patch_settings(
            {
                "contextMaxMessages": 2,
                "topicsEnabled": False,
                "onlineAccess": "adult",
                "chatgptBackgroundConsent": True,
            }
        )
        for index in range(4):
            turn = server.DATA.begin_turn(
                server.DATA.active(), "Question " + str(index), "test-model"
            )
            server.DATA.finish_turn(turn, "Answer " + str(index), [])
        server.load_conversation(server.DATA.active())

        def answer(model, history, delta, **options):
            if "task_instructions" in options:
                return "A summary [1]", None
            self.assertEqual(len(history), 3)
            self.assertNotIn("summary", options.get("reference_context", {}))
            return "Current answer", None

        self.fake.answer.side_effect = answer
        self.post("/api/chat/send", {"question": "Continue", "model": "test-model"})
        self.assertEqual(self.wait()["phase"], "done")
        self.wait_for_summary()
        original = server.DATA.summary(server.DATA.active())
        self.assertEqual(len(original["message_ids"]), 8)
        self.assertEqual(self.wait()["summary_updated_at"], original["updated_at"])
        path = "/api/chat/memory?id=" + server.DATA.active() + "&summary_only=1"
        with urlopen(self.url + path) as response:
            data = json.load(response)
        self.assertEqual(len(data["sources"]), 8)
        self.assertEqual(data["summary"], original)
        self.assertNotIn("memories", data)

        def failed_summary(model, history, delta, **options):
            if "task_instructions" in options:
                raise RuntimeError("Offline summary")
            self.assertEqual(options["reference_context"]["summary"], original)
            return "Still answered", None

        self.fake.answer.side_effect = failed_summary
        for index in range(4):
            self.post(
                "/api/chat/send", {"question": "Continue " + str(index), "model": "test-model"}
            )
            self.assertEqual(self.wait()["phase"], "done")
            self.wait_for_summary()
        self.assertTrue(server.CHAT["summary_warning"])
        self.assertEqual(server.DATA.summary(server.DATA.active()), original)

    def test_chatgpt_automatic_summary_requires_separate_consent(self):
        store = server.DATA
        store.patch_settings(
            {"contextMaxMessages": 2, "topicsEnabled": False, "onlineAccess": "adult"}
        )
        for index in range(4):
            turn = store.begin_turn(store.active(), f"Question {index}", "test-model")
            store.finish_turn(turn, f"Answer {index}", [])
        server.load_conversation(store.active())
        self.fake.answer.return_value = ("Current answer", None)
        self.post("/api/chat/send", {"question": "Continue", "model": "test-model"})
        self.assertEqual(self.wait()["phase"], "done")
        self.wait_for_summary()
        self.fake.answer.assert_called_once()
        self.assertIsNone(store.summary(store.active()))

    def test_follow_up_finishes_while_the_previous_summary_is_running(self):
        store = server.DATA
        store.patch_settings(
            {
                "contextMaxMessages": 2,
                "topicsEnabled": False,
                "onlineAccess": "adult",
                "chatgptBackgroundConsent": True,
            }
        )
        identifier = store.active()
        for index in range(4):
            turn = store.begin_turn(identifier, f"Question {index}", "test-model")
            store.finish_turn(turn, f"Answer {index}", [])
        server.load_conversation(identifier)
        summary_started = threading.Event()
        release_summary = threading.Event()
        old_summary_finished = threading.Event()
        first_cancel = None
        refresh = server.refresh_conversation_summary

        def refresh_summary(*args):
            try:
                refresh(*args)
            finally:
                if args[5] is first_cancel:
                    old_summary_finished.set()

        def answer(model, history, delta, **options):
            nonlocal first_cancel
            if "task_instructions" not in options:
                return "Current answer", None
            if first_cancel is None:
                first_cancel = options["cancel_event"]
                summary_started.set()
                release_summary.wait(5)
                return "Obsolete summary", None
            return "Fresh summary", None

        self.fake.answer.side_effect = answer
        with patch.object(server, "refresh_conversation_summary", side_effect=refresh_summary):
            try:
                self.post("/api/chat/send", {"question": "Continue", "model": "test-model"})
                self.assertTrue(summary_started.wait(2))
                self.assertEqual(self.wait()["phase"], "done")
                self.assertEqual(store.history(identifier)[-1]["content"], "Current answer")
                self.assertIsNone(store.summary(identifier))

                self.post("/api/chat/send", {"question": "Follow-up", "model": "test-model"})
                self.assertEqual(self.wait()["phase"], "done")
                self.assertTrue(first_cancel.is_set())
                self.assertFalse(old_summary_finished.is_set())
                self.wait_for_summary()
            finally:
                release_summary.set()
                if summary_started.is_set():
                    self.assertTrue(old_summary_finished.wait(2))
        self.assertEqual(store.summary(identifier)["content"], "Fresh summary")

    def test_rebuild_summary_preserves_recent_history_and_uses_selected_model(self):
        server.DATA.patch_settings({"contextMaxMessages": 2})
        for index in range(3):
            turn = server.DATA.begin_turn(
                server.DATA.active(), "Question " + str(index), "test-model"
            )
            server.DATA.finish_turn(turn, "Answer " + str(index), [])
        original = server.DATA.history(server.DATA.active())
        self.fake.answer.return_value = ("Rebuilt summary [1]", None)
        _, result = self.post(
            "/api/chat/summary/rebuild", {"id": server.DATA.active(), "model": "test-model"}
        )
        self.assertEqual(len(result["summary"]["message_ids"]), 4)
        self.assertEqual(server.DATA.history(server.DATA.active()), original)
        self.assertIn("task_instructions", self.fake.answer.call_args.kwargs)

    def test_google_calendar_roles_are_applied_to_the_sidebar_and_upcoming_routes(self):
        connection = Mock(lock=threading.RLock())
        connection.connection_id.return_value = "a" * 32
        agenda = connection.agenda.return_value
        today = server.date(2026, 12, 2)
        event = {"id": "sample", "start": today, "end": today.replace(day=3), "summary": "Sample"}
        agenda.calendars.return_value = [{"id": "selected", "summary": "Personal"}]
        agenda.iter_events.return_value = iter([event])
        agenda.events.side_effect = lambda calendar, *_: {
            "names": [{**event, "summary": "Blanka"}],
            "holidays": [],
            "selected": [event],
        }[calendar]
        selection = {
            "connectionId": "a" * 32,
            "calendarColors": {"selected": "#f97316"},
            "calendarIds": ["selected"],
            "holidayCalendarIds": ["holidays"],
            "nameDayCalendarIds": ["names"],
            "taskListIds": [],
        }
        with patch.object(server, "GOOGLE_CONNECTION", connection):
            self.assertEqual(self.post("/api/google-agenda/selection", selection), (200, selection))
            code, result = self.post(
                "/api/google-agenda/events",
                {"today": today.isoformat(), "sidebar": True, "timeZone": "Europe/Prague"},
            )
            self.assertEqual(code, 200)
            self.assertEqual(
                result["events"][0]["calendars"], [{"name": "Personal", "color": "#f97316"}]
            )
            self.assertEqual(result["nameDays"], ["Blanka"])
            self.assertEqual(result["holidays"], [])
            agenda.events.reset_mock()
            code, result = self.post("/api/google-agenda/events", {"today": today.isoformat()})
            self.assertEqual(code, 200)
            self.assertEqual([row["title"] for row in result["events"]], ["Sample"])
            self.assertEqual(agenda.events.call_args.args[0], "selected")
            agenda.events.assert_called_once()

    def test_calendar_mcp_is_available_in_a_regular_chat(self):
        connection = Mock(lock=threading.RLock())
        connection.connection_id.return_value = "a" * 32
        agenda = connection.agenda.return_value
        start = server.datetime(2026, 12, 3, 9, tzinfo=server.timezone.utc)
        agenda.events.return_value = [
            {"id": "meeting", "summary": "Review", "start": start, "end": start}
        ]
        server.DATA.patch_settings(
            {
                "googleAgendaSources": {
                    "connectionId": "a" * 32,
                    "calendarIds": ["selected"],
                    "taskListIds": [],
                }
            }
        )

        def answer(_model, _history, on_delta, *, mcp_tools, **kwargs):
            self.assertEqual(kwargs["client_clock"]["timezone"], "Europe/Prague")
            result = json.loads(
                mcp_tools.execute(
                    {
                        "name": "list_calendar_events",
                        "arguments": '{"date":"2026-12-03","time_zone":"Europe/Prague"}',
                    }
                )
            )
            text = result["events"][0]["title"]
            on_delta(text)
            return text, None

        self.fake.answer.side_effect = answer
        with patch.object(server, "GOOGLE_CONNECTION", connection):
            code, _ = self.post(
                "/api/chat/send",
                {
                    "question": "Co mám zítra v kalendáři?",
                    "model": "test-model",
                    "client_clock": {
                        "timezone": "Europe/Prague",
                        "offset_minutes": 60,
                        "utc": "2026-12-02T12:00:00Z",
                    },
                },
            )
            self.assertEqual(code, 202)
            state = self.wait()
        self.assertEqual(state["phase"], "done")
        self.assertEqual(state["history"][-1]["content"], "Review")
        self.assertEqual(agenda.events.call_args.args[0], "selected")

    def test_next_week_calendar_question_reads_all_seven_days_without_the_model(self):
        connection = Mock(lock=threading.RLock())
        connection.connection_id.return_value = "a" * 32
        agenda = connection.agenda.return_value
        start = server.datetime(2026, 12, 2, 9, tzinfo=server.timezone.utc)
        agenda.events.return_value = [
            {"id": "wednesday", "summary": "Review", "start": start, "end": start},
            {
                "id": "saturday",
                "summary": "Weekend",
                "start": start.replace(day=5),
                "end": start.replace(day=5),
            },
            {
                "id": "later",
                "summary": "Outside",
                "start": start.replace(day=7),
                "end": start.replace(day=7),
            },
        ]
        server.DATA.patch_settings(
            {
                "llmEnabled": False,
                "googleAgendaSources": {
                    "connectionId": "a" * 32,
                    "calendarIds": ["selected"],
                    "taskListIds": [],
                },
            }
        )
        with patch.object(server, "GOOGLE_CONNECTION", connection):
            code, _ = self.post(
                "/api/chat/send",
                {
                    "question": "co mám na příští týden v kalendáři?",
                    "client_clock": {
                        "timezone": "Europe/Prague",
                        "offset_minutes": 60,
                        "utc": "2026-11-27T22:27:00Z",
                    },
                },
            )
            self.assertEqual(code, 202)
            state = self.wait()
        self.assertEqual(state["phase"], "done")
        reply = state["history"][-1]["content"]
        for expected in ("30. 11. 2026", "6. 12. 2026", "Review", "Weekend"):
            self.assertIn(expected, reply)
        self.assertNotIn("Outside", reply)
        self.fake.answer.assert_not_called()
        self.assertEqual(agenda.events.call_count, 1)

    def test_daily_briefing_chat_and_automatic_playback_work_without_a_model(self):
        connection = Mock(lock=threading.RLock())
        connection.connection_id.return_value = "b" * 32
        agenda = connection.agenda.return_value
        today = server.date(2026, 12, 9)
        agenda.events.side_effect = lambda calendar, *_: [
            {
                "id": calendar,
                "summary": {"events": "Conference", "names": "Vratislav"}[calendar],
                "start": today,
                "end": today + timedelta(days=1),
            }
        ]
        agenda.open_tasks.return_value = [
            {"title": "Call the dentist", "due": today},
            {"title": "Read the article", "due": None},
        ]
        server.DATA.patch_settings(
            {
                "llmEnabled": False,
                "weatherEnabled": False,
                "googleAgendaSources": {
                    "connectionId": "b" * 32,
                    "calendarIds": ["events"],
                    "nameDayCalendarIds": ["names"],
                    "taskListIds": ["inbox"],
                },
            }
        )
        clock = {
            "timezone": "Europe/Prague",
            "offset_minutes": 60,
            "utc": "2026-12-08T23:30:00Z",
        }
        route = "/api/daily-briefing"
        with patch.object(server, "GOOGLE_CONNECTION", connection):
            with urlopen(self.url + route) as response:
                status = json.load(response)
            self.assertTrue(status["calendar"])
            self.assertTrue(status["tasks"])
            with self.assertRaises(HTTPError) as error:
                self.post(route, {"client_clock": clock}, token=False)
            self.assertEqual(error.exception.code, 403)
            error.exception.close()
            self.assertEqual(
                self.post(
                    "/api/chat/send",
                    {
                        "question": "Miko, přečti mi přehled dne.",
                        "client_clock": clock,
                        "local_only": True,
                    },
                )[0],
                202,
            )
            state = self.wait()
            self.assertEqual(state["phase"], "done")
            for entry in (
                "9. prosince",
                "Vratislav",
                "celý den",
                "Conference",
                "Call the dentist",
                "Read the article",
            ):
                self.assertIn(entry, state["history"][-1]["content"])
            self.fake.answer.assert_not_called()
            _, first = self.post(route, {"client_clock": clock})
            self.assertEqual(first["date"], "2026-12-09")
            self.assertTrue(first["claim"])
            self.assertNotIn("claim", self.post(route, {"client_clock": clock})[1])
            self.assertEqual(
                self.post(
                    route,
                    {
                        "date": first["date"],
                        "token": first["claim"],
                        "action": "release",
                    },
                )[1],
                {"updated": True},
            )
            _, second = self.post(route, {"client_clock": clock})
            self.assertNotEqual(first["claim"], second["claim"])
            self.assertEqual(
                self.post(
                    route,
                    {
                        "date": second["date"],
                        "token": second["claim"],
                        "action": "played",
                    },
                )[1],
                {"updated": True},
            )
            self.assertTrue(self.post(route, {"client_clock": clock})[1]["played"])

    def test_calendar_weekends_chat_lists_two_weekends_without_weekday_events(self):
        connection = Mock(lock=threading.RLock())
        connection.connection_id.return_value = "a" * 32
        agenda = connection.agenda.return_value
        start = server.datetime(2026, 12, 2, 9, tzinfo=server.timezone.utc)
        agenda.events.return_value = [
            {"id": "weekday", "summary": "Weekday meeting", "start": start, "end": start},
            {
                "id": "saturday",
                "summary": "Weekend meeting",
                "start": start.replace(day=5),
                "end": start.replace(day=5),
            },
        ]
        server.DATA.patch_settings(
            {
                "googleAgendaSources": {
                    "connectionId": "a" * 32,
                    "calendarIds": ["selected"],
                    "taskListIds": [],
                }
            }
        )
        with patch.object(server, "GOOGLE_CONNECTION", connection):
            code, _ = self.post(
                "/api/chat/send",
                {
                    "question": "A tento víkend. nebo příští víkend. něco v kalendáři mám?",
                    "client_clock": {
                        "timezone": "Europe/Prague",
                        "offset_minutes": 60,
                        "utc": "2026-11-27T23:40:00Z",
                    },
                },
            )
            self.assertEqual(code, 202)
            state = self.wait()
        self.assertEqual(state["phase"], "done")
        reply = state["history"][-1]["content"]
        for expected in (
            "28. 11. 2026 do 29. 11. 2026",
            "5. 12. 2026 do 6. 12. 2026",
            "Weekend meeting",
        ):
            self.assertIn(expected, reply)
        self.assertNotIn("Weekday meeting", reply)
        self.fake.answer.assert_not_called()
        self.assertEqual(agenda.events.call_count, 2)

    def test_complete_reply_and_followup_history(self):
        seen_history = []

        def answer(
            model,
            history,
            on_delta,
            cancel_event=None,
            profile=None,
            persona=None,
            local_tools=None,
        ):
            self.assertEqual(
                local_tools.names,
                {
                    "create_reminder",
                    "link_knowledge",
                    "list_reminders",
                    "save_memory",
                    "set_knowledge_bubble",
                },
            )
            seen_history.append([dict(item) for item in history])
            on_delta("Dobrý ")
            on_delta("den.")
            return "Dobrý den.", None

        self.fake.answer.side_effect = answer
        code, _ = self.post("/api/chat/send", {"question": "Ahoj", "model": "test-model"})
        self.assertEqual(code, 202)
        state = self.wait()
        self.assertEqual(state["phase"], "done")
        self.assertEqual(state["question_created_at"], state["saved_messages"][0]["created_at"])
        self.assertEqual(state["answer_created_at"], state["saved_messages"][1]["created_at"])
        self.assertTrue(state["answer_created_at"].endswith("+00:00"))
        self.assertEqual(
            state["history"],
            [{"role": "user", "content": "Ahoj"}, {"role": "assistant", "content": "Dobrý den."}],
        )
        self.post("/api/chat/send", {"question": "Jak se máš?", "model": "test-model"})
        self.assertEqual(self.wait()["phase"], "done")
        sent_history = seen_history[1]
        self.assertEqual(len(sent_history), 3)
        self.assertEqual(sent_history[2]["content"], "Jak se máš?")

    def test_failed_reply_is_not_committed(self):
        from mika.chatgpt import ConnectionError

        def fail(
            model,
            history,
            on_delta,
            cancel_event=None,
            profile=None,
            persona=None,
            local_tools=None,
        ):
            on_delta("Nedokončený text")
            raise ConnectionError("Interrupted connection")

        self.fake.answer.side_effect = fail
        self.post("/api/chat/send", {"question": "Ahoj", "model": "test-model"})
        state = self.wait()
        self.assertEqual(state["phase"], "error")
        self.assertEqual(state["history"], [])
        self.assertEqual(state["text"], "Nedokončený text")
        self.post("/api/chat/reset", {})
        self.assertEqual(self.wait()["phase"], "idle")

    def test_web_sources_preserved_but_not_sent_as_api_history_fields(self):
        calls = []

        def answer(
            model,
            history,
            on_delta,
            cancel_event=None,
            web_search=False,
            on_web=None,
            location=None,
            profile=None,
            persona=None,
            local_tools=None,
        ):
            calls.append(history)
            self.assertTrue(web_search)
            self.assertEqual(location, {"mode": "static", "text": "Brno"})
            on_web({"state": "searching"})
            on_web(
                {
                    "annotations": [
                        {
                            "type": "url_citation",
                            "url": "https://example.com/weather",
                            "title": "Počasí",
                        },
                        {
                            "type": "url_citation",
                            "url": "https://example.com/weather",
                            "title": "Duplicate",
                        },
                        {"url": "javascript:alert(1)"},
                        {"url": "https://[malformed"},
                        {"url": "https://user:password@example.com"},
                    ]
                }
            )
            on_delta("Ověřená odpověď.")
            return "Ověřená odpověď.", None

        self.fake.answer.side_effect = answer
        for question in ("Počasí?", "A zítra?"):
            self.post(
                "/api/chat/send",
                {
                    "question": question,
                    "model": "test-model",
                    "web_search": True,
                    "location": {"mode": "static", "text": "Brno"},
                },
            )
            state = self.wait()
            self.assertEqual(state["phase"], "done")
            self.assertEqual(
                state["sources"], [{"url": "https://example.com/weather", "title": "Počasí"}]
            )
            self.assertEqual(state["history"][-1]["sources"], state["sources"])
        self.assertEqual(set(calls[-1][1]), {"role", "content"})

    def test_saved_chat_management_and_resume(self):
        self.fake.answer.return_value = ("Uložená odpověď.", None)
        self.post("/api/chat/send", {"question": "Uložená otázka", "model": "test-model"})
        first = self.wait()
        identifier = first["conversation_id"]
        self.post("/api/chat/reset", {})
        self.assertNotEqual(server.CHAT["conversation_id"], identifier)
        self.post("/api/chat/rename", {"id": identifier, "title": "Moje historie"})
        with urlopen(self.url + "/api/chat/conversations") as response:
            entries = json.load(response)["conversations"]
        self.assertEqual(
            next(c for c in entries if c["id"] == identifier)["title"], "Moje historie"
        )
        self.post("/api/chat/open", {"id": identifier})
        self.assertEqual(server.CHAT["history"], first["history"])
        # Simulate restarting the storage and restoring the last active chat.
        server.DATA = server.Store(server.DATA.directory)
        server.CHAT.pop("conversation_id")
        with urlopen(self.url + "/api/chat/status") as response:
            resumed = json.load(response)
        self.assertEqual(resumed["conversation_id"], identifier)
        self.assertEqual(resumed["history"], first["history"])
        for format in ("json", "md"):
            with urlopen(
                self.url + f"/api/chat/export?id={identifier}&format={format}"
            ) as response:
                self.assertIn("Uložená odpověď.", response.read().decode())
        self.post("/api/chat/delete", {"id": identifier})
        self.assertNotEqual(server.CHAT["conversation_id"], identifier)
        with self.assertRaises(HTTPError):
            self.post("/api/chat/open", {"id": identifier})

    def test_removed_settings_import_route_is_unavailable(self):
        with self.assertRaises(HTTPError) as error:
            self.post("/api/settings/migrate", {"values": {"speechSpeed": "0.5"}})
        self.assertEqual(error.exception.code, 404)
        self.assertEqual(server.DATA.settings()["values"], {})

    def test_shared_settings_and_csrf(self):
        self.post("/api/settings", {"values": {"speechSpeed": "1.15", "staticLocation": "Brno"}})
        self.post("/api/settings", {"values": {"device": "cpu"}})
        self.post("/api/settings", {"values": {"themeColor": "gray"}})
        self.post("/api/settings", {"values": {"themeColor": "turquoise"}})
        with urlopen(self.url + "/api/settings") as response:
            settings = json.load(response)
        self.assertEqual(settings["defaults"], server.DATA.defaults["settings"])
        self.assertEqual(settings["deviceDefaults"], server.DATA.defaults["device"])
        self.assertEqual(
            settings["values"],
            {
                "speechSpeed": "1.15",
                "staticLocation": "Brno",
                "device": "cpu",
                "themeColor": "turquoise",
            },
        )
        with self.assertRaises(HTTPError) as error:
            self.post("/api/settings", {"values": {"device": "cuda"}}, token=False)
        self.assertEqual(error.exception.code, 403)
        self.post("/api/settings", {"values": {"microphone": "shared-microphone"}})
        with urlopen(self.url + "/api/settings") as response:
            self.assertEqual(json.load(response)["values"]["microphone"], "shared-microphone")

    def test_remark_library_settings_roundtrip(self):
        remark = json.loads(json.dumps(server.DATA.defaults["settings"]["remarkLibrary"][0]))
        remark["id"] = "custom-remark"
        remark["text"] = {"cs": "Moje vlastní hláška.", "en": "My custom remark."}
        self.post("/api/settings", {"values": {"remarkLibrary": [remark]}})
        with urlopen(self.url + "/api/settings") as response:
            settings = json.load(response)
        self.assertEqual(settings["values"]["remarkLibrary"], [remark])
        with self.assertRaises(HTTPError) as error:
            self.post("/api/settings", {"values": {"remarkLibrary": [remark, remark]}})
        self.assertEqual(error.exception.code, 400)
        self.assertEqual(server.DATA.effective_settings()["remarkLibrary"], [remark])
        self.post("/api/settings", {"values": {"remarkLibrary": []}})
        self.assertEqual(server.DATA.effective_settings()["remarkLibrary"], [])

    def test_attachment_and_browser_clock_roundtrip(self):
        received = []

        def answer(
            model,
            history,
            on_delta,
            cancel_event=None,
            client_clock=None,
            profile=None,
            persona=None,
            local_tools=None,
        ):
            received.append((history, client_clock))
            return "Přečteno.", None

        self.fake.answer.side_effect = answer
        self.post(
            "/api/chat/send",
            {
                "question": "",
                "model": "test-model",
                "attachments": [
                    {
                        "name": "poznámka.txt",
                        "data": base64.b64encode("Poznámka s češtinou".encode()).decode(),
                    }
                ],
                "client_clock": {
                    "utc": "2026-11-05T23:30:00Z",
                    "offset_minutes": 840,
                    "timezone": "Pacific/Kiritimati",
                },
            },
        )
        state = self.wait()
        self.assertEqual(state["phase"], "done")
        self.assertIn("Poznámka s češtinou", received[0][0][-1]["content"][1]["text"])
        self.assertTrue(received[0][1]["local"].startswith("2026-11-06T13:30"))
        attached = state["saved_messages"][0]["attachments"][0]
        with urlopen(self.url + "/api/chat/attachment?id=" + attached["id"]) as response:
            self.assertEqual(response.read(), "Poznámka s češtinou".encode())
            self.assertIn("filename*=", response.headers["Content-Disposition"])
        self.post("/api/chat/send", {"question": "Co bylo v příloze?", "model": "test-model"})
        self.assertEqual(self.wait()["phase"], "done")
        self.assertIsInstance(
            received[-1][0][0]["content"],
            list,
            "A followup must still include the original attachment",
        )
        self.post("/api/chat/delete", {"id": state["conversation_id"]})
        with self.assertRaises(HTTPError):
            urlopen(self.url + "/api/chat/attachment?id=" + attached["id"])

    def test_generated_artifact_is_downloadable_and_resumes(self):
        text = "Připravuji výsledek.\n````file:vysledek.csv\nměsto,teplota\nBrno,9\n````\n"
        self.fake.answer.return_value = (text, None)
        self.post("/api/chat/send", {"question": "Vytvoř CSV", "model": "test-model"})
        state = self.wait()
        self.assertEqual(state["phase"], "done")
        output = state["saved_messages"][-1]["attachments"][0]
        self.assertEqual(output["direction"], "output")
        with urlopen(self.url + "/api/chat/attachment?id=" + output["id"]) as response:
            self.assertEqual(response.read(), "město,teplota\nBrno,9\n".encode())
        self.post("/api/chat/open", {"id": state["conversation_id"]})
        self.assertEqual(server.CHAT["saved_messages"][-1]["attachments"][0]["id"], output["id"])

    def test_profile_applies_to_new_chats_and_can_be_disabled(self):
        seen = []

        def answer(
            model,
            history,
            on_delta,
            cancel_event=None,
            profile=None,
            persona=None,
            local_tools=None,
        ):
            seen.append((profile, persona))
            return "Testovací odpověď.", None

        self.fake.answer.side_effect = answer
        self.post(
            "/api/settings",
            {
                "values": {
                    "profileEnabled": True,
                    "profileName": "Anno",
                    "profileAddress": "informal",
                    "assistantEnabled": True,
                    "assistantName": "Mika",
                }
            },
        )
        for _ in range(2):
            self.post("/api/chat/reset", {})
            self.post("/api/chat/send", {"question": "Jak mě oslovíš?", "model": "test-model"})
            self.assertEqual(self.wait()["phase"], "done")
        self.assertEqual(
            seen,
            [
                (
                    {
                        "address": "Anno",
                        "form_of_address": "informal",
                        "language": "Czech",
                        "user_gender": "Use masculine grammatical forms when addressing the user.",
                    },
                    {
                        "name": "Mika",
                        "self_expression": "Use feminine grammatical forms when speaking about yourself.",
                    },
                )
            ]
            * 2,
        )
        self.post("/api/settings", {"values": {"profileEnabled": False}})
        self.post("/api/chat/send", {"question": "Bez profilu", "model": "test-model"})
        self.assertEqual(self.wait()["phase"], "done")
        self.assertEqual(
            seen[-1],
            (
                {"language": "Czech"},
                {
                    "name": "Mika",
                    "self_expression": "Use feminine grammatical forms when speaking about yourself.",
                },
            ),
        )
        self.post("/api/settings", {"values": {"assistantEnabled": False}})
        self.post("/api/chat/send", {"question": "Bez postavy", "model": "test-model"})
        self.assertEqual(self.wait()["phase"], "done")
        self.assertEqual(seen[-1], ({"language": "Czech"}, None))

    def test_interrupt_discards_partial_and_accepts_next_question(self):
        started = threading.Event()

        def interrupted(
            model,
            history,
            on_delta,
            cancel_event=None,
            profile=None,
            persona=None,
            local_tools=None,
        ):
            on_delta("Část původní odpovědi")
            started.set()
            self.assertTrue(cancel_event.wait(2))
            # Even a late successful return must never commit a cancelled turn.
            return "Pozdní původní odpověď", None

        self.fake.answer.side_effect = interrupted
        self.post("/api/chat/send", {"question": "Původní otázka", "model": "test-model"})
        self.assertTrue(started.wait(1))
        self.post("/api/chat/interrupt", {})
        for _ in range(100):
            with urlopen(self.url + "/api/chat/status") as response:
                state = json.load(response)
            if state["phase"] == "cancelled":
                break
            time.sleep(0.01)
        self.assertEqual(state["phase"], "cancelled")
        self.assertEqual(state["history"], [])
        for _ in range(100):
            if not server.CHAT_LOCK.locked():
                break
            time.sleep(0.01)

        def reply(
            model,
            history,
            on_delta,
            cancel_event=None,
            profile=None,
            persona=None,
            local_tools=None,
        ):
            self.assertFalse(cancel_event.is_set())
            on_delta("Nová odpověď")
            return "Nová odpověď", None

        self.fake.answer.side_effect = reply
        self.post("/api/chat/send", {"question": "Nová otázka", "model": "test-model"})
        state = self.wait()
        self.assertEqual(state["phase"], "done")
        self.assertEqual(state["history"][0]["content"], "Nová otázka")
        self.assertEqual(len(state["history"]), 2)


if __name__ == "__main__":
    unittest.main()
