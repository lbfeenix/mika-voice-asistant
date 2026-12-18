"""A strict read-only stdio peer for quota monitor lifecycle tests."""

import json
from pathlib import Path
import sys
import time

directory = Path(sys.argv[1])
mode = sys.argv[2]
with (directory / "starts.txt").open("a") as stream:
    stream.write("start\n")
count = 0
start = int(time.time())
initialized = False
handshake = False


def send(message):
    print(json.dumps(message), flush=True)


for line in sys.stdin:
    request = json.loads(line)
    method = request.get("method")
    with (directory / "methods.txt").open("a") as stream:
        stream.write(str(method) + "\n")
    if method == "initialize":
        assert not initialized and not handshake
        handshake = True
        send({"id": request["id"], "result": {"userAgent": "test"}})
    elif method == "initialized":
        assert handshake
        initialized = True
    elif method == "account/read":
        assert initialized and request["params"] == {"refreshToken": False}
        send(
            {
                "id": request["id"],
                "result": {"account": {"type": "chatgpt", "email": "fixture@example.test"}},
            }
        )
        send({"method": "account/updated", "params": {"authMode": "chatgpt"}})
    elif method == "account/rateLimits/read":
        assert initialized
        count += 1
        if mode == "crash":
            sys.exit(1)
        if mode == "hang":
            time.sleep(30)
            continue
        if mode == "malformed":
            print("invalid JSON", flush=True)
            continue
        bucket = {
            "limitId": "codex",
            "credits": {"balance": "257", "unlimited": False, "hasCredits": True},
            "primary": {
                "usedPercent": 81 if count == 1 else 92,
                "windowDurationMins": 300,
                "resetsAt": start + 18000,
            },
            "secondary": {
                "usedPercent": 100,
                "windowDurationMins": 10080,
                "resetsAt": start + 604800,
            },
        }
        send({"id": request["id"], "result": {"rateLimitsByLimitId": {"codex": bucket}}})
        if count == 1:
            bucket["primary"]["usedPercent"] = 92
        send({"method": "account/rateLimits/updated", "params": {"rateLimits": bucket}})
    else:
        raise AssertionError("The monitor attempted a non-read operation")
