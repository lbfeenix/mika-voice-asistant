"""Bounded model-facing local commands. Execution remains owned by the application."""

from dataclasses import dataclass
import json
from pathlib import Path
from mika.message_format import format_message


RESOURCE = Path(__file__).resolve().parents[1] / "data" / "local_tools.json"


def resources():
    return json.loads(RESOURCE.read_text(encoding="utf-8"))


def development_draft_available(values):
    return bool(values.get("developmentProjectPath")) and any(
        item["event"] == "development-draft" and item["enabled"] and item.get("modelCallable")
        for item in values["eventReactions"]
    )


@dataclass(frozen=True)
class LocalAction:
    event_id: str
    event: str
    memory_text: str | None = None
    memory_id: str | None = None
    reminder_text: str | None = None
    reminder_due_at: str | None = None
    reminder_id: str | None = None
    development_agent: str | None = None


class LocalTools:
    def __init__(self, values, memories, available_ids, reminders=()):
        self.data = resources()
        language = values.get("communicationLanguage", "cs")
        self.events = {
            item["id"]: item
            for item in sorted(
                values["eventReactions"],
                key=lambda item: (
                    item["event"] == "custom",
                    (item["name"] or item.get("modelDescription", "") or item["event"]).casefold(),
                ),
            )
            if item["enabled"]
            and item["phrases"].get(language)
            and item["id"] in available_ids
            and item.get("modelCallable", item["event"] == "custom")
        }
        self.memories = {item["id"]: item for item in memories} if values["memoryEnabled"] else {}
        self.reminders = {item["id"]: item for item in reminders if item["status"] == "pending"}
        self.tools = []
        if development_draft_available(values):
            self.tools.append(
                self.tool(
                    "draft_development_task",
                    self.data["development_draft_description"],
                    {
                        "agent": {
                            "type": "string",
                            "enum": ["claude-code", "codex", "github-copilot", "selected"],
                        }
                    },
                )
            )
        ordinary = [
            item
            for item in self.events.values()
            if item["event"] not in ("memory-save", "memory-forget")
        ]
        if ordinary:
            catalog = [
                {
                    "id": item["id"],
                    "kind": (
                        "configured reaction" if item["event"] == "custom" else "system action"
                    ),
                    "meaning": item.get("modelDescription", "") or item["name"],
                    **(
                        {"effect": effect}
                        if (effect := self.data["system_event_effects"].get(item["event"]))
                        else {}
                    ),
                    "phrases": {
                        language: [
                            format_message(text, values) for text in item["phrases"][language][:3]
                        ]
                    },
                }
                for item in ordinary
            ]
            self.tools.append(
                self.tool(
                    "run_local_event",
                    self.data["run_description"] + "\n" + json.dumps(catalog, ensure_ascii=False),
                    {"event_id": {"type": "string", "enum": [item["id"] for item in ordinary]}},
                )
            )
        if self.definition("memory-save"):
            self.tools.append(
                self.tool(
                    "save_memory", self.data["save_description"], {"text": {"type": "string"}}
                )
            )
        if self.definition("memory-forget") and self.memories:
            catalog = [
                {"id": item["id"], "content": item["content"]} for item in self.memories.values()
            ]
            self.tools.append(
                self.tool(
                    "forget_memory",
                    self.data["forget_description"]
                    + "\n"
                    + json.dumps(catalog, ensure_ascii=False),
                    {"memory_id": {"type": "string", "enum": list(self.memories)}},
                )
            )
        self.tools.extend(
            [
                self.tool(
                    "create_reminder",
                    self.data["reminder_create_description"],
                    {"text": {"type": "string"}, "due_at": {"type": "string"}},
                ),
                self.tool("list_reminders", self.data["reminder_list_description"], {}),
            ]
        )
        if self.reminders:
            catalog = [{"id": item["id"], "text": item["text"]} for item in self.reminders.values()]
            self.tools.append(
                self.tool(
                    "cancel_reminder",
                    self.data["reminder_cancel_description"]
                    + "\n"
                    + json.dumps(catalog, ensure_ascii=False),
                    {"reminder_id": {"type": "string", "enum": list(self.reminders)}},
                )
            )

    @staticmethod
    def tool(name, description, properties):
        return {
            "type": "function",
            "name": name,
            "description": description,
            "strict": True,
            "parameters": {
                "type": "object",
                "properties": properties,
                "required": list(properties),
                "additionalProperties": False,
            },
        }

    def definition(self, kind):
        return next((item for item in self.events.values() if item["event"] == kind), None)

    @property
    def names(self):
        return {tool["name"] for tool in self.tools}

    def validate_call(self, call):
        name = call.get("name")
        if name not in self.names:
            raise ValueError("The requested local tool is not available.")
        try:
            args = json.loads(call.get("arguments", ""))
        except (TypeError, ValueError):
            raise ValueError("The model returned invalid local command arguments.") from None
        if name == "draft_development_task":
            if (
                not isinstance(args, dict)
                or set(args) != {"agent"}
                or args["agent"] not in ("claude-code", "codex", "github-copilot", "selected")
            ):
                raise ValueError("The model returned invalid local command arguments.")
            return LocalAction(
                "development-draft", "development-draft", development_agent=args["agent"]
            )
        if name == "list_reminders":
            if args != {}:
                raise ValueError("The model returned invalid local command arguments.")
            return LocalAction("reminder-list", "reminder-list")
        key = {
            "run_local_event": "event_id",
            "save_memory": "text",
            "forget_memory": "memory_id",
            "create_reminder": "text",
            "cancel_reminder": "reminder_id",
        }[name]
        if name == "create_reminder":
            if (
                not isinstance(args, dict)
                or set(args) != {"text", "due_at"}
                or not all(isinstance(args[key], str) for key in args)
            ):
                raise ValueError("The model returned invalid reminder arguments.")
            text, due_at = args["text"].strip(), args["due_at"]
            if not 0 < len(text) <= 1000 or any(ord(char) < 32 for char in text):
                raise ValueError("Reminder text must contain 1 to 1,000 characters.")
            from datetime import datetime, timezone

            try:
                due = datetime.fromisoformat(due_at.replace("Z", "+00:00"))
            except ValueError:
                raise ValueError("The model returned an invalid reminder time.") from None
            if due.tzinfo is None or due <= datetime.now(timezone.utc) or due.year > 2100:
                raise ValueError("Choose a future reminder time with a timezone.")
            return LocalAction(
                "reminder-created",
                "reminder-created",
                reminder_text=text,
                reminder_due_at=due.isoformat(),
            )
        if name == "cancel_reminder":
            if not isinstance(args, dict) or set(args) != {key} or args[key] not in self.reminders:
                raise ValueError("The selected reminder is no longer pending.")
            return LocalAction("reminder-cancelled", "reminder-cancelled", reminder_id=args[key])
        if not isinstance(args, dict) or set(args) != {key} or not isinstance(args[key], str):
            raise ValueError("The model returned invalid local command arguments.")
        if name == "run_local_event":
            item = self.events.get(args[key])
            if not item or item["event"] in ("memory-save", "memory-forget"):
                raise ValueError("The requested local event is not available.")
            return LocalAction(item["id"], item["event"])
        if name == "save_memory":
            if not 0 < len(args[key].strip()) <= 1000 or any(
                ord(c) < 32 and c not in "\n\r\t" for c in args[key]
            ):
                raise ValueError("A memory must contain 1 to 1,000 characters.")
            item = self.definition("memory-save")
            return LocalAction(item["id"], item["event"], memory_text=args[key].strip())
        if args[key] not in self.memories:
            raise ValueError("The requested memory is not available.")
        item = self.definition("memory-forget")
        return LocalAction(item["id"], item["event"], memory_id=args[key])
