"""Local Home Assistant Assist MCP transport and Windows-protected connection settings."""

from mika.config_defaults import load_defaults
from copy import deepcopy
import json
from pathlib import Path
import re
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit, urlunsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler, ProxyHandler

from jsonschema import Draft202012Validator
from referencing import Registry
from mika.chatgpt import ConnectionError, RequestCancelled, protect, write_atomic

MAX_BYTES = 1_000_000
NAMESPACE = "home_assistant"
POWER_TOOLS = {
    "HassTurnOff",
    "HassTurnOn",
    "intent__HassTurnOff",
    "intent__HassTurnOn",
}
POWER_SCOPE = (
    ' For lights in a room, provide the room as area and ["light"] as domain. '
    "For other groups, provide the area or floor and exactly one device domain. "
    "Omit name for a group. Use name only for a single named device. "
    "Never infer that all device domains in an area are requested."
)


def endpoint(value):
    if not isinstance(value, str) or len(value) > 2048 or any(ord(c) < 33 for c in value):
        raise ValueError("Enter a valid Home Assistant HTTP or HTTPS URL.")
    try:
        url = urlsplit(value)
        port = url.port
    except ValueError:
        raise ValueError("Enter a valid Home Assistant URL.") from None
    if (
        url.scheme not in ("http", "https")
        or not url.hostname
        or url.username
        or url.password
        or url.query
        or url.fragment
        or port == 0
    ):
        raise ValueError("Use a Home Assistant URL without credentials, query, or fragment.")
    path = url.path.rstrip("/")
    if path not in ("", "/api/mcp", "/api/mcp/assist"):
        raise ValueError("Use the Home Assistant base URL or its /api/mcp/assist endpoint.")
    return urlunsplit((url.scheme, url.netloc, "/api/mcp/assist", "", ""))


class ConnectionSettings:
    def __init__(self, directory):
        self.path = Path(directory) / "home-assistant.dpapi"
        self.lock = threading.RLock()

    def snapshot(self):
        with self.lock:
            if not self.path.exists():
                return load_defaults()["homeAssistant"]
            try:
                value = json.loads(protect(self.path.read_bytes(), decrypt=True))
                if (
                    not isinstance(value, dict)
                    or not isinstance(value.get("token"), str)
                    or type(value.get("enabled")) is not bool
                ):
                    raise ValueError()
                value["url"] = endpoint(value["url"])
                return value
            except Exception:
                raise ConnectionError(
                    "Could not open the saved Home Assistant connection with this Windows user."
                ) from None

    def public_status(self):
        value = self.snapshot()
        return {"url": value["url"], "enabled": value["enabled"], "has_token": bool(value["token"])}

    def save(self, value):
        with self.lock:
            if not isinstance(value, dict) or set(value) - {"url", "token", "enabled"}:
                raise ValueError("Invalid Home Assistant settings.")
            current = self.snapshot()
            url = endpoint(value.get("url", current["url"]))
            token = value.get("token", "")
            enabled = value.get("enabled", current["enabled"])
            if not isinstance(token, str) or len(token) > 8192 or any(ord(c) < 33 for c in token):
                raise ValueError("Invalid Home Assistant access token.")
            if type(enabled) is not bool:
                raise ValueError("Invalid Home Assistant enabled value.")
            if not token and current["url"] and url != current["url"]:
                raise ValueError("Enter a new token when changing the Home Assistant address.")
            token = token or current["token"]
            if not token:
                raise ValueError("Enter a Home Assistant long-lived access token.")
            write_atomic(
                self.path,
                protect(json.dumps({"url": url, "token": token, "enabled": enabled}).encode()),
            )
            return self.public_status()

    def delete(self):
        with self.lock:
            self.path.unlink(missing_ok=True)
            return self.public_status()


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def cancelled(event):
    if event is not None and event.is_set():
        raise RequestCancelled(
            "The response was interrupted. An already submitted home action may still finish."
        )


class AssistClient:
    """A reusable Streamable HTTP MCP session; no action retries."""

    def __init__(self, settings, cancel_event=None):
        self.url = endpoint(settings["url"])
        self.token = settings["token"]
        self.timeout = settings.get("timeoutSeconds", 20)
        self.cancel_event = cancel_event
        self.session = None
        self.version = "2025-06-18"
        self.sequence = 0
        self.tools = {}
        # A local token must never follow a redirect or a system HTTP proxy.
        self.opener = build_opener(ProxyHandler({}), NoRedirect())

    def close(self):
        if self.session:
            try:
                req = Request(
                    self.url,
                    method="DELETE",
                    headers={
                        "Authorization": "Bearer " + self.token,
                        "Mcp-Session-Id": self.session,
                        "MCP-Protocol-Version": self.version,
                    },
                )
                with self.opener.open(req, timeout=3):
                    pass
            except Exception:
                pass
            self.session = None

    def rpc(self, method, params=None, notification=False):
        cancelled(self.cancel_event)
        self.sequence += 1
        identifier = self.sequence
        payload = {"jsonrpc": "2.0", "method": method}
        if not notification:
            payload["id"] = identifier
        if params is not None:
            payload["params"] = params
        headers = {
            "Authorization": "Bearer " + self.token,
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        }
        if method != "initialize":
            headers["MCP-Protocol-Version"] = self.version
        if self.session:
            headers["Mcp-Session-Id"] = self.session
        try:
            req = Request(
                self.url, data=json.dumps(payload).encode(), headers=headers, method="POST"
            )
            with self.opener.open(req, timeout=self.timeout) as response:
                session = response.headers.get("Mcp-Session-Id")
                if session:
                    if len(session) > 512 or any(not 32 <= ord(c) < 127 for c in session):
                        raise ConnectionError("Home Assistant returned an invalid MCP session.")
                    self.session = session
                if notification and response.status in (200, 202, 204):
                    return {}
                kind = response.headers.get_content_type()
                if kind == "application/json":
                    raw = response.read(MAX_BYTES + 1)
                    if len(raw) > MAX_BYTES:
                        raise ConnectionError("The Home Assistant MCP response is too large.")
                    message = json.loads(raw)
                elif kind == "text/event-stream":
                    message = self.read_sse(response, identifier)
                else:
                    raise ConnectionError(
                        "Home Assistant did not return an MCP response. Check the address."
                    )
            if (
                not isinstance(message, dict)
                or message.get("id") != identifier
                or message.get("jsonrpc") != "2.0"
            ):
                raise ConnectionError("Home Assistant returned an invalid MCP response.")
            if "error" in message:
                raise ConnectionError(
                    "Home Assistant rejected the MCP request. Check its configuration and permissions."
                )
            result = message.get("result")
            if not isinstance(result, dict):
                raise ConnectionError("Home Assistant returned an invalid MCP result.")
            return result
        except HTTPError as exc:
            code = exc.code
            exc.close()
            hint = {
                401: "Check the access token.",
                403: "Check the user permissions.",
                404: "Check that MCP and its Assist endpoint are enabled.",
            }.get(code, "Check the MCP address and connection.")
            raise ConnectionError(f"Home Assistant MCP returned HTTP {code}. {hint}") from None
        except (URLError, OSError, TimeoutError):
            raise ConnectionError(
                "Could not reach Home Assistant MCP. An action already sent may have completed; check its state before retrying."
            ) from None
        except (ValueError, TypeError):
            raise ConnectionError("Home Assistant returned invalid MCP data.") from None

    def read_sse(self, response, identifier):
        total = 0
        lines = []
        while True:
            cancelled(self.cancel_event)
            raw = response.readline(MAX_BYTES + 1)
            if not raw:
                raise ConnectionError(
                    "Home Assistant closed the MCP stream before returning a result."
                )
            total += len(raw)
            if total > MAX_BYTES:
                raise ConnectionError("The Home Assistant MCP response is too large.")
            line = raw.decode("utf-8").rstrip("\r\n")
            if not line and lines:
                message = json.loads("\n".join(lines))
                lines = []
                if isinstance(message, dict) and message.get("id") == identifier:
                    return message
            elif line.startswith("data:"):
                lines.append(line[5:].lstrip(" "))

    def discover(self):
        self.tools = {}
        initialized = self.rpc(
            "initialize",
            {
                "protocolVersion": self.version,
                "capabilities": {},
                "clientInfo": {"name": "mika", "version": "0.1.0"},
            },
        )
        self.version = initialized.get("protocolVersion")
        if self.version not in ("2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25"):
            raise ConnectionError("Home Assistant negotiated an unsupported MCP version.")
        self.rpc("notifications/initialized", notification=True)
        cursor = None
        for _ in range(8):
            result = self.rpc("tools/list", {"cursor": cursor} if cursor else {})
            tools = result.get("tools")
            if not isinstance(tools, list):
                raise ConnectionError("Home Assistant returned an invalid tool catalog.")
            for tool in tools:
                if (
                    not isinstance(tool, dict)
                    or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", tool.get("name", ""))
                    or tool["name"] in self.tools
                    or len(self.tools) >= 100
                ):
                    raise ConnectionError("Home Assistant returned an unsupported tool catalog.")
                schema = tool.get("inputSchema", {})
                if not isinstance(schema, dict) or schema.get("type") != "object":
                    raise ConnectionError("Home Assistant returned an unsupported tool schema.")
                try:
                    Draft202012Validator.check_schema(schema)
                except Exception:
                    raise ConnectionError(
                        "Home Assistant returned an invalid tool schema."
                    ) from None
                self.tools[tool["name"]] = deepcopy(tool)
            cursor = result.get("nextCursor")
            if not cursor:
                break
        else:
            raise ConnectionError("The Home Assistant tool catalog has too many pages.")
        if not self.tools:
            raise ConnectionError("Home Assistant exposed no Assist tools.")
        return [
            {
                "type": "namespace",
                "name": NAMESPACE,
                "description": "Control exposed Home Assistant devices and read their current state.",
                "tools": [
                    {
                        "type": "function",
                        "name": name,
                        "description": (
                            "Read-only lookup. "
                            if tool.get("annotations", {}).get("readOnlyHint") is True
                            else ""
                        )
                        + tool.get("description", "")[:8000]
                        + (POWER_SCOPE if name in POWER_TOOLS else ""),
                        "parameters": deepcopy(tool["inputSchema"]),
                        "strict": False,
                    }
                    for name, tool in self.tools.items()
                ],
            }
        ]

    def validate_call(self, call):
        if call.get("namespace") != NAMESPACE or call.get("name") not in self.tools:
            raise ConnectionError("The model requested a home tool that was not offered.")
        try:
            arguments = json.loads(call.get("arguments", ""))
            if not isinstance(arguments, dict):
                raise ValueError()
            # An empty registry refuses remote schema references instead of fetching them.
            Draft202012Validator(
                self.tools[call["name"]]["inputSchema"], registry=Registry()
            ).validate(arguments)
        except Exception:
            raise ConnectionError(
                "The home tool arguments did not match its schema; the action was not sent."
            ) from None
        if call["name"] in POWER_TOOLS:
            name = arguments.get("name")
            domains = arguments.get("domain")
            location = arguments.get("area") or arguments.get("floor")
            if isinstance(domains, str):
                domains = [domains]
            named_device = isinstance(name, str) and bool(name.strip())
            single_domain = (
                isinstance(domains, list)
                and len(domains) == 1
                and isinstance(domains[0], str)
                and bool(domains[0].strip())
            )
            scoped_group = single_domain and isinstance(location, str) and bool(location.strip())
            if ((domains is not None or location) and not single_domain) or not (
                named_device or scoped_group
            ):
                raise ConnectionError(
                    "The power command needs a device name or an area or floor with one device domain."
                )
        return arguments

    def execute(self, call):
        arguments = self.validate_call(call)
        cancelled(self.cancel_event)
        result = self.rpc("tools/call", {"name": call["name"], "arguments": arguments})
        if (
            result.get("isError")
            and self.tools[call["name"]].get("annotations", {}).get("readOnlyHint") is not True
        ):
            raise ConnectionError(
                "Home Assistant reported a tool error. Check the device state before retrying."
            )
        # Never pass the credential back to the language model, even if echoed by a server.
        return (
            json.dumps(result, ensure_ascii=False).replace(self.token, "[redacted]")
            if self.token
            else json.dumps(result)
        )


class AssistConnectionCache:
    """Prepare sessions off the chat path and lend them to one turn at a time."""

    def __init__(self):
        self.lock = threading.Lock()
        self.key = None
        self.entry = None
        self.pending = False
        self.retry_at = 0
        self.generation = 0

    @staticmethod
    def _close(entry):
        if entry and not entry["borrowed"]:
            threading.Thread(target=entry["client"].close, daemon=True).start()

    def prepare(self, settings, force=False):
        key = (
            settings["enabled"],
            settings["url"],
            settings["token"],
            settings.get("timeoutSeconds", 20),
        )
        with self.lock:
            if key != self.key or force:
                old = self.entry
                self.key = key
                self.entry = None
                self.pending = False
                self.retry_at = 0
                self.generation += 1
                self._close(old)
            if not settings["enabled"] or self.pending or time.monotonic() < self.retry_at:
                return
            # Refresh tool definitions periodically without blocking the current turn.
            if self.entry and time.monotonic() - self.entry["created"] < 300:
                return
            self.pending = True
            generation = self.generation
            threading.Thread(
                target=self._connect, args=(dict(settings), generation), daemon=True
            ).start()

    def _connect(self, settings, generation):
        client = None
        try:
            client = AssistClient(settings)
            tools = client.discover()
        except Exception:
            if client:
                client.close()
            with self.lock:
                if generation == self.generation:
                    self.pending = False
                    self.retry_at = time.monotonic() + 5
            return
        with self.lock:
            if generation != self.generation:
                self._close({"client": client, "borrowed": False})
                return
            old = self.entry
            self.entry = {
                "client": client,
                "tools": tools,
                "created": time.monotonic(),
                "borrowed": False,
            }
            self.pending = False
            self._close(old)

    def acquire(self, settings, cancel_event=None):
        self.prepare(settings)
        with self.lock:
            entry = self.entry
            key = (
                settings["enabled"],
                settings["url"],
                settings["token"],
                settings.get("timeoutSeconds", 20),
            )
            if self.key != key or not entry or entry["borrowed"] or not settings["enabled"]:
                return None
            entry["borrowed"] = True
            entry["client"].cancel_event = cancel_event
            return entry

    def release(self, entry, failed=False):
        with self.lock:
            entry["borrowed"] = False
            entry["client"].cancel_event = None
            if failed and self.entry is entry:
                self.entry = None
            if self.entry is not entry:
                self._close(entry)

    def close(self):
        with self.lock:
            old = self.entry
            self.entry = None
            self.key = None
            self.generation += 1
            self.pending = False
            self._close(old)
