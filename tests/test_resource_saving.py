"""Resource admission, hysteresis and reminder delivery remain independent of the UI."""

from datetime import datetime, timedelta, timezone
import json
import io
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
            store.patch_settings(
                {
                    "resourceMode": "automatic",
                    "resourceGames": "game.exe\nother.exe",
                }
            )
            self.assertEqual(
                Store(directory).effective_settings()["resourceGames"], "game.exe\nother.exe"
            )
            store.patch_settings({"resourceGames": ""})
            self.assertEqual(Store(directory).effective_settings()["resourceGames"], "")
            for values in (
                {"resourceMode": "invalid"},
                {"nativeReminders": True},
                {"resourceGames": "x" * 4001},
            ):
                with self.subTest(values=values), self.assertRaises(ValueError):
                    store.patch_settings(values)

    def test_removes_obsolete_windows_reminder_setting_from_existing_config(self):
        with temporary_directory() as directory:
            store = Store(directory)
            store.patch_settings({"resourceMode": "automatic", "resourceGames": ""})
            config = store.settings()
            config["values"]["nativeReminders"] = True
            store.config_path.write_text(json.dumps(config), encoding="utf-8")
            values = Store(directory).settings()["values"]
            self.assertNotIn("nativeReminders", values)
            self.assertEqual(values["resourceMode"], "automatic")
            self.assertEqual(values["resourceGames"], "")

    def test_thresholds_persist_and_reject_invalid_values(self):
        with temporary_directory() as directory:
            store = Store(directory)
            thresholds = {
                "resourceEnterSeconds": 30,
                "resourceResumeSeconds": 0,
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
            store.config["resourceMonitor"] = {
                "enterSeconds": 25,
                "resumeSeconds": 12,
                "minFreeVramMiB": 0,
            }
            self.assertEqual(store.effective_settings()["resourceEnterSeconds"], 25)
            self.assertEqual(store.effective_settings()["resourceResumeSeconds"], 12)
            self.assertEqual(store.public_settings()["defaults"]["resourceMinFreeVramMiB"], 0)
            store.patch_settings({"resourceEnterSeconds": 40})
            self.assertEqual(store.effective_settings()["resourceEnterSeconds"], 40)
            store.patch_settings({"resourceResumeSeconds": 0})
            self.assertEqual(Store(directory).effective_settings()["resourceResumeSeconds"], 0)


class ResourcePolicyTests(unittest.TestCase):
    def setUp(self):
        self.values = {"resourceMode": "automatic", "resourceGames": ""}
        self.metrics = {"processes": {}, "gpu": {}}
        self.now = 0
        self.release = Mock(return_value=True)
        self.resume = Mock()
        self.events = []
        self.policy = ResourcePolicy(
            lambda: self.values,
            lambda: self.metrics,
            self.release,
            self.resume,
            load_defaults()["resourceMonitor"],
            clock=lambda: self.now,
            event_log=self.events.append,
        )

    def test_transition_log_contains_evidence_without_repeating_every_poll(self):
        self.metrics = {
            "processes": {42: "game.exe", 43: "unrelated.exe"},
            "gpu": {42: 90},
            "cpu": 12,
            "freeVramMiB": [2048],
        }
        self.policy.tick()
        self.now = 6
        self.policy.tick()
        self.policy.tick()
        starts = [event for event in self.events if event["event"] == "saving_started"]
        self.assertEqual(len(starts), 1)
        self.assertEqual(starts[0]["reason"], "gpu")
        self.assertEqual(starts[0]["metrics"]["gpu"], {42: 90})
        self.assertEqual(starts[0]["thresholds"]["gpuPercent"], 60)
        self.assertEqual(starts[0]["sustained_seconds"], 6)
        self.assertEqual(starts[0]["trigger_processes"], [{"pid": 42, "name": "game.exe"}])
        self.assertNotIn("processes", starts[0]["metrics"])
        self.metrics = {"processes": {}, "gpu": {}}
        self.now = 10
        self.policy.tick()
        self.now = 55
        self.policy.tick()
        self.policy.tick()
        ends = [event for event in self.events if event["event"] == "saving_ended"]
        self.assertEqual(len(ends), 1)
        self.assertFalse(ends[0]["active"])
        self.assertEqual(ends[0]["duration_seconds"], 49)
        self.assertEqual(ends[0]["quiet_seconds"], 45)
        self.assertEqual(ends[0]["source"], "quiet")
        self.assertEqual(sum(event["event"] == "resources_released" for event in self.events), 1)

    def test_emergency_manual_and_disabled_transitions_are_logged(self):
        self.policy.tick()
        self.policy.memory_failure(RuntimeError("CUDA out of memory"))
        self.assertEqual(self.events[-1]["source"], "allocation_failure")
        self.policy.tick()
        self.assertEqual(self.events[-1]["event"], "resources_released")
        self.values["resourceMode"] = "paused"
        self.policy.tick()
        self.assertEqual(self.events[-1]["event"], "saving_reason_changed")
        self.assertEqual(self.events[-1]["reason"], "manual")
        self.values["resourceMode"] = "off"
        self.policy.tick()
        self.assertEqual(self.events[-1]["event"], "saving_ended")
        self.assertEqual(self.events[-1]["source"], "disabled")
        self.policy.close()
        self.assertEqual(self.events[-1]["event"], "monitor_stopped")

    def test_failed_release_logs_completion_only_after_success(self):
        self.release.side_effect = [False, True]
        self.values["resourceMode"] = "paused"
        self.policy.tick()
        self.assertNotIn("resources_released", [event["event"] for event in self.events])
        self.policy.tick()
        self.assertEqual(self.events[-1]["event"], "resources_released")

    def test_monitor_errors_do_not_activate_saving_and_are_logged_once(self):
        self.policy.sample = Mock(side_effect=OSError("Counters unavailable"))
        for self.now in (0, 100, 200):
            self.policy.tick()
        self.assertFalse(self.policy.active)
        self.release.assert_not_called()
        self.assertEqual(sum(event["event"] == "monitor_error" for event in self.events), 1)
        self.policy.sample = lambda: self.metrics
        self.policy.tick()
        self.assertEqual(self.events[-1]["event"], "monitor_recovered")

    def test_log_failure_does_not_block_saving_or_resuming(self):
        self.policy.event_log = Mock(side_effect=OSError("Disk unavailable"))
        self.values["resourceMode"] = "paused"
        with patch("sys.stderr", new=io.StringIO()) as output:
            self.policy.tick()
            self.values["resourceMode"] = "off"
            self.policy.tick()
        self.release.assert_called_once()
        self.resume.assert_called_once()
        self.assertEqual(output.getvalue().count("Resource event logging failed"), 1)

    def test_low_vram_can_trigger_without_an_external_application(self):
        self.metrics = {"processes": {}, "gpu": {}, "freeVramMiB": [300]}
        self.policy.tick()
        self.assertFalse(self.policy.active)
        self.now = 6
        self.policy.tick()
        start = next(event for event in self.events if event["event"] == "saving_started")
        self.assertEqual(start["reason"], "memory")
        self.assertEqual(start["source"], "sample")
        self.assertEqual(start["trigger_processes"], [])
        self.assertEqual(start["metrics"]["freeVramMiB"], [300])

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

    def test_resume_delay_can_change_while_waiting(self):
        self.values["resourceMode"] = "paused"
        self.policy.tick()
        self.values["resourceMode"] = "automatic"
        self.now = 10
        self.policy.tick()
        self.now = 14
        self.policy.tick()
        self.assertTrue(self.policy.active)
        self.values["resourceResumeSeconds"] = 5
        self.now = 15
        self.policy.tick()
        self.assertFalse(self.policy.active)
        self.resume.assert_called_once()

    def test_zero_resume_delay_waits_for_detected_application_exit(self):
        self.values["resourceResumeSeconds"] = 0
        self.metrics = {"processes": {42: "game.exe"}, "gpu": {42: 90}}
        self.policy.tick()
        self.now = 6
        self.policy.tick()
        self.metrics["gpu"] = {}
        self.now = 100
        self.policy.tick()
        self.assertTrue(self.policy.active)
        self.metrics["processes"] = {}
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
        self.now = 0
        self.expected_notification = {
            "source": "scheduled-task",
            "scheduleId": self.item["id"],
            "id": self.item["id"],
            "text": self.item["text"],
            "dueAt": self.item["dueAt"],
            "status": "pending",
        }
        self.scheduler = ReminderScheduler(self.directory.name, clock=lambda: self.now)
        self.sender = Mock()
        self.prefer_voice = False
        self.delivery = ReminderDelivery(
            self.scheduler, lambda: self.prefer_voice, self.sender, clock=lambda: self.now
        )

    def test_delivers_without_browser_and_does_not_repeat_after_restart(self):
        self.delivery.tick()
        self.delivery.tick()
        self.sender.assert_called_once_with(self.expected_notification)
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

    def test_gives_voice_priority_and_does_not_send_a_second_notification(self):
        self.prefer_voice = True
        self.delivery.tick()
        (event,) = self.scheduler.drain_events()
        self.assertEqual(event["event"], "reminder-fired")
        claim = self.scheduler.claim_voice(self.item["id"])
        self.assertIsNone(self.scheduler.claim_voice(self.item["id"]))
        self.now = 10
        self.delivery.tick()
        self.sender.assert_not_called()
        self.scheduler.finish_voice(self.item["id"], claim["token"], True)
        self.delivery.tick()
        self.sender.assert_not_called()
        self.assertEqual(self.scheduler.drain_events(), [])

    def test_falls_back_when_no_frontend_claims_playback(self):
        self.prefer_voice = True
        self.delivery.tick()
        self.sender.assert_not_called()
        self.now = 5
        self.delivery.tick()
        self.sender.assert_called_once_with(self.expected_notification)
        self.assertIsNone(self.scheduler.claim_voice(self.item["id"]))

    def test_failed_playback_falls_back_without_waiting(self):
        self.prefer_voice = True
        claim = self.scheduler.claim_voice(self.item["id"])
        self.scheduler.finish_voice(self.item["id"], claim["token"], False, native_fallback=True)
        self.assertIsNone(self.scheduler.claim_voice(self.item["id"]))
        self.delivery.tick()
        self.sender.assert_called_once_with(self.expected_notification)

    def test_second_due_reminder_waits_for_current_playback(self):
        queued = {**self.item, "id": "queued"}
        with temporary_directory() as directory:
            Path(directory, "reminders.json").write_text(
                json.dumps([self.item, queued]), encoding="utf-8"
            )
            scheduler = ReminderScheduler(directory, clock=lambda: self.now)
            delivery = ReminderDelivery(scheduler, lambda: True, self.sender)
            claim = scheduler.claim_voice(self.item["id"])
            delivery.tick()
            self.now = 10
            delivery.tick()
            self.sender.assert_not_called()
            self.assertIsNone(scheduler.claim_voice(queued["id"]))
            scheduler.finish_voice(self.item["id"], claim["token"], True)
            delivery.tick()
            self.sender.assert_not_called()
            self.assertIsNotNone(scheduler.claim_voice(queued["id"]))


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
                    "/api/music/start",
                    "/api/recognition/prepare",
                    "/api/speech/ensure",
                    "/api/speech/prepare",
                    "/api/speech/stream",
                    "/api/speech/synthesize",
                    "/api/transcribe",
                    "/api/vocal-library/generate",
                ):
                    with self.subTest(route=route):
                        with self.assertRaises(HTTPError) as error:
                            urlopen(Request(url + route, data=b"{}"))
                        with error.exception as response:
                            self.assertEqual(response.code, 409)
                            self.assertTrue(json.load(response)["resourcePaused"])
                with urlopen(url + "/api/resources") as response:
                    self.assertTrue(json.load(response)["active"])
                with urlopen(url + "/api/reminders") as response:
                    self.assertEqual(json.load(response)["items"], [])
                with self.assertRaises(HTTPError) as error:
                    urlopen(Request(url + "/api/resources/notification-test", data=b""))
                self.assertEqual(error.exception.code, 403)
                error.exception.close()


if __name__ == "__main__":
    unittest.main()
