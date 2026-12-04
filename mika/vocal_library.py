"""Editable vocal reaction groups, source recordings and derived voice audio."""

from array import array
import hashlib
import io
import json
import math
import re
from pathlib import Path
import sys
import threading
import uuid
import wave

from mika.vocal_reactions import ID, MAX_AUDIO_BYTES, audio_details
from mika.bundled_assets import BUNDLED_ID, asset_catalog, asset_path, require_custom
from mika.elevenlabs import VOICE
from mika.vocal_generation import (
    MAX_PROMPT,
    MODELS,
    generation_error,
    prompt_parts,
    reaction_model,
    synthesize,
    variant_prompts,
)

MAX_UPLOAD_BYTES = 12 * 1024 * 1024
LOCK = threading.RLock()
GENERATING = set()


class VocalLibrary:
    def __init__(self, root):
        self.root = Path(root)

    def options(self):
        defaults = json.loads((self.root / "config.defaults.json").read_text(encoding="utf-8"))
        options = dict(defaults["vocalReactions"])
        path = self.root / ".local/config.json"
        if path.is_file():
            options.update(json.loads(path.read_text(encoding="utf-8")).get("vocalReactions", {}))
        return options

    @property
    def directory(self):
        options = self.options()
        value = options.get("libraryDirectory", ".local/vocal-reaction-library")
        if not isinstance(value, str):
            raise ValueError("Invalid vocal library directory.")
        return (self.root / value).resolve() if value else None

    def active(self):
        return self.directory is not None and (self.directory / "index.json").is_file()

    def defaults(self):
        path = self.root / self.options().get(
            "libraryDefaultsFile", "data/vocal-reaction-library.defaults.json"
        )
        return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"groups": []}

    def settings(self):
        defaults = json.loads((self.root / "config.defaults.json").read_text(encoding="utf-8"))
        values = dict(defaults.get("settings", {}))
        user = self.root / ".local/config.json"
        if user.exists():
            values.update(json.loads(user.read_text(encoding="utf-8")).get("values", {}))
        return values

    def gender(self):
        value = self.settings().get("assistantGender", "feminine")
        return "masculine" if value == "masculine" else "feminine"

    def speed(self):
        return self.validate_speed(float(self.settings().get("speechSpeed", 1)))

    @staticmethod
    def validate_speed(value):
        if type(value) not in (float, int) or not math.isfinite(value) or not 0.5 <= value <= 1.5:
            raise ValueError("Invalid reference speech speed.")
        return float(value)

    def _save(self, document):
        path = self.directory / "index.json"
        temporary = path.with_name("index-" + uuid.uuid4().hex + ".tmp")
        temporary.write_text(
            json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        temporary.replace(path)

    def _load(self):
        path = self.directory / "index.json"
        if path.stat().st_size > 2 * 1024 * 1024:
            raise ValueError("Vocal library index is too large.")
        doc = json.loads(path.read_text(encoding="utf-8"))
        if (
            doc.get("version") != 1
            or type(doc.get("revision")) is not int
            or not isinstance(doc.get("groups"), list)
            or len(doc["groups"]) > 200
        ):
            raise ValueError("Invalid vocal library index.")
        groups, files = set(), set()
        for group in doc["groups"]:
            if not isinstance(group, dict) or not isinstance(group.get("files"), list):
                raise ValueError("Invalid vocal reaction group.")
            identifier = self._identifier(group.get("id"))
            if identifier in groups:
                raise ValueError("Duplicate vocal reaction group.")
            groups.add(identifier)
            if "name" in group:
                self._name(group["name"])
            else:
                labels = group.get("labels")
                if not isinstance(labels, dict) or not labels or not labels.keys() <= {"cs", "en"}:
                    raise ValueError("Invalid vocal reaction labels.")
                for value in labels.values():
                    self._name(value)
            for item in group["files"]:
                if not isinstance(item, dict):
                    raise ValueError("Invalid vocal recording metadata.")
                identifier = self._identifier(item.get("id"))
                if (
                    identifier in files
                    or item.get("gender") not in ("feminine", "masculine")
                    or not isinstance(item.get("name"), str)
                    or not isinstance(item.get("sha256"), str)
                    or not re.fullmatch("[0-9a-f]{64}", item["sha256"])
                ):
                    raise ValueError("Invalid vocal recording metadata.")
                generated = item.get("generated")
                if generated is not None and (
                    not isinstance(generated, dict)
                    or not isinstance(generated.get("voice"), str)
                    or not VOICE.fullmatch(generated["voice"])
                    or not isinstance(generated.get("model"), str)
                    or generated["model"] not in MODELS
                    or not isinstance(generated.get("prompt"), str)
                    or not 1 <= len(generated["prompt"]) <= MAX_PROMPT
                ):
                    raise ValueError("Invalid generated vocal reaction metadata.")
                files.add(identifier)
        if len(files) > 200:
            raise ValueError("Too many vocal recordings.")
        return doc

    def _effective(self):
        doc = self._load()
        groups = {}
        for entry in asset_catalog("sounds", self.root):
            group_id, labels = entry.get("group"), entry.get("labels")
            if (
                not isinstance(group_id, str)
                or not re.fullmatch(BUNDLED_ID, group_id)
                or entry.get("gender") not in ("feminine", "masculine")
                or not isinstance(labels, dict)
                or not labels
                or not labels.keys() <= {"cs", "en"}
            ):
                raise ValueError("Invalid bundled sound group or gender.")
            for label in labels.values():
                self._name(label)
            group = groups.setdefault(
                group_id, {"id": group_id, "labels": labels, "files": [], "builtin": True}
            )
            if group["labels"] != labels:
                raise ValueError("Bundled sound group labels must match.")
            details = audio_details(asset_path("sounds", entry["file"], self.root).read_bytes())
            group["files"].append({**entry, **details})
        if groups:
            if {group["id"] for group in doc["groups"]} & groups.keys():
                raise ValueError("Bundled and user sound groups must have distinct IDs.")
            doc["groups"] = list(groups.values()) + doc["groups"]
            signature = json.dumps(doc, sort_keys=True).encode("utf-8")
            doc["revision"] = int(hashlib.sha256(signature).hexdigest()[:13], 16)
        return doc

    def _source_path(self, item):
        if item.get("builtin"):
            return asset_path("sounds", item["file"], self.root)
        return self.directory / "sources" / (item["id"] + ".wav")

    @staticmethod
    def _identifier(value):
        if not isinstance(value, str) or not ID.fullmatch(value):
            raise ValueError("Invalid vocal reaction ID.")
        return value

    @staticmethod
    def _name(value):
        if (
            not isinstance(value, str)
            or not 1 <= len(value.strip()) <= 80
            or any(ord(char) < 32 for char in value)
        ):
            raise ValueError("Use a vocal reaction name of 1 to 80 characters.")
        return value.strip()

    def initialize(self):
        with LOCK:
            if self.directory is None:
                raise ValueError("The vocal reaction library is disabled.")
            if self.active():
                return
            self.directory.mkdir(parents=True, exist_ok=True)
            (self.directory / "sources").mkdir(exist_ok=True)
            (self.directory / "cache").mkdir(exist_ok=True)
            defaults = self.defaults()
            groups = [{**group, "files": []} for group in defaults["groups"]]
            self._save({"version": 1, "revision": 1, "groups": groups})

    def create(self, name):
        name = self._name(name)
        self.initialize()
        with LOCK:
            doc = self._load()
            if len(doc["groups"]) >= 200:
                raise ValueError("The vocal library supports at most 200 reactions.")
            identifier = "reaction-" + uuid.uuid4().hex
            doc["groups"].append({"id": identifier, "name": name, "files": []})
            doc["revision"] += 1
            self._save(doc)
            return identifier

    def _group(self, doc, identifier):
        self._identifier(identifier)
        group = next((item for item in doc["groups"] if item["id"] == identifier), None)
        if group is None:
            raise ValueError("Vocal reaction not found.")
        return group

    def rename(self, identifier, name):
        require_custom(identifier)
        name = self._name(name)
        with LOCK:
            doc = self._load()
            group = self._group(doc, identifier)
            group["name"] = name
            doc["revision"] += 1
            self._save(doc)

    @staticmethod
    def normalize(data):
        if not 44 <= len(data) <= MAX_UPLOAD_BYTES:
            raise ValueError("Upload a WAV recording up to 12 MiB.")
        try:
            with wave.open(io.BytesIO(data)) as audio:
                channels, width, rate, frames = (
                    audio.getnchannels(),
                    audio.getsampwidth(),
                    audio.getframerate(),
                    audio.getnframes(),
                )
                if (
                    channels not in (1, 2)
                    or width != 2
                    or not 16000 <= rate <= 48000
                    or not 0 < frames / rate <= 30
                ):
                    raise ValueError(
                        "Use a mono or stereo 16-bit PCM WAV, 16–48 kHz, up to 30 seconds."
                    )
                raw = audio.readframes(frames)
                if len(raw) != frames * channels * width:
                    raise ValueError("Truncated vocal recording.")
        except (wave.Error, EOFError) as error:
            raise ValueError("Invalid WAV recording.") from error
        samples = array("h", raw)
        if sys.byteorder != "little":
            samples.byteswap()
        if channels == 2:
            samples = array(
                "h", (round((samples[i] + samples[i + 1]) / 2) for i in range(0, len(samples), 2))
            )
        if not samples or max(abs(value) for value in samples) < 4:
            raise ValueError("The recording is silent.")
        if sys.byteorder != "little":
            samples.byteswap()
        buffer = io.BytesIO()
        with wave.open(buffer, "wb") as output:
            output.setparams((1, 2, rate, 0, "NONE", "not compressed"))
            output.writeframes(samples.tobytes())
        normalized = buffer.getvalue()
        audio_details(normalized)
        return normalized

    def upload(self, group_id, name, gender, data):
        require_custom(group_id)
        if gender not in ("feminine", "masculine"):
            raise ValueError("Choose a female or male source recording.")
        if not isinstance(name, str) or not 1 <= len(name) <= 160 or any(ord(c) < 32 for c in name):
            raise ValueError("Invalid recording filename.")
        data = self.normalize(data)
        self.initialize()
        with LOCK:
            doc = self._load()
            group = self._group(doc, group_id)
            if sum(len(item["files"]) for item in doc["groups"]) >= 200:
                raise ValueError("The vocal library supports at most 200 recordings.")
            identifier = "source-" + uuid.uuid4().hex
            path = self.directory / "sources" / (identifier + ".wav")
            path.write_bytes(data)
            try:
                group["files"].append(
                    {"id": identifier, "name": name, "gender": gender, **audio_details(data)}
                )
                doc["revision"] += 1
                self._save(doc)
            except BaseException:
                path.unlink(missing_ok=True)
                raise
            return identifier

    def _remove_files(self, identifiers):
        for identifier in identifiers:
            self._identifier(identifier)
            (self.directory / "sources" / (identifier + ".wav")).unlink(missing_ok=True)
            for path in (self.directory / "cache").glob(identifier + "-*"):
                path.unlink(missing_ok=True)

    def generate(self, group_id, prompt, voice, model, provider):
        require_custom(group_id)
        if error := generation_error(provider, voice, model):
            raise ValueError(error)
        model = reaction_model(model)
        language = VOICE.fullmatch(voice)[1]
        variants = [prompt_parts(line, language)[0] for line in variant_prompts(prompt)]
        self.initialize()
        with LOCK:
            self._group(self._load(), group_id)
            key = (self.directory, group_id)
            if key in GENERATING:
                raise ValueError("This vocal reaction is already being generated.")
            GENERATING.add(key)
        try:
            sounds = [synthesize(provider, line, voice, model) for line in variants]
            if self.directory != key[0]:
                raise ValueError("The vocal reaction library changed during generation.")
            return self._replace_generated(group_id, voice, model, sounds)
        finally:
            with LOCK:
                GENERATING.remove(key)

    def _replace_generated(self, group_id, voice, model, sounds):
        sounds = [(prompt, self.normalize(data)) for prompt, data in sounds]
        with LOCK:
            doc = self._load()
            group = self._group(doc, group_id)
            if (
                sum(len(item["files"]) for item in doc["groups"] if item is not group) + len(sounds)
                > 200
            ):
                raise ValueError("The vocal library supports at most 200 recordings.")
            previous = [item["id"] for item in group["files"]]
            paths = []
            group["files"] = []
            gender = self.gender()
            try:
                for prompt, data in sounds:
                    identifier = "generated-" + uuid.uuid4().hex
                    path = self.directory / "sources" / (identifier + ".wav")
                    paths.append(path)
                    path.write_bytes(data)
                    group["files"].append(
                        {
                            **audio_details(data),
                            "id": identifier,
                            "name": "vocal-reaction.wav",
                            "gender": gender,
                            "generated": {"prompt": prompt, "voice": voice, "model": model},
                        }
                    )
                doc["revision"] += 1
                self._save(doc)
            except BaseException:
                for path in paths:
                    path.unlink(missing_ok=True)
                raise
            try:
                self._remove_files(previous)
            except OSError:
                # The index has already switched to the new sound. An old file may be in use.
                pass
            return group["files"][0]["id"]

    def delete(self, group_id, file_id=None):
        require_custom(group_id)
        require_custom(file_id)
        with LOCK:
            doc = self._load()
            group = self._group(doc, group_id)
            if file_id is None:
                removed = [item["id"] for item in group["files"]]
                doc["groups"].remove(group)
            else:
                self._identifier(file_id)
                if not any(item["id"] == file_id for item in group["files"]):
                    raise ValueError("Vocal recording not found.")
                removed = [file_id]
                group["files"] = [item for item in group["files"] if item["id"] != file_id]
            doc["revision"] += 1
            self._save(doc)
            self._remove_files(removed)

    def _source(self, item):
        self._identifier(item["id"])
        path = self._source_path(item)
        if path.stat().st_size > MAX_AUDIO_BYTES:
            raise ValueError("Vocal recording is too large.")
        data = path.read_bytes()
        if audio_details(data)["sha256"] != item["sha256"]:
            raise ValueError("Vocal recording checksum does not match.")
        return data

    def _key(self, item, voice, speed):
        defaults = json.loads((self.root / "config.defaults.json").read_text(encoding="utf-8"))
        generator = dict(defaults.get("vocalReactionLab", {}))
        user = self.root / ".local/config.json"
        if user.exists():
            generator.update(
                json.loads(user.read_text(encoding="utf-8")).get("vocalReactionLab", {})
            )
        library_defaults = self.defaults()
        texts = self.root / library_defaults.get(
            "referenceTextsFile", "data/vocal-reaction-samples.json"
        )
        payload = [
            item["id"],
            item["sha256"],
            voice,
            self.validate_speed(speed),
            generator.get("modelRevision"),
            generator.get("sourceRevision"),
            library_defaults.get("outputProcessing", {}),
            hashlib.sha256(texts.read_bytes()).hexdigest() if texts.is_file() else "",
        ]
        return (
            item["id"]
            + "-"
            + hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()
        )

    def _converted(self, item, voice, speed):
        if not voice or item.get("generated"):
            return None
        key = self._key(item, voice, speed)
        record = self.directory / "cache" / (key + ".json")
        path = self.directory / "cache" / (key + ".wav")
        if not record.is_file() or not path.is_file():
            return None
        try:
            if record.stat().st_size > 8192 or path.stat().st_size > MAX_AUDIO_BYTES:
                return None
            meta = json.loads(record.read_text(encoding="utf-8"))
            data = path.read_bytes()
            details = audio_details(data)
            if not isinstance(meta, dict) or details["sha256"] != meta.get("sha256"):
                return None
            return data, details
        except (OSError, ValueError):
            # An unusable derivative is missing; the valid original remains usable.
            return None

    def catalog(self, voice="", speed=None, *, model="", legacy_conversion=True):
        if not isinstance(voice, str) or len(voice) > 256:
            raise ValueError("Invalid voice ID.")
        self.initialize()
        model = reaction_model(model)
        speed = self.speed() if speed is None else self.validate_speed(speed)
        gender = self.gender()
        with LOCK:
            doc = self._effective()
            groups, clips = [], []
            for group in doc["groups"]:
                labels = (
                    {"cs": group["name"], "en": group["name"]}
                    if "name" in group
                    else group["labels"]
                )
                files = []
                for item in group["files"]:
                    generated = item.get("generated")
                    try:
                        self._source(item)
                    except (OSError, ValueError):
                        if generated or not legacy_conversion:
                            continue
                        raise
                    converted = self._converted(item, voice, speed) if legacy_conversion else None
                    eligible = bool(generated) or not gender or item["gender"] == gender
                    files.append(
                        {
                            **item,
                            "converted": converted is not None,
                            "eligible": eligible,
                            "outdated": bool(generated)
                            and (generated["voice"] != voice or generated["model"] != model),
                            "convertedSeconds": converted[1]["audio_seconds"]
                            if converted
                            else None,
                        }
                    )
                    if eligible:
                        details = (
                            converted[1]
                            if converted
                            else {key: item[key] for key in ("sha256", "bytes", "audio_seconds")}
                        )
                        clips.append(
                            {
                                **details,
                                "id": item["id"],
                                "kind": group["id"],
                                "labels": labels,
                                "original": converted is None and not generated,
                                "unreviewed": bool(converted),
                            }
                        )
                groups.append(
                    {
                        "id": group["id"],
                        "labels": labels,
                        "files": files,
                        "builtin": group.get("builtin", False),
                    }
                )
            return {
                "voice": voice,
                "speed": speed,
                "gender": gender,
                "revision": doc["revision"],
                "groups": groups,
                "clips": clips,
            }

    def read(
        self,
        voice,
        file_id,
        original=False,
        speed=None,
        require_converted=False,
        *,
        legacy_conversion=True,
    ):
        self.initialize()
        self._identifier(file_id)
        speed = self.speed() if speed is None else self.validate_speed(speed)
        with LOCK:
            doc = self._effective()
            item = next(
                (
                    item
                    for group in doc["groups"]
                    for item in group["files"]
                    if item["id"] == file_id
                ),
                None,
            )
            if item is None:
                raise ValueError("Vocal recording not found.")
            source = self._source(item)
            converted = (
                None if original or not legacy_conversion else self._converted(item, voice, speed)
            )
            if require_converted and converted is None:
                raise ValueError("The converted recording is not ready.")
            data = converted[0] if converted else source
            return data, audio_details(data)["audio_seconds"]

    def pending(self, voice, speed):
        catalog = self.catalog(voice, speed)
        clips = []
        defaults = self.defaults()
        for group in catalog["groups"]:
            for item in group["files"]:
                if not item.get("generated") and item["eligible"] and not item["converted"]:
                    clips.append(
                        {
                            "id": item["id"],
                            "kind": group["id"],
                            "labels": group["labels"],
                            "template": str(self._source_path(item)),
                            "sha256": item["sha256"],
                            "seed": defaults.get("seed", 41),
                            "cacheKey": self._key(item, voice, speed),
                        }
                    )
        return catalog["revision"], {
            "referenceTextsFile": defaults.get(
                "referenceTextsFile", "data/vocal-reaction-samples.json"
            ),
            "clips": clips,
        }

    def publish(self, voice, speed, revision, requested, pack):
        """Publish only while all sources and the library revision still match."""
        with LOCK:
            doc = self._effective()
            if doc["revision"] != revision:
                raise InterruptedError("The vocal library changed during preparation.")
            current = {item["id"]: item for group in doc["groups"] for item in group["files"]}
            manifest = json.loads((pack / "manifest.json").read_text(encoding="utf-8"))
            for clip in manifest["clips"]:
                item = current.get(clip["id"])
                source = next((entry for entry in requested if entry["id"] == clip["id"]), None)
                if item is None or source is None or source["sha256"] != item["sha256"]:
                    raise InterruptedError("A source recording changed during preparation.")
                if source["cacheKey"] != self._key(item, voice, speed):
                    raise InterruptedError("Conversion settings changed during preparation.")
                data = (pack / clip["file"]).read_bytes()
                details = audio_details(data)
                if details["sha256"] != clip["sha256"]:
                    raise ValueError("Invalid generated recording.")
                key = self._key(item, voice, speed)
                target = self.directory / "cache" / key
                target.with_suffix(".wav").write_bytes(data)
                temporary = target.with_suffix(".tmp")
                temporary.write_text(json.dumps(details), encoding="utf-8")
                temporary.replace(target.with_suffix(".json"))
