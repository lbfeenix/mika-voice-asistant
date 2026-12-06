"""Model Context Protocol discovery and tool calls for Mika's local services."""

import json

from jsonschema import Draft202012Validator, ValidationError
from mika.chatgpt import ConnectionError


PROTOCOL_VERSION = "2025-11-25"


class McpToolServer:
    def __init__(self, tools):
        self.tools = {definition["name"]: (definition, handler) for definition, handler in tools}

    def rpc(self, request):
        identifier = request.get("id")
        response = {"jsonrpc": "2.0", "id": identifier}
        method = request.get("method")
        params = request.get("params", {})
        if request.get("jsonrpc") != "2.0" or not isinstance(method, str):
            response["error"] = {"code": -32600, "message": "Invalid request"}
        elif "id" not in request:
            return None
        elif not isinstance(params, dict):
            response["error"] = {"code": -32602, "message": "Invalid parameters"}
        elif method == "initialize":
            response["result"] = {
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "mika", "version": "0.1.0"},
            }
        elif method == "ping":
            response["result"] = {}
        elif method == "tools/list":
            response["result"] = {"tools": [definition for definition, _ in self.tools.values()]}
        elif method == "tools/call":
            name = params.get("name")
            if not isinstance(name, str) or name not in self.tools:
                response["error"] = {"code": -32602, "message": "Unknown tool"}
                return response
            definition, handler = self.tools[name]
            arguments = params.get("arguments", {})
            try:
                Draft202012Validator(definition["inputSchema"]).validate(arguments)
                result = handler(arguments)
                response["result"] = {
                    "structuredContent": result,
                    "content": [{"type": "text", "text": json.dumps(result, ensure_ascii=False)}],
                }
            except ValidationError:
                response["result"] = self._error("Tool arguments did not match the schema.")
            except ValueError as error:
                response["result"] = self._error(str(error))
        else:
            response["error"] = {"code": -32601, "message": "Method not found"}
        return response

    @staticmethod
    def _error(message):
        return {"isError": True, "content": [{"type": "text", "text": message}]}


class McpToolClient:
    """Expose discovered MCP tools to the model adapters using the same call interface."""

    @staticmethod
    def lookup_message(call):
        if call["name"] in ("read_project_record", "search_project_records"):
            return "Reading project records…"
        return "Reading Google Calendar…"

    def __init__(self, transport):
        self.transport = transport
        self.identifier = 0
        response = self.rpc(
            "initialize",
            {
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": {},
                "clientInfo": {"name": "mika", "version": "0.1.0"},
            },
        )
        if response.get("protocolVersion") != PROTOCOL_VERSION:
            raise ConnectionError("The MCP server uses an unsupported protocol version.")
        self.transport({"jsonrpc": "2.0", "method": "notifications/initialized"})
        self.tools = {tool["name"]: tool for tool in self.rpc("tools/list")["tools"]}
        self.definitions = [
            {
                "type": "function",
                "name": name,
                "description": tool["description"],
                "parameters": tool["inputSchema"],
                "strict": True,
            }
            for name, tool in self.tools.items()
        ]

    def rpc(self, method, params=None):
        self.identifier += 1
        response = self.transport(
            {
                "jsonrpc": "2.0",
                "id": self.identifier,
                "method": method,
                "params": params or {},
            }
        )
        if response.get("id") != self.identifier or "result" not in response:
            raise ConnectionError("The local MCP request failed.")
        return response["result"]

    def owns(self, call):
        return not call.get("namespace") and call.get("name") in self.tools

    def validate_call(self, call):
        if not self.owns(call):
            raise ConnectionError("The model requested an MCP tool that was not offered.")
        try:
            return json.loads(call.get("arguments", ""))
        except (TypeError, ValueError):
            raise ConnectionError("The model returned invalid MCP tool arguments.") from None

    def execute(self, call):
        arguments = self.validate_call(call)
        result = self.rpc("tools/call", {"name": call["name"], "arguments": arguments})
        if "structuredContent" in result:
            result = result["structuredContent"]
        return json.dumps(result, ensure_ascii=False)
