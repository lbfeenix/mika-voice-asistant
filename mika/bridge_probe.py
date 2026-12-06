"""Opt-in, in-memory MCP Apps probe; never calls the language-model API."""

import json
from pathlib import Path
import secrets
import threading
import time
from urllib.parse import urlparse

from mika.http_requests import discard_small_request_body

ASSETS = Path(__file__).resolve().parents[1] / "web"
RESOURCE = "ui://mika/bridge-probe.html"


class BridgeProbe:
    """Keep one correlated round trip and reject stale or duplicate replies."""

    def __init__(self, clock=time.monotonic):
        self.clock = clock
        self.lock = threading.RLock()
        self.turn = None
        self.enabled = False

    def snapshot(self):
        with self.lock:
            if (
                self.turn
                and self.turn["phase"] in ("queued", "forwarding", "answered")
                and self.clock() - self.turn["started"] > 180
            ):
                self.turn["phase"] = "expired"
            return dict(self.turn) if self.turn else None

    def set_enabled(self, enabled):
        with self.lock:
            self.enabled = enabled
            if (
                not enabled
                and self.turn
                and self.turn["phase"] in ("queued", "forwarding", "answered")
            ):
                self.turn["phase"] = "cancelled"

    def submit(self, text, *, origin="mika"):
        if not isinstance(text, str) or not 0 < len(text.strip()) <= 4000:
            raise ValueError("Enter between 1 and 4000 characters.")
        with self.lock:
            if self.turn and self.turn["phase"] not in ("delivered", "expired", "cancelled"):
                if self.clock() - self.turn["started"] <= 180:
                    raise ValueError("A round trip is already pending. Cancel it first.")
            self.turn = {
                "id": secrets.token_hex(12),
                "question": text.strip(),
                "phase": "queued",
                "started": self.clock(),
                "answer": "",
                "error": "",
                "origin": origin,
                "answer_source": "",
            }
            return dict(self.turn)

    def transition(self, identifier, phase, *, answer="", error="", answer_source=""):
        self.snapshot()
        with self.lock:
            turn = self.turn
            if not turn or turn["id"] != identifier:
                raise ValueError("Unknown round trip.")
            allowed = {
                "forwarding": ("queued",),
                "answered": ("forwarding",),
                "delivered": ("answered",),
                "cancelled": ("queued", "forwarding", "answered"),
            }
            if phase not in allowed or turn["phase"] not in allowed[phase]:
                raise ValueError("Stale or duplicate transition.")
            if phase == "answered":
                if not isinstance(answer, str) or not 0 < len(answer.strip()) <= 8000:
                    raise ValueError("Answer must contain 1 to 8000 characters.")
                turn["answer"] = answer.strip()
                turn["answer_source"] = answer_source
            turn["phase"] = phase
            turn["error"] = str(error)[:500]
            return dict(turn)

    def say(self, text):
        with self.lock:
            if not self.enabled:
                raise ValueError("Enable the local Mika bridge before requesting speech.")
            if not isinstance(text, str) or not 0 < len(text.strip()) <= 8000:
                raise ValueError("Speech text must contain 1 to 8000 characters.")
            turn = self.submit("Message initiated in ChatGPT", origin="chatgpt")
            self.transition(turn["id"], "forwarding")
            return self.transition(
                turn["id"], "answered", answer=text, answer_source="mcp:mika_say"
            )


def tool(name, description, properties, required=(), *, ui=False, app_only=False, read=False):
    metadata = {"ui": {"visibility": ["app"] if app_only else ["model", "app"]}}
    if ui:
        metadata["ui"]["resourceUri"] = RESOURCE
        metadata["openai/ui"] = {"entrypoints": [{"type": "thread"}]}
    return {
        "name": name,
        "description": description,
        "inputSchema": {
            "type": "object",
            "properties": properties,
            "required": list(required),
            "additionalProperties": False,
        },
        "annotations": {
            "readOnlyHint": read,
            "destructiveHint": False,
            "openWorldHint": False,
        },
        "_meta": metadata,
    }


IDENTIFIER = {"type": "string", "minLength": 1, "maxLength": 64}
TOOLS = [
    tool("mika_open_probe", "Open the experimental Mika round-trip panel.", {}, ui=True, read=True),
    tool("mika_pending", "Read the current probe turn.", {}, app_only=True, read=True),
    tool(
        "mika_claim",
        "Claim a queued turn before sending it to the conversation. Never retry automatically.",
        {"id": IDENTIFIER},
        ["id"],
        app_only=True,
    ),
    tool(
        "mika_say",
        "Ask the enabled local Mika to speak text from this ChatGPT conversation. "
        "Use this when the user asks to tell Mika something or have Mika read your answer, "
        "and there is no pending Mika round-trip id. "
        "Call the tool; merely saying you are forwarding does not send anything. "
        "Success queues local speech and does not confirm audible playback.",
        {"text": {"type": "string", "minLength": 1, "maxLength": 8000}},
        ["text"],
    ),
    tool(
        "mika_reply",
        "Return your answer to a Mika probe message. Copy the round-trip id from that message. "
        "This queues text for local speech; it does not confirm audible playback.",
        {"id": IDENTIFIER, "text": {"type": "string", "minLength": 1, "maxLength": 8000}},
        ["id", "text"],
    ),
]


def rpc(probe, request):
    if not isinstance(request, dict) or request.get("jsonrpc") != "2.0":
        return {
            "jsonrpc": "2.0",
            "id": None,
            "error": {"code": -32600, "message": "Invalid request"},
        }
    if "id" not in request:
        return None
    response = {"jsonrpc": "2.0", "id": request["id"]}
    method = request.get("method")
    params = request.get("params", {})
    try:
        if not isinstance(params, dict):
            raise ValueError("Invalid parameters.")
        if method == "initialize":
            requested = params.get("protocolVersion")
            version = (
                requested
                if requested in ("2025-03-26", "2025-06-18", "2025-11-25")
                else "2025-11-25"
            )
            result = {
                "protocolVersion": version,
                "capabilities": {"tools": {}, "resources": {}},
                "serverInfo": {"name": "mika-bridge-probe", "version": "0.1.0"},
            }
        elif method == "ping":
            result = {}
        elif method == "tools/list":
            result = {"tools": TOOLS}
        elif method == "resources/list":
            result = {
                "resources": [
                    {"uri": RESOURCE, "name": "Mika probe", "mimeType": "text/html;profile=mcp-app"}
                ]
            }
        elif method == "resources/read":
            if params.get("uri") != RESOURCE:
                raise ValueError("Unknown resource.")
            html = (ASSETS / "bridge-probe-widget.html").read_text(encoding="utf-8")
            script = (ASSETS / "bridge-probe-widget.js").read_text(encoding="utf-8")
            result = {
                "contents": [
                    {
                        "uri": RESOURCE,
                        "mimeType": "text/html;profile=mcp-app",
                        "text": html.replace(
                            "<!-- WIDGET_SCRIPT -->", "<script>" + script + "</script>"
                        ),
                        "_meta": {"ui": {"csp": {"connectDomains": [], "resourceDomains": []}}},
                    }
                ]
            }
        elif method == "tools/call":
            name = params.get("name")
            arguments = params.get("arguments", {})
            definition = next((item for item in TOOLS if item["name"] == name), None)
            if definition is None or not isinstance(arguments, dict):
                raise ValueError("Unknown tool or invalid arguments.")
            schema = definition["inputSchema"]
            if set(arguments) - set(schema["properties"]) or any(
                key not in arguments for key in schema["required"]
            ):
                raise ValueError("Invalid tool arguments.")
            if any(not isinstance(value, str) for value in arguments.values()):
                raise ValueError("Tool arguments must be strings.")
            if name == "mika_claim":
                turn = probe.transition(arguments["id"], "forwarding")
            elif name == "mika_reply":
                turn = probe.transition(
                    arguments["id"],
                    "answered",
                    answer=arguments["text"],
                    answer_source="mcp:mika_reply",
                )
            elif name == "mika_say":
                turn = probe.say(arguments["text"])
            else:
                turn = probe.snapshot()
            data = {"turn": turn}
            result = {
                "structuredContent": data,
                "content": [{"type": "text", "text": json.dumps(data)}],
            }
        else:
            response["error"] = {"code": -32601, "message": "Method not found"}
            return response
        response["result"] = result
    except (ValueError, TypeError, KeyError) as error:
        if method == "tools/call":
            response["result"] = {
                "isError": True,
                "content": [{"type": "text", "text": str(error)}],
            }
        else:
            response["error"] = {"code": -32602, "message": str(error)}
    return response


def handler_class(base, app_token):
    """Wrap the normal handler only when the experimental CLI flag is present."""

    class ProbeHandler(base):
        def reply(self, code, payload, kind="application/json; charset=utf-8", extra_headers=None):
            if (
                code == 200
                and urlparse(self.path).path in ("/", "/conversation")
                and isinstance(payload, bytes)
            ):
                payload = payload.replace(
                    b'<script src="/boot.js"></script>',
                    b'<script src="/probe/mika.js"></script><script src="/boot.js"></script>',
                )
            super().reply(code, payload, kind, extra_headers)

        def probe_origin(self):
            origin = self.headers.get("Origin")
            if origin and origin not in (
                f"http://127.0.0.1:{self.server.server_port}",
                f"http://localhost:{self.server.server_port}",
            ):
                self.reply(403, {"error": "Request origin is not allowed."})
                return False
            return self.local_request()

        def do_GET(self):
            route = urlparse(self.path).path
            if not route.startswith("/probe/"):
                return super().do_GET()
            if not self.probe_origin():
                return
            if route == "/probe/mika.js":
                self.reply(
                    200,
                    (ASSETS / "bridge-probe-local.js").read_bytes(),
                    "text/javascript; charset=utf-8",
                )
            elif route == "/probe/state":
                self.reply(200, {"turn": self.server.bridge_probe.snapshot()})
            elif route == "/probe/mcp":
                self.reply(
                    405,
                    {"error": "Use POST for this stateless MCP endpoint."},
                    extra_headers={"Allow": "POST"},
                )
            else:
                self.reply(404, {"error": "Not found"})

        def do_POST(self):
            route = urlparse(self.path).path
            if route == "/api/chat/send" and self.server.bridge_probe.enabled:
                discard_small_request_body(self)
                self.reply(
                    409, {"error": "The experimental bridge is active. Use its test controls."}
                )
                return
            if not route.startswith("/probe/"):
                return super().do_POST()
            if not self.probe_origin():
                return
            if route != "/probe/mcp" and not secrets.compare_digest(
                self.headers.get("X-Local-Token", ""), app_token
            ):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                body = self.json_body(32_000)
                probe = self.server.bridge_probe
                if route == "/probe/mcp":
                    result = rpc(probe, body)
                    self.reply(202 if result is None else 200, b"" if result is None else result)
                elif route == "/probe/enable":
                    if not isinstance(body.get("enabled"), bool):
                        raise ValueError("Invalid enabled flag.")
                    probe.set_enabled(body["enabled"])
                    self.reply(200, {"enabled": probe.enabled})
                elif route == "/probe/submit":
                    if not probe.enabled:
                        raise ValueError("Enable the experimental bridge first.")
                    self.reply(200, {"turn": probe.submit(body.get("text"))})
                elif route in ("/probe/delivered", "/probe/cancel"):
                    phase = "delivered" if route.endswith("delivered") else "cancelled"
                    self.reply(
                        200,
                        {
                            "turn": probe.transition(
                                body.get("id"), phase, error=body.get("error", "")
                            )
                        },
                    )
                else:
                    self.reply(404, {"error": "Not found"})
            except (ValueError, OSError) as error:
                self.reply(400, {"error": str(error)})

    return ProbeHandler
