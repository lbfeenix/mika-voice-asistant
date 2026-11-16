"""Exercise indexed topic/history operations without model calls or user data."""

import argparse
import json
from pathlib import Path
import sys
import tempfile
import time
import tracemalloc

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mika.storage import Store


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--messages", type=int, default=100000)
    parser.add_argument("--memories", type=int, default=10000)
    args = parser.parse_args()
    if not 100 <= args.messages <= 1000000 or not 100 <= args.memories <= 100000:
        parser.error("Choose 100-1,000,000 messages and 100-100,000 memories.")
    root = Path(__file__).resolve().parents[1]
    output = (root / "test-output").resolve()
    if not output.is_relative_to(root):
        raise ValueError("Benchmark artifacts must stay inside the project.")
    output.mkdir(exist_ok=True)
    report = {
        "messages": args.messages,
        "memories": args.memories,
        "timings_ms": {},
        "model_calls": 0,
    }
    with tempfile.TemporaryDirectory(prefix="topics-benchmark-", dir=output) as temporary:
        store = Store(temporary)
        store.backup_safe = lambda: None
        conversation = store.active()
        topic = store.change_topic("create", title="Camera configuration")
        started = time.perf_counter()
        with store.connection() as db:
            db.executemany(
                """INSERT INTO messages(id,conversation_id,turn_id,role,content,status,model,created_at)
                              VALUES (?,?,?,?,?,'complete','synthetic','2026-11-15T12:00:00+00:00')""",
                (
                    (
                        i,
                        conversation,
                        "turn-" + str((i - 1) // 2),
                        "user" if i % 2 else "assistant",
                        "Camera configuration and voice control, synthetic record " + str(i),
                    )
                    for i in range(1, args.messages + 1)
                ),
            )
            db.executemany(
                "INSERT INTO topic_links VALUES (?,?,'auto','2026-11-15')",
                ((topic, i) for i in range(1, args.messages + 1)),
            )
            db.executemany(
                "INSERT INTO memories(id,content,created_at,updated_at,conversation_id,message_id) VALUES (?,?,?,?,?,?)",
                (
                    (
                        str(i),
                        ("Astronomy telescope" if i == 1 else "Music preference")
                        + " synthetic fact "
                        + str(i),
                        "2026-11-15",
                        "2026-11-15",
                        conversation,
                        i,
                    )
                    for i in range(1, args.memories + 1)
                ),
            )
            db.executemany(
                "INSERT INTO topic_pending VALUES (?)",
                ((i,) for i in range(args.messages - 11, args.messages + 1)),
            )
        report["seed_seconds"] = round(time.perf_counter() - started, 3)
        tracemalloc.start()

        def measure(name, function):
            started = time.perf_counter()
            result = function()
            report["timings_ms"][name] = round((time.perf_counter() - started) * 1000, 2)
            return result

        page = measure("history_page_50", store.browse_messages)
        measure("topic_page_50", lambda: store.browse_messages(topic=topic))
        measure("older_page_50", lambda: store.browse_messages(before=page["next"]))
        measure("indexed_search", lambda: store.browse_messages(query="camera"))
        measure("memory_candidates", lambda: store.candidate_memories("Astronomy telescope"))
        measure("memory_page_100", store.browse_memories)
        measure("background_snapshot", lambda: store.topic_snapshot(store.effective_settings()))
        ids = [m["id"] for m in page["messages"]]
        undo = measure("manual_assignment_50", lambda: store.assign_topics(ids, [topic], "add"))
        measure("undo_assignment_50", lambda: store.undo_assignment(undo))
        preview = measure("deletion_preview_50", lambda: store.deletion_preview(ids))
        measure("soft_delete_50", lambda: store.delete_messages(ids, preview["token"]))
        cleanup = measure("cleanup_preview_50", store.purge_preview)
        measure("permanent_cleanup_50", lambda: store.purge_deleted_messages(cleanup["token"]))
        report["python_peak_allocated_mib"] = round(tracemalloc.get_traced_memory()[1] / 1048576, 2)
        tracemalloc.stop()
        report["database_mib"] = round(store.db_path.stat().st_size / 1048576, 2)
    path = output / "topics-benchmark.json"
    path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
