"""ACP stdio peer for both ACP development agents."""

import json
from pathlib import Path
import sys


def send(**message):
    print(json.dumps({"jsonrpc": "2.0", **message}), flush=True)


def update(**item):
    send(method="session/update", params={"sessionId": "session", "update": item})


for line in sys.stdin:
    request = json.loads(line)
    assert request["jsonrpc"] == "2.0"
    method = request.get("method")
    identifier = request.get("id")
    params = request.get("params", {})
    if method == "initialize":
        assert params == {"protocolVersion": 1, "clientCapabilities": {}}
        send(id=identifier, result={"protocolVersion": 1})
    elif method == "session/new":
        assert params == {"cwd": str(Path.cwd()), "mcpServers": []}
        send(id=identifier, result={"sessionId": "session"})
    elif method == "session/prompt":
        assert params["prompt"][0]["text"].endswith("\n\nImplement the change.")
        prompt_id = identifier
        update(
            sessionUpdate="tool_call",
            toolCallId="command",
            kind="execute",
            status="pending",
            title="Run tests",
            rawInput={"command": "run tests"},
        )
        send(
            id="approval",
            method="session/request_permission",
            params={
                "sessionId": "session",
                "toolCall": {"toolCallId": "command"},
                "options": [
                    {"optionId": "one-time", "kind": "allow_once", "name": "Allow"},
                    {"optionId": "forever", "kind": "allow_always", "name": "Always allow"},
                    {"optionId": "reject", "kind": "reject_once", "name": "Reject"},
                ],
            },
        )
    elif method == "session/cancel":
        assert params == {"sessionId": "session"}
    elif identifier == "approval":
        if request["result"] == {"outcome": {"outcome": "cancelled"}}:
            send(id=prompt_id, result={"stopReason": "cancelled"})
            continue
        assert request["result"] == {"outcome": {"outcome": "selected", "optionId": "one-time"}}
        update(
            sessionUpdate="tool_call_update",
            toolCallId="command",
            status="failed",
            rawOutput={"exitCode": 2},
            content=[{"type": "content", "content": {"type": "text", "text": "Test failure"}}],
        )
        update(
            sessionUpdate="tool_call",
            toolCallId="edit",
            kind="edit",
            status="completed",
            content=[
                {
                    "type": "diff",
                    "path": str(Path.cwd() / "example.txt"),
                    "oldText": "Old\n",
                    "newText": "New\n",
                }
            ],
        )
        update(
            sessionUpdate="agent_message_chunk",
            content={"type": "text", "text": "Test failure reported."},
        )
        send(id=prompt_id, result={"stopReason": "end_turn"})
    else:
        raise AssertionError(request)
