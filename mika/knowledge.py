"""Stored knowledge collections, project links, and pinned views."""

import json
from pathlib import Path
import unicodedata
import uuid

from mika.name_order import name_sort_key
from mika.topic_storage import search_terms, stamp

PAGE_SIZE = 30
COMMAND_TEXT = Path(__file__).resolve().parents[1] / "data" / "knowledge_commands.json"

CATALOG = {
    "conversation": """SELECT id, title, created_at, updated_at, NULL AS author,
        0 AS system FROM conversations WHERE deleted_at IS NULL""",
    "memory": """SELECT id, coalesce(nullif(title, ''),
        substr(substr(content || char(10), 1, instr(content || char(10), char(10)) - 1), 1, 120)) AS title,
        created_at, updated_at, author, 0 AS system FROM memories WHERE deleted_at IS NULL""",
    "project": """SELECT id, title, created_at, updated_at, author,
        0 AS system FROM knowledge_projects""",
    "topic": """SELECT id, title, created_at, updated_at, NULL AS author,
        0 AS system FROM topics WHERE state!='draft'""",
}
LINKABLE = ("conversation", "memory", "topic")
TARGETS = " UNION ALL ".join(
    f"SELECT '{kind}' AS kind, * FROM ({query})" for kind, query in CATALOG.items()
)


def initialize(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS knowledge_projects (
            id TEXT PRIMARY KEY, title TEXT NOT NULL, summary TEXT NOT NULL,
            author TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS knowledge_project_links (
            project_id TEXT NOT NULL REFERENCES knowledge_projects(id) ON DELETE CASCADE,
            kind TEXT NOT NULL CHECK(kind IN ('conversation', 'memory', 'topic')),
            target_id TEXT NOT NULL, PRIMARY KEY(project_id, kind, target_id));
        CREATE INDEX IF NOT EXISTS knowledge_project_targets
            ON knowledge_project_links(kind, target_id);
        CREATE TABLE IF NOT EXISTS knowledge_conversation_topics (
            conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
            topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
            PRIMARY KEY(conversation_id, topic_id));
        CREATE INDEX IF NOT EXISTS knowledge_conversation_topics_target
            ON knowledge_conversation_topics(topic_id);
        CREATE TABLE IF NOT EXISTS knowledge_pins (
            kind TEXT NOT NULL CHECK(kind IN ('conversation', 'memory', 'project', 'topic')),
            target_id TEXT NOT NULL, PRIMARY KEY(kind, target_id));
        CREATE TABLE IF NOT EXISTS knowledge_memory_links (
            memory_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
            kind TEXT NOT NULL CHECK(kind IN ('conversation', 'memory', 'project', 'topic')),
            target_id TEXT NOT NULL, PRIMARY KEY(memory_id, kind, target_id));
        CREATE INDEX IF NOT EXISTS knowledge_memory_targets
            ON knowledge_memory_links(kind, target_id);
    """)
    _migrate_memory_lists(db)
    for kind, table in (
        ("conversation", "conversations"),
        ("memory", "memories"),
        ("project", "knowledge_projects"),
        ("topic", "topics"),
    ):
        db.execute(f"""CREATE TRIGGER IF NOT EXISTS knowledge_delete_{kind}
            AFTER DELETE ON {table} BEGIN
                DELETE FROM knowledge_pins WHERE kind='{kind}' AND target_id=old.id;
                DELETE FROM knowledge_project_links WHERE kind='{kind}' AND target_id=old.id;
            END""")
        db.execute(f"""CREATE TRIGGER IF NOT EXISTS knowledge_memory_unlink_{kind}
            AFTER DELETE ON {table} BEGIN
                DELETE FROM knowledge_memory_links WHERE kind='{kind}' AND target_id=old.id;
            END""")


def _migrate_memory_lists(db):
    with db:
        db.execute("BEGIN IMMEDIATE")
        if not db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='knowledge_lists'"
        ).fetchone():
            return
        for trigger in (
            "knowledge_memories_insert",
            "knowledge_memories_update",
            "knowledge_memories_delete",
            "knowledge_delete_memory",
        ):
            db.execute(f"DROP TRIGGER IF EXISTS {trigger}")
        mode = (
            "e.usage_mode"
            if any(
                row["name"] == "usage_mode"
                for row in db.execute("PRAGMA table_info(knowledge_entries)")
            )
            else "'on-demand'"
        )
        db.execute(f"""INSERT INTO memories
            (id, content, created_at, updated_at, conversation_id, message_id, usage_mode, author)
            SELECT e.id, e.content, e.created_at, e.updated_at, m.conversation_id, m.id, {mode}, e.author
            FROM knowledge_entries e LEFT JOIN messages m ON m.id=e.message_id""")
        db.execute("""INSERT OR IGNORE INTO deleted_memory_sources (memory_id)
            SELECT e.id FROM knowledge_entries e LEFT JOIN messages m ON m.id=e.message_id
            LEFT JOIN conversations c ON c.id=m.conversation_id
            WHERE e.message_id IS NOT NULL AND (m.id IS NULL OR m.deleted_at IS NOT NULL
                                               OR c.deleted_at IS NOT NULL)""")
        db.execute(
            """INSERT INTO memories
            (id, title, content, author, created_at, updated_at, usage_mode)
            SELECT l.id, coalesce(nullif(l.title, ''), 'Memories'), l.summary, l.author,
                   coalesce(l.created_at, l.updated_at, ?), coalesce(l.updated_at, l.created_at, ?),
                   'on-demand'
            FROM knowledge_lists l
            WHERE l.id!='memories' OR l.summary!='' OR l.author!=''
                OR EXISTS (SELECT 1 FROM knowledge_pins p WHERE p.kind='memory' AND p.target_id=l.id)
                OR EXISTS (SELECT 1 FROM knowledge_project_links p
                           WHERE p.kind='memory' AND p.target_id=l.id)""",
            (stamp(), stamp()),
        )
        db.execute("""INSERT INTO knowledge_memory_links (memory_id, kind, target_id)
            SELECT list_id, 'memory', id FROM knowledge_entries
            WHERE list_id IN (SELECT id FROM memories)""")
        db.execute("""INSERT OR IGNORE INTO knowledge_memory_links (memory_id, kind, target_id)
            SELECT 'memories', 'memory', m.id FROM memories m
            WHERE m.id!='memories' AND m.deleted_at IS NULL
                AND EXISTS (SELECT 1 FROM memories WHERE id='memories')
                AND NOT EXISTS (SELECT 1 FROM knowledge_entries WHERE id=m.id)
                AND NOT EXISTS (SELECT 1 FROM knowledge_lists WHERE id=m.id)""")
        db.execute("DROP TABLE IF EXISTS knowledge_entries_search")
        db.execute("DROP TABLE knowledge_entries")
        db.execute("DROP TABLE knowledge_lists")


def _catalog(kind):
    if not isinstance(kind, str) or kind not in CATALOG:
        raise ValueError("Invalid knowledge type.")
    return CATALOG[kind]


def _target(db, kind, identifier):
    query = _catalog(kind)
    if not isinstance(identifier, str) or not identifier or len(identifier) > 120:
        raise ValueError("Invalid knowledge item.")
    row = db.execute(f"SELECT * FROM ({query}) WHERE id=?", (identifier,)).fetchone()
    if row is None:
        raise ValueError("Knowledge item not found.")
    return {**dict(row), "kind": kind}


def _field(data, key, limit, required=False):
    value = data.get(key, "")
    if not isinstance(value, str) or len(value) > limit or (required and not value.strip()):
        raise ValueError("Invalid knowledge field.")
    return value.strip()


def _page(rows, offset):
    return {
        "items": [dict(row) for row in rows[:PAGE_SIZE]],
        "next": (offset + PAGE_SIZE if len(rows) > PAGE_SIZE else None),
    }


def _offset(offset):
    if type(offset) is not int or not 0 <= offset <= 2**31 - 1:
        raise ValueError("Invalid knowledge page.")


def _name_key(name):
    return "".join(
        char for char in unicodedata.normalize("NFKD", name.casefold()) if char.isalnum()
    )


def _enable_name_sort(db):
    db.create_function("knowledge_name", 1, _name_key, deterministic=True)
    db.create_function("name_sort_key", 1, name_sort_key, deterministic=True)


def _visible_message(db, identifier):
    return db.execute(
        """SELECT m.* FROM messages m JOIN conversations c ON c.id=m.conversation_id
        WHERE m.id=? AND m.deleted_at IS NULL AND c.deleted_at IS NULL""",
        (identifier,),
    ).fetchone()


def _source_id(value):
    if (
        len(value) > 19
        or not value.isascii()
        or not value.isdecimal()
        or not 1 <= int(value) <= 2**63 - 1
    ):
        raise ValueError("Invalid source message number.")
    return int(value)


def _relationships(db, kind, identifier, offset):
    if kind == "project":
        return db.execute(
            f"""SELECT t.* FROM ({TARGETS}) t JOIN knowledge_project_links l
            ON l.kind=t.kind AND l.target_id=t.id WHERE l.project_id=?
            ORDER BY t.system DESC, name_sort_key(t.title), t.id LIMIT ? OFFSET ?""",
            (identifier, PAGE_SIZE + 1, offset),
        ).fetchall()
    return db.execute(
        """SELECT 'project' AS kind, p.id, p.title FROM knowledge_projects p
        JOIN knowledge_project_links l ON l.project_id=p.id
        WHERE l.kind=? AND l.target_id=? ORDER BY name_sort_key(p.title), p.id
        LIMIT ? OFFSET ?""",
        (kind, identifier, PAGE_SIZE, offset),
    ).fetchall()


def _message_relationships(db, kind, identifier):
    joins, target_kind, condition = {
        "conversation": (
            "JOIN topics t ON t.id=l.topic_id AND t.state!='draft'",
            "topic",
            "m.conversation_id=?",
        ),
        "topic": (
            "JOIN conversations t ON t.id=m.conversation_id AND t.deleted_at IS NULL",
            "conversation",
            "l.topic_id=?",
        ),
    }[kind]
    related = {
        row["id"]: dict(row)
        for row in db.execute(
            f"""SELECT t.id, t.title, COUNT(*) AS message_count
            FROM topic_links l JOIN messages m ON m.id=l.message_id {joins}
            WHERE {condition} AND m.deleted_at IS NULL
            GROUP BY t.id ORDER BY name_sort_key(t.title), t.id""",
            (identifier,),
        )
    }
    if kind == "conversation":
        source_column, target_column = "conversation_id", "topic_id"
    else:
        source_column, target_column = "topic_id", "conversation_id"
    for row in db.execute(
        f"""SELECT t.id, t.title FROM ({CATALOG[target_kind]}) t
            JOIN knowledge_conversation_topics l ON l.{target_column}=t.id
            WHERE l.{source_column}=?""",
        (identifier,),
    ):
        related.setdefault(row["id"], dict(row))["direct"] = True
    return [
        {**row, "kind": target_kind}
        for row in sorted(
            related.values(), key=lambda item: (name_sort_key(item["title"]), item["id"])
        )
    ]


def _set_pin(db, kind, identifier, pinned):
    if pinned:
        return db.execute(
            "INSERT OR IGNORE INTO knowledge_pins VALUES (?, ?)", (kind, identifier)
        ).rowcount
    return db.execute(
        "DELETE FROM knowledge_pins WHERE kind=? AND target_id=?", (kind, identifier)
    ).rowcount


def _link_project(db, project, kind, target):
    changed = db.execute(
        "INSERT OR IGNORE INTO knowledge_project_links VALUES (?, ?, ?)", (project, kind, target)
    ).rowcount
    if changed:
        db.execute("UPDATE knowledge_projects SET updated_at=? WHERE id=?", (stamp(), project))
    return changed


def _link_conversation_topic(db, conversation, topic):
    return db.execute(
        "INSERT OR IGNORE INTO knowledge_conversation_topics VALUES (?, ?)", (conversation, topic)
    ).rowcount


def apply_knowledge_command(db, args, current_conversation, language):
    messages = json.loads(COMMAND_TEXT.read_text(encoding="utf-8"))
    _enable_name_sort(db)

    def say(key, **params):
        return messages[key][language].format(**params)

    def resolve(kind, title):
        if kind == "current_conversation":
            if title.strip():
                raise ValueError("An explicit title cannot refer to the current conversation.")
            return _target(db, "conversation", current_conversation), ""
        key = _name_key(title)
        if not key:
            return None, say("missing_title")
        query = _catalog(kind)
        system_title = say("system_memory_title")
        legacy_title = messages["legacy_system_memory_title"].get(language, "")
        candidates = db.execute(
            f"""SELECT id, title, system FROM ({query})
                WHERE (system=1 AND ? IN (knowledge_name(?), knowledge_name(?)))
                    OR (system=0 AND knowledge_name(title)=?)
                LIMIT 2""",
            (key, system_title, legacy_title, key),
        ).fetchall()
        if len(candidates) != 1:
            return None, say("ambiguous" if candidates else "missing", title=title)
        item = dict(candidates[0])
        item.update(kind=kind, title=system_title if item["system"] else item["title"])
        return item, ""

    if args["op"] == "set_knowledge_bubble":
        item, question = resolve(args["kind"], args["title"])
        if not item:
            return question, False
        pinned = args["pinned"]
        changed = _set_pin(db, item["kind"], item["id"], pinned)
        return say("bubble_pinned" if pinned else "bubble_unpinned", title=item["title"]), changed
    source_kind = args["source_kind"]
    target_kind = args["target_kind"]
    if target_kind == "topic" and source_kind == "topic":
        raise ValueError("Choose a conversation to link to a topic.")
    source, question = resolve(source_kind, args["source_title"])
    if not source:
        return question, False
    target, question = resolve(target_kind, args["target_title"])
    if not target:
        return question, False
    if target_kind == "topic":
        changed = _link_conversation_topic(db, source["id"], target["id"])
    else:
        changed = _link_project(db, target["id"], source["kind"], source["id"])
    key = f"linked_{source['kind']}_{target_kind}"
    return say(key, source=source["title"], target=target["title"]), changed


class KnowledgeStorage:
    @staticmethod
    def merge_knowledge_topic(db, source, target):
        db.execute(
            """INSERT OR IGNORE INTO knowledge_conversation_topics
                SELECT conversation_id, ? FROM knowledge_conversation_topics WHERE topic_id=?""",
            (target, source),
        )
        db.execute(
            """INSERT OR IGNORE INTO knowledge_project_links
                SELECT project_id, kind, ? FROM knowledge_project_links
                WHERE kind='topic' AND target_id=?""",
            (target, source),
        )
        db.execute(
            """INSERT OR IGNORE INTO knowledge_pins
                SELECT kind, ? FROM knowledge_pins WHERE kind='topic' AND target_id=?""",
            (target, source),
        )
        db.execute(
            """INSERT OR IGNORE INTO knowledge_memory_links
               SELECT memory_id, kind, ? FROM knowledge_memory_links
               WHERE kind='topic' AND target_id=?""",
            (target, source),
        )

    def knowledge_counts(self):
        with self.lock, self.connection() as db:
            counts = {
                kind: db.execute(f"SELECT COUNT(*) FROM ({query})").fetchone()[0]
                for kind, query in CATALOG.items()
            }
            counts["message"] = db.execute(
                "SELECT COUNT(*) FROM messages WHERE deleted_at IS NULL"
            ).fetchone()[0]
            return counts

    def browse_knowledge(self, kind, query="", offset=0):
        source = _catalog(kind)
        _offset(offset)
        if not isinstance(query, str) or len(query) > (300 if kind == "topic" else 120):
            raise ValueError("Invalid knowledge search.")
        conditions = ["instr(knowledge_name(title), ?) > 0", "system=1"]
        args = [_name_key(query)]
        if kind == "topic" and (terms := search_terms(query)):
            conditions.append(
                "id IN (SELECT t.id FROM topics t JOIN topics_search s ON s.rowid=t.rowid "
                "WHERE topics_search MATCH ?)"
            )
            args.append(terms)
        if kind == "memory" and (terms := search_terms(query)):
            conditions.append(
                "id IN (SELECT m.id FROM memories m JOIN memories_search s ON s.rowid=m.rowid "
                "WHERE memories_search MATCH ?)"
            )
            args.append(terms)
        with self.lock, self.connection() as db:
            _enable_name_sort(db)
            rows = db.execute(
                f"""SELECT * FROM ({source})
                WHERE {" OR ".join(conditions)}
                ORDER BY system DESC, name_sort_key(title), id LIMIT ? OFFSET ?""",
                (*args, PAGE_SIZE + 1, offset),
            ).fetchall()
            result = _page(rows, offset)
            if kind == "memory":
                summary = db.execute(
                    "SELECT value FROM metadata WHERE key='knowledge_memory_summary'"
                ).fetchone()
                result["summary"] = summary["value"] if summary else ""
            return result

    def knowledge_map(self):
        with self.lock, self.connection() as db:
            _enable_name_sort(db)
            return {
                kind: [
                    dict(row)
                    for row in db.execute(
                        f"SELECT id, title, system FROM ({_catalog(kind)}) "
                        "ORDER BY system DESC, name_sort_key(title), id"
                    )
                ]
                for kind in ("memory", "project", "topic")
            }

    def find_knowledge_map_item(self, kind, title):
        if (
            kind not in ("memory", "project", "topic")
            or not isinstance(title, str)
            or not title.strip()
        ):
            raise ValueError("Invalid knowledge map item.")
        key = _name_key(title)
        candidates = self.knowledge_map()[kind]
        exact = [item for item in candidates if _name_key(item["title"]) == key]
        matches = exact or [item for item in candidates if key in _name_key(item["title"])]
        if len(matches) != 1:
            raise ValueError("No unique knowledge item matched the requested title.")
        return matches[0]["id"]

    def knowledge_pins(self):
        with self.lock, self.connection() as db:
            _enable_name_sort(db)
            return [
                dict(row)
                for row in db.execute(f"""SELECT t.*,
                    CASE
                        WHEN t.kind='topic' THEN max(t.updated_at, coalesce(
                            (SELECT max(created_at) FROM topic_links WHERE topic_id=t.id), ''))
                        ELSE t.updated_at
                    END AS activity_at
                    FROM ({TARGETS}) t
                    JOIN knowledge_pins p ON p.kind=t.kind AND p.target_id=t.id
                    ORDER BY t.system DESC, name_sort_key(t.title), t.id""")
            ]

    def knowledge_source(self, value):
        identifier = _source_id(value)
        with self.lock, self.connection() as db:
            row = _visible_message(db, identifier)
            return self._decorate_messages(db, [row])[0] if row else None

    def message_reference(self, identifier):
        if type(identifier) is not int or not 1 <= identifier <= 2**63 - 1:
            raise ValueError("Invalid source message number.")
        with self.lock, self.connection() as db:
            row = _visible_message(db, identifier)
        if not row or row["status"] != "complete" or not row["content"].strip():
            raise ValueError("The selected source message is no longer available.")
        content = row["content"]
        truncated = len(content) > 12000
        if truncated:
            content = content[:6000] + "\n[Middle omitted from this excerpt]\n" + content[-6000:]
        return {
            "id": identifier,
            "role": row["role"],
            "created_at": row["created_at"],
            "content": content,
            "content_truncated": truncated,
        }

    def knowledge_detail(self, kind, identifier, offset=0):
        _offset(offset)
        with self.lock, self.connection() as db:
            _enable_name_sort(db)
            item = _target(db, kind, identifier)
            item["pinned"] = bool(
                db.execute(
                    "SELECT 1 FROM knowledge_pins WHERE kind=? AND target_id=?", (kind, identifier)
                ).fetchone()
            )
            item["projects"] = []
            if kind == "project":
                item["summary"] = db.execute(
                    "SELECT summary FROM knowledge_projects WHERE id=?", (identifier,)
                ).fetchone()[0]
                return {**item, **_page(_relationships(db, kind, identifier, offset), offset)}
            item["projects"] = [dict(row) for row in _relationships(db, kind, identifier, 0)]
            if kind == "memory":
                item.update(
                    db.execute(
                        """SELECT title AS name, content, message_id, usage_mode
                       FROM memories WHERE id=?""",
                        (identifier,),
                    ).fetchone()
                )
                rows = db.execute(
                    f"""SELECT t.* FROM ({TARGETS}) t JOIN knowledge_memory_links l
                        ON l.kind=t.kind AND l.target_id=t.id WHERE l.memory_id=?
                        ORDER BY name_sort_key(t.title), t.id LIMIT ? OFFSET ?""",
                    (identifier, PAGE_SIZE + 1, offset),
                ).fetchall()
                return {**item, **_page(rows, offset)}
            summary_query, source = {
                "conversation": (
                    "SELECT content AS summary FROM conversation_summaries WHERE conversation_id=?",
                    "m.conversation_id=?",
                ),
                "topic": (
                    "SELECT summary, state FROM topics WHERE id=?",
                    "EXISTS (SELECT 1 FROM topic_links WHERE topic_id=? AND message_id=m.id)",
                ),
            }[kind]
            row = db.execute(summary_query, (identifier,)).fetchone()
            item["summary"] = row["summary"] if row else ""
            if kind == "topic":
                item["state"] = row["state"]
            item["related"] = _message_relationships(db, kind, identifier)
            rows = db.execute(
                f"""SELECT m.* FROM messages m WHERE {source} AND m.deleted_at IS NULL
                    ORDER BY m.id DESC LIMIT ? OFFSET ?""",
                (identifier, PAGE_SIZE + 1, offset),
            ).fetchall()
            messages = self._decorate_messages(db, rows[:PAGE_SIZE])
            return {
                **item,
                "items": messages,
                "next": offset + PAGE_SIZE if len(rows) > PAGE_SIZE else None,
            }

    def change_knowledge(self, data):
        if not isinstance(data, dict):
            raise ValueError("Invalid knowledge request.")
        action, kind, identifier = data.get("action"), data.get("kind"), data.get("id")
        with self.lock, self.connection() as db:
            if action == "save-overview" and kind == "memory":
                summary = _field(data, "summary", 6000)
                db.execute(
                    "INSERT OR REPLACE INTO metadata VALUES ('knowledge_memory_summary', ?)",
                    (summary,),
                )
                return {}
            if action in ("pin", "unpin"):
                _target(db, kind, identifier)
                changed = _set_pin(db, kind, identifier, action == "pin")
                return {"id": identifier, "changed": bool(changed)}
            if action == "unlink-conversation-topic":
                _target(db, "conversation", identifier)
                topic = _field(data, "target", 120, required=True)
                _target(db, "topic", topic)
                changed = db.execute(
                    "DELETE FROM knowledge_conversation_topics WHERE conversation_id=? AND topic_id=?",
                    (identifier, topic),
                ).rowcount
                return {"id": identifier, "changed": bool(changed)}
            if action in ("link", "unlink"):
                _target(db, "project", identifier)
                if kind not in LINKABLE:
                    raise ValueError("Invalid project link type.")
                target = _field(data, "target", 120, required=True)
                if action == "link":
                    _target(db, kind, target)
                    changed = _link_project(db, identifier, kind, target)
                else:
                    changed = db.execute(
                        "DELETE FROM knowledge_project_links WHERE project_id=? AND kind=? AND target_id=?",
                        (identifier, kind, target),
                    ).rowcount
                    if changed:
                        db.execute(
                            "UPDATE knowledge_projects SET updated_at=? WHERE id=?",
                            (stamp(), identifier),
                        )
                return {"id": identifier, "changed": bool(changed)}
            if action in ("link-memory", "unlink-memory"):
                _target(db, "memory", identifier)
                target = _field(data, "target", 120, required=True)
                _catalog(kind)
                if action == "link-memory":
                    _target(db, kind, target)
                    if kind == "memory" and target == identifier:
                        raise ValueError("A memory cannot link to itself.")
                    changed = db.execute(
                        "INSERT OR IGNORE INTO knowledge_memory_links VALUES (?, ?, ?)",
                        (identifier, kind, target),
                    ).rowcount
                else:
                    changed = db.execute(
                        "DELETE FROM knowledge_memory_links WHERE memory_id=? AND kind=? AND target_id=?",
                        (identifier, kind, target),
                    ).rowcount
                return {"id": identifier, "changed": bool(changed)}
            if kind == "memory":
                if action == "save":
                    return {"id": self._save_knowledge_memory(db, identifier, data)}
                if action == "delete":
                    _target(db, kind, identifier)
                    db.execute("DELETE FROM memories WHERE id=?", (identifier,))
                    return {"id": identifier}
                raise ValueError("Invalid knowledge action.")
            if kind != "project":
                raise ValueError("Invalid editable knowledge type.")
            if action == "delete":
                _target(db, kind, identifier)
                db.execute("DELETE FROM knowledge_projects WHERE id=?", (identifier,))
            elif action == "save":
                title = _field(data, "title", 120, True)
                summary = _field(data, "summary", 6000)
                author = "user"
                now = stamp()
                if identifier is None:
                    identifier = uuid.uuid4().hex
                    db.execute(
                        "INSERT INTO knowledge_projects VALUES (?, ?, ?, ?, ?, ?)",
                        (identifier, title, summary, author, now, now),
                    )
                else:
                    _target(db, kind, identifier)
                    db.execute(
                        "UPDATE knowledge_projects SET title=?, summary=?, author=?, updated_at=? WHERE id=?",
                        (title, summary, author, now, identifier),
                    )
            else:
                raise ValueError("Invalid knowledge action.")
            return {"id": identifier}

    def _save_knowledge_memory(self, db, identifier, data):
        source = _field(data, "source", 19)
        message_id = _source_id(source) if source else None
        previous = None
        if identifier is not None:
            _target(db, "memory", identifier)
            previous = db.execute(
                "SELECT message_id FROM memories WHERE id=?", (identifier,)
            ).fetchone()["message_id"]
        set_source = "source" in data and previous != message_id
        message = (
            _visible_message(db, message_id) if set_source and message_id is not None else None
        )
        if set_source and message_id is not None and message is None:
            raise ValueError("Source message not found.")
        return self._save_memory(
            db,
            identifier,
            data.get("content"),
            message["conversation_id"] if message else None,
            message_id,
            usage_mode=data.get("usage_mode", "on-demand" if identifier is None else None),
            title=_field(data, "title", 120) if "title" in data else None,
            set_source=set_source,
        )
