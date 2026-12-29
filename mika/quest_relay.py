# A short lease routes events to one visible MR room. Audio and images never enter the relay.
import threading
import time


class QuestRelay:
    def __init__(self):
        self.lock = threading.Lock()
        self.interaction = None
        self.room = None
        self.until = 0
        self.results = {}
        self.events = {}
        self.features = None
        self.speech = None
        self.speech_until = 0
        self.running = False
        self.fresh_until = 0
        self.desktop_until = 0
        self.owner = None

    def expire(self, now):
        for key, (deadline, _) in list(self.events.items()):
            if now >= deadline or now >= self.until:
                self.results[key] = False
                del self.events[key]
        if now >= self.until:
            self.interaction = None
            self.room = None
            self.features = None
            self.speech = None
        if self.speech_until <= now:
            self.speech = None
        if self.fresh_until <= now:
            self.features = None

    def desktop(self, data, now=None):
        now = time.monotonic() if now is None else now
        with self.lock:
            self.expire(now)
            page = data.get("page")
            if self.desktop_until > now and self.owner != page:
                return {"active": bool(self.room), "owner": False, "accepted": False, "results": {}}
            self.owner = page
            self.desktop_until = now + 4
            if self.room and "speech" in data:
                self.speech = data["speech"]
                self.speech_until = now + 0.35
            if data.get("features") and self.room and self.room["source"] == "pc":
                self.features = data["features"]
                self.fresh_until = now + 0.6
            if "running" in data:
                self.running = data["running"] is True
            if data.get("running") is False:
                self.features = None
            event = data.get("enqueue")
            accepted = False
            if event and self.room and data.get("room") == self.room["id"]:
                key = event["id"]
                if key in self.events:
                    accepted = True
                elif len(self.events) < 12 and (
                    event["kind"] != "remark"
                    or self.room["ready"]
                    and not self.room["quiet"]
                    and not self.room["music"]
                    and not self.events
                ):
                    self.events[key] = (now + (120 if event["kind"] == "reminder" else 15), event)
                    accepted = True
            results, self.results = self.results, {}
            interaction, self.interaction = self.interaction, None
            return {
                "active": bool(self.room),
                "owner": True,
                "accepted": accepted,
                "results": results,
                "interaction": interaction,
                **(self.room or {}),
            }

    def headset(self, key, data, now=None):
        now = time.monotonic() if now is None else now
        with self.lock:
            self.expire(now)
            if self.room and key != self.room["id"]:
                raise ValueError("A different headset is already active.")
            result = data.get("result")
            if result and result.get("id") in self.events:
                identifier = result["id"]
                self.results[identifier] = result.get("played") is True
                del self.events[identifier]
            if data.get("leave"):
                self.until = 0
                self.expire(now)
                self.features = None
                return {"active": False}
            if data.get("interaction") and data.get("ready") and self.desktop_until > now:
                self.interaction = data["interaction"]
            self.until = now + 4
            source = data.get("source", "off")
            if source != "pc":
                self.features = None
            self.room = {
                "id": key,
                "source": source,
                "ready": data.get("ready") is True,
                "busy": data.get("busy") is True,
                "music": data.get("music") is True,
                "quiet": data.get("quiet") is True,
            }
            return {
                "active": True,
                "desktop": self.desktop_until > now,
                "running": self.running and self.desktop_until > now and source == "pc",
                "features": self.features,
                "speech": self.speech,
                "event": next((item for _, item in self.events.values()), None),
            }
