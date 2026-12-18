"""Probe client-executed tools using Mika's saved ChatGPT connection.

This diagnostic has no Home Assistant connection and never executes model code.
It sends only synthetic prompts and a synthetic sensor result to OpenAI.
"""

import argparse
from copy import deepcopy
import json
from pathlib import Path
import secrets
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from mika.chatgpt import ChatGPT, ConnectionError, RESOURCE, api_error, request, sse_events


TOOLS = [
    {
        "type": "namespace",
        "name": "mika_diagnostic",
        "description": "Read-only synthetic sensor for a local tool compatibility test.",
        "tools": [
            {
                "type": "function",
                "name": "get_test_temperature",
                "description": "Read the current synthetic temperature of the test room. "
                "Use only for questions asking for that sensor reading.",
                "parameters": {
                    "type": "object",
                    "properties": {},
                    "required": [],
                    "additionalProperties": False,
                },
                "strict": True,
            }
        ],
    }
]
INSTRUCTIONS = (
    "You are running a synthetic local tool compatibility diagnostic. "
    "Use the sensor tool only when the user asks for the test room temperature. "
    "Never invent sensor readings or claim an action without a tool result. "
    "After receiving a sensor result, answer in one sentence and include its "
    "temperature_c value and the exact receipt string. "
    "For general questions, answer directly without tools."
)


class ProbeError(RuntimeError):
    pass


def stream_response(auth, model, history):
    """Require a completed SSE response and preserve all output for continuation."""
    body = {
        "model": model,
        "input": deepcopy(history),
        "instructions": INSTRUCTIONS,
        "tools": deepcopy(TOOLS),
        "tool_choice": "auto",
        "store": False,
        "stream": True,
        "include": ["reasoning.encrypted_content"],
    }
    completed = None
    with request(RESOURCE + "/responses", body=body, token=auth.token(), timeout=120) as response:
        for event in sse_events(response):
            kind = event.get("type")
            if kind in ("response.failed", "error"):
                error = event.get("response", {}).get("error") or event.get("error") or event
                raise api_error(400, {"error": error})
            if kind == "response.incomplete":
                raise ProbeError("The diagnostic response was incomplete.")
            if kind == "response.completed":
                completed = event.get("response")
    if not isinstance(completed, dict) or not isinstance(completed.get("output"), list):
        raise ProbeError("The diagnostic stream ended without a completed output.")
    return completed["output"]


def output_text(items):
    return "".join(
        part.get("text", "")
        for item in items
        if item.get("type") == "message"
        for part in item.get("content", [])
        if part.get("type") == "output_text"
    )


def run_probe(auth, model):
    """Run at most three requests; reject every call except the fixed test sensor."""
    history = [{"role": "user", "content": "What is the current test room temperature?"}]
    first = stream_response(auth, model, history)
    calls = [item for item in first if item.get("type") == "function_call"]
    if len(calls) != 1:
        raise ProbeError("Expected exactly one sensor tool call; no tool was executed.")
    call = calls[0]
    if (
        call.get("name") != "get_test_temperature"
        or call.get("namespace") != "mika_diagnostic"
        or not isinstance(call.get("call_id"), str)
        or not call["call_id"]
    ):
        raise ProbeError("The model requested an unexpected tool; no tool was executed.")
    try:
        arguments = json.loads(call.get("arguments", ""))
    except (ValueError, TypeError):
        raise ProbeError("The sensor call arguments were invalid; no tool was executed.") from None
    if arguments != {}:
        raise ProbeError("The sensor call had unexpected arguments; no tool was executed.")
    # Create the receipt after the call, so the model must consume the tool result.
    receipt = secrets.token_hex(12)
    temperature = f"{secrets.randbelow(10) + 20}.{secrets.randbelow(10)}"
    result = {"temperature_c": float(temperature), "receipt": receipt, "synthetic": True}
    history.extend(first)
    history.append(
        {"type": "function_call_output", "call_id": call["call_id"], "output": json.dumps(result)}
    )
    second = stream_response(auth, model, history)
    if any(item.get("type") == "function_call" for item in second):
        raise ProbeError("The model requested another tool instead of using the result.")
    answer = output_text(second)
    if receipt not in answer or temperature not in answer.replace(",", "."):
        raise ProbeError("The final answer did not reproduce the tool result and receipt.")
    ordinary = stream_response(
        auth, model, [{"role": "user", "content": "In one sentence, why does ice float on water?"}]
    )
    if (
        any(item.get("type") == "function_call" for item in ordinary)
        or not output_text(ordinary).strip()
    ):
        raise ProbeError("The general question did not produce a direct answer without tools.")
    return {
        "model": model,
        "sensor_call": "passed",
        "tool_result_roundtrip": "passed",
        "general_question_without_tools": "passed",
        "home_assistant_contacted": False,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--model",
        help="Available model ID; defaults to saved chatModel or the first available model.",
    )
    parser.add_argument(
        "--live",
        action="store_true",
        help="Send up to three synthetic requests using the saved subscription connection.",
    )
    args = parser.parse_args(argv)
    if not args.live:
        parser.error("Pass --live to explicitly enable requests against the saved connection.")
    try:
        model = args.model
        if not model:
            config = json.loads((ROOT / ".local" / "config.json").read_text(encoding="utf-8"))
            model = config.get("values", {}).get("chatModel")
        auth = ChatGPT(ROOT / ".local")
        models = auth.models()
        if not model:
            model = models[0]["id"]
        if model not in [item["id"] for item in models]:
            raise ProbeError("The selected model is not available for this connection.")
        print(json.dumps(run_probe(auth, model), indent=2))
        return 0
    except (ConnectionError, ProbeError) as exc:
        print("FAILED: " + str(exc), file=sys.stderr)
    except (OSError, ValueError):
        print("FAILED: Could not read diagnostic configuration or response data.", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
