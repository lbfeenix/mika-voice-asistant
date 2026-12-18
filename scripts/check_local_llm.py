"""Evaluate an already installed local Ollama model using synthetic data only."""

import argparse
from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import time
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]
BASE_URL = "http://127.0.0.1:11434/api/"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError("Redirects are disabled for the local diagnostic.")


class Ollama:
    def __init__(self, timeout=600):
        self.timeout = timeout
        self.opener = build_opener(ProxyHandler({}), NoRedirect())

    def request(self, path, body=None):
        data = json.dumps(body).encode("utf-8") if body is not None else None
        request = Request(BASE_URL + path, data=data, headers={"Content-Type": "application/json"})
        return self.opener.open(request, timeout=self.timeout)

    def json(self, path, body=None):
        with self.request(path, body) as response:
            result = json.load(response)
        if "error" in result:
            raise ValueError(str(result["error"]))
        return result

    def chat(self, model, messages, gpu, json_output=False, think=None):
        body = {
            "model": model,
            "messages": messages,
            "stream": True,
            "keep_alive": "1m",
            "options": {"num_ctx": 4096, "num_predict": 256, "temperature": 0},
        }
        if not gpu:
            body["options"]["num_gpu"] = 0
        if json_output:
            body["format"] = "json"
        if think is not None:
            body["think"] = think
        started = time.perf_counter()
        first_text = None
        text = []
        final = None
        with self.request("chat", body) as response:
            for line in response:
                if not line.strip():
                    continue
                event = json.loads(line)
                if "error" in event:
                    raise ValueError(str(event["error"]))
                content = event.get("message", {}).get("content", "")
                if content:
                    if first_text is None:
                        first_text = time.perf_counter() - started
                    text.append(content)
                if event.get("done"):
                    final = event
                    break
        if final is None or not "".join(text).strip():
            raise ValueError("The local model returned no completed text response.")
        duration = final.get("eval_duration", 0) / 1e9
        return {
            "text": "".join(text),
            "first_text_seconds": first_text,
            "wall_seconds": time.perf_counter() - started,
            "load_seconds": final.get("load_duration", 0) / 1e9,
            "tokens_per_second": final.get("eval_count", 0) / duration if duration else None,
            "done_reason": final.get("done_reason"),
            "truncated": final.get("done_reason") == "length",
        }


def placeholders(text):
    return Counter(re.findall(r"\{[^{}]+\}", text))


def check_conversion(text, source):
    try:
        result = json.loads(text)
    except json.JSONDecodeError:
        return {"valid_json": False, "placeholders_preserved": False}
    value = result.get("text") if isinstance(result, dict) else None
    return {
        "valid_json": isinstance(value, str),
        "placeholders_preserved": isinstance(value, str)
        and placeholders(value) == placeholders(source),
    }


def run_probe(client, model, suite, gpu=False, report=None):
    report = report if report is not None else {}
    installed = client.json("tags")["models"]
    selected = next((item for item in installed if item["name"] == model), None)
    if selected is None:
        raise ValueError(
            "Choose an exact installed model name from 'ollama list'. No download performed."
        )
    metadata = client.json("show", {"model": model})
    if metadata.get("remote_model") or metadata.get("remote_host"):
        raise ValueError("Cloud models are not supported by this local diagnostic.")
    think = False if "thinking" in metadata.get("capabilities", []) else None
    report.update(
        {
            "started_at": datetime.now(timezone.utc).isoformat(),
            "model": selected,
            "mode": "auto_gpu" if gpu else "cpu",
            "think": think,
            "suite": suite,
            "results": [],
            "review_required": suite["review_required"],
            "memory_note": "Ollama allocation snapshots are not peak process RAM or VRAM measurements.",
        }
    )
    try:
        for case in sorted(suite["conversions"], key=lambda item: item["id"]):
            messages = [
                {"role": "system", "content": suite["conversion_instruction"]},
                {"role": "user", "content": json.dumps(case, ensure_ascii=False)},
            ]
            result = client.chat(model, messages, gpu, json_output=True, think=think)
            result.update({"id": case["id"], "input": case})
            result["checks"] = check_conversion(result["text"], case["source"])
            result["allocation"] = client.json("ps")["models"]
            report["results"].append(result)
            print(f"Completed {case['id']}: {result['wall_seconds']:.2f} s", flush=True)
        for case in sorted(suite["conversations"], key=lambda item: item["id"]):
            history = [{"role": "system", "content": case["instruction"]}]
            for index, prompt in enumerate(case["turns"], 1):
                history.append({"role": "user", "content": prompt})
                result = client.chat(model, history, gpu, think=think)
                result.update({"id": f"{case['id']}-{index}", "input": list(history)})
                result["allocation"] = client.json("ps")["models"]
                report["results"].append(result)
                history.append({"role": "assistant", "content": result["text"]})
                print(f"Completed {result['id']}: {result['wall_seconds']:.2f} s", flush=True)
    finally:
        try:
            client.json("chat", {"model": model, "messages": [], "keep_alive": 0, "stream": False})
            report["running_after_unload"] = client.json("ps")["models"]
            report["unload_confirmed"] = not any(
                item.get("digest") == selected["digest"] for item in report["running_after_unload"]
            )
        except (OSError, ValueError) as exc:
            report["unload_error"] = str(exc)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", required=True, help="Exact installed Ollama model name.")
    parser.add_argument("--gpu", action="store_true", help="Allow Ollama GPU offloading.")
    parser.add_argument("--suite", type=Path, default=ROOT / "data/local-llm-evaluation.json")
    parser.add_argument("--output", type=Path, default=ROOT / "logs/local-llm-evaluation.json")
    args = parser.parse_args()
    output = args.output.resolve()
    if not output.is_relative_to((ROOT / "logs").resolve()):
        parser.error("Diagnostic reports must be stored under the project logs directory.")
    output.parent.mkdir(parents=True, exist_ok=True)
    report = {}
    success = True
    try:
        suite = json.loads(args.suite.read_text(encoding="utf-8"))
        run_probe(Ollama(), args.model, suite, args.gpu, report)
    except (OSError, ValueError, KeyError, HTTPError, URLError) as exc:
        report["error"] = str(exc)
        success = False
    finally:
        output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Report: {output}")
    return 0 if success and report.get("unload_confirmed") else 1


if __name__ == "__main__":
    raise SystemExit(main())
