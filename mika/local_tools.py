"""Bounded model-facing local commands. Execution remains owned by the application."""

from dataclasses import dataclass
import json
from pathlib import Path
from mika.message_format import format_message
from mika.name_order import name_sort_key
from mika.world_map_settings import (
    PLACE_TYPES,
    validate_world_layers,
    world_layer_description,
    world_layer_ids,
)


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
    knowledge: dict | None = None
    visual_place: str | None = None
    place_type: str = "auto"
    near_view: bool = False
    visual_layers: tuple[str, ...] = ()
    visual_kind: str | None = None
    visual_title: str | None = None


class LocalTools:
    def __init__(
        self, values, memories, available_ids, reminders=(), *, allow_development_draft=True
    ):
        self.data = resources()
        language = values.get("communicationLanguage", "cs")
        self.events = {
            item["id"]: item
            for item in sorted(
                values["eventReactions"],
                key=lambda item: (
                    item["event"] == "custom",
                    name_sort_key(
                        item["name"] or item.get("modelDescription", "") or item["event"]
                    ),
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
        if allow_development_draft and development_draft_available(values):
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
        ordinary = list(self.events.values())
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
        self.knowledge_event = next(
            (item for item in ordinary if item["event"] == "visual-knowledge"), None
        )
        if self.knowledge_event:
            self.tools.append(
                self.tool(
                    "show_knowledge_item",
                    self.data["knowledge_item_description"],
                    {
                        "kind": {"type": "string", "enum": ["memory", "project", "topic"]},
                        "title": {"type": "string"},
                    },
                )
            )
        self.world_event = next(
            (item for item in ordinary if item["event"] == "visual-world"), None
        )
        if self.world_event:
            self.tools.append(
                self.tool(
                    "show_world_place",
                    self.data["world_place_description"] + world_layer_description(),
                    {
                        "place": {"type": "string"},
                        "placeType": {"type": "string", "enum": list(PLACE_TYPES)},
                        "nearView": {"type": "boolean"},
                        "layers": {
                            "type": "array",
                            "items": {"type": "string", "enum": world_layer_ids()},
                        },
                    },
                )
            )
        self.tools.append(
            self.tool("save_memory", self.data["save_description"], {"text": {"type": "string"}})
        )
        if self.memories:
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
            self.tool(name, definition["description"], definition["properties"])
            for name, definition in self.data["knowledge_tools"].items()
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
        if name in self.data["knowledge_tools"]:
            properties = self.data["knowledge_tools"][name]["properties"]
            if not isinstance(args, dict) or set(args) != set(properties):
                raise ValueError("The model returned invalid knowledge command arguments.")
            for key, rule in properties.items():
                value = args[key]
                if rule["type"] == "boolean":
                    valid = type(value) is bool
                else:
                    valid = (
                        isinstance(value, str)
                        and len(value) <= 120
                        and all(ord(char) >= 32 for char in value)
                        and ("enum" not in rule or value in rule["enum"])
                    )
                if not valid:
                    raise ValueError("The model returned invalid knowledge command arguments.")
            return LocalAction(
                "knowledge-changed", "knowledge-change", knowledge={"op": name, **args}
            )
        if name == "show_knowledge_item":
            if (
                not isinstance(args, dict)
                or set(args) != {"kind", "title"}
                or args["kind"] not in ("memory", "project", "topic")
                or not isinstance(args["title"], str)
                or not 0 < len(args["title"].strip()) <= 120
            ):
                raise ValueError("Invalid knowledge map item.")
            return LocalAction(
                self.knowledge_event["id"],
                self.knowledge_event["event"],
                visual_kind=args["kind"],
                visual_title=args["title"].strip(),
            )
        if name == "show_world_place":
            if (
                not isinstance(args, dict)
                or not {"place"} <= set(args) <= {"place", "layers", "nearView", "placeType"}
                or args.get("placeType", "auto") not in PLACE_TYPES
                or not isinstance(args.get("nearView", False), bool)
                or not isinstance(args["place"], str)
                or not 0 < len(args["place"].strip()) <= 200
            ):
                raise ValueError("Invalid map place.")
            return LocalAction(
                self.world_event["id"],
                self.world_event["event"],
                visual_place=args["place"].strip(),
                place_type=args.get("placeType", "auto"),
                near_view=args.get("nearView", False),
                visual_layers=tuple(validate_world_layers(args.get("layers", []))),
            )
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
            if not item:
                raise ValueError("The requested local event is not available.")
            return LocalAction(item["id"], item["event"])
        if name == "save_memory":
            if not 0 < len(args[key].strip()) <= 1000 or any(
                ord(c) < 32 and c not in "\n\r\t" for c in args[key]
            ):
                raise ValueError("A memory must contain 1 to 1,000 characters.")
            return LocalAction("knowledge-changed", "memory-save", memory_text=args[key].strip())
        if args[key] not in self.memories:
            raise ValueError("The requested memory is not available.")
        return LocalAction("knowledge-changed", "memory-forget", memory_id=args[key])
