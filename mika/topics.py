"""One bounded background organizer using the active conversation provider."""

import json
from pathlib import Path
import threading

from mika.config_defaults import LLM_DISABLED


class TopicOrganizer:
    def __init__(
        self,
        store,
        client,
        foreground_busy=lambda: False,
        ollama=None,
        *,
        background_allowed=lambda values, provider: True,
    ):
        self.store = store
        self.client = client
        self.ollama = ollama
        self.foreground_busy = foreground_busy
        self.background_allowed = background_allowed
        self.lock = threading.RLock()
        self.cancel = threading.Event()
        self.wake = threading.Event()
        self.closed = threading.Event()
        self.job = store.saved_topic_job()
        self.running = False
        self.message = "Waiting for new messages."
        self.thread = None

    def start(self):
        with self.lock:
            if self.thread is None:
                self.thread = threading.Thread(
                    target=self._loop, name="topic-organizer", daemon=True
                )
                self.thread.start()
        self.wake.set()

    def stop(self):
        self.closed.set()
        self.cancel.set()
        self.wake.set()

    def recompute(self, mode):
        with self.lock:
            if not self.store.effective_settings()["llmEnabled"]:
                raise ValueError(LLM_DISABLED)
            if self.running or self.job:
                raise ValueError("An organization job is already active. Stop it first.")
            self.job = self.store.topic_job(mode)
            self.store.saved_topic_job(self.job, write=True)
            self.cancel.clear()
            self.message = "Recomputation queued."
        self.start()

    def cancel_job(self):
        with self.lock:
            self.cancel.set()
            self.job = None
            self.store.saved_topic_job(write=True)
            self.message = "Organization stopped. Completed batches are retained."

    def settings_changed(self):
        with self.lock:
            values = self.store.effective_settings()
            if not values["llmEnabled"] or (
                not self.job
                and (
                    not values["topicsEnabled"]
                    or not self.background_allowed(values, values["llmProvider"])
                )
            ):
                self.cancel.set()
        self.wake.set()

    def status(self):
        with self.lock:
            return {
                "running": self.running,
                "job": dict(self.job) if self.job else None,
                "message": self.message,
                **self.store.topic_usage(),
            }

    def _loop(self):
        while not self.closed.is_set():
            self.wake.wait(30)
            self.wake.clear()
            if self.closed.is_set():
                break
            try:
                self.run_once()
            except Exception:
                with self.lock:
                    self.message = "Organization failed. Conversation remains available."

    def run_once(self):
        with self.lock:
            if self.running or self.foreground_busy():
                return False
            values = self.store.effective_settings()
            if not values["llmEnabled"]:
                self.message = LLM_DISABLED
                return False
            job = self.job
            if not job and not self.background_allowed(values, values["llmProvider"]):
                self.message = "Automatic online requests require permission in Help."
                return False
            if not values["topicsEnabled"] and not job:
                self.message = "Automatic topic assignment is off."
                return False
            snapshot = self.store.topic_snapshot(values, job)
            if not snapshot["messages"]:
                self.job = None
                if job:
                    self.store.saved_topic_job(write=True)
                self.message = "Recomputation complete." if job else "Waiting for new messages."
                return False
            if not job and snapshot["pending"] < values["topicBatchMessages"]:
                self.message = "Waiting for a larger message batch."
                return False
            use_ollama = values.get("llmProvider") == "ollama"
            model = values["ollamaModel" if use_ollama else "chatModel"]
            if not model:
                self.message = "Select a conversation model to organize topics."
                return False
            # The same provider and selected model handle both conversation and organization.
            client = self.ollama if use_ollama else self.client()
            if client is None or model not in [m["id"] for m in client.catalog]:
                self.message = "Load the selected conversation model before organizing topics."
                return False
            call, reason = self.store.reserve_topic_call(
                model, job["mode"] if job else "automatic", values
            )
            if call is None:
                self.message = reason
                return False
            self.running = True
            self.cancel.clear()
            self.message = "Organizing messages in the background."
        status, usage = "failed", None
        try:
            instructions = json.loads(
                (
                    Path(__file__).resolve().parent.parent / "data" / "topic_organization.json"
                ).read_text(encoding="utf-8")
            )["instructions"]
            payload = {
                "language": values["communicationLanguage"],
                "minimum_topic_messages": values["topicMinMessages"],
                "messages": snapshot["messages"],
                "candidate_topics": snapshot["topics"],
            }
            text, usage = client.answer(
                model,
                [{"role": "user", "content": json.dumps(payload, ensure_ascii=False)}],
                lambda _text: None,
                cancel_event=self.cancel,
                task_instructions=instructions,
                network_timeout=values["chatTimeoutSeconds"],
                max_output_tokens=5000,
            )
            if not isinstance(text, str) or len(text) > 40000:
                raise ValueError("The organization response exceeded its size limit.")
            result = json.loads(text)
            with self.lock:
                current = self.store.effective_settings()
                if (
                    self.cancel.is_set()
                    or not current["llmEnabled"]
                    or (job is None and not current["topicsEnabled"])
                ):
                    status = "cancelled"
                elif self.store.apply_topic_result(snapshot, result, values["topicMinMessages"]):
                    status = "complete"
                    if job is not None and self.job is job:
                        job["cursor"] = max(m["id"] for m in snapshot["messages"])
                        job["processed"] += len(snapshot["messages"])
                        self.store.saved_topic_job(job, write=True)
                    self.message = "Topic organization saved."
                else:
                    status = "stale"
                    self.message = (
                        "History changed during organization. The stale result was discarded."
                    )
            return status == "complete"
        except Exception:
            with self.lock:
                status = "cancelled" if self.cancel.is_set() else "failed"
                self.message = (
                    "Organization stopped."
                    if self.cancel.is_set()
                    else "Organization failed. No automatic retry before the request interval."
                )
            return False
        finally:
            self.store.finish_topic_call(call, status, usage)
            with self.lock:
                self.running = False
