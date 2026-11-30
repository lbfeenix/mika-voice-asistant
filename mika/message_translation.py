"""Explicit, transactional preparation of language templates through the selected model."""

from copy import deepcopy
import hashlib
import json
from pathlib import Path
import threading

from mika.chatgpt import RequestCancelled, write_atomic
from mika.config_defaults import LLM_DISABLED
from mika.message_format import message_arguments, normalize_gender_template
from mika.gender_migration import normalize_gender_settings
from mika.reaction_config import commands_overlap, phrase_forms, phrase_key


BATCH_SIZE = 25
MAX_REPAIR_ROUNDS = 2
MAX_BATCH_ATTEMPTS = 2
TRANSLATION_FORMAT_VERSION = 3
LANGUAGES = {"cs": "Czech", "en": "English"}
GENDERS = {"assistantGender", "userGender"}
RESOURCE = Path(__file__).resolve().parents[1] / "data" / "message-translation.json"


def text_settings(values):
    """Snapshot only translated resources; keep the complete objects for safe rollback."""
    return deepcopy(
        {
            key: values[key]
            for key in (
                "eventReactions",
                "jarvisMotionRepliesCs",
                "jarvisMotionRepliesEn",
                "languageProfiles",
                "remarkLibrary",
            )
        }
    )


def translation_entries(values, source, target):
    """Pair resources by stable identity, never by position across languages."""
    entries = []
    for item in values["eventReactions"]:
        for field, role, limit in (("phrases", "user", 1000), ("text", "assistant", 1000)):
            entries.append(
                {
                    "id": f"event:{item['id']}:{field}",
                    "role": role,
                    "value": item[field][source],
                    "maxLength": limit,
                    "path": ("eventReactions", item["id"], field, target),
                    "context": {
                        "eventId": item["id"],
                        "eventType": item["event"],
                        "eventName": item["name"],
                    },
                }
            )
    for item in values["remarkLibrary"]:
        entries.append(
            {
                "id": f"remark:{item['id']}",
                "role": "assistant",
                "value": [item["text"][source]],
                "maxLength": 1000,
                "path": ("remarkLibrary", item["id"], "text", target),
            }
        )
    entries.append(
        {
            "id": "jarvis",
            "role": "assistant",
            "maxLength": 1000,
            "value": [
                line.strip()
                for line in values["jarvisMotionReplies" + source.title()].splitlines()
                if line.strip()
            ],
            "path": ("jarvisMotionReplies" + target.title(),),
        }
    )
    entries.append(
        {
            "id": "address",
            "plain": True,
            "role": "user",
            "maxLength": 80,
            "value": [values["languageProfiles"][source]["assistantAddress"]],
            "path": ("languageProfiles", target, "assistantAddress"),
        }
    )
    expanded = []
    for entry in entries:
        if not entry["value"]:
            expanded.append(entry)
            continue
        for index, text in enumerate(entry["value"]):
            expanded.append({**entry, "id": f"{entry['id']}:{index:05d}", "value": [text]})
    return sorted(expanded, key=lambda entry: entry["id"])


def validate_result(entries, result):
    if not isinstance(result, dict) or set(result) != {entry["id"] for entry in entries}:
        raise ValueError("The translation returned different item identifiers.")
    for entry in entries:
        translated = result[entry["id"]]
        if not isinstance(translated, list) or len(translated) != len(entry["value"]):
            raise ValueError("The translation changed the number of text variants.")
        for source, target in zip(entry["value"], translated):
            if (
                not isinstance(target, str)
                or len(target) > entry["maxLength"]
                or any(ord(char) < 32 for char in target)
                or bool(source.strip()) != bool(target.strip())
            ):
                raise ValueError("The translation returned an empty, multiline or oversized text.")
            if message_arguments(source) - GENDERS != message_arguments(target) - GENDERS:
                raise ValueError("The translation changed named placeholders.")
            if entry.get("plain") and message_arguments(target):
                raise ValueError("Assistant addresses must be plain text without ICU arguments.")
            for assistant in ("female", "male"):
                for user in ("female", "male"):
                    selectors = {"assistantGender": assistant, "userGender": user}
                    if (
                        message_arguments(source, selectors) - GENDERS
                        != message_arguments(target, selectors) - GENDERS
                    ):
                        raise ValueError("The translation changed named placeholders.")


def apply_entry(values, entry, translated):
    path = entry["path"]
    if len(path) == 1:
        lines = values[path[0]].splitlines()
        lines.extend(translated)
        values[path[0]] = "\n".join(lines)
    elif path[0] == "languageProfiles":
        values[path[0]][path[1]][path[2]] = translated[0]
    else:
        item = next(item for item in values[path[0]] if item["id"] == path[1])
        if path[0] == "remarkLibrary":
            item[path[2]][path[3]] = translated[0]
        else:
            item[path[2]][path[3]].extend(translated)


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("The translation returned duplicate item identifiers.")
        result[key] = value
    return result


def translation_format(entries, target="en"):
    forms = {
        "type": "object",
        "additionalProperties": False,
        "properties": {gender: {"type": "string"} for gender in ("female", "male")},
        "required": ["female", "male"],
    }
    genders = {
        "type": "object",
        "additionalProperties": False,
        "properties": {gender: forms for gender in ("female", "male")},
        "required": ["female", "male"],
    }
    return {
        "type": "json_schema",
        "name": "message_translation",
        "strict": True,
        "schema": {
            "type": "object",
            "additionalProperties": False,
            "properties": {
                entry["id"]: {
                    "type": "array",
                    "items": genders
                    if target == "cs" and not entry.get("plain")
                    else {"type": "string"},
                    "minItems": len(entry["value"]),
                    "maxItems": len(entry["value"]),
                }
                for entry in entries
            },
            "required": [entry["id"] for entry in entries],
        },
    }


def compile_gender_forms(forms):
    """Collapse rendered gender combinations into a single ICU template."""
    genders = ("female", "male")
    if not isinstance(forms, dict) or set(forms) != set(genders):
        raise ValueError("The translation returned incomplete gender forms.")

    def select(name, branches):
        if len(set(branches.values())) == 1:
            return branches["male"]
        return (
            "{"
            + name
            + ", select, "
            + " ".join(
                key + " {" + branches["male" if key == "other" else key] + "}"
                for key in (*genders, "other")
            )
            + "}"
        )

    rows = {}
    for assistant in genders:
        row = forms[assistant]
        if (
            not isinstance(row, dict)
            or set(row) != set(genders)
            or any(not isinstance(text, str) or not text.strip() for text in row.values())
        ):
            raise ValueError("The translation returned incomplete gender forms.")
        rows[assistant] = select("userGender", row)
    return select("assistantGender", rows)


def decode_translation(entries, result, target):
    if not isinstance(result, dict) or set(result) != {entry["id"] for entry in entries}:
        raise ValueError("The translation returned different item identifiers.")
    decoded = {}
    for entry in entries:
        variants = result[entry["id"]]
        if not isinstance(variants, list) or len(variants) != len(entry["value"]):
            raise ValueError("The translation changed the number of text variants.")
        decoded[entry["id"]] = (
            [compile_gender_forms(item) for item in variants]
            if target == "cs" and not entry.get("plain")
            else [normalize_gender_template(text) for text in variants]
        )
    validate_result(entries, decoded)
    return decoded


def prepare_translations(snapshot, source, entries, results):
    """Build a complete candidate, merging equivalent command alternatives only in targets."""
    prepared = deepcopy(snapshot)
    for target in LANGUAGES:
        if target == source:
            continue
        prepared["jarvisMotionReplies" + target.title()] = ""
        for item in prepared["eventReactions"]:
            for field in ("phrases", "text"):
                item[field][target] = []
    for entry in entries:
        apply_entry(prepared, entry, results[entry["id"]])
    merged = 0
    for target in LANGUAGES:
        if target == source:
            continue
        for item in prepared["eventReactions"]:
            seen, phrases = set(), []
            for phrase in item["phrases"][target]:
                # Dynamic names are unknown here; only merge their identical templates.
                signature = (
                    ("template", phrase)
                    if message_arguments(phrase) - GENDERS
                    else ("forms", phrase_forms(phrase))
                )
                if signature in seen:
                    merged += 1
                    continue
                seen.add(signature)
                phrases.append(phrase)
            item["phrases"][target] = phrases
    return prepared, merged


def phrase_conflicts(items, language):
    """Find conflicting command owners, including collisions hidden in ICU branches."""
    owners, conflicts, seen = {}, [], set()
    for item in sorted(items, key=lambda item: item["id"]):
        for phrase in item["phrases"][language]:
            keys = [("template", phrase_key(phrase))]
            keys.extend((index, text) for index, text in enumerate(phrase_forms(phrase)))
            for key in keys:
                previous = owners.setdefault(key, [])
                for owner, event in previous:
                    if owner == item["id"] or not commands_overlap(event, item["event"]):
                        continue
                    signature = (owner, item["id"], key[1])
                    if signature not in seen:
                        seen.add(signature)
                        conflicts.append({"eventIds": [owner, item["id"]], "phrase": key[1]})
                if (item["id"], item["event"]) not in previous:
                    previous.append((item["id"], item["event"]))
    return conflicts


class MessageTranslation:
    def __init__(self, store, default_connection, chat_lock):
        self.store = store
        self.default_connection = default_connection
        self.job_connection = None
        self.job_provider = "chatgpt"
        self.chat_lock = chat_lock
        self.lock = threading.RLock()
        self.cancel_event = threading.Event()
        self.backup_path = store.directory / "message-translation-backup.json"
        self.progress_path = store.directory / "message-translation-progress.json"
        self.state = {"phase": "idle", "completed": 0, "total": 0, "usage": []}

    def status(self):
        with self.lock:
            return {
                **deepcopy(self.state),
                "canUndo": self.backup_path.exists(),
                "formatVersion": TRANSLATION_FORMAT_VERSION,
            }

    def start(self, source, model, connection=None, provider="chatgpt"):
        if not isinstance(source, str) or source not in LANGUAGES:
            raise ValueError("Select a supported source language.")
        with self.lock:
            if self.state["phase"] == "running" or not self.chat_lock.acquire(blocking=False):
                raise ValueError("Wait for the current AI task to finish first.")
            try:
                values = self.store.effective_settings()
                if not values["llmEnabled"]:
                    raise ValueError(LLM_DISABLED)
                if values["communicationLanguage"] != source:
                    raise ValueError("The source language changed. Try again.")
                connection = connection if connection is not None else self.default_connection()
                if model not in [item["id"] for item in connection.catalog]:
                    raise ValueError("Select an available AI model first.")
                snapshot = text_settings(values)
                entries = [
                    entry
                    for target in LANGUAGES
                    if target != source
                    for entry in translation_entries(snapshot, source, target)
                ]
                for entry in entries:
                    for text in entry["value"]:
                        message_arguments(text)
                self.cancel_event = threading.Event()
                self.job_connection = connection
                self.job_provider = provider
                self.state = {
                    "phase": "running",
                    "completed": 0,
                    "total": len(entries),
                    "usage": [],
                    "source": source,
                    "stage": "translating",
                    "mergedPhrases": 0,
                    "repairRounds": 0,
                    "resumedItems": 0,
                }
                threading.Thread(
                    target=self._run, args=(source, model, snapshot, entries), daemon=True
                ).start()
                return self.status()
            except Exception:
                self.chat_lock.release()
                raise

    def cancel(self):
        with self.lock:
            self.cancel_event.set()
            return self.status()

    def _translate_batch(self, source, model, batch, instructions, **context):
        if self.cancel_event.is_set():
            raise RequestCancelled("Translation cancelled.")
        requested = [entry for entry in batch if any(entry["value"])]
        result = {entry["id"]: entry["value"] for entry in batch if not any(entry["value"])}
        if requested:
            target = next(code for code in LANGUAGES if code != source)
            if target == "cs":
                instructions += (
                    " " + json.loads(RESOURCE.read_text(encoding="utf-8"))["gender_instructions"]
                )
            payload = {
                "sourceLanguage": LANGUAGES[source],
                "targetLanguage": LANGUAGES[next(code for code in LANGUAGES if code != source)],
                "items": [
                    {key: value for key, value in entry.items() if key != "path"}
                    for entry in requested
                ],
                **context,
            }
            if target == "cs":
                payload["genderForms"] = True
            for attempt in range(MAX_BATCH_ATTEMPTS):
                if self.cancel_event.is_set():
                    raise RequestCancelled("Translation cancelled.")
                answer, usage = self.job_connection.answer(
                    model,
                    [{"role": "user", "content": json.dumps(payload, ensure_ascii=False)}],
                    lambda delta: None,
                    cancel_event=self.cancel_event,
                    task_instructions=instructions,
                    max_output_tokens=16000,
                    text_format=translation_format(requested, target),
                )
                with self.lock:
                    self.state["usage"].append(usage)
                try:
                    translated = json.loads(answer, object_pairs_hook=unique_object)
                    translated = decode_translation(requested, translated, target)
                except ValueError as error:
                    with self.lock:
                        self.state["lastBatchError"] = str(error)
                    if attempt + 1 == MAX_BATCH_ATTEMPTS:
                        raise ValueError(
                            "A translation batch failed validation twice. Saved texts are unchanged; completed batches can be reused."
                        ) from error
                    payload["validationError"] = str(error)
                    continue
                result.update(translated)
                break
        validate_result(batch, result)
        return result

    def _repair_conflicts(
        self, source, model, snapshot, entries, results, instructions, checkpoint
    ):
        target = next(code for code in LANGUAGES if code != source)
        for attempt in range(MAX_REPAIR_ROUNDS + 1):
            if self.cancel_event.is_set():
                raise RequestCancelled("Translation cancelled.")
            prepared, merged = prepare_translations(snapshot, source, entries, results)
            conflicts = phrase_conflicts(prepared["eventReactions"], target)
            with self.lock:
                self.state.update(mergedPhrases=merged, conflicts=conflicts)
            if not conflicts:
                return prepared
            if attempt == MAX_REPAIR_ROUNDS:
                raise ValueError("Translated trigger phrases still conflict. No texts were saved.")
            affected = {identifier for conflict in conflicts for identifier in conflict["eventIds"]}
            repairs = [
                entry
                for entry in entries
                if entry["path"][0] == "eventReactions"
                and entry["path"][2] == "phrases"
                and entry["path"][1] in affected
            ]
            catalog = [
                {
                    "id": item["id"],
                    "eventType": item["event"],
                    "name": item["name"],
                    "sourcePhrases": item["phrases"][source],
                    "targetPhrases": item["phrases"][target],
                }
                for item in sorted(prepared["eventReactions"], key=lambda item: item["id"])
                if item["phrases"][target]
            ]
            with self.lock:
                self.state.update(stage="repairing", repairRounds=attempt + 1)
            for offset in range(0, len(repairs), BATCH_SIZE):
                results.update(
                    self._translate_batch(
                        source,
                        model,
                        repairs[offset : offset + BATCH_SIZE],
                        instructions["instructions"] + " " + instructions["repair_instructions"],
                        task="repair_trigger_collisions",
                        events=catalog,
                        conflicts=conflicts,
                    )
                )
                checkpoint()

    def _load_progress(self, source, model, snapshot, entries, instructions):
        try:
            saved = json.loads(self.progress_path.read_text(encoding="utf-8"))
            if not isinstance(saved, dict):
                return {}, []
            if saved.get("provider", "chatgpt") != self.job_provider:
                return {}, []
            if any(
                saved.get(key) != value
                for key, value in {
                    "version": TRANSLATION_FORMAT_VERSION,
                    "source": source,
                    "model": model,
                    "snapshot": snapshot,
                    "instructionsHash": hashlib.sha256(
                        json.dumps(instructions, sort_keys=True).encode()
                    ).hexdigest(),
                }.items()
            ):
                return {}, []
            results = saved.get("results")
            if not isinstance(results, dict) or not set(results) <= {
                entry["id"] for entry in entries
            }:
                return {}, []
            known = [entry for entry in entries if entry["id"] in results]
            validate_result(known, results)
            usage = saved.get("usage", [])
            if not isinstance(usage, list) or any(
                item is not None and not isinstance(item, dict) for item in usage
            ):
                return {}, []
            return results, usage
        except (OSError, ValueError, TypeError):
            return {}, []

    def _save_progress(self, source, model, snapshot, results, instructions):
        write_atomic(
            self.progress_path,
            json.dumps(
                {
                    "version": TRANSLATION_FORMAT_VERSION,
                    "source": source,
                    "model": model,
                    "provider": self.job_provider,
                    "snapshot": snapshot,
                    "results": results,
                    "instructionsHash": hashlib.sha256(
                        json.dumps(instructions, sort_keys=True).encode()
                    ).hexdigest(),
                    "usage": self.state["usage"],
                },
                ensure_ascii=False,
            ).encode("utf-8"),
        )

    def _run(self, source, model, snapshot, entries):
        phase, failure = "completed", None
        try:
            instructions = json.loads(RESOURCE.read_text(encoding="utf-8"))
            results, previous_usage = self._load_progress(
                source, model, snapshot, entries, instructions
            )
            with self.lock:
                self.state.update(
                    completed=len(results), resumedItems=len(results), usage=previous_usage
                )
            checkpoint = lambda: self._save_progress(source, model, snapshot, results, instructions)
            for offset in range(0, len(entries), BATCH_SIZE):
                batch = [
                    entry
                    for entry in entries[offset : offset + BATCH_SIZE]
                    if entry["id"] not in results
                ]
                if not batch:
                    continue
                results.update(
                    self._translate_batch(source, model, batch, instructions["instructions"])
                )
                with self.lock:
                    self.state["completed"] += len(batch)
                checkpoint()
            with self.lock:
                self.state["stage"] = "checking"
            prepared = self._repair_conflicts(
                source, model, snapshot, entries, results, instructions, checkpoint
            )
            # The lock also prevents cancellation from racing the final atomic commit.
            with self.lock, self.store.lock:
                if self.cancel_event.is_set():
                    raise RequestCancelled("Translation cancelled.")
                current = self.store.effective_settings()
                if text_settings(current) != snapshot or current["communicationLanguage"] != source:
                    raise ValueError(
                        "Texts or the source language changed during translation. Nothing was saved."
                    )
                from mika.storage import validated_settings

                validated_settings(prepared)
                self.state["stage"] = "saving"
                previous_backup = (
                    self.backup_path.read_bytes() if self.backup_path.exists() else None
                )
                write_atomic(
                    self.backup_path,
                    json.dumps({"before": snapshot, "after": prepared}, ensure_ascii=False).encode(
                        "utf-8"
                    ),
                )
                try:
                    self.store.patch_settings(prepared)
                except Exception:
                    if previous_backup is None:
                        self.backup_path.unlink(missing_ok=True)
                    else:
                        write_atomic(self.backup_path, previous_backup)
                    raise
                try:
                    self.progress_path.unlink(missing_ok=True)
                except OSError:
                    pass
        except RequestCancelled:
            phase = "cancelled"
        except Exception as error:
            phase, failure = "error", str(error)
        finally:
            with self.lock:
                if phase != "completed" and "results" in locals():
                    try:
                        checkpoint()
                    except OSError:
                        pass
                self.chat_lock.release()
                self.state["phase"] = phase
                if failure is not None:
                    self.state["error"] = failure

    def undo(self):
        with self.lock, self.store.lock:
            if self.state["phase"] == "running":
                raise ValueError("Cancel the translation before restoring texts.")
            if not self.backup_path.exists():
                raise ValueError("No previous translation is available.")
            backup = json.loads(self.backup_path.read_text(encoding="utf-8"))
            if text_settings(self.store.effective_settings()) != normalize_gender_settings(
                backup["after"]
            ):
                raise ValueError(
                    "Texts changed after translation. Restore would overwrite those edits."
                )
            self.store.patch_settings(backup["before"])
            self.backup_path.unlink()
            self.state = {"phase": "restored", "completed": 0, "total": 0, "usage": []}
            return self.status()
