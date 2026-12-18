"""Topic links, bounded history browsing and explicit bulk message deletion."""

import hashlib
import json
import re
import uuid
from datetime import datetime, timezone

from mika.name_order import name_sort_key


def stamp():
    return datetime.now(timezone.utc).isoformat()


def search_terms(text):
    words = list(dict.fromkeys(re.findall(r"[^\W_]{3,}", text.lower(), re.UNICODE)))[:24]
    return " OR ".join('"' + word + '"' for word in words)


def message_ids(values):
    if (
        not isinstance(values, list)
        or not 1 <= len(values) <= 500
        or any(type(v) is not int or v < 1 for v in values)
    ):
        raise ValueError("Select between 1 and 500 saved messages.")
    return sorted(set(values))


def initialize(db):
    db.executescript("""
        CREATE INDEX IF NOT EXISTS messages_deleted ON messages(deleted_at,id);
        CREATE INDEX IF NOT EXISTS messages_visible_conversation ON messages(conversation_id,id) WHERE deleted_at IS NULL;
        CREATE INDEX IF NOT EXISTS memories_visible_date ON memories(updated_at DESC,id) WHERE deleted_at IS NULL;
        CREATE TABLE IF NOT EXISTS topics (
            id TEXT PRIMARY KEY, title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '',
            state TEXT NOT NULL DEFAULT 'draft', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS topics_state ON topics(state, updated_at DESC);
        CREATE TABLE IF NOT EXISTS topic_links (
            topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
            message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
            origin TEXT NOT NULL CHECK(origin IN ('auto','manual')), created_at TEXT NOT NULL,
            PRIMARY KEY(topic_id,message_id));
        CREATE INDEX IF NOT EXISTS topic_links_message ON topic_links(message_id, topic_id);
        CREATE TABLE IF NOT EXISTS topic_blocks (
            topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
            message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
            PRIMARY KEY(topic_id,message_id));
        CREATE INDEX IF NOT EXISTS topic_blocks_message ON topic_blocks(message_id);
        CREATE TABLE IF NOT EXISTS topic_excluded (
            message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE);
        CREATE TABLE IF NOT EXISTS topic_processed (
            message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE);
        CREATE TABLE IF NOT EXISTS topic_pending (
            message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE);
        CREATE TABLE IF NOT EXISTS topic_calls (
            id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, model TEXT NOT NULL,
            mode TEXT NOT NULL, status TEXT NOT NULL, usage TEXT NOT NULL DEFAULT '{}');
        CREATE INDEX IF NOT EXISTS topic_calls_time ON topic_calls(created_at);
        CREATE INDEX IF NOT EXISTS memories_source ON memories(message_id);
        CREATE INDEX IF NOT EXISTS messages_turn_role ON messages(turn_id, role);
        CREATE INDEX IF NOT EXISTS messages_status_id ON messages(status,id);
        CREATE INDEX IF NOT EXISTS attachments_path ON attachments(path);
        CREATE TABLE IF NOT EXISTS deleted_memory_sources (memory_id TEXT PRIMARY KEY REFERENCES memories(id) ON DELETE CASCADE);
        CREATE TABLE IF NOT EXISTS topic_undo (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, snapshot TEXT NOT NULL, created_at TEXT NOT NULL);
    """)
    db.execute(
        "INSERT OR IGNORE INTO metadata VALUES ('topics_baseline', (SELECT COALESCE(MAX(id),0) FROM messages))"
    )
    db.execute("INSERT OR IGNORE INTO metadata VALUES ('topics_revision','0')")
    db.execute(
        "INSERT OR IGNORE INTO metadata VALUES ('message_sequence', (SELECT COALESCE(MAX(id),0) FROM messages))"
    )
    db.execute("UPDATE topic_calls SET status='interrupted' WHERE status='running'")
    db.execute("""INSERT OR IGNORE INTO topic_pending SELECT id FROM messages WHERE status='complete' AND deleted_at IS NULL
                  AND id>CAST((SELECT value FROM metadata WHERE key='topics_baseline') AS INTEGER)
                  AND NOT EXISTS (SELECT 1 FROM topic_processed p WHERE p.message_id=messages.id)
                  AND NOT EXISTS (SELECT 1 FROM topic_excluded e WHERE e.message_id=messages.id)""")
    # Content indexes are local only; creating them never sends historical data to a model.
    for table, fields in [
        ("messages", "content"),
        ("topics", "title,summary"),
        ("memories", "content"),
    ]:
        if table in ("messages", "memories"):
            view = table + "_search_content"
            prefix = "title || ' ' || " if table == "memories" else ""
            old_content = "old.title || ' ' || old.content" if prefix else "old.content"
            new_content = "new.title || ' ' || new.content" if prefix else "new.content"
            db.execute(
                f"CREATE VIEW IF NOT EXISTS {view} AS SELECT rowid AS rowid,{prefix}content AS content FROM {table} WHERE deleted_at IS NULL"
            )
            fresh = not db.execute(
                "SELECT 1 FROM sqlite_master WHERE name=?", (table + "_search",)
            ).fetchone()
            db.execute(
                f"CREATE VIRTUAL TABLE IF NOT EXISTS {table}_search USING fts5(content, content='{view}', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2')"
            )
            db.executescript(f"""
                CREATE TRIGGER IF NOT EXISTS {table}_search_insert AFTER INSERT ON {table} WHEN new.deleted_at IS NULL BEGIN
                    INSERT INTO {table}_search(rowid,content) VALUES (new.rowid,{new_content}); END;
                CREATE TRIGGER IF NOT EXISTS {table}_search_delete AFTER DELETE ON {table} WHEN old.deleted_at IS NULL BEGIN
                    INSERT INTO {table}_search({table}_search,rowid,content) VALUES ('delete',old.rowid,{old_content}); END;
                CREATE TRIGGER IF NOT EXISTS {table}_search_update AFTER UPDATE ON {table} BEGIN
                    INSERT INTO {table}_search({table}_search,rowid,content)
                        SELECT 'delete',old.rowid,{old_content} WHERE old.deleted_at IS NULL;
                    INSERT INTO {table}_search(rowid,content)
                        SELECT new.rowid,{new_content} WHERE new.deleted_at IS NULL; END;
            """)
            if fresh:
                db.execute(f"INSERT INTO {table}_search({table}_search) VALUES ('rebuild')")
            continue
        initialize_search(db, table, fields)


def initialize_search(db, table, fields):
    fresh = not db.execute(
        "SELECT 1 FROM sqlite_master WHERE name=?", (table + "_search",)
    ).fetchone()
    db.execute(
        f"CREATE VIRTUAL TABLE IF NOT EXISTS {table}_search USING fts5({fields}, content='{table}', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2')"
    )
    columns = fields.split(",")
    names = ",".join(columns)
    new = ",".join("new." + field for field in columns)
    old = ",".join("old." + field for field in columns)
    db.executescript(f"""
            CREATE TRIGGER IF NOT EXISTS {table}_search_insert AFTER INSERT ON {table} BEGIN
                INSERT INTO {table}_search(rowid,{names}) VALUES (new.rowid,{new}); END;
            CREATE TRIGGER IF NOT EXISTS {table}_search_delete AFTER DELETE ON {table} BEGIN
                INSERT INTO {table}_search({table}_search,rowid,{names}) VALUES ('delete',old.rowid,{old}); END;
            CREATE TRIGGER IF NOT EXISTS {table}_search_update AFTER UPDATE ON {table} BEGIN
                INSERT INTO {table}_search({table}_search,rowid,{names}) VALUES ('delete',old.rowid,{old});
                INSERT INTO {table}_search(rowid,{names}) VALUES (new.rowid,{new}); END;
        """)
    if fresh:
        db.execute(f"INSERT INTO {table}_search({table}_search) VALUES ('rebuild')")


class TopicStorage:
    def queue_topic_refresh(self, db, topic):
        # A correction must not silently queue an entire lifetime of conversation.
        db.execute(
            """INSERT OR IGNORE INTO topic_pending SELECT l.message_id FROM topic_links l JOIN messages m ON m.id=l.message_id
                      WHERE l.topic_id=? AND m.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM topic_excluded e WHERE e.message_id=l.message_id)
                      ORDER BY l.message_id DESC LIMIT ?""",
            (topic, self.effective_settings()["topicBatchMessages"]),
        )

    def _topic_revision(self, db, bump=False):
        if bump:
            db.execute(
                "UPDATE metadata SET value=CAST(value AS INTEGER)+1 WHERE key='topics_revision'"
            )
        return int(
            db.execute("SELECT value FROM metadata WHERE key='topics_revision'").fetchone()[0]
        )

    def _selected_messages(self, db, ids):
        ids = message_ids(ids)
        rows = db.execute(
            "SELECT * FROM messages WHERE deleted_at IS NULL AND id IN ("
            + ",".join("?" for _ in ids)
            + ") ORDER BY id",
            ids,
        ).fetchall()
        if len(rows) != len(ids):
            raise ValueError("Some selected messages no longer exist. Refresh the history.")
        if any(row["status"] in ("pending", "streaming") for row in rows):
            raise ValueError("Wait for the selected response to finish first.")
        return rows

    def _decorate_messages(self, db, rows):
        if not rows:
            return []
        ids = [row["id"] for row in rows]
        marks = ",".join("?" for _ in ids)
        links = {}
        db.create_function("topic_name", 1, name_sort_key, deterministic=True)
        for row in db.execute(
            f"""SELECT l.message_id,t.id,t.title,t.state,l.origin FROM topic_links l
                JOIN topics t ON t.id=l.topic_id WHERE l.message_id IN ({marks}) AND t.state!='draft'
                ORDER BY topic_name(t.title), t.id""",
            ids,
        ):
            links.setdefault(row["message_id"], []).append(dict(row))
        blocked = {}
        for row in db.execute(
            f"""SELECT b.message_id,t.id,t.title FROM topic_blocks b JOIN topics t ON t.id=b.topic_id
                                 WHERE b.message_id IN ({marks})""",
            ids,
        ):
            blocked.setdefault(row["message_id"], []).append(dict(row))
        excluded = {
            r[0]
            for r in db.execute(
                f"SELECT message_id FROM topic_excluded WHERE message_id IN ({marks})", ids
            )
        }
        files = {}
        for row in db.execute(
            f"""SELECT DISTINCT a.id,a.turn_id,a.name,a.mime,a.kind,a.size,a.direction,a.created_at
                                 FROM attachments a JOIN messages m ON a.turn_id=m.turn_id
                                 AND a.direction=CASE m.role WHEN 'user' THEN 'input' ELSE 'output' END
                                 WHERE m.id IN ({marks})""",
            ids,
        ):
            files.setdefault((row["turn_id"], row["direction"]), []).append(dict(row))
        return [
            {
                **dict(row),
                "sources": json.loads(row["sources"]),
                "topics": links.get(row["id"], []),
                "blocked_topics": blocked.get(row["id"], []),
                "topic_excluded": row["id"] in excluded,
                "attachments": files.get(
                    (row["turn_id"], "input" if row["role"] == "user" else "output"), []
                ),
            }
            for row in rows
        ]

    def browse_messages(self, *, before=None, topic=None, conversation=None, query="", limit=50):
        if type(limit) is not int or not 1 <= limit <= 100:
            raise ValueError("Invalid history page size.")
        if before is not None and (type(before) is not int or before < 1):
            raise ValueError("Invalid history cursor.")
        if not isinstance(query, str) or len(query) > 300:
            raise ValueError("Search text is too long.")
        clauses, args = ["m.deleted_at IS NULL"], []
        if before:
            clauses.append("m.id<?")
            args.append(before)
        if topic:
            clauses.append(
                "EXISTS (SELECT 1 FROM topic_links l WHERE l.message_id=m.id AND l.topic_id=?)"
            )
            args.append(topic)
        if conversation:
            clauses.append("m.conversation_id=?")
            args.append(conversation)
        terms = search_terms(query)
        if terms:
            clauses.append(
                "m.id IN (SELECT rowid FROM messages_search WHERE messages_search MATCH ?)"
            )
            args.append(terms)
        with self.lock, self.connection() as db:
            rows = db.execute(
                "SELECT m.* FROM messages m"
                + (" WHERE " + " AND ".join(clauses) if clauses else "")
                + " ORDER BY m.id DESC LIMIT ?",
                args + [limit + 1],
            ).fetchall()
            return {
                "messages": self._decorate_messages(db, list(reversed(rows[:limit]))),
                "next": rows[limit - 1]["id"] if len(rows) > limit else None,
                "revision": self._topic_revision(db),
            }

    def list_topics(self, query="", offset=0, limit=50, drafts=False):
        if not isinstance(query, str) or len(query) > 300 or type(offset) is not int or offset < 0:
            raise ValueError("Invalid topic search.")
        terms = search_terms(query)
        where, args = ([] if drafts else ["t.state!='draft'"]), []
        if terms:
            where.append("t.rowid IN (SELECT rowid FROM topics_search WHERE topics_search MATCH ?)")
            args.append(terms)
        with self.lock, self.connection() as db:
            return [
                dict(row)
                for row in db.execute(
                    """SELECT t.*,
                      (SELECT COUNT(*) FROM topic_links l JOIN messages m ON m.id=l.message_id WHERE l.topic_id=t.id AND m.deleted_at IS NULL) AS message_count FROM topics t"""
                    + (" WHERE " + " AND ".join(where) if where else "")
                    + " ORDER BY t.updated_at DESC,t.id LIMIT ? OFFSET ?",
                    args + [min(100, max(1, limit)), offset],
                )
            ]

    def change_topic(self, action, *, topic=None, title=None, target=None):
        if action in ("create", "rename") and (
            not isinstance(title, str) or not 1 <= len(title.strip()) <= 120
        ):
            raise ValueError("The topic name must contain 1 to 120 characters.")
        with self.lock, self.connection() as db:
            if action == "create":
                topic = uuid.uuid4().hex
                db.execute(
                    "INSERT INTO topics VALUES (?,?,'','open',?,?)",
                    (topic, title.strip(), stamp(), stamp()),
                )
            else:
                if not db.execute("SELECT 1 FROM topics WHERE id=?", (topic,)).fetchone():
                    raise ValueError("Topic not found.")
                if action == "rename":
                    title = title.strip()
                    timestamp = stamp()
                    db.execute(
                        "UPDATE topics SET title=?,updated_at=? WHERE id=?",
                        (title, timestamp, topic),
                    )
                elif action in ("close", "reopen"):
                    db.execute(
                        "UPDATE topics SET state=?,updated_at=? WHERE id=?",
                        ("closed" if action == "close" else "open", stamp(), topic),
                    )
                elif action == "resume":
                    db.execute(
                        "INSERT OR REPLACE INTO metadata VALUES ('topics_resume',?)", (topic,)
                    )
                elif action == "delete":
                    db.execute("DELETE FROM topics WHERE id=?", (topic,))
                    db.execute(
                        "DELETE FROM metadata WHERE key='topics_resume' AND value=?", (topic,)
                    )
                elif action == "merge":
                    if (
                        target == topic
                        or not db.execute("SELECT 1 FROM topics WHERE id=?", (target,)).fetchone()
                    ):
                        raise ValueError("Select a different target topic.")
                    db.execute(
                        """INSERT INTO topic_blocks SELECT ?,message_id FROM topic_blocks WHERE topic_id=?
                                  ON CONFLICT DO NOTHING""",
                        (target, topic),
                    )
                    db.execute(
                        """INSERT INTO topic_links SELECT ?,message_id,origin,created_at FROM topic_links WHERE topic_id=?
                                  ON CONFLICT(topic_id,message_id) DO UPDATE SET origin=CASE
                                  WHEN topic_links.origin='manual' OR excluded.origin='manual' THEN 'manual' ELSE 'auto' END""",
                        (target, topic),
                    )
                    db.execute(
                        """DELETE FROM topic_links WHERE topic_id=? AND origin='auto' AND message_id IN
                                  (SELECT message_id FROM topic_blocks WHERE topic_id=?)""",
                        (target, target),
                    )
                    self.merge_knowledge_topic(db, topic, target)
                    db.execute("DELETE FROM topics WHERE id=?", (topic,))
                    db.execute(
                        "UPDATE topics SET summary='',updated_at=? WHERE id=?", (stamp(), target)
                    )
                    self.queue_topic_refresh(db, target)
                    db.execute(
                        "UPDATE metadata SET value=? WHERE key='topics_resume' AND value=?",
                        (target, topic),
                    )
                    topic = target
                else:
                    raise ValueError("Unknown topic action.")
            self._topic_revision(db, True)
        self.backup_safe()
        return topic

    def assign_topics(self, ids, topics, action):
        if action not in ("add", "remove", "release", "allow", "exclude"):
            raise ValueError("Unknown assignment action.")
        if (
            not isinstance(topics, list)
            or len(topics) > 20
            or any(not isinstance(t, str) for t in topics)
        ):
            raise ValueError("Invalid topic selection.")
        if action in ("add", "remove", "release") and not topics:
            raise ValueError("Select at least one topic.")
        with self.lock, self.connection() as db:
            rows = self._selected_messages(db, ids)
            before = []
            for row in rows:
                mid = row["id"]
                before.append(
                    {
                        "id": mid,
                        "links": [
                            dict(r)
                            for r in db.execute(
                                "SELECT * FROM topic_links WHERE message_id=?", (mid,)
                            )
                        ],
                        "blocks": [
                            r[0]
                            for r in db.execute(
                                "SELECT topic_id FROM topic_blocks WHERE message_id=?", (mid,)
                            )
                        ],
                        "excluded": bool(
                            db.execute(
                                "SELECT 1 FROM topic_excluded WHERE message_id=?", (mid,)
                            ).fetchone()
                        ),
                    }
                )
            previous_topics = {link["topic_id"] for item in before for link in item["links"]}
            for topic in topics:
                if not db.execute("SELECT 1 FROM topics WHERE id=?", (topic,)).fetchone():
                    raise ValueError("Topic not found.")
            for row in rows:
                mid = row["id"]
                if action == "exclude":
                    db.execute("INSERT OR IGNORE INTO topic_excluded VALUES (?)", (mid,))
                    db.execute(
                        "DELETE FROM topic_links WHERE message_id=? AND origin='auto'", (mid,)
                    )
                    db.execute("DELETE FROM topic_pending WHERE message_id=?", (mid,))
                elif action == "allow":
                    db.execute("DELETE FROM topic_excluded WHERE message_id=?", (mid,))
                    for topic in topics:
                        db.execute(
                            "DELETE FROM topic_blocks WHERE topic_id=? AND message_id=?",
                            (topic, mid),
                        )
                    db.execute("DELETE FROM topic_processed WHERE message_id=?", (mid,))
                    db.execute("INSERT OR IGNORE INTO topic_pending VALUES (?)", (mid,))
                for topic in topics:
                    if action == "add":
                        db.execute(
                            "DELETE FROM topic_blocks WHERE topic_id=? AND message_id=?",
                            (topic, mid),
                        )
                        db.execute(
                            "INSERT INTO topic_links VALUES (?,?,'manual',?) ON CONFLICT(topic_id,message_id) DO UPDATE SET origin='manual'",
                            (topic, mid, stamp()),
                        )
                    elif action == "remove":
                        db.execute(
                            "DELETE FROM topic_links WHERE topic_id=? AND message_id=?",
                            (topic, mid),
                        )
                        db.execute("INSERT OR IGNORE INTO topic_blocks VALUES (?,?)", (topic, mid))
                    elif action == "release":
                        db.execute(
                            "UPDATE topic_links SET origin='auto' WHERE topic_id=? AND message_id=?",
                            (topic, mid),
                        )
                        db.execute("DELETE FROM topic_processed WHERE message_id=?", (mid,))
                        db.execute("INSERT OR IGNORE INTO topic_pending VALUES (?)", (mid,))
            # Assignment corrections invalidate only affected summaries, never source messages.
            marks = ",".join("?" for _ in rows)
            affected = (
                set(topics)
                | previous_topics
                | {
                    r[0]
                    for r in db.execute(
                        f"SELECT DISTINCT topic_id FROM topic_links WHERE message_id IN ({marks})",
                        [r["id"] for r in rows],
                    )
                }
            )
            for tid in affected:
                db.execute("UPDATE topics SET summary='',updated_at=? WHERE id=?", (stamp(), tid))
                self.queue_topic_refresh(db, tid)
            revision = self._topic_revision(db, True)
            undo = uuid.uuid4().hex
            db.execute(
                "INSERT INTO topic_undo VALUES (?,?,?,?)",
                (undo, revision, json.dumps(before), stamp()),
            )
            db.execute(
                "DELETE FROM topic_undo WHERE id NOT IN (SELECT id FROM topic_undo ORDER BY created_at DESC LIMIT 10)"
            )
        self.backup_safe()
        return undo

    def undo_assignment(self, identifier):
        with self.lock, self.connection() as db:
            row = db.execute("SELECT * FROM topic_undo WHERE id=?", (identifier,)).fetchone()
            if not row or row["revision"] != self._topic_revision(db):
                raise ValueError(
                    "History changed since this action. Correct the selection manually instead."
                )
            for item in json.loads(row["snapshot"]):
                mid = item["id"]
                db.execute(
                    "UPDATE topics SET summary='' WHERE id IN (SELECT topic_id FROM topic_links WHERE message_id=?)",
                    (mid,),
                )
                db.execute("DELETE FROM topic_links WHERE message_id=?", (mid,))
                db.execute("DELETE FROM topic_blocks WHERE message_id=?", (mid,))
                db.execute("DELETE FROM topic_excluded WHERE message_id=?", (mid,))
                for link in item["links"]:
                    db.execute(
                        "INSERT INTO topic_links VALUES (?,?,?,?)",
                        (link["topic_id"], mid, link["origin"], link["created_at"]),
                    )
                    db.execute("UPDATE topics SET summary='' WHERE id=?", (link["topic_id"],))
                db.executemany(
                    "INSERT INTO topic_blocks VALUES (?,?)", [(tid, mid) for tid in item["blocks"]]
                )
                if item["excluded"]:
                    db.execute("INSERT INTO topic_excluded VALUES (?)", (mid,))
                    db.execute("DELETE FROM topic_pending WHERE message_id=?", (mid,))
                db.execute("DELETE FROM topic_processed WHERE message_id=?", (mid,))
                if not item["excluded"]:
                    db.execute("INSERT OR IGNORE INTO topic_pending VALUES (?)", (mid,))
            db.execute("DELETE FROM topic_undo WHERE id=?", (identifier,))
            self._topic_revision(db, True)
        self.backup_safe()

    def deletion_preview(self, ids):
        with self.lock, self.connection() as db:
            rows = self._selected_messages(db, ids)
            ids = [r["id"] for r in rows]
            marks = ",".join("?" for _ in ids)
            files = [
                dict(r)
                for r in db.execute(
                    f"""SELECT a.id,a.name,a.size,a.path FROM attachments a
                WHERE EXISTS (SELECT 1 FROM messages m WHERE m.id IN ({marks}) AND m.turn_id=a.turn_id
                AND a.direction=CASE m.role WHEN 'user' THEN 'input' ELSE 'output' END) ORDER BY a.id""",
                    ids,
                )
            ]
            memories = [
                dict(r)
                for r in db.execute(
                    f"SELECT id,content FROM memories WHERE deleted_at IS NULL AND message_id IN ({marks}) ORDER BY id",
                    ids,
                )
            ]
            signature = {
                "ids": ids,
                "files": files,
                "memories": memories,
                "revision": self._topic_revision(db),
            }
            token = hashlib.sha256(json.dumps(signature, sort_keys=True).encode()).hexdigest()
            return {
                "ids": ids,
                "count": len(ids),
                "attachments": [{k: f[k] for k in ("id", "name", "size")} for f in files],
                "memories": memories,
                "token": token,
            }

    def delete_messages(self, ids, token, delete_memories=False):
        if type(delete_memories) is not bool or not isinstance(token, str):
            raise ValueError("Invalid deletion confirmation.")
        with self.lock:
            preview = self.deletion_preview(ids)
            if preview["token"] != token:
                raise ValueError("The selection changed. Review the deletion again.")
            ids = preview["ids"]
            marks = ",".join("?" for _ in ids)
            with self.connection() as db:
                self._mark_messages_deleted(db, f"m.id IN ({marks})", ids, delete_memories)
        return {
            "deleted": len(ids),
            "attachments_retained": len(preview["attachments"]),
            "deleted_count": self.deleted_message_count(),
        }

    def _mark_messages_deleted(self, db, condition, args, delete_memories=False):
        """Keep original rows, links and files; exclude them from every normal read."""
        selection = "SELECT m.id FROM messages m WHERE m.deleted_at IS NULL AND " + condition
        conversations = [
            r[0]
            for r in db.execute(
                "SELECT DISTINCT m.conversation_id FROM messages m WHERE m.deleted_at IS NULL AND "
                + condition,
                args,
            )
        ]
        affected = [
            r[0]
            for r in db.execute(
                "SELECT DISTINCT topic_id FROM topic_links WHERE message_id IN (" + selection + ")",
                args,
            )
        ]
        db.execute(
            "INSERT OR IGNORE INTO deleted_memory_sources SELECT id FROM memories WHERE message_id IN ("
            + selection
            + ")",
            args,
        )
        if delete_memories:
            db.execute(
                "UPDATE memories SET deleted_at=? WHERE deleted_at IS NULL AND message_id IN ("
                + selection
                + ")",
                [stamp(), *args],
            )
        db.execute("DELETE FROM topic_pending WHERE message_id IN (" + selection + ")", args)
        count = db.execute(
            "UPDATE messages SET deleted_at=? WHERE id IN (" + selection + ")", [stamp(), *args]
        ).rowcount
        for conversation in conversations:
            db.execute(
                "DELETE FROM conversation_summaries WHERE conversation_id=?", (conversation,)
            )
        for topic in affected:
            db.execute("UPDATE topics SET summary='',updated_at=? WHERE id=?", (stamp(), topic))
            self.queue_topic_refresh(db, topic)
        self._topic_revision(db, True)
        return count

    def deleted_message_count(self):
        with self.lock, self.connection() as db:
            return db.execute(
                "SELECT COUNT(*) FROM messages WHERE deleted_at IS NOT NULL"
            ).fetchone()[0]

    def purge_preview(self):
        """Only totals and a confirmation token, never a deleted-message browser."""
        with self.lock, self.connection() as db:
            row = db.execute(
                "SELECT COUNT(*) AS count,COALESCE(MAX(id),0) AS maximum FROM messages WHERE deleted_at IS NOT NULL"
            ).fetchone()
            files = db.execute("""SELECT COUNT(*) FROM attachments a WHERE EXISTS (SELECT 1 FROM messages m
                WHERE m.turn_id=a.turn_id AND m.deleted_at IS NOT NULL
                AND a.direction=CASE m.role WHEN 'user' THEN 'input' ELSE 'output' END)
                AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.turn_id=a.turn_id AND m.deleted_at IS NULL
                AND a.direction=CASE m.role WHEN 'user' THEN 'input' ELSE 'output' END)""").fetchone()[
                0
            ]
            memories = db.execute("""SELECT COUNT(*) FROM memories WHERE deleted_at IS NOT NULL AND message_id IN
                                     (SELECT id FROM messages WHERE deleted_at IS NOT NULL)""").fetchone()[
                0
            ]
            signature = {
                **dict(row),
                "attachments": files,
                "memories": memories,
                "revision": self._topic_revision(db),
            }
            return {
                "count": row["count"],
                "attachments": files,
                "memories": memories,
                "token": hashlib.sha256(json.dumps(signature, sort_keys=True).encode()).hexdigest(),
            }

    def purge_deleted_messages(self, token):
        if not isinstance(token, str):
            raise ValueError("Review permanent cleanup before confirming it.")
        with self.lock:
            preview = self.purge_preview()
            if token != preview["token"]:
                raise ValueError("The deleted-message count changed. Review cleanup again.")
            with self.connection() as db:
                db.execute("""CREATE TEMP TABLE purge_attachments AS SELECT a.id,a.path FROM attachments a
                    WHERE EXISTS (SELECT 1 FROM messages m WHERE m.turn_id=a.turn_id AND m.deleted_at IS NOT NULL
                    AND a.direction=CASE m.role WHEN 'user' THEN 'input' ELSE 'output' END)
                    AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.turn_id=a.turn_id AND m.deleted_at IS NULL
                    AND a.direction=CASE m.role WHEN 'user' THEN 'input' ELSE 'output' END)""")
                paths = [r[0] for r in db.execute("SELECT DISTINCT path FROM purge_attachments")]
                db.execute("DELETE FROM attachments WHERE id IN (SELECT id FROM purge_attachments)")
                db.execute("""DELETE FROM memories WHERE deleted_at IS NOT NULL AND message_id IN
                              (SELECT id FROM messages WHERE deleted_at IS NOT NULL)""")
                db.execute("DELETE FROM messages WHERE deleted_at IS NOT NULL")
                db.execute("""DELETE FROM conversations WHERE deleted_at IS NOT NULL
                              AND NOT EXISTS (SELECT 1 FROM messages WHERE conversation_id=conversations.id)""")
                db.execute("DELETE FROM topic_undo")
                self._topic_revision(db, True)
                remaining = {
                    r[0]
                    for r in db.execute(
                        "SELECT path FROM attachments UNION SELECT path FROM display_images UNION SELECT path FROM avatar_models UNION SELECT path FROM avatar_animations UNION SELECT path FROM ground_models"
                    )
                }
            warning = ""
            for path in set(paths) - remaining:
                try:
                    self.files.remove(path)
                except OSError:
                    warning = "Some deleted attachments could not be removed from disk. Restart to retry cleanup."
            if warning:
                self.warning = warning
            return {
                "purged": preview["count"],
                "attachments": preview["attachments"],
                "memories": preview["memories"],
                "warning": warning,
            }

    def topic_context(self, question, *, explicit_only=False):
        terms = search_terms(question)
        with self.lock, self.connection() as db:
            resume = db.execute("SELECT value FROM metadata WHERE key='topics_resume'").fetchone()
            rows = []
            if resume:
                rows = list(
                    db.execute("SELECT * FROM topics WHERE id=? AND state!='draft'", (resume[0],))
                )
            if terms and not explicit_only:
                rows += list(
                    db.execute(
                        """SELECT t.* FROM topics_search s JOIN topics t ON t.rowid=s.rowid
                    WHERE topics_search MATCH ? AND t.state='open' ORDER BY rank LIMIT 3""",
                        (terms,),
                    )
                )
            # Recent links preserve short follow-up questions without semantic guessing.
            if not explicit_only:
                rows += list(
                    db.execute(
                        "SELECT * FROM topics WHERE state='open' ORDER BY updated_at DESC LIMIT 2"
                    )
                )
            result, seen = [], set()
            for row in rows:
                if row["id"] in seen or len(result) >= 3:
                    continue
                seen.add(row["id"])
                sources = list(
                    db.execute(
                        """SELECT m.id,m.role,m.content FROM topic_links l JOIN messages m ON m.id=l.message_id
                                            WHERE l.topic_id=? AND m.status='complete' AND m.deleted_at IS NULL ORDER BY m.id DESC LIMIT 4""",
                        (row["id"],),
                    )
                )
                result.append(
                    {
                        "id": row["id"],
                        "title": row["title"],
                        "summary": row["summary"][:3500],
                        "explicit_resume": bool(resume and row["id"] == resume[0]),
                        "sources": [
                            {**dict(m), "content": m["content"][:1200]} for m in reversed(sources)
                        ],
                    }
                )
            return result

    def candidate_memories(self, question, *, on_demand=False):
        terms = search_terms(question)
        mode = "on-demand" if on_demand else "automatic"
        with self.lock, self.connection() as db:
            recent = []
            if not on_demand:
                recent = list(
                    db.execute(
                        """SELECT * FROM memories WHERE deleted_at IS NULL AND usage_mode='automatic'
                           ORDER BY updated_at DESC,id LIMIT 3"""
                    )
                )
            relevant = []
            if terms:
                relevant.extend(
                    db.execute(
                        """SELECT m.* FROM memories_search s JOIN memories m ON m.rowid=s.rowid
                           WHERE memories_search MATCH ? AND m.deleted_at IS NULL AND m.usage_mode=?
                           ORDER BY rank, m.id LIMIT 20""",
                        (terms, mode),
                    )
                )
            return list({row["id"]: dict(row) for row in recent + relevant}.values())

    def browse_memories(self, query="", offset=0):
        if not isinstance(query, str) or len(query) > 300 or type(offset) is not int or offset < 0:
            raise ValueError("Invalid memory search.")
        terms = search_terms(query)
        where = " WHERE m.deleted_at IS NULL" + (
            " AND m.rowid IN (SELECT rowid FROM memories_search WHERE memories_search MATCH ?)"
            if terms
            else ""
        )
        with self.lock, self.connection() as db:
            rows = list(
                db.execute(
                    """SELECT m.*,EXISTS(SELECT 1 FROM deleted_memory_sources d WHERE d.memory_id=m.id) AS source_deleted
                                    FROM memories m"""
                    + where
                    + " ORDER BY m.updated_at DESC,m.id LIMIT 101 OFFSET ?",
                    ([terms] if terms else []) + [offset],
                )
            )
            return {"memories": [dict(r) for r in rows[:100]], "more_memories": len(rows) > 100}

    def topic_snapshot(self, values, job=None):
        """Read a bounded immutable work unit. No locks are held during inference."""
        with self.lock, self.connection() as db:
            baseline = int(
                db.execute("SELECT value FROM metadata WHERE key='topics_baseline'").fetchone()[0]
            )
            conditions = [
                "m.status='complete'",
                "m.deleted_at IS NULL",
                "NOT EXISTS (SELECT 1 FROM topic_excluded e WHERE e.message_id=m.id)",
            ]
            args = []
            if job:
                conditions += ["m.id>?", "m.id<=?"]
                args += [job["cursor"], job["maximum"]]
                if job["mode"] == "unassigned":
                    conditions.append(
                        "NOT EXISTS (SELECT 1 FROM topic_links l WHERE l.message_id=m.id)"
                    )
            else:
                conditions.append("m.id IN (SELECT message_id FROM topic_pending)")
            where = " AND ".join(conditions)
            pending = db.execute(
                "SELECT COUNT(*) FROM (SELECT 1 FROM messages m WHERE " + where + " LIMIT ?)",
                args + [values["topicBatchMessages"]],
            ).fetchone()[0]
            rows = db.execute(
                "SELECT m.* FROM messages m WHERE " + where + " ORDER BY m.id LIMIT ?",
                args + [values["topicBatchMessages"]],
            ).fetchall()
            records, size = [], 0
            for row in rows:
                truncated = len(row["content"]) > 6000
                content = (
                    row["content"]
                    if not truncated
                    else row["content"][:2900]
                    + "\n[Middle omitted from this excerpt]\n"
                    + row["content"][-2900:]
                )
                if size + len(content) > 24000:
                    break
                records.append(
                    {k: row[k] for k in ("id", "role", "conversation_id", "turn_id", "created_at")}
                    | {"content": content, "content_truncated": truncated}
                )
                size += len(content)
            ids = [r["id"] for r in records]
            candidates = []
            if ids:
                marks = ",".join("?" for _ in ids)
                candidates += list(
                    db.execute(
                        f"""SELECT DISTINCT t.* FROM topics t JOIN topic_links l ON l.topic_id=t.id
                                                   WHERE l.message_id IN ({marks}) LIMIT 16""",
                        ids,
                    )
                )
                terms = search_terms(" ".join(r["content"][:500] for r in records))
                if terms:
                    candidates += list(
                        db.execute(
                            """SELECT t.* FROM topics_search s JOIN topics t ON t.rowid=s.rowid
                        WHERE topics_search MATCH ? AND t.state!='closed' ORDER BY rank LIMIT 12""",
                            (terms,),
                        )
                    )
                candidates += list(
                    db.execute(
                        "SELECT * FROM topics WHERE state!='closed' ORDER BY updated_at DESC LIMIT 8"
                    )
                )
            selected = list({t["id"]: dict(t) for t in candidates}.values())[:8]
            for topic in selected:
                topic["summary"] = topic["summary"][:1500]
                topic["recent_messages"] = [
                    {**dict(r), "content": r["content"][:500]}
                    for r in db.execute(
                        """
                    SELECT m.id,m.role,m.content FROM topic_links l JOIN messages m ON m.id=l.message_id
                    WHERE l.topic_id=? AND m.deleted_at IS NULL ORDER BY m.id DESC LIMIT 2""",
                        (topic["id"],),
                    )
                ]
            return {
                "revision": self._topic_revision(db),
                "messages": records,
                "topics": selected,
                "pending": pending,
            }

    def reserve_topic_call(self, model, mode, values):
        """Failed attempts count too; restart cannot bypass the daily budget or cooldown."""
        with self.lock, self.connection() as db:
            today = stamp()[:10]
            count = db.execute(
                "SELECT COUNT(*) FROM topic_calls WHERE created_at>=?", (today,)
            ).fetchone()[0]
            last = db.execute(
                "SELECT created_at FROM topic_calls ORDER BY id DESC LIMIT 1"
            ).fetchone()
            if count >= values["topicDailyCalls"]:
                return None, "Daily organization request limit reached."
            if (
                last
                and (datetime.now(timezone.utc) - datetime.fromisoformat(last[0])).total_seconds()
                < values["topicMinIntervalSeconds"]
            ):
                return None, "Waiting for the organization request interval."
            call = db.execute(
                "INSERT INTO topic_calls(created_at,model,mode,status) VALUES (?,?,?,'running')",
                (stamp(), model, mode),
            )
            return call.lastrowid, ""

    def finish_topic_call(self, call, status, usage=None):
        with self.lock, self.connection() as db:
            db.execute(
                "UPDATE topic_calls SET status=?,usage=? WHERE id=?",
                (status, json.dumps(usage or {}), call),
            )

    def topic_usage(self):
        with self.lock, self.connection() as db:
            return {
                "deleted_count": db.execute(
                    "SELECT COUNT(*) FROM messages WHERE deleted_at IS NOT NULL"
                ).fetchone()[0],
                "calls_today": db.execute(
                    "SELECT COUNT(*) FROM topic_calls WHERE created_at>=?", (stamp()[:10],)
                ).fetchone()[0],
                "calls_total": db.execute("SELECT COUNT(*) FROM topic_calls").fetchone()[0],
                "last_call": dict(r)
                if (
                    r := db.execute("SELECT * FROM topic_calls ORDER BY id DESC LIMIT 1").fetchone()
                )
                else None,
            }

    def apply_topic_result(self, snapshot, result, minimum):
        if (
            not isinstance(result, dict)
            or set(result) != {"topics"}
            or not isinstance(result["topics"], list)
            or len(result["topics"]) > 24
        ):
            raise ValueError("Invalid organization response.")
        allowed = {m["id"] for m in snapshot["messages"]}
        known = {t["id"] for t in snapshot["topics"]}
        names = {t["title"].strip().casefold(): t["id"] for t in snapshot["topics"]}
        for item in result["topics"]:
            if not isinstance(item, dict) or set(item) != {"id", "title", "summary", "message_ids"}:
                raise ValueError("Invalid topic record from the model.")
            if item["id"] is not None and item["id"] not in known:
                raise ValueError("The model referenced an unknown topic.")
            if not isinstance(item["title"], str) or not 1 <= len(item["title"].strip()) <= 120:
                raise ValueError("Invalid generated topic title.")
            if item["id"] is None and item["title"].strip().casefold() in names:
                item["id"] = names[item["title"].strip().casefold()]
            if not isinstance(item["summary"], str) or len(item["summary"]) > 3500:
                raise ValueError("The generated topic summary is too long.")
            if not isinstance(item["message_ids"], list) or any(
                type(mid) is not int or mid not in allowed for mid in item["message_ids"]
            ):
                raise ValueError("The model referenced an unknown source message.")
        existing_ids = [t["id"] for t in result["topics"] if t["id"] is not None]
        if len(existing_ids) != len(set(existing_ids)):
            raise ValueError("The model returned a duplicate topic.")
        new_names = [t["title"].strip().casefold() for t in result["topics"] if t["id"] is None]
        if len(new_names) != len(set(new_names)):
            raise ValueError("The model returned duplicate provisional topics.")
        with self.lock, self.connection() as db:
            if self._topic_revision(db) != snapshot["revision"]:
                return False
            if not allowed:
                return True
            marks = ",".join("?" for _ in allowed)
            if db.execute(
                f"SELECT COUNT(*) FROM messages WHERE deleted_at IS NULL AND id IN ({marks})",
                sorted(allowed),
            ).fetchone()[0] != len(allowed):
                return False
            affected = {
                r[0]
                for r in db.execute(
                    f"SELECT DISTINCT topic_id FROM topic_links WHERE message_id IN ({marks})",
                    sorted(allowed),
                )
            }
            db.execute(
                f"DELETE FROM topic_links WHERE origin='auto' AND message_id IN ({marks})",
                sorted(allowed),
            )
            for item in result["topics"]:
                mids = sorted(set(item["message_ids"]))
                if not mids:
                    continue
                tid = item["id"] or uuid.uuid4().hex
                if item["id"] is None:
                    db.execute(
                        "INSERT INTO topics VALUES (?,?,'','draft',?,?)",
                        (tid, item["title"].strip(), stamp(), stamp()),
                    )
                affected.add(tid)
                accepted = []
                for mid in mids:
                    if (
                        db.execute(
                            "SELECT 1 FROM topic_excluded WHERE message_id=?", (mid,)
                        ).fetchone()
                        or db.execute(
                            "SELECT 1 FROM topic_blocks WHERE topic_id=? AND message_id=?",
                            (tid, mid),
                        ).fetchone()
                    ):
                        continue
                    db.execute(
                        "INSERT OR IGNORE INTO topic_links VALUES (?,?,'auto',?)",
                        (tid, mid, stamp()),
                    )
                    accepted.append(mid)
                count = db.execute(
                    "SELECT COUNT(*) FROM topic_links l JOIN messages m ON m.id=l.message_id WHERE l.topic_id=? AND m.deleted_at IS NULL",
                    (tid,),
                ).fetchone()[0]
                db.execute(
                    "UPDATE topics SET summary=?,state=CASE WHEN state='draft' AND ?>=? THEN 'open' ELSE state END,updated_at=? WHERE id=?",
                    (item["summary"] if accepted == mids else "", count, minimum, stamp(), tid),
                )
            returned = {t["id"] for t in result["topics"] if t["id"]}
            for tid in affected - returned:
                # New topics have already received their summary; only invalidate old omitted topics.
                if tid in known:
                    db.execute("UPDATE topics SET summary='' WHERE id=?", (tid,))
            db.executemany(
                "INSERT OR IGNORE INTO topic_processed VALUES (?)", [(mid,) for mid in allowed]
            )
            db.executemany(
                "DELETE FROM topic_pending WHERE message_id=?", [(mid,) for mid in allowed]
            )
            self._topic_revision(db, True)
            return True

    def topic_job(self, mode):
        if mode not in ("all", "unassigned"):
            raise ValueError("Invalid recomputation mode.")
        with self.lock, self.connection() as db:
            maximum = db.execute("SELECT COALESCE(MAX(id),0) FROM messages").fetchone()[0]
            self._topic_revision(db, True)
            return {"mode": mode, "cursor": 0, "maximum": maximum, "processed": 0}

    def saved_topic_job(self, job=None, *, write=False):
        with self.lock, self.connection() as db:
            if write:
                if job is None:
                    db.execute("DELETE FROM metadata WHERE key='topics_job'")
                else:
                    db.execute(
                        "INSERT OR REPLACE INTO metadata VALUES ('topics_job',?)",
                        (json.dumps(job),),
                    )
            row = db.execute("SELECT value FROM metadata WHERE key='topics_job'").fetchone()
            return json.loads(row[0]) if row else None
