"""Mobile device pairing and idempotent offline delivery for one shared PC."""

from datetime import datetime, timedelta, timezone
from contextlib import contextmanager
import hashlib
import json
import secrets
import sqlite3
import threading
import time
from pathlib import Path


PAIRING_TTL = timedelta(minutes=3)
MAX_PAIR_ATTEMPTS = 5
MAX_ITEMS_PER_BATCH = 100
MAX_PAYLOAD_BYTES = 8_000_000
ITEM_TYPES = {"note", "health", "read", "reminder"}


class PhoneRhythm:
    """Keep only the latest analyzed beat while a paired phone is listening."""

    def __init__(self):
        self.lock = threading.Lock()
        self.sequence = 0
        self.reset()

    def reset(self):
        with self.lock:
            self.requested_until = 0
            self.expires = 0
            self.frame = None
            self.page = None

    def desktop(self, features, running, now=None, *, page=None):
        now = time.monotonic() if now is None else now
        with self.lock:
            if now >= self.requested_until or (not running and self.page == page):
                self.frame = None
                self.page = None
            elif (
                running
                and isinstance(features, dict)
                and type(features.get("energy")) in (float, int)
                and type(features.get("time")) in (float, int)
                and isinstance(features.get("bands"), dict)
            ):
                self.page = page
                self.sequence += 1
                self.frame = {"features": features, "sequence": self.sequence}
                self.expires = now + 1.4
            return now < self.requested_until

    def read(self, now=None):
        now = time.monotonic() if now is None else now
        with self.lock:
            self.requested_until = now + 4
            return self.frame if now < self.expires else None


def utc_now():
    return datetime.now(timezone.utc)


def iso(value):
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


class MobileGateway:
    """Store paired devices and their shared inbox in a local SQLite database."""

    def __init__(self, directory, clock=utc_now):
        self.path = Path(directory) / "mobile.sqlite3"
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.clock = clock
        self.lock = threading.RLock()
        self._initialize()

    @contextmanager
    def _connect(self):
        connection = sqlite3.connect(self.path, timeout=10)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys=ON")
        try:
            yield connection
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    def _initialize(self):
        with self._connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS mobile_meta (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS mobile_pairing (
                    code_hash TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    expires_at TEXT NOT NULL,
                    attempts INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS mobile_devices (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    name TEXT NOT NULL,
                    token_hash TEXT NOT NULL UNIQUE,
                    created_at TEXT NOT NULL,
                    revoked_at TEXT
                );
                CREATE INDEX IF NOT EXISTS mobile_devices_user ON mobile_devices(user_id);
                CREATE TABLE IF NOT EXISTS mobile_inbox (
                    user_id TEXT NOT NULL,
                    item_id TEXT NOT NULL,
                    device_id TEXT NOT NULL REFERENCES mobile_devices(id),
                    kind TEXT NOT NULL,
                    payload TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    PRIMARY KEY (user_id, item_id)
                );
                CREATE INDEX IF NOT EXISTS mobile_inbox_user ON mobile_inbox(user_id, created_at);
                CREATE TABLE IF NOT EXISTS mobile_reminders (
                    user_id TEXT NOT NULL,
                    mobile_id TEXT NOT NULL,
                    pc_id TEXT NOT NULL UNIQUE,
                    PRIMARY KEY (user_id, mobile_id)
                );
            """)
            db.execute(
                "INSERT OR IGNORE INTO mobile_meta(key, value) VALUES ('server_id', ?)",
                (secrets.token_urlsafe(18),),
            )

    @staticmethod
    def _digest(value):
        return hashlib.sha256(value.encode("utf-8")).hexdigest()

    def server_id(self):
        with self._connect() as db:
            return db.execute("SELECT value FROM mobile_meta WHERE key='server_id'").fetchone()[0]

    def create_pairing(self):
        user_id = "default"
        code = secrets.token_urlsafe(24)
        expiry = self.clock() + PAIRING_TTL
        with self.lock, self._connect() as db:
            db.execute("DELETE FROM mobile_pairing WHERE expires_at < ?", (iso(self.clock()),))
            db.execute(
                "INSERT INTO mobile_pairing(code_hash, user_id, expires_at, attempts) VALUES (?, ?, ?, ?)",
                (self._digest(code), user_id, iso(expiry), MAX_PAIR_ATTEMPTS),
            )
        return {"code": code, "userId": user_id, "expiresAt": iso(expiry)}

    def pair(self, code, device_name):
        if not isinstance(code, str) or not isinstance(device_name, str):
            raise ValueError("Invalid pairing request.")
        if (
            not device_name.strip()
            or len(device_name) > 120
            or any(ord(char) < 32 for char in device_name)
        ):
            raise ValueError("Invalid device name.")
        digest = self._digest(code)
        with self.lock, self._connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM mobile_pairing WHERE code_hash=?", (digest,)).fetchone()
            if (
                row is None
                or row["user_id"] != "default"
                or row["expires_at"] < iso(self.clock())
                or row["attempts"] <= 0
            ):
                db.execute("DELETE FROM mobile_pairing WHERE code_hash=?", (digest,))
                raise ValueError("Pairing code is invalid or expired.")
            device_id = secrets.token_urlsafe(18)
            token = secrets.token_urlsafe(32)
            db.execute(
                "INSERT INTO mobile_devices(id, user_id, name, token_hash, created_at) VALUES (?, ?, ?, ?, ?)",
                (
                    device_id,
                    row["user_id"],
                    device_name.strip(),
                    self._digest(token),
                    iso(self.clock()),
                ),
            )
            db.execute("DELETE FROM mobile_pairing WHERE code_hash=?", (digest,))
            return {
                "serverId": self.server_id(),
                "deviceId": device_id,
                "token": token,
                "userId": row["user_id"],
            }

    def authenticate(self, token):
        if not isinstance(token, str) or not token or len(token) > 256:
            return None
        with self._connect() as db:
            row = db.execute(
                "SELECT id, user_id, name FROM mobile_devices WHERE token_hash=? AND user_id='default' AND revoked_at IS NULL",
                (self._digest(token),),
            ).fetchone()
        return dict(row) if row else None

    def devices(self, user_id):
        with self._connect() as db:
            return [
                dict(row)
                for row in db.execute(
                    "SELECT id, name, created_at AS createdAt, revoked_at AS revokedAt FROM mobile_devices WHERE user_id=? ORDER BY name COLLATE NOCASE, id",
                    (user_id,),
                )
            ]

    def revoke(self, user_id, device_id):
        with self.lock, self._connect() as db:
            cursor = db.execute(
                "UPDATE mobile_devices SET revoked_at=? WHERE id=? AND user_id=? AND revoked_at IS NULL",
                (iso(self.clock()), device_id, user_id),
            )
            return cursor.rowcount == 1

    def accept_items(self, device, items):
        if not isinstance(items, list) or len(items) > MAX_ITEMS_PER_BATCH:
            raise ValueError("A batch must contain at most 100 items.")
        accepted = []
        with self.lock, self._connect() as db:
            db.execute("BEGIN IMMEDIATE")
            live = db.execute(
                "SELECT 1 FROM mobile_devices WHERE id=? AND user_id=? AND revoked_at IS NULL",
                (device["id"], device["user_id"]),
            ).fetchone()
            if not live:
                raise PermissionError("Mobile device access was revoked.")
            for item in items:
                if not isinstance(item, dict) or set(item) != {
                    "id",
                    "type",
                    "payload",
                    "createdAt",
                }:
                    raise ValueError("Invalid offline item fields.")
                item_id = item["id"]
                kind = item["type"]
                payload = item["payload"]
                if not isinstance(item_id, str) or not 1 <= len(item_id) <= 128:
                    raise ValueError("Invalid offline item ID.")
                if kind not in ITEM_TYPES or not isinstance(payload, dict):
                    raise ValueError("Invalid offline item type or payload.")
                encoded = json.dumps(
                    payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False
                )
                if len(encoded.encode("utf-8")) > MAX_PAYLOAD_BYTES:
                    raise ValueError("Offline item is too large.")
                try:
                    created_at = datetime.fromisoformat(item["createdAt"].replace("Z", "+00:00"))
                    if created_at.tzinfo is None:
                        raise ValueError
                except (AttributeError, ValueError):
                    raise ValueError("Offline item time must include a timezone.") from None
                cursor = db.execute(
                    "INSERT OR IGNORE INTO mobile_inbox(user_id, item_id, device_id, kind, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                    (device["user_id"], item_id, device["id"], kind, encoded, iso(created_at)),
                )
                accepted.append(
                    {"id": item_id, "status": "accepted" if cursor.rowcount else "duplicate"}
                )
        return accepted

    def watch_days(self, days=7):
        """Keep the most recent measurement per day and metric across paired devices."""
        today = self.clock().astimezone().date()
        start = today - timedelta(days=days - 1)
        with self._connect() as db:
            rows = db.execute(
                """
                SELECT payload FROM mobile_inbox
                WHERE user_id='default' AND kind='health'
                    AND json_extract(payload, '$.date') BETWEEN ? AND ?
                ORDER BY created_at, rowid
                """,
                (start.isoformat(), today.isoformat()),
            )
            daily = {}
            for row in rows:
                payload = json.loads(row["payload"])
                day = payload.get("date")
                metric = payload.get("metric")
                value = payload.get("value")
                if not isinstance(day, str) or not isinstance(metric, str):
                    continue
                try:
                    if datetime.strptime(day, "%Y-%m-%d").date().isoformat() != day:
                        continue
                except ValueError:
                    continue
                # Earlier APKs sent workout sessions instead of a daily count.
                if metric == "EXERCISE" and isinstance(value, list):
                    value = len(value)
                if type(value) not in (int, float) or not 0 <= value <= 100_000_000:
                    continue
                if metric == "EXERCISE" and isinstance(value, int):
                    key = "workouts"
                elif metric == "STEPS" and isinstance(value, int):
                    key = "steps"
                elif metric == "DISTANCE":
                    key, value = "distanceKm", round(value / 1000, 2)
                elif metric == "SLEEP" and value <= 24 * 60:
                    key, value = "sleepMinutes", round(value)
                else:
                    continue
                daily.setdefault(day, {"date": day})[key] = value
        return [daily[key] for key in sorted(daily, reverse=True)]

    def note_attachment(self, user_id, item_id):
        with self._connect() as db:
            row = db.execute(
                "SELECT payload FROM mobile_inbox WHERE user_id=? AND item_id=? AND kind='note'",
                (user_id, item_id),
            ).fetchone()
        return json.loads(row["payload"]).get("attachment") if row else None

    def inbox(self, user_id, kind=None):
        query = "SELECT item_id AS id, kind AS type, payload, created_at AS createdAt FROM mobile_inbox WHERE user_id=?"
        if kind == "note":
            # Never include binary data in a recurring sync or desktop listing.
            query = """
                SELECT item_id AS id, kind AS type,
                       json_remove(payload, '$.attachment.data') AS payload, created_at AS createdAt
                FROM mobile_inbox WHERE user_id=?
            """
        params = [user_id]
        if kind:
            query += " AND kind=?"
            params.append(kind)
        query += " ORDER BY created_at, item_id"
        with self._connect() as db:
            return [
                {**dict(row), "payload": json.loads(row["payload"])}
                for row in db.execute(query, params)
            ]

    def reminder_pc_id(self, user_id, mobile_id):
        with self._connect() as db:
            row = db.execute(
                "SELECT pc_id FROM mobile_reminders WHERE user_id=? AND mobile_id=?",
                (user_id, mobile_id),
            ).fetchone()
            return row["pc_id"] if row else None

    def bind_reminder_pc_id(self, user_id, mobile_id, pc_id):
        with self.lock, self._connect() as db:
            db.execute(
                "INSERT OR IGNORE INTO mobile_reminders(user_id, mobile_id, pc_id) VALUES (?, ?, ?)",
                (user_id, mobile_id, pc_id),
            )
            row = db.execute(
                "SELECT pc_id FROM mobile_reminders WHERE user_id=? AND mobile_id=?",
                (user_id, mobile_id),
            ).fetchone()
            return row["pc_id"]

    def reminder_mappings(self, user_id):
        with self._connect() as db:
            return {
                row["mobile_id"]: row["pc_id"]
                for row in db.execute(
                    "SELECT mobile_id, pc_id FROM mobile_reminders WHERE user_id=?",
                    (user_id,),
                )
            }
