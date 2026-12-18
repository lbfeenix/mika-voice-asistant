"""Run one local Codex development task at a time."""

from copy import deepcopy
from difflib import unified_diff
from itertools import chain
import json
import os
from pathlib import Path
import queue
import secrets
import shutil
import subprocess
import threading
import time

from mika.codex_limits import MonitorError, codex_command
from mika.name_order import name_sort_key
from mika.process_tree import ProcessTree, close_owned_process_tree, start_owned_process


APPROVALS = {
    "item/commandExecution/requestApproval": "command",
    "item/fileChange/requestApproval": "file",
    "item/permissions/requestApproval": "permissions",
}
ACTIVE = {"starting", "running", "stopping"}
AGENTS = {
    "claude-code": ("claude-agent-acp", "@agentclientprotocol/claude-agent-acp", []),
    "codex": None,
    "github-copilot": ("copilot", "@github/copilot", ["--acp", "--stdio"]),
}
TASK_INSTRUCTIONS = (
    "Preserve the user's existing changes. Run relevant tests after changes and "
    "report their outcomes. Commit only when explicitly requested."
)


class TaskConflict(ValueError):
    pass


def project_directory(value):
    if isinstance(value, str) and 0 < len(value) <= 1024:
        try:
            path = Path(value.strip())
            if path.is_absolute():
                path = path.resolve(strict=True)
                if path.is_dir():
                    return path
        except (OSError, ValueError, RuntimeError):
            pass
    raise ValueError("Enter the absolute path to an existing project folder.")


def open_in_editor(project, file=None):
    executable = shutil.which("code")
    if executable and os.name == "nt" and Path(executable).suffix.lower() == ".cmd":
        # Use the native launcher so project paths never pass through cmd.exe.
        executable = Path(executable).parent.parent / "Code.exe"
    if not executable or not Path(executable).is_file():
        raise ValueError("VS Code is unavailable. Add its code command to PATH.")
    subprocess.Popen(
        [str(executable), str(project), *([str(file)] if file else [])],
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def acp_command(agent):
    name, package, args = AGENTS[agent]
    executable = shutil.which(f"{name}.exe" if os.name == "nt" else name)
    if executable:
        return [executable, *args]
    shim = shutil.which(name)
    node = shutil.which("node")
    if shim and node and Path(shim).suffix.lower() in {".cmd", ".ps1", ".bat"}:
        directory = Path(shim).parent / "node_modules" / package
        try:
            manifest = json.loads((directory / "package.json").read_text(encoding="utf-8"))
            entry = manifest["bin"]
            launcher = directory / (entry[name] if isinstance(entry, dict) else entry)
            if launcher.is_file():
                command = (
                    [str(launcher)] if launcher.suffix.lower() == ".exe" else [node, str(launcher)]
                )
                return [*command, *args]
        except (OSError, ValueError, KeyError, TypeError):
            pass
    raise MonitorError(
        "Claude Code ACP adapter is unavailable."
        if agent == "claude-code"
        else "GitHub Copilot CLI is unavailable."
    )


class DevelopmentTasks:
    def __init__(self, *, command=None, editor=open_in_editor):
        self.command = command
        self.editor = editor
        self.lock = threading.RLock()
        self.task = None
        self.closing = False

    def snapshot(self):
        with self.lock:
            return {"task": deepcopy(self.task.state) if self.task else None}

    def start(self, project, prompt, agent="codex"):
        if not isinstance(agent, str) or agent not in AGENTS:
            raise ValueError("Select an available development agent.")
        path = project_directory(project)
        if not isinstance(prompt, str) or not 0 < len(prompt.strip()) <= 12_000:
            raise ValueError("Enter a task of 1 to 12,000 characters.")
        with self.lock:
            if self.closing or self.task and self.task.state["status"] in ACTIVE:
                raise TaskConflict("A development task is already running.")
            if agent == "codex":
                task_class, command = CodexTask, codex_command
            else:
                task_class = AcpTask

                def command():
                    return acp_command(agent)

            self.task = task_class(path, prompt.strip(), self.command or command, self.lock, agent)
            self.task.worker.start()
            return self.snapshot()

    def action(self, action, body):
        if action == "open" and not body.get("taskId"):
            self.editor(project_directory(body.get("project")))
            return {}
        with self.lock:
            task = self.task
            if task is None or body.get("taskId") != task.state["id"]:
                raise TaskConflict("This development task is no longer available.")
            if action == "open":
                file = body.get("file")
                if file is not None:
                    if not isinstance(file, str) or file not in task.state["files"]:
                        raise ValueError("This file is unavailable.")
                    file = task.project_file(file)
                    if file is None or not file.is_file():
                        raise ValueError("This file is unavailable.")
                self.editor(project_directory(str(task.project)), file)
            elif action == "stop" and task.state["status"] in ACTIVE:
                task.stop()
            elif action == "approval":
                identifier = body.get("approvalId")
                decision = body.get("decision")
                if type(identifier) is not str or decision not in ("accept", "decline"):
                    raise ValueError("Invalid approval decision.")
                if task.state["status"] != "running" or identifier not in task.approvals:
                    raise TaskConflict("This approval is no longer pending.")
                request_id, responses = task.approvals[identifier]
                if decision not in responses:
                    raise ValueError("Invalid approval decision.")
                task.approvals.pop(identifier)
                task.state["approvals"].pop(identifier)
                task.replies.put({"id": request_id, "result": responses[decision]})
            return self.snapshot()

    def close(self):
        with self.lock:
            self.closing = True
            task = self.task
            if task and task.state["status"] in ACTIVE:
                task.stop()
        if task:
            task.worker.join(timeout=9)


class DevelopmentTask:
    def __init__(self, project, prompt, command, lock, agent):
        self.project = project
        self.prompt = prompt
        self.command = command
        self.lock = lock
        self.state = {
            "id": secrets.token_hex(16),
            "agent": agent,
            "project": str(project),
            "prompt": prompt,
            "status": "starting",
            "error": "",
            "message": "",
            "diff": "",
            "files": [],
            "commands": {},
            "approvals": {},
        }
        self.approvals = {}
        self.file_changes = {}
        self.inbox = queue.Queue(maxsize=256)
        self.reader_done = threading.Event()
        self.replies = queue.SimpleQueue()
        self.stopping = threading.Event()
        self.process = None
        self.thread_id = None
        self.turn_id = None
        self.worker = threading.Thread(target=self.run, name="development-task", daemon=True)

    def stop(self):
        self.state["status"] = "stopping"
        self.stopping.set()

    def project_file(self, value):
        try:
            path = (self.project / value).resolve()
            return path if path.is_relative_to(self.project) and path != self.project else None
        except (OSError, ValueError, RuntimeError):
            return None

    def read(self):
        try:
            while line := self.process.stdout.readline(16 * 1024 * 1024 + 1):
                if len(line) > 16 * 1024 * 1024:
                    break
                message = json.loads(line)
                if not isinstance(message, dict):
                    break
                self.inbox.put(message, timeout=1)
        except (OSError, ValueError, queue.Full):
            pass
        finally:
            self.reader_done.set()

    def send(self, message):
        self.process.stdin.write((json.dumps(message) + "\n").encode())
        self.process.stdin.flush()

    def request(self, method, params, identifier):
        self.send({"method": method, "params": params, "id": identifier})
        deadline = time.monotonic() + 30
        stop_deadline = None
        while time.monotonic() < deadline:
            if self.stopping.is_set():
                if method != "turn/start":
                    return None
                if stop_deadline is None:
                    stop_deadline = time.monotonic() + 4
                elif time.monotonic() >= stop_deadline:
                    return None
            message = self.receive()
            if "method" not in message and message.get("id") == identifier:
                if "result" not in message:
                    raise MonitorError(
                        message.get("error", {}).get("message", "Agent request failed.")
                    )
                return message["result"]
            self.event(message)
        raise MonitorError("The development agent did not respond in time.")

    def receive(self):
        try:
            return self.inbox.get(timeout=0.15)
        except queue.Empty:
            if self.reader_done.is_set() or self.process.poll() is not None:
                raise MonitorError("The development agent disconnected.") from None
            return {}

    def approve(self, request_id, kind, details, responses):
        key = secrets.token_hex(16)
        self.approvals[key] = (request_id, responses)
        self.state["approvals"][key] = {
            "kind": kind,
            "canAccept": "accept" in responses,
            **details,
        }

    def add_files(self, paths):
        files = set(self.state["files"])
        for value in paths:
            path = self.project_file(value)
            if path:
                files.add(str(path.relative_to(self.project)))
        self.state["files"] = sorted(files, key=name_sort_key)

    def publish_diff(self, diff):
        self.state["diff"] = diff[:64_000]
        self.state["diffTruncated"] = len(diff) > 64_000

    def send_replies(self):
        while not self.replies.empty():
            self.send(self.replies.get())

    def publish_command(self, identifier, command, status, exit_code, output):
        commands = self.state["commands"]
        commands[identifier] = {
            "command": command[:6000],
            "status": status,
            "exitCode": exit_code,
            "output": output[-6000:],
        }
        if len(commands) > 50:
            commands.pop(next(iter(commands)))

    def run(self):
        outcome = "failed"
        self.outcome = None
        reader = None
        try:
            self.process = start_owned_process(
                self.command(),
                cwd=self.project,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
                start_new_session=os.name != "nt",
            )
            reader = threading.Thread(target=self.read, daemon=True)
            reader.start()
            outcome = self.session()
        except (
            OSError,
            ValueError,
            MonitorError,
            KeyError,
            TypeError,
            subprocess.SubprocessError,
        ) as error:
            if self.stopping.is_set():
                outcome = "interrupted"
            else:
                with self.lock:
                    self.state["error"] = str(error)[:4000]
        finally:
            try:
                if self.process:
                    if not close_owned_process_tree(self.process):
                        ProcessTree(self.process).terminate()
                    self.process.stdin.close()
                    self.process.wait(timeout=3)
                    if reader:
                        reader.join(timeout=2)
                    self.process.stdout.close()
            except (OSError, subprocess.SubprocessError) as error:
                if outcome != "interrupted":
                    outcome = "failed"
                    with self.lock:
                        self.state["error"] = str(error)[:4000]
            finally:
                with self.lock:
                    self.approvals.clear()
                    self.state["approvals"].clear()
                    self.state["status"] = outcome


class CodexTask(DevelopmentTask):
    def event(self, message):
        method = message.get("method")
        params = message.get("params", {})
        with self.lock:
            if "id" in message and method:
                self.approval(message["id"], method, params)
                return
            if not self.thread_id or params.get("threadId") != self.thread_id:
                return
            if self.turn_id and params.get("turnId", self.turn_id) != self.turn_id:
                return
            if method == "serverRequest/resolved":
                for key, (request_id, _) in list(self.approvals.items()):
                    if request_id == params["requestId"]:
                        self.approvals.pop(key)
                        self.state["approvals"].pop(key)
            elif method in ("item/started", "item/completed"):
                self.item(params["item"], method == "item/completed")
            elif method == "item/agentMessage/delta":
                self.state["message"] = (self.state["message"] + params["delta"])[-24_000:]
            elif method == "item/commandExecution/outputDelta":
                command = self.state["commands"].get(params["itemId"])
                if command:
                    command["output"] = (command["output"] + params["delta"])[-6000:]
            elif method == "turn/diff/updated":
                self.publish_diff(params["diff"])
            elif method == "turn/completed":
                turn = params["turn"]
                if not self.turn_id or self.turn_id == turn["id"]:
                    self.outcome = turn["status"]
                    self.state["error"] = (turn.get("error") or {}).get("message", "")[:4000]

    def item(self, item, completed):
        identifier, kind = item["id"], item["type"]
        if kind == "agentMessage":
            self.state["message"] = item["text"][-24_000:]
        elif kind == "commandExecution":
            previous = self.state["commands"].get(identifier, {})
            self.publish_command(
                identifier,
                item["command"],
                item["status"],
                item.get("exitCode"),
                item.get("aggregatedOutput") or previous.get("output", ""),
            )
        elif kind == "fileChange":
            paths = []
            for change in item["changes"]:
                paths.append(change["path"])
                if destination := change.get("kind", {}).get("move_path"):
                    paths.append(destination)
            if not completed:
                self.file_changes[identifier] = paths
            else:
                self.file_changes.pop(identifier, None)
                if item["status"] == "completed":
                    self.add_files(paths)

    def approval(self, request_id, method, params):
        kind = APPROVALS.get(method)
        if (
            kind is None
            or not self.thread_id
            or params.get("threadId") != self.thread_id
            or (self.turn_id and params.get("turnId") != self.turn_id)
        ):
            self.send(
                {"id": request_id, "error": {"code": -32601, "message": "Unsupported method"}}
            )
            return
        if self.stopping.is_set():
            return
        command = self.state["commands"].get(params.get("itemId"), {})
        responses = {"accept": {"decision": "accept"}, "decline": {"decision": "decline"}}
        if kind == "permissions":
            responses = {
                "accept": {"permissions": params["permissions"], "scope": "turn"},
                "decline": {"permissions": {}, "scope": "turn"},
            }
        details = {
            "reason": params.get("reason"),
            "command": (params.get("command") or command.get("command"))
            if kind == "command"
            else None,
            "cwd": params.get("cwd"),
            "network": params.get("networkApprovalContext"),
            "permissions": params.get("permissions"),
            "grantRoot": params.get("grantRoot"),
            "files": self.file_changes.get(params.get("itemId"), []),
        }
        self.approve(request_id, kind, details, responses)

    def session(self):
        self.request(
            "initialize",
            {
                "clientInfo": {
                    "name": "mika_tasks",
                    "title": "Mika development tasks",
                    "version": "1.0",
                }
            },
            1,
        )
        if self.stopping.is_set():
            return "interrupted"
        self.send({"method": "initialized"})
        thread = self.request(
            "thread/start",
            {
                "cwd": str(self.project),
                "developerInstructions": TASK_INSTRUCTIONS,
            },
            2,
        )
        if self.stopping.is_set():
            return "interrupted"
        self.thread_id = thread["thread"]["id"]
        turn = self.request(
            "turn/start",
            {"threadId": self.thread_id, "input": [{"type": "text", "text": self.prompt}]},
            3,
        )
        if turn is None:
            return "interrupted"
        self.turn_id = turn["turn"]["id"]
        with self.lock:
            if not self.stopping.is_set():
                self.state["status"] = "running"
        interrupt_deadline = None
        while self.outcome is None:
            if self.stopping.is_set():
                if interrupt_deadline is None:
                    interrupt_deadline = time.monotonic() + 4
                    self.send(
                        {
                            "id": 4,
                            "method": "turn/interrupt",
                            "params": {"threadId": self.thread_id, "turnId": self.turn_id},
                        }
                    )
                elif time.monotonic() >= interrupt_deadline:
                    return "interrupted"
            else:
                self.send_replies()
            self.event(self.receive())
        return self.outcome


class AcpTask(DevelopmentTask):
    CANCELLED = {"outcome": {"outcome": "cancelled"}}

    def send(self, message):
        super().send({"jsonrpc": "2.0", **message})

    def session(self):
        self.session_id = None
        self.calls = {}
        self.diffs = {}
        initialized = self.request(
            "initialize", {"protocolVersion": 1, "clientCapabilities": {}}, 1
        )
        if self.stopping.is_set():
            return "interrupted"
        if initialized["protocolVersion"] != 1:
            raise MonitorError("The development agent requires an unsupported ACP version.")
        session = self.request("session/new", {"cwd": str(self.project), "mcpServers": []}, 2)
        if self.stopping.is_set():
            return "interrupted"
        self.session_id = session["sessionId"]
        self.send(
            {
                "id": 3,
                "method": "session/prompt",
                "params": {
                    "sessionId": self.session_id,
                    "prompt": [
                        {"type": "text", "text": TASK_INSTRUCTIONS + "\n\n" + self.prompt},
                    ],
                },
            }
        )
        with self.lock:
            if not self.stopping.is_set():
                self.state["status"] = "running"
        deadline = None
        while True:
            if self.stopping.is_set():
                if deadline is None:
                    deadline = time.monotonic() + 4
                    self.send(
                        {"method": "session/cancel", "params": {"sessionId": self.session_id}}
                    )
                    with self.lock:
                        for request_id, _ in self.approvals.values():
                            self.send({"id": request_id, "result": self.CANCELLED})
                elif time.monotonic() >= deadline:
                    return "interrupted"
            else:
                self.send_replies()
            message = self.receive()
            if message.get("id") != 3 or "method" in message:
                self.event(message)
                continue
            if self.stopping.is_set():
                return "interrupted"
            if "result" not in message:
                raise MonitorError(message.get("error", {}).get("message", "Agent request failed."))
            reason = message["result"]["stopReason"]
            if reason == "end_turn":
                return "completed"
            if reason == "cancelled":
                return "interrupted"
            with self.lock:
                self.state["error"] = f"The agent ended the task ({reason})."
            return "failed"

    def event(self, message):
        params = message.get("params", {})
        method = message.get("method")
        with self.lock:
            if "id" in message and method:
                identifier = message["id"]
                if (
                    method == "session/request_permission"
                    and params.get("sessionId") == self.session_id
                ):
                    self.permission(identifier, params)
                else:
                    self.send(
                        {
                            "id": identifier,
                            "error": {"code": -32601, "message": "Unsupported method"},
                        }
                    )
            elif method == "session/update" and params.get("sessionId") == self.session_id:
                update = params["update"]
                kind = update["sessionUpdate"]
                if kind == "agent_message_chunk" and update["content"].get("type") == "text":
                    self.state["message"] = (self.state["message"] + update["content"]["text"])[
                        -24_000:
                    ]
                elif kind in ("tool_call", "tool_call_update"):
                    self.tool_call(update)

    def permission(self, identifier, params):
        if self.stopping.is_set():
            self.send({"id": identifier, "result": self.CANCELLED})
            return
        options = {option["kind"]: option["optionId"] for option in params["options"]}
        responses = {"decline": self.CANCELLED}
        for choice, kind in (("accept", "allow_once"), ("decline", "reject_once")):
            if kind in options:
                responses[choice] = {"outcome": {"outcome": "selected", "optionId": options[kind]}}
        update = params["toolCall"]
        call = {**self.calls.get(update["toolCallId"], {}), **update}
        content = call.get("content") or []
        details = {
            "reason": call.get("title"),
            "command": self.tool_command(call),
            "files": [
                *(location["path"] for location in call.get("locations") or []),
                *(entry["path"] for entry in content if entry["type"] == "diff"),
            ],
        }
        kind = {"execute": "command", "edit": "file", "delete": "file", "move": "file"}.get(
            call.get("kind"), "permissions"
        )
        self.approve(identifier, kind, details, responses)

    @staticmethod
    def tool_command(call):
        raw = call.get("rawInput")
        if isinstance(raw, dict) and isinstance(raw.get("command"), str):
            return raw["command"]
        return None

    def tool_call(self, update):
        identifier = update["toolCallId"]
        call = self.calls.setdefault(identifier, {})
        call.update({key: value for key, value in update.items() if value is not None})
        status = call.get("status", "pending")
        content = call.get("content") or []
        latest_diffs = [entry for entry in content if entry["type"] == "diff"]
        if latest_diffs:
            call["diffs"] = latest_diffs
        if call.get("kind") == "execute":
            raw = call.get("rawOutput")
            output = "\n".join(
                entry["content"]["text"]
                for entry in content
                if entry["type"] == "content" and entry["content"].get("type") == "text"
            )
            exit_code = raw.get("exitCode") if isinstance(raw, dict) else None
            self.publish_command(
                identifier,
                self.tool_command(call) or call.get("title", ""),
                status,
                exit_code if type(exit_code) is int else None,
                output,
            )
        if status == "completed":
            changes = call.get("diffs", [])
            paths = [entry["path"] for entry in changes]
            if call.get("kind") in ("edit", "delete", "move"):
                paths.extend(location["path"] for location in (call.get("locations") or []))
            self.add_files(paths)
            for entry in changes:
                path = entry["path"]
                old, new = entry.get("oldText") or "", entry["newText"]
                if path in self.diffs:
                    old = self.diffs[path][0]
                self.diffs[path] = (old, new)
            if changes:
                complete_diffs = [
                    (path, old, new)
                    for path, (old, new) in sorted(
                        self.diffs.items(), key=lambda item: name_sort_key(item[0])
                    )
                    if len(old) + len(new) <= 128_000
                ]
                self.publish_diff(
                    "\n".join(
                        chain.from_iterable(
                            unified_diff(
                                old.splitlines(),
                                new.splitlines(),
                                path,
                                path,
                                lineterm="",
                            )
                            for path, old, new in complete_diffs
                        )
                    )
                )
                if len(complete_diffs) < len(self.diffs):
                    self.state["diffTruncated"] = True
        if status in ("completed", "failed"):
            self.calls.pop(identifier, None)
