"""Cover task controls, permission decisions and the local HTTP boundary."""

import json
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from mika import server
from mika.development_tasks import DevelopmentTasks, TaskConflict
from mika.config_defaults import load_defaults
from mika.local_tools import LocalAction, LocalTools
from tests.test_codex_limits import eventually


ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / "tests" / "fixtures" / "codex_task_server.py"
ACP_FIXTURE = ROOT / "tests" / "fixtures" / "acp_task_server.py"


class CodexTaskTests(unittest.TestCase):
    def setUp(self):
        output = ROOT / "test-output"
        output.mkdir(exist_ok=True)
        directory = tempfile.TemporaryDirectory(dir=output)
        self.addCleanup(directory.cleanup)
        self.project = Path(directory.name).resolve()
        (self.project / "example.txt").write_text("Example", encoding="utf-8")
        self.editor = Mock()

    def manager(self, mode):
        tasks = DevelopmentTasks(
            command=lambda: [sys.executable, str(FIXTURE), mode], editor=self.editor
        )
        self.addCleanup(tasks.close)
        return tasks

    def test_completed_turn_retains_failed_test_output_and_can_open_reported_files(self):
        tasks = self.manager("complete")
        identifier = tasks.start(str(self.project), "Implement the change.")["task"]["id"]
        eventually(lambda: tasks.snapshot()["task"]["approvals"])
        state = tasks.snapshot()["task"]
        approval_id, approval = next(iter(state["approvals"].items()))
        self.assertEqual(approval["command"], "run tests")
        with self.assertRaises(TaskConflict):
            tasks.start(str(self.project), "Try a concurrent task.")
        tasks.action(
            "approval", {"taskId": identifier, "approvalId": approval_id, "decision": "accept"}
        )
        eventually(lambda: tasks.snapshot()["task"]["status"] == "completed")
        state = tasks.snapshot()["task"]
        self.assertEqual(state["commands"]["test-command"]["exitCode"], 1)
        self.assertEqual(state["commands"]["test-command"]["output"], "one test failed")
        self.assertEqual(state["files"], ["example.txt"])
        self.assertEqual(state["diff"], "+example change")
        self.assertEqual(state["message"], "Done.")
        self.assertFalse(state["approvals"])
        tasks.action("open", {"taskId": identifier, "file": "example.txt"})
        self.editor.assert_called_once_with(self.project, self.project / "example.txt")
        with self.assertRaises(ValueError):
            tasks.action("open", {"taskId": identifier, "file": "../outside.txt"})

    def test_task_interrupts_the_current_turn(self):
        tasks = self.manager("stop")
        identifier = tasks.start(str(self.project), "Implement the change.")["task"]["id"]
        eventually(lambda: tasks.snapshot()["task"]["status"] == "running")
        with self.assertRaises(TaskConflict):
            tasks.action("stop", {"taskId": "previous"})
        tasks.action("stop", {"taskId": identifier})
        eventually(lambda: tasks.snapshot()["task"]["status"] == "interrupted")
        self.assertIsNotNone(tasks.task.process.poll())

    def test_model_fallback_only_selects_agent_and_respects_the_reaction(self):
        values = load_defaults()["settings"]
        self.assertNotIn("draft_development_task", LocalTools(values, [], []).names)
        values["developmentProjectPath"] = str(self.project)
        tools = LocalTools(values, [], [])
        self.assertEqual(
            tools.validate_call(
                {"name": "draft_development_task", "arguments": '{"agent": "claude-code"}'}
            ),
            LocalAction("development-draft", "development-draft", development_agent="claude-code"),
        )
        with self.assertRaises(ValueError):
            tools.validate_call(
                {"name": "draft_development_task", "arguments": '{"prompt": "new text"}'}
            )
        draft = next(
            item for item in values["eventReactions"] if item["event"] == "development-draft"
        )
        draft["modelCallable"] = False
        self.assertNotIn("draft_development_task", LocalTools(values, [], []).names)

    def test_acp_agents_share_progress_approvals_and_stop(self):
        for agent in ("claude-code", "github-copilot"):
            with self.subTest(agent=agent):
                tasks = DevelopmentTasks(command=lambda: [sys.executable, str(ACP_FIXTURE)])
                self.addCleanup(tasks.close)
                state = tasks.start(str(self.project), "Implement the change.", agent)["task"]
                self.assertEqual(state["agent"], agent)
                identifier = state["id"]
                eventually(lambda: tasks.snapshot()["task"]["approvals"])
                if agent == "github-copilot":
                    tasks.action("stop", {"taskId": identifier})
                    eventually(lambda: tasks.snapshot()["task"]["status"] == "interrupted")
                    continue
                approval_id, approval = next(iter(tasks.snapshot()["task"]["approvals"].items()))
                self.assertEqual(approval["command"], "run tests")
                with self.assertRaises(ValueError):
                    tasks.action(
                        "approval",
                        {
                            "taskId": identifier,
                            "approvalId": approval_id,
                            "decision": "acceptAlways",
                        },
                    )
                tasks.action(
                    "approval",
                    {"taskId": identifier, "approvalId": approval_id, "decision": "accept"},
                )
                eventually(lambda: tasks.snapshot()["task"]["status"] == "completed")
                state = tasks.snapshot()["task"]
                self.assertEqual(state["commands"]["command"]["exitCode"], 2)
                self.assertEqual(state["commands"]["command"]["output"], "Test failure")
                self.assertEqual(state["message"], "Test failure reported.")
                self.assertEqual(state["files"], ["example.txt"])
                self.assertIn("-Old\n+New", state["diff"])

    def test_local_http_rejects_cross_origin_and_missing_token(self):
        tasks = self.manager("stop")
        with (
            server.LocalHTTPServer(("127.0.0.1", 0), server.Handler) as http,
            patch.object(server, "DEVELOPMENT_TASKS", tasks),
        ):
            worker = threading.Thread(target=http.serve_forever)
            worker.start()
            try:
                root = f"http://127.0.0.1:{http.server_port}/api/development-tasks"
                payload = json.dumps(
                    {"project": str(self.project), "prompt": "Implement the change."}
                )
                authorized = {"X-Local-Token": server.APP_TOKEN}
                for headers in ({}, {**authorized, "Origin": "https://example.com"}):
                    with self.assertRaises(HTTPError) as failure:
                        urlopen(Request(root + "/start", data=payload.encode(), headers=headers))
                    self.assertEqual(failure.exception.code, 403)
                    failure.exception.close()
                with urlopen(Request(root, headers=authorized)) as response:
                    self.assertEqual(json.load(response), {"task": None})
                with patch.object(server, "online_access_allowed", return_value=False):
                    with self.assertRaises(HTTPError) as failure:
                        urlopen(Request(root + "/start", data=payload.encode(), headers=authorized))
                    self.assertEqual(failure.exception.code, 400)
                    failure.exception.close()
                with patch.object(server, "online_access_allowed", return_value=True):
                    with urlopen(
                        Request(root + "/start", data=payload.encode(), headers=authorized)
                    ) as response:
                        self.assertEqual(response.status, 202)
                        self.assertEqual(json.load(response)["task"]["project"], str(self.project))
            finally:
                http.shutdown()
                worker.join()
