"""Verify shared mobile pairing, consent, revocation, and duplicate delivery."""

from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from datetime import datetime, timedelta, timezone


from mika.mobile import MobileGateway


class Clock:
    def __init__(self):
        self.value = datetime(2026, 12, 30, tzinfo=timezone.utc)

    def __call__(self):
        return self.value


def item(identifier, kind="note", payload=None):
    return {
        "id": identifier,
        "type": kind,
        "payload": payload or {"text": "Remember this"},
        "createdAt": "2026-12-30T12:00:00Z",
    }


def paired(gateway, name="Test phone"):
    challenge = gateway.create_pairing()
    result = gateway.pair(challenge["code"], name)
    return gateway.authenticate(result["token"]), result


class MobileTests(TestCase):
    def test_phone_music_waits_for_a_listener_and_expires_without_new_beats(self):
        from mika.mobile import PhoneRhythm

        rhythm = PhoneRhythm()
        features = {"time": 1.0, "energy": 0.6, "bands": {"bass": 0.5}}
        assert not rhythm.desktop(features, True, 1)
        assert rhythm.read(2) is None
        assert rhythm.desktop(features, True, 2.1)
        assert rhythm.read(2.2)["features"] == features
        rhythm.desktop(features, True, 2.3, page="music")
        rhythm.desktop(None, False, 2.4, page="other")
        assert rhythm.read(2.5)["features"] == features
        rhythm.desktop(None, False, 2.6, page="music")
        assert rhythm.read(2.7) is None
        rhythm.desktop(features, True, 2.8)

        assert rhythm.read(4.5) is None
        assert not rhythm.desktop(features, True, 9)
        assert rhythm.read(10) is None
        rhythm.desktop(features, True, 10.1)
        rhythm.reset()
        assert rhythm.read(10.2) is None

    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.tmp_path = Path(directory.name)

    def replace(self, module, name, value):
        replacement = patch.object(module, name, value)
        replacement.start()
        self.addCleanup(replacement.stop)

    def test_pairing_is_one_time_for_the_shared_account(self):
        tmp_path = self.tmp_path
        gateway = MobileGateway(tmp_path)
        challenge = gateway.create_pairing()
        result = gateway.pair(challenge["code"], "Test phone")

        assert gateway.authenticate(result["token"]) == {
            "id": result["deviceId"],
            "user_id": "default",
            "name": "Test phone",
        }
        with self.assertRaisesRegex(ValueError, "invalid or expired"):
            gateway.pair(challenge["code"], "Second device")

    def test_pairing_expires(self):
        tmp_path = self.tmp_path
        clock = Clock()
        gateway = MobileGateway(tmp_path, clock)
        challenge = gateway.create_pairing()
        clock.value += timedelta(minutes=4)

        with self.assertRaisesRegex(ValueError, "invalid or expired"):
            gateway.pair(challenge["code"], "Test phone")

    def test_paired_devices_share_notes_with_independent_revocation(self):
        tmp_path = self.tmp_path
        gateway = MobileGateway(tmp_path)
        device, result = paired(gateway)
        second_challenge = gateway.create_pairing()
        second = gateway.authenticate(gateway.pair(second_challenge["code"], "Tablet")["token"])

        assert gateway.accept_items(device, [item("n1"), item("n1")]) == [
            {"id": "n1", "status": "accepted"},
            {"id": "n1", "status": "duplicate"},
        ]
        assert gateway.inbox("default") == [
            {
                "id": "n1",
                "type": "note",
                "payload": {"text": "Remember this"},
                "createdAt": "2026-12-30T12:00:00Z",
            }
        ]
        assert gateway.inbox(second["user_id"]) == gateway.inbox("default")
        assert second["id"] != device["id"]
        assert gateway.revoke("default", result["deviceId"])
        assert gateway.authenticate(result["token"]) is None
        with self.assertRaises(PermissionError):
            gateway.accept_items(device, [item("n2")])

    def test_watch_summary_consent_and_daily_corrections(self):
        from mika import server
        from mika.storage import Store

        store = Store(self.tmp_path)
        gateway = MobileGateway(self.tmp_path)
        device, _ = paired(gateway)
        today = gateway.clock().astimezone().date()

        def measurement(identifier, metric, value, age=0):
            return item(
                identifier,
                "health",
                {
                    "metric": metric,
                    "date": (today - timedelta(days=age)).isoformat(),
                    "value": value,
                    "source": "Untrusted metadata",
                },
            )

        gateway.accept_items(
            device,
            [
                measurement("a", "STEPS", 2000),
                measurement("b", "STEPS", 3400),
                measurement("c", "DISTANCE", 2400),
                measurement("d", "EXERCISE", [{"start": "private time"}]),
                measurement("e", "SLEEP", 455, 6),
                measurement("f", "SLEEP", 100, 7),
                measurement("g", "SLEEP", "invalid"),
                measurement("h", "UNEXPECTED", 42),
                measurement("i", "STEPS", 0, 6),
                measurement("j", "EXERCISE", 3, 6),
            ],
        )
        expected = [
            {"date": today.isoformat(), "steps": 3400, "distanceKm": 2.4, "workouts": 1},
            {
                "date": (today - timedelta(days=6)).isoformat(),
                "sleepMinutes": 455,
                "steps": 0,
                "workouts": 3,
            },
        ]
        assert gateway.watch_days() == expected
        self.replace(server, "mobile_gateway", lambda: gateway)
        assert store.effective_settings()["watchSummariesInChat"] is False
        assert server.watch_chat_context(store.effective_settings()) == {}
        assert server.watch_chat_context({"watchSummariesInChat": "true"}) == {}
        store.patch_settings({"watchSummariesInChat": True})
        assert server.watch_chat_context(store.effective_settings()) == {
            "watchDailySummaries": expected
        }
        store.patch_settings({"watchSummariesInChat": False})
        assert server.watch_chat_context(store.effective_settings()) == {}
        assert gateway.watch_days() == expected

    def test_health_inbox_requires_a_structured_summary(self):
        tmp_path = self.tmp_path
        gateway = MobileGateway(tmp_path)
        device, _ = paired(gateway)
        with self.assertRaises(ValueError):
            gateway.accept_items(device, [item("h1", "health", [{"steps": 1200}, None])])

    def test_snapshot_contains_stored_conversations_projects_and_notes(self):
        tmp_path = self.tmp_path
        from mika import server
        from mika.mobile import MobileGateway
        from mika.reminders import ReminderScheduler
        from mika.storage import Store

        store = Store(tmp_path)
        gateway = MobileGateway(tmp_path)
        scheduler = ReminderScheduler(tmp_path)
        with store.connection() as db:
            db.execute(
                "INSERT INTO conversations(id, title, created_at, updated_at) VALUES (?, ?, ?, ?)",
                ("conversation-1", "Trip", "2026-12-30T00:00:00Z", "2026-12-30T00:00:00Z"),
            )
            db.execute(
                "INSERT INTO knowledge_projects(id, title, summary, author, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (
                    "project-1",
                    "Holiday",
                    "Plan details",
                    "user",
                    "2026-12-30T00:00:00Z",
                    "2026-12-30T00:00:00Z",
                ),
            )
            db.execute(
                "INSERT INTO knowledge_project_links(project_id, kind, target_id) VALUES (?, ?, ?)",
                ("project-1", "conversation", "conversation-1"),
            )
        device, _ = paired(gateway)
        gateway.accept_items(device, [item("n1")])
        reminder = {
            "id": "reminder-mobile-1",
            "title": "Call home",
            "dueAt": "2027-01-02T09:00:00Z",
            "status": "pending",
        }
        delivery = item("r1", "reminder", reminder)
        gateway.accept_items(device, [delivery])
        server.sync_mobile_reminders(gateway, scheduler, "default", [delivery])
        server.sync_mobile_reminders(gateway, scheduler, "default", [delivery])
        self.replace(server.GOOGLE_CONNECTION, "status", lambda: {"connected": False})

        snapshot = server.mobile_snapshot(
            "default", store=store, gateway=gateway, scheduler=scheduler
        )

        assert snapshot["conversations"][0]["id"] == "conversation-1"
        assert snapshot["projects"] == [
            {
                "id": "project-1",
                "title": "Holiday",
                "summary": "Plan details",
                "conversationIds": ["conversation-1"],
            }
        ]
        assert snapshot["notes"][0]["id"] == "n1"
        assert len(snapshot["reminders"]) == 1
        assert snapshot["reminders"][0]["id"] == reminder["id"]
        assert snapshot["reminders"][0]["title"] == reminder["title"]
        assert snapshot["reminders"][0]["dueAt"].replace("+00:00", "Z") == reminder["dueAt"]
