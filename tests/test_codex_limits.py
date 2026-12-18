"""Quota normalization, durable threshold alerts and real subprocess lifecycle tests."""

from copy import deepcopy
import ast
import json
from pathlib import Path
import sys
import tempfile
import time
import unittest
import secrets
from types import SimpleNamespace
from unittest.mock import Mock
from urllib.parse import parse_qs, urlparse

from mika.codex_limits import CodexLimitMonitor, LimitLedger, credit_snapshot, quota_windows
from mika.config_defaults import load_defaults
from mika.message_translation import translation_entries
from mika.storage import Store, validated_settings


ROOT = Path(__file__).resolve().parents[1]


def payload(primary=0, secondary=0, reset=2000):
    return {
        "rateLimits": {
            "limitId": "codex",
            "primary": {"usedPercent": primary, "resetsAt": reset, "windowDurationMins": 300},
            "secondary": {
                "usedPercent": secondary,
                "resetsAt": reset + 604800,
                "windowDurationMins": 10080,
            },
        }
    }


def eventually(predicate, timeout=8):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(0.02)
    raise AssertionError("Timed out waiting for monitor state")


class CodexLimitsTests(unittest.TestCase):
    def setUp(self):
        output = ROOT / "test-output"
        output.mkdir(exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(dir=output)
        self.addCleanup(self.temporary.cleanup)
        self.directory = Path(self.temporary.name)

    def test_shapes_and_missing_or_unrelated_windows(self):
        source = payload(25, 42)
        expected = quota_windows(source)
        self.assertEqual(expected["primary"]["remainingPercent"], 75)
        self.assertEqual(expected["secondary"]["remainingPercent"], 58)
        self.assertEqual(
            quota_windows({"rateLimitsByLimitId": {"codex": source["rateLimits"]}}), expected
        )
        for invalid in (None, [], {}, {"rateLimits": []}, {"rateLimitsByLimitId": []}):
            self.assertEqual(quota_windows(invalid), {})
        for field, values in {
            "usedPercent": [True, "20", None, -1, float("nan"), float("inf")],
            "resetsAt": [False, None, 0, "2000", float("nan")],
            "windowDurationMins": [None, 15, True, "300"],
        }.items():
            for value in values:
                bad = deepcopy(source)
                bad["rateLimits"]["primary"][field] = value
                self.assertNotIn("primary", quota_windows(bad))
                self.assertIn("secondary", quota_windows(bad))
        source["rateLimits"]["limitId"] = "other-model"
        self.assertEqual(quota_windows(source), {})

    def test_thresholds_are_independent_strict_and_durable(self):
        path = self.directory / "ledger.json"
        ledger = LimitLedger(path)
        self.assertEqual(
            ledger.update("account", quota_windows(payload(80, 90)), now=1000)[0]["threshold"], 20
        )
        # Exactly 20% and 10% remaining do not cross those respective boundaries.
        for used, threshold in ((80.1, 20), (90.1, 10), (100, 0)):
            alerts = ledger.update("account", quota_windows(payload(used, 90)), now=1000)
            self.assertEqual(
                [(a["window"], a["threshold"]) for a in alerts], [("primary", threshold)]
            )
            ledger = LimitLedger(path)
            self.assertEqual(
                ledger.update("account", quota_windows(payload(used, 90)), now=1000), []
            )
        self.assertNotIn("token", path.read_text())
        # Recovery in the same period cannot rearm an already emitted threshold.
        ledger.update("account", quota_windows(payload(1, 0)), now=1000)
        self.assertEqual(ledger.update("account", quota_windows(payload(100, 90)), now=1000), [])

    def test_credits_use_the_codex_balance_and_clear_when_missing(self):
        source = payload()
        source["rateLimitResetCredits"] = {"availableCount": 1}
        self.assertIsNone(credit_snapshot(source))
        credits = source["rateLimits"]["credits"] = {"unlimited": False, "hasCredits": False}
        for balance in ("0", "257", "257.25"):
            credits["balance"] = balance
            self.assertEqual(credit_snapshot(source), {"unlimited": False, "balance": balance})
        for balance in (None, "unknown", "-1", True, 257):
            credits["balance"] = balance
            self.assertIsNone(credit_snapshot(source))

        credits["unlimited"] = True
        monitor = self.monitor()
        monitor.enabled = True
        monitor.account = "account"
        monitor._accept(source)
        snapshot = monitor.snapshot()
        self.assertEqual(snapshot["state"], "ready")
        self.assertEqual(snapshot["windows"], {})
        self.assertEqual(snapshot["credits"], {"unlimited": True, "balance": None})
        source["rateLimits"]["limitId"] = "other-model"
        monitor._accept(source)
        self.assertIsNone(monitor.snapshot()["credits"])

    def test_skipped_threshold_reset_stale_data_and_account_change(self):
        ledger = LimitLedger(self.directory / "ledger.json")
        alerts = ledger.update("a", quota_windows(payload(100, 100)), now=1000)
        self.assertEqual([a["threshold"] for a in alerts], [0, 0])
        self.assertEqual(ledger.update("a", quota_windows(payload(100, 100)), now=2100), [])
        # Small reset timestamp corrections before expiry must not rearm alerts.
        self.assertEqual(ledger.update("a", quota_windows(payload(100, 100, 2001)), now=1900), [])
        alerts = ledger.update("a", quota_windows(payload(81, 100, 20000)), now=2100)
        self.assertEqual([(a["window"], a["threshold"]) for a in alerts], [("primary", 20)])
        alerts = ledger.update("b", quota_windows(payload(100, 100, 20000)), now=2100)
        self.assertEqual(len(alerts), 2)
        self.assertEqual(ledger.update("a", quota_windows(payload(81, 100, 20000)), now=2100), [])
        self.assertEqual(ledger.update("b", {}, now=2200), [])

    def test_corrupt_ledger_is_handled(self):
        path = self.directory / "ledger.json"
        for content in ("bad json", '{"version":1,"account":"a","windows":[]}'):
            path.write_text(content)
            self.assertEqual(
                len(LimitLedger(path).update("a", quota_windows(payload(81)), now=1000)), 1
            )

    def monitor(self, mode="normal", **options):
        monitor = CodexLimitMonitor(
            self.directory,
            command=lambda: [
                sys.executable,
                "-u",
                str(ROOT / "tests/fixtures/codex_app_server.py"),
                str(self.directory),
                mode,
            ],
            **options,
        )
        self.addCleanup(monitor.close)
        return monitor

    def test_one_process_notifications_polling_disable_and_shutdown(self):
        monitor = self.monitor(interval=0.15)
        self.assertIsNone(monitor.thread)
        monitor.configure(False)
        self.assertIsNone(monitor.thread)
        monitor.configure(True)
        events = []

        def received():
            events.extend(monitor.snapshot()["events"])
            return len(events) >= 3

        eventually(received)
        process = monitor.process
        self.assertEqual(
            sorted((e["window"], e["threshold"]) for e in events),
            [("primary", 10), ("primary", 20), ("secondary", 0)],
        )
        methods = self.directory / "methods.txt"
        eventually(lambda: methods.read_text().count("account/rateLimits/read") >= 4)
        self.assertIs(monitor.process, process)
        self.assertEqual((self.directory / "starts.txt").read_text().count("start"), 1)
        monitor.configure(False)
        eventually(lambda: process.poll() is not None and monitor.process is None)
        self.assertEqual(monitor.snapshot()["state"], "disabled")
        monitor.configure(True)
        eventually(lambda: monitor.snapshot()["state"] == "ready")
        self.assertEqual(monitor.snapshot()["events"], [])
        monitor.close()
        self.assertFalse(monitor.thread.is_alive())
        self.assertIsNone(monitor.process)
        self.assertLessEqual(
            set(methods.read_text().splitlines()),
            {"initialize", "initialized", "account/read", "account/rateLimits/read"},
        )

    def test_event_refresh_does_not_wait_for_poll_interval(self):
        monitor = self.monitor(interval=60)
        monitor.configure(True)
        events = []

        def received():
            events.extend(monitor.snapshot()["events"])
            return any(e["window"] == "primary" and e["threshold"] == 10 for e in events)

        eventually(received)
        self.assertEqual(monitor.snapshot()["credits"], {"balance": "257", "unlimited": False})

        time.sleep(1.2)
        self.assertEqual(
            (self.directory / "methods.txt").read_text().count("account/rateLimits/read"),
            2,
            "Duplicate notifications must not trigger a read loop",
        )

    def test_crash_malformed_and_timeout_reconnect_without_leaking(self):
        for mode in ("crash", "malformed", "hang"):
            with self.subTest(mode=mode):
                starts = self.directory / "starts.txt"
                previous = starts.read_text().count("start") if starts.exists() else 0
                monitor = self.monitor(mode, timeout=0.4)
                monitor.configure(True)
                eventually(
                    lambda: starts.exists() and starts.read_text().count("start") >= previous + 2
                )
                monitor.close()
                self.assertIsNone(monitor.process)
                self.assertFalse(monitor.thread.is_alive())
                self.assertEqual(monitor.snapshot()["windows"], {})

    def test_settings_existing_libraries_and_translation(self):
        store = Store(self.directory)
        self.assertFalse(store.effective_settings()["codexLimitsEnabled"])
        store.patch_settings({"codexLimitsEnabled": True})
        self.assertTrue(Store(self.directory).effective_settings()["codexLimitsEnabled"])
        for invalid in (1, None, "false"):
            with self.assertRaises(ValueError):
                validated_settings({"codexLimitsEnabled": invalid})
        old = [
            item
            for item in load_defaults()["settings"]["eventReactions"]
            if item["event"] != "codex-limit"
        ]
        store.patch_settings({"eventReactions": old})
        resolved = store.effective_settings()
        self.assertEqual(
            len([item for item in resolved["eventReactions"] if item["event"] == "codex-limit"]), 1
        )
        entries = translation_entries(resolved, "cs", "en")
        self.assertTrue(any(entry["id"].startswith("event:codex-limit:text:") for entry in entries))
        store.patch_settings({"eventReactions": []})
        self.assertEqual(store.effective_settings()["eventReactions"], [])

    def test_http_poll_requires_local_token_and_bounds_wait(self):
        tree = ast.parse((ROOT / "mika/server.py").read_text(encoding="utf-8"))
        handler = next(
            node for node in tree.body if isinstance(node, ast.ClassDef) and node.name == "Handler"
        )
        method = next(
            node
            for node in handler.body
            if isinstance(node, ast.FunctionDef) and node.name == "do_GET"
        )
        monitor = Mock()
        factory = Mock(return_value=monitor)
        namespace = {
            "urlparse": urlparse,
            "parse_qs": parse_qs,
            "secrets": secrets,
            "APP_TOKEN": "local",
            "codex_limit_monitor": factory,
        }
        exec(
            compile(
                ast.fix_missing_locations(ast.Module(body=[method], type_ignores=[])),
                "<quota-route>",
                "exec",
            ),
            namespace,
        )
        for token, local, expected in (
            ("bad", True, 403),
            ("local", False, None),
            ("local", True, 200),
        ):
            replies = []
            factory.reset_mock()
            request = SimpleNamespace(
                path="/api/codex-limits/events?wait=1",
                headers={"X-Local-Token": token},
                local_request=lambda: local,
                reply=lambda *args: replies.append(args),
            )
            namespace["do_GET"](request)
            if expected is None:
                self.assertEqual(replies, [])
            else:
                self.assertEqual(replies[0][0], expected)
            if expected != 200:
                factory.assert_not_called()
            else:
                monitor.snapshot.assert_called_once_with(wait=25)


if __name__ == "__main__":
    unittest.main()
