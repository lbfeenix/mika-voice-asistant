"""Stdio peer for the development task lifecycle tests."""

import json
from pathlib import Path
import sys


project = str(Path.cwd())
mode = sys.argv[1]
thread_id = "thread"
turn_id = "turn"
command_item = {"id": "test-command", "type": "commandExecution", "command": "run tests"}


def send(message):
    print(json.dumps(message), flush=True)


def event(method, **params):
    send({"method": method, "params": {"threadId": thread_id, "turnId": turn_id, **params}})


for line in sys.stdin:
    request = json.loads(line)
    method = request.get("method")
    identifier = request.get("id")
    params = request.get("params", {})
    if method == "initialize":
        send({"id": identifier, "result": {}})
    elif method == "initialized":
        continue
    elif method == "thread/start":
        assert params["cwd"] == project and "sandbox" not in params
        send({"id": identifier, "result": {"thread": {"id": thread_id}}})
    elif method == "turn/start":
        assert params["input"] == [{"type": "text", "text": "Implement the change."}]
        send({"id": identifier, "result": {"turn": {"id": turn_id}}})
        if mode == "stop":
            continue
        event("item/started", item={**command_item, "status": "inProgress"})
        send(
            {
                "id": "shell-approval",
                "method": "item/commandExecution/requestApproval",
                "params": {
                    "threadId": thread_id,
                    "turnId": turn_id,
                    "itemId": command_item["id"],
                    "cwd": project,
                },
            }
        )
    elif method == "turn/interrupt":
        assert params == {"threadId": thread_id, "turnId": turn_id}
        send({"id": identifier, "result": {}})
        event("turn/completed", turn={"id": turn_id, "status": "interrupted"})
    elif identifier == "shell-approval":
        assert request["result"] == {"decision": "accept"}
        event(
            "item/commandExecution/outputDelta",
            itemId=command_item["id"],
            delta="one test failed",
        )
        event("item/completed", item={**command_item, "status": "failed", "exitCode": 1})
        event(
            "item/completed",
            item={
                "type": "fileChange",
                "id": "patch",
                "status": "completed",
                "changes": [
                    {"path": "example.txt", "kind": {"type": "add"}},
                    {"path": "../outside.txt", "kind": {"type": "add"}},
                ],
            },
        )
        event("turn/diff/updated", diff="+example change")
        event("item/completed", item={"id": "summary", "type": "agentMessage", "text": "Done."})
        event("turn/completed", turn={"id": turn_id, "status": "completed"})
    else:
        raise AssertionError(request)
