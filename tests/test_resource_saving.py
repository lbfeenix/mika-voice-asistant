"""Resource admission, hysteresis and reminder delivery remain independent of the UI."""

from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from mika.config_defaults import load_defaults
from mika.resource_policy import ResourcePolicy
from mika.reminders import ReminderScheduler
from mika.windows_notifications import ReminderDelivery
from mika import server
from mika.storage import Store


def temporary_directory():
    directory = Path(__file__).resolve().parents[1] / "test-output"
    directory.mkdir(exist_ok=True)
    return tempfile.TemporaryDirectory(dir=directory)


class ResourceSettingsTests(unittest.TestCase):
    def test_persistence_validation_and_explicit_empty_game_list(self):
        with temporary_directory() as directory:
            store = Store(directory)
            self.assertEqual(store.effective_settings()["resourceMode"], "off")
            self.assertFalse(store.effective_settings()["nativeReminders"])
            store.patch_settings(
                {
                    "resourceMode": "automatic",
                    "resourceGames": "game.exe\nother.exe",
                    "nativeReminders": True,
                }
            )
            self.assertEqual(
                Store(directory).effective_settings()["resourceGames"], "game.exe\nother.exe"
            )
            store.patch_settings({"resourceGames": "", "nativeReminders": False})
            self.assertEqual(Store(directory).effective_settings()["resourceGames"], "")
            self.assertFalse(Store(directory).effective_settings()["nativeReminders"])
            for values in (
                {"resourceMode": "invalid"},
                {"nativeReminders": 1},
                {"resourceGames": "x" * 4001},
            ):
                with self.subTest(values=values), self.assertRaises(ValueError):
                    store.patch_settings(values)

    def test_thresholds_persist_and_reject_invalid_values(self):
        with temporary_directory() as directory:
            store = Store(directory)
            thresholds = {
                "resourceEnterSeconds": 30,
                "resourceGpuPercent": 90,
                "resourceCpuPercent": 95,
                "resourceMinFreeVramMiB": 0,
            }
            store.patch_settings(thresholds)
            restored = Store(directory).effective_settings()
            for key, value in thresholds.items():
                self.assertEqual(restored[key], value)
                for invalid in (True, "30", -1, 0.5, float("nan"), 65537):
                    with self.subTest(key=key, invalid=invalid), self.assertRaises(ValueError):
                        store.patch_settings({key: invalid})

    def test_legacy_thresholds_remain_visible_until_overridden(self):
        with temporary_directory() as directory:
            store = Store(directory)
            store.config["resourceMonitor"] = {"enterSeconds": 25, "minFreeVramMiB": 0}
            self.assertEqual(store.effective_settings()["resourceEnterSeconds"], 25)
            self.assertEqual(store.public_settings()["defaults"]["resourceMinFreeVramMiB"], 0)
            store.patch_settings({"resourceEnterSeconds": 40})
            self.assertEqual(store.effective_settings()["resourceEnterSeconds"], 40)


class ResourcePolicyTests(unittest.TestCase):
    def setUp(self):
        self.values = {"resourceMode": "automatic", "resourceGames": ""}
        self.metrics = {"processes": {}, "gpu": {}}
        self.now = 0
        self.release = Mock(return_value=True)
        self.resume = Mock()
        self.policy = ResourcePolicy(
            lambda: self.values,
            lambda: self.metrics,
            self.release,
            self.resume,
            load_defaults()["resourceMonitor"],
            clock=lambda: self.now,
        )

    def test_sustained_gpu_load_yields_once_and_waits_for_application_exit(self):
        self.metrics = {"processes": {42: "game.exe"}, "gpu": {42: 90}}
        self.policy.tick()
        self.assertFalse(self.policy.active)
        self.now = 6
        self.policy.tick()
        self.assertTrue(self.policy.active)
        self.release.assert_called_once()
        self.metrics["gpu"] = {}
        self.now = 100
        self.policy.tick()
        self.assertTrue(self.policy.active, "An idle loading screen must not reload the models")
        self.release.assert_called_once()
        self.metrics["processes"] = {}
        self.policy.tick()
        self.now = 144
        self.policy.tick()
        self.assertTrue(self.policy.active)
        self.now = 145
        self.policy.tick()
        self.assertFalse(self.policy.active)
        self.resume.assert_called_once()

    def test_known_game_yields_immediately_even_without_gpu_counters(self):
        self.values["resourceGames"] = "GAME.EXE\nother.exe"
        self.metrics = {"processes": {7: "game.exe"}, "error": "GPU counters unavailable"}
        self.policy.tick()
        self.assertTrue(self.policy.active)
        self.assertEqual(self.policy.reason, "game")
        self.assertIn("unavailable", self.policy.status()["error"])

    def test_short_spike_does_not_yield(self):
        self.metrics = {"processes": {1: "application.exe"}, "gpu": {1: 99}}
        self.policy.tick()
        self.now = 3
        self.metrics["gpu"] = {}
        self.policy.tick()
        self.release.assert_not_called()

    def test_memory_pressure_and_external_cpu_load(self):
        for metrics, reason in [
            ({"freeVramMiB": [300]}, "memory"),
            ({"cpu": 95, "externalForeground": True}, "cpu"),
        ]:
            with self.subTest(reason=reason):
                self.setUp()
                self.metrics = metrics
                self.policy.tick()
                self.now = 6
                self.policy.tick()
                self.assertTrue(self.policy.active)
                self.assertEqual(self.policy.reason, reason)

    def test_runtime_thresholds_control_each_trigger_and_delay(self):
        for key, option, metrics, reason, relaxed, sensitive in (
            ("resourceGpuPercent", "gpuPercent", {"gpu": {8: 80}}, "gpu", 90, 70),
            (
                "resourceCpuPercent",
                "cpuPercent",
                {"cpu": 90, "externalForeground": True},
                "cpu",
                95,
                85,
            ),
            ("resourceMinFreeVramMiB", "minFreeVramMiB", {"freeVramMiB": [500]}, "memory", 0, 600),
        ):
            with self.subTest(key=key):
                self.setUp()
                self.values.update({key: relaxed, "resourceEnterSeconds": 30})
                self.metrics = metrics
                self.policy.tick()
                self.now = 60
                self.policy.tick()
                self.assertFalse(self.policy.active)
                self.values[key] = sensitive
                self.policy.tick()
                self.now = 89
                self.policy.tick()
                self.assertFalse(self.policy.active)
                self.now = 90
                self.policy.tick()
                self.assertTrue(self.policy.active)
                self.assertEqual(self.policy.reason, reason)
                self.assertEqual(
                    self.policy.options[option], load_defaults()["resourceMonitor"][option]
                )

    def test_off_never_samples_and_manual_mode_retries_busy_release(self):
        self.values["resourceMode"] = "off"
        self.policy.sample = Mock(side_effect=AssertionError("Unexpected sampling"))
        self.policy.tick()
        self.values["resourceMode"] = "paused"
        self.release.side_effect = [False, True]
        self.policy.tick()
        self.assertTrue(self.policy.active)
        self.assertFalse(self.policy.ready)
        self.policy.tick()
        self.assertTrue(self.policy.ready)
        self.values["resourceMode"] = "off"
        self.policy.tick()
        self.assertFalse(self.policy.active)
        self.resume.assert_called_once()

    def test_own_cpu_activity_alone_is_not_a_trigger(self):
        self.metrics = {"cpu": 99, "externalForeground": False}
        self.policy.tick()
        self.now = 20
        self.policy.tick()
        self.assertFalse(self.policy.active)

    def test_allocation_failure_yields_immediately_only_when_automatic(self):
        self.assertTrue(self.policy.memory_failure(RuntimeError("CUDA out of memory")))
        self.assertTrue(self.policy.active)
        self.policy.tick()
        self.release.assert_called_once()
        self.assertFalse(self.policy.memory_failure(RuntimeError("Network unavailable")))
        self.values["resourceMode"] = "off"
        self.policy.tick()
        self.assertFalse(self.policy.memory_failure(RuntimeError("CUDA out of memory")))

    def test_monitor_failure_does_not_prevent_emergency_cleanup_or_resume_unsafely(self):
        self.policy.memory_failure(RuntimeError("CUDA out of memory"))
        self.policy.sample = Mock(side_effect=OSError("Counters unavailable"))
        self.policy.tick()
        self.release.assert_called_once()
        self.now = 100
        self.policy.tick()
        self.assertTrue(self.policy.active)
        self.assertEqual(self.policy.status()["error"], "Counters unavailable")


class NativeReminderTests(unittest.TestCase):
    def setUp(self):
        self.directory = temporary_directory()
        self.addCleanup(self.directory.cleanup)
        now = datetime.now(timezone.utc)
        self.item = {
            "id": "due",
            "text": "Test reminder",
            "dueAt": (now - timedelta(seconds=1)).isoformat(),
            "createdAt": now.isoformat(),
            "status": "pending",
        }
        Path(self.directory.name, "reminders.json").write_text(
            json.dumps([self.item]), encoding="utf-8"
        )
        self.scheduler = ReminderScheduler(self.directory.name)
        self.sender = Mock()
        self.enabled = True
        self.now = 0
        self.delivery = ReminderDelivery(
            self.scheduler, lambda: self.enabled, self.sender, clock=lambda: self.now
        )

    def test_delivers_without_browser_and_does_not_repeat_after_restart(self):
        self.delivery.tick()
        self.delivery.tick()
        self.sender.assert_called_once_with(self.item)
        self.assertEqual(ReminderScheduler(self.directory.name).list()[0]["status"], "completed")
        self.assertEqual(self.scheduler.drain_events(), [])

    def test_failure_is_persistent_and_retried_with_backoff(self):
        self.sender.side_effect = [OSError("Notifications disabled"), None]
        self.delivery.tick()
        self.assertEqual(self.scheduler.list()[0]["status"], "pending")
        self.assertEqual(self.delivery.error, "Notifications disabled")
        self.now = 59
        self.delivery.tick()
        self.assertEqual(self.sender.call_count, 1)
        self.now = 60
        self.delivery.tick()
        self.assertEqual(self.scheduler.list()[0]["status"], "completed")
        self.assertEqual(self.delivery.error, "")

    def test_disabled_native_delivery_leaves_browser_delivery_intact(self):
        self.enabled = False
        self.delivery.tick()
        self.sender.assert_not_called()
        self.assertEqual(self.scheduler.drain_events()[0]["event"], "reminder-fired")
        self.assertEqual(self.scheduler.drain_events(include_due=False), [])


class ResourceHttpTests(unittest.TestCase):
    def test_paused_backend_blocks_inference_but_keeps_reminders_available(self):
        with temporary_directory() as directory:
            scheduler = ReminderScheduler(directory)
            policy = Mock(active=True)
            policy.status.return_value = {"active": True, "released": True}
            with (
                patch.object(server, "RESOURCES", policy),
                patch.object(server, "REMINDERS", scheduler),
            ):
                http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
                threading.Thread(target=http.serve_forever, daemon=True).start()
                self.addCleanup(http.server_close)
                self.addCleanup(http.shutdown)
                url = f"http://127.0.0.1:{http.server_port}"
                for route in (
                    "/api/transcribe",
                    "/api/recognition/prepare",
                    "/api/speech/prepare",
                    "/api/speech/stream",
                    "/api/vocal-reactions/ensure",
                    "/api/music/start",
                ):
                    with self.subTest(route=route), self.assertRaises(HTTPError) as error:
                        urlopen(Request(url + route, data=b"{}"))
                    self.assertEqual(error.exception.code, 409)
                    self.assertTrue(json.load(error.exception)["resourcePaused"])
                with urlopen(url + "/api/resources") as response:
                    self.assertTrue(json.load(response)["active"])
                with urlopen(url + "/api/reminders") as response:
                    self.assertEqual(json.load(response)["items"], [])
                with self.assertRaises(HTTPError) as error:
                    urlopen(Request(url + "/api/resources/notification-test", data=b""))
                self.assertEqual(error.exception.code, 403)


if __name__ == "__main__":
    unittest.main()
