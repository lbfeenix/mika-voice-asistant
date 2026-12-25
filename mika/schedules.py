"""Local recurring schedules, execution records and reminder delivery."""

from calendar import monthrange
from datetime import datetime, timedelta, timezone
import uuid
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from mika.name_order import name_sort_key


SOURCE = "scheduled-task"
REPEATS = {"once", "daily", "weekly", "monthly"}


def next_occurrence(anchor, zone, repeat, after):
    """Use the original wall-clock date and time, including across DST and short months."""
    local = datetime.fromisoformat(anchor)
    tz = ZoneInfo(zone)
    candidate = local
    if repeat == "once":
        stamp = candidate.replace(tzinfo=tz).astimezone(timezone.utc)
        return stamp if stamp > after else None
    if repeat in {"daily", "weekly"}:
        step = 1 if repeat == "daily" else 7
        elapsed = (after.astimezone(tz).date() - local.date()).days
        candidate += timedelta(days=max(0, elapsed // step) * step)
        while candidate.replace(tzinfo=tz).astimezone(timezone.utc) <= after:
            candidate += timedelta(days=step)
        return candidate.replace(tzinfo=tz).astimezone(timezone.utc)
    month = local.year * 12 + local.month - 1
    current = after.astimezone(tz)
    month = max(month, current.year * 12 + current.month - 1)
    while True:
        year, index = divmod(month, 12)
        candidate = local.replace(
            year=year, month=index + 1, day=min(local.day, monthrange(year, index + 1)[1])
        )
        stamp = candidate.replace(tzinfo=tz).astimezone(timezone.utc)
        if stamp > after:
            return stamp
        month += 1


def validate_schedule(body):
    title, prompt = body.get("title"), body.get("prompt")
    anchor, zone = body.get("anchor"), body.get("zone")
    repeat, kind = body.get("repeat"), body.get("kind")
    history, web = body.get("historyDays"), body.get("webSearch")
    if not isinstance(title, str) or not 0 < len(title.strip()) <= 120:
        raise ValueError("Enter a schedule name of up to 120 characters.")
    if (
        not isinstance(kind, str)
        or not isinstance(repeat, str)
        or kind not in {"reminder", "ai"}
        or repeat not in REPEATS
    ):
        raise ValueError("Invalid schedule type or repetition.")
    if not isinstance(prompt, str) or len(prompt) > 12000 or (kind == "ai" and not prompt.strip()):
        raise ValueError("Enter a task instruction of up to 12,000 characters.")
    if type(history) is not int or not 0 <= history <= 31 or type(web) is not bool:
        raise ValueError("Invalid scheduled task options.")
    try:
        local = datetime.fromisoformat(anchor)
        if local.tzinfo is not None or not 2000 <= local.year <= 2100:
            raise ValueError()
        ZoneInfo(zone)
    except (TypeError, ValueError, ZoneInfoNotFoundError):
        raise ValueError("Enter a valid local date, time and time zone.") from None
    return (
        title.strip(),
        prompt.strip(),
        local.isoformat(),
        zone,
        repeat,
        kind,
        history,
        int(web),
    )


class Schedules:
    def __init__(self, notifications):
        self.notifications = notifications

    def list(self):
        with self.notifications.connection() as db:
            rows = [
                dict(row)
                for row in db.execute("""
                SELECT s.*, r.state AS lastState, r.result AS lastResult, r.title AS lastTitle,
                    r.due_at AS lastDue,
                    r.started_at AS lastStartedAt, r.delivered AS lastDelivered
                FROM schedules s LEFT JOIN scheduled_runs r ON r.id=(
                    SELECT id FROM scheduled_runs WHERE schedule_id=s.id ORDER BY due_at DESC LIMIT 1)
            """)
            ]
            return sorted(rows, key=lambda row: (name_sort_key(row["title"]), row["id"]))

    def save(self, body, now):
        values = validate_schedule(body)
        identifier = body.get("id") or uuid.uuid4().hex
        if not isinstance(identifier, str):
            raise ValueError("Invalid schedule ID.")
        next_due = next_occurrence(values[2], values[3], values[4], now)
        if next_due is None:
            raise ValueError("Choose a future time.")
        with self.notifications.connection() as db:
            if body.get("id"):
                changed = db.execute(
                    """UPDATE schedules SET title=?, prompt=?, anchor=?, zone=?,
                    repeat=?, kind=?, historyDays=?, webSearch=?, next_due=? WHERE id=?""",
                    (*values, next_due.isoformat(), identifier),
                ).rowcount
                if not changed:
                    raise ValueError("The schedule was not found.")
            else:
                db.execute(
                    "INSERT INTO schedules (id,title,prompt,anchor,zone,repeat,kind,historyDays,webSearch,next_due,enabled,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,1,?)",
                    (identifier, *values, next_due.isoformat(), now.isoformat()),
                )
        return identifier

    def enable(self, identifier, enabled, now):
        if not isinstance(identifier, str) or type(enabled) is not bool:
            raise ValueError("Invalid schedule state.")
        with self.notifications.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM schedules WHERE id=?", (identifier,)).fetchone()
            if not row:
                raise ValueError("The schedule was not found.")
            next_due = row["next_due"]
            if enabled and not row["enabled"]:
                stamp = next_occurrence(row["anchor"], row["zone"], row["repeat"], now)
                if stamp is None:
                    raise ValueError("Choose a new future time before enabling this schedule.")
                next_due = stamp.isoformat()
            db.execute(
                "UPDATE schedules SET enabled=?, next_due=? WHERE id=?",
                (enabled, next_due, identifier),
            )

    def delete(self, identifier):
        if not isinstance(identifier, str):
            raise ValueError("Invalid schedule ID.")
        with self.notifications.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT kind FROM schedules WHERE id=?", (identifier,)).fetchone()
            if row is None:
                raise ValueError("The schedule was not found.")
            if row["kind"] == "reminder":
                db.execute(
                    "UPDATE scheduled_runs SET delivered=1 WHERE schedule_id=?", (identifier,)
                )
            db.execute("DELETE FROM schedules WHERE id=?", (identifier,))

    def recover(self):
        with self.notifications.connection() as db:
            db.execute(
                "UPDATE scheduled_runs SET state='failed', result=title || ': Execution was interrupted.' WHERE state='running'"
            )

    def claim(self, now, *, allow_ai=True, kind=None, materialize=False):
        with self.notifications.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute(
                "SELECT * FROM schedules WHERE enabled=1 AND next_due<=? AND (kind='reminder' OR ?) AND (? IS NULL OR kind=?) ORDER BY next_due LIMIT 1",
                (now.isoformat(), allow_ai, kind, kind),
            ).fetchone()
            if row is None:
                return None
            item = dict(row)
            next_due = next_occurrence(item["anchor"], item["zone"], item["repeat"], now)
            db.execute(
                "UPDATE schedules SET next_due=?, enabled=? WHERE id=?",
                (next_due.isoformat() if next_due else None, bool(next_due), item["id"]),
            )
            run_id = uuid.uuid4().hex
            if (
                item["repeat"] == "once"
                and not db.execute(
                    "SELECT 1 FROM scheduled_runs WHERE id=?", (item["id"],)
                ).fetchone()
            ):
                run_id = item["id"]
            state = "complete" if materialize else "running"
            result = (item["prompt"] or item["title"]) if materialize else ""
            db.execute(
                """INSERT INTO scheduled_runs (id,schedule_id,due_at,state,title,result,started_at)
                   VALUES (?,?,?,?,?,?,?)""",
                (
                    run_id,
                    item["id"],
                    item["next_due"],
                    state,
                    item["title"],
                    result,
                    now.isoformat(),
                ),
            )
            return {**item, "runId": run_id}

    def finish(self, item, result, failed=False):
        with self.notifications.connection() as db:
            db.execute(
                "UPDATE scheduled_runs SET state=?, result=? WHERE id=? AND state='running'",
                ("failed" if failed else "complete", result, item["runId"]),
            )

    def materialize_reminders(self, now):
        while self.claim(now, allow_ai=False, kind="reminder", materialize=True):
            pass

    def due(self):
        with self.notifications.connection() as db:
            return [
                {
                    "source": SOURCE,
                    "scheduleId": row["schedule_id"],
                    "id": row["id"],
                    "text": row["result"],
                    "dueAt": row["due_at"],
                    "status": "pending",
                }
                for row in db.execute(
                    "SELECT * FROM scheduled_runs WHERE state IN ('complete','failed') AND delivered=0 ORDER BY due_at"
                )
            ]

    def acknowledge(self, item):
        with self.notifications.connection() as db:
            db.execute("UPDATE scheduled_runs SET delivered=1 WHERE id=?", (item["id"],))
            db.execute("UPDATE reminders SET status='completed' WHERE id=?", (item["id"],))
        return {**item, "status": "completed"}
