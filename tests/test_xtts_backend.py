"""Exercise real subprocess lifecycle and routing without CUDA or model downloads."""

import base64
from contextlib import closing
import io
import json
from pathlib import Path
import queue
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
import wave

from mika.speech import Speech
from mika.storage import Store
from mika.xtts_backend import MODEL_FILES, XttsBackend

ROOT = Path(__file__).resolve().parents[1]
FAKE_WORKER = """import base64,io,json,os,sys,time,wave
from pathlib import Path
for line in sys.stdin:
    request=json.loads(line)
    assert os.environ['HF_HUB_OFFLINE']=='1'
    assert os.environ['TRANSFORMERS_OFFLINE']=='1'
    with (Path(__file__).parent/'requests.jsonl').open('a',encoding='utf-8') as log:
        log.write(json.dumps(request)+'\\n')
    result={'ok':True,'load_seconds':0}
    if request.get('text')=='block':
        time.sleep(60)
    if request.get('text')=='oom':
        result={'ok':False,'error':'CUDA out of memory.'}
    elif request.get('text')=='empty-error':
        result={'ok':False,'error':''}
    elif request['action'] in ('synthesize','stream'):
        output=io.BytesIO()
        with wave.open(output,'wb') as audio:
            audio.setnchannels(1)
            audio.setsampwidth(2)
            audio.setframerate(24000)
            audio.writeframes(b'\\x01\\x02'*2400)
        result['wav']=base64.b64encode(output.getvalue()).decode()
        if request['action']=='stream':
            result['event']='audio'
            print(json.dumps(result),flush=True)
            print(json.dumps(result),flush=True)
            print(json.dumps({'ok':True,'event':'done','synthesis_seconds':.2}),flush=True)
            continue
    print(json.dumps(result),flush=True)
"""


class XttsIntegration(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        (self.root / "data").mkdir()
        (self.root / "data/xtts-voices.json").write_bytes(
            (ROOT / "data/xtts-voices.json").read_bytes()
        )
        (self.root / "data/xtts-model.json").write_bytes(
            (ROOT / "data/xtts-model.json").read_bytes()
        )
        (self.root / "data/xtts-warmup.json").write_bytes(
            (ROOT / "data/xtts-warmup.json").read_bytes()
        )
        self.defaults = json.loads((ROOT / "config.defaults.json").read_text(encoding="utf-8"))
        self.defaults["xtts"].update(
            pythonPath=sys.executable, modelDirectory="model", requestTimeoutSeconds=10
        )
        (self.root / "config.defaults.json").write_text(json.dumps(self.defaults), encoding="utf-8")
        (self.root / "mika").mkdir()
        (self.root / "mika/__init__.py").touch()
        (self.root / "mika/xtts_worker.py").write_text(FAKE_WORKER, encoding="utf-8")
        (self.root / "model").mkdir()
        for name in MODEL_FILES:
            (self.root / "model" / name).touch()
        self.backend = XttsBackend(self.root)
        self.addCleanup(self.backend.close)
        self.speech = Speech(self.root / "piper", xtts=self.backend)

    def test_catalog_is_lightweight_and_matches_all_installed_speakers(self):
        voices = self.backend.voices()
        source = json.loads((self.root / "data/xtts-voices.json").read_text(encoding="utf-8"))
        self.assertEqual(len(voices), len(source["voices"]) * len(source["languages"]))
        self.assertEqual({voice["name"] for voice in voices}, {v["name"] for v in source["voices"]})
        self.assertEqual(sum(v["language"] == "cs" for v in voices), len(source["voices"]))
        self.assertTrue(all(v["installed"] for v in voices))
        self.assertIsNone(self.backend.process)
        for identifier in ("xtts:cs:../escape", "xtts:cs:unknown", None):
            with self.assertRaises(ValueError):
                self.backend.prepare(identifier)
        self.assertIsNone(self.backend.process)

    def test_preload_synthesis_and_speaker_language_changes_reuse_one_process(self):
        self.speech.prepare("xtts:cs:ana-florence")
        pid = self.backend.process.pid
        data, metrics = self.speech.synthesize(
            "Hello.", "xtts:cs:ana-florence", speed=0.85, lead_in_ms=250
        )
        self.assertEqual(self.backend.process.pid, pid)
        with wave.open(io.BytesIO(data), "rb") as audio:
            self.assertEqual(audio.getframerate(), 24000)
            self.assertEqual(audio.getnframes(), 8400)
            self.assertEqual(audio.readframes(6000), b"\0\0" * 6000)
        self.assertEqual(metrics["audio_seconds"], 0.35)
        self.speech.synthesize(
            "```python\nprint(1)\nprint(2)\n```", "xtts:en:barbora-maclean", lead_in_ms=0
        )
        self.assertEqual(self.backend.process.pid, pid)
        requests = [
            json.loads(line)
            for line in (self.root / "mika/requests.jsonl").read_text().splitlines()
        ]
        self.assertEqual(requests[-1]["language"], "en")
        self.assertEqual(requests[-1]["speaker"], "Barbora MacLean")
        self.assertEqual(requests[-1]["text"], "The code sample is in the text.")
        self.assertEqual(requests[2]["speed"], 0.85)

    def test_numeric_signs_reach_full_and_streamed_xtts_in_the_voice_language(self):
        for language, minus in (("cs", "mínus"), ("en", "minus")):
            voice = f"xtts:{language}:ana-florence"
            self.speech.synthesize("Temperature: -10 to +5 °C.", voice)
            list(self.speech.stream("Temperature: −10 to +5 °C.", voice))
            requests = [
                json.loads(line)
                for line in (self.root / "mika/requests.jsonl").read_text().splitlines()
            ]
            spoken = [item for item in requests if item["action"] in ("synthesize", "stream")]
            degrees = "stupňů Celsia" if language == "cs" else "degrees Celsius"
            for item in spoken[-2:]:
                self.assertEqual(item["text"], f"Temperature: {minus} 10 to plus 5 {degrees}.")

    def test_units_ranges_and_equations_reach_full_and_streamed_xtts(self):
        text = "5-10 mg/mol; 5-5=0; ≥10 km/h"
        for language, expected in (
            (
                "cs",
                "5 až 10 miligramů na mol; 5 mínus 5 rovná se 0; více nebo rovno 10 kilometrů za hodinu",
            ),
            (
                "en",
                "5 to 10 milligrams per mole; 5 minus 5 equals 0; greater than or equal to 10 kilometres per hour",
            ),
        ):
            voice = f"xtts:{language}:ana-florence"
            self.speech.synthesize(text, voice)
            list(self.speech.stream(text, voice))
            requests = [
                json.loads(line)
                for line in (self.root / "mika/requests.jsonl").read_text().splitlines()
            ]
            spoken = [item for item in requests if item["action"] in ("synthesize", "stream")]
            self.assertEqual([item["text"] for item in spoken[-2:]], [expected, expected])

    def test_abbreviations_reach_full_and_streamed_xtts_in_the_voice_language(self):
        for language, expected in (
            ("cs", "dží pí jú: 24 gigabajtů"),
            ("en", "jee pee you: 24 gigabytes"),
        ):
            voice = f"xtts:{language}:ana-florence"
            self.speech.synthesize("GPU: 24 GB", voice)
            list(self.speech.stream("GPU: 24 GB", voice))
            requests = [
                json.loads(line)
                for line in (self.root / "mika/requests.jsonl").read_text().splitlines()
            ]
            spoken = [item for item in requests if item["action"] in ("synthesize", "stream")]
            self.assertEqual([item["text"] for item in spoken[-2:]], [expected, expected])

    def test_stream_cache_reuses_complete_pcm_and_skips_cancelled_streams(self):
        speech = Speech(self.root / "piper", xtts=self.backend, audio_cache=self.root / ".local")
        voice = "xtts:cs:ana-florence"
        with closing(speech.stream("Test speech.", voice, cache_audio=True)) as packets:
            self.assertEqual(next(packets)["event"], "audio")
        self.assertFalse(speech.audio_cache.index.exists())

        fresh = list(speech.stream("Test speech.", voice, cache_audio=True))
        cached = list(speech.stream("Test speech.", voice, cache_audio=True))
        self.assertEqual([packet["event"] for packet in fresh], ["audio", "audio", "done"])
        self.assertEqual([packet["event"] for packet in cached], ["audio", "done"])
        self.assertEqual(cached[-1]["synthesis_seconds"], 0)

        def pcm(packet):
            with wave.open(io.BytesIO(base64.b64decode(packet["wav"])), "rb") as audio:
                return audio.readframes(audio.getnframes())

        self.assertEqual(pcm(cached[0]), pcm(fresh[0]) + pcm(fresh[1]))
        requests = (self.root / "mika/requests.jsonl").read_text().splitlines()
        self.assertEqual(len(requests), 2)

    def test_switching_to_piper_releases_the_xtts_process(self):
        self.speech.prepare("xtts:cs:ana-florence")
        process = self.backend.process
        self.speech.directory.mkdir()
        for suffix in (".onnx", ".onnx.json"):
            (self.speech.directory / ("cs_CZ-jirka-medium" + suffix)).touch()
        with patch("piper_tts.PiperVoice.load"):
            self.speech.prepare("cs_CZ-jirka-medium")
        self.assertIsNone(self.backend.process)
        self.assertIsNotNone(process.poll())

    def test_warmup_uses_editable_language_data_and_preserves_explicit_false(self):
        path = self.root / "data/xtts-warmup.json"
        path.write_text(
            json.dumps({"cs": "Custom sample.", "en": "Another sample."}), encoding="utf-8"
        )
        self.backend.prepare("xtts:cs:ana-florence")
        self.backend.prepare("xtts:en:ana-florence")
        (self.root / ".local").mkdir()
        config = self.root / ".local/config.json"
        original = json.dumps({"xtts": {"warmupOnPrepare": False}})
        config.write_text(original, encoding="utf-8")
        self.backend.prepare("xtts:cs:ana-florence")
        requests = [
            json.loads(line)
            for line in (self.root / "mika/requests.jsonl").read_text().splitlines()
        ]
        self.assertEqual(
            [item["warmup_text"] for item in requests], ["Custom sample.", "Another sample.", None]
        )
        self.assertEqual(config.read_text(encoding="utf-8"), original)

    def test_first_real_speech_does_not_run_a_silent_warmup_ahead_of_it(self):
        self.speech.synthesize("Actual speech.", "xtts:cs:ana-florence")
        requests = [
            json.loads(line)
            for line in (self.root / "mika/requests.jsonl").read_text().splitlines()
        ]
        self.assertEqual(requests[0]["action"], "prepare")
        self.assertIsNone(requests[0]["warmup_text"])
        self.assertEqual(requests[1]["action"], "synthesize")
        self.assertEqual(requests[1]["text"], "Actual speech.")

    def test_empty_worker_errors_have_a_useful_fallback(self):
        with self.assertRaisesRegex(ValueError, "XTTS could not generate speech"):
            self.backend.synthesize("empty-error", "xtts:cs:ana-florence", 1.0)

    def test_streaming_emits_multiple_chunks_and_adds_lead_in_only_once(self):
        packets = list(self.speech.stream("Actual speech.", "xtts:cs:ana-florence", lead_in_ms=250))
        self.assertEqual([packet["event"] for packet in packets], ["audio", "audio", "done"])
        import base64

        for packet, frames in zip(packets, (8400, 2400)):
            with wave.open(io.BytesIO(base64.b64decode(packet["wav"])), "rb") as audio:
                self.assertEqual(audio.getnframes(), frames)
        self.assertTrue(self.speech.lock.acquire(blocking=False))
        self.speech.lock.release()

    def test_cancelled_stream_stops_its_worker_and_does_not_poison_next_request(self):
        packets = self.speech.stream("Actual speech.", "xtts:cs:ana-florence")
        self.assertEqual(next(packets)["event"], "audio")
        process = self.backend.process
        packets.close()
        self.assertIsNone(self.backend.process)
        self.assertIsNotNone(process.poll())
        self.assertTrue(self.speech.lock.acquire(blocking=False))
        self.speech.lock.release()
        self.speech.synthesize("Next speech.", "xtts:cs:ana-florence")
        self.assertNotEqual(process.pid, self.backend.process.pid)

    def test_timeout_terminates_only_its_worker_and_allows_retry(self):
        self.speech.prepare("xtts:cs:ana-florence")
        process = self.backend.process
        with patch.object(self.backend.responses, "get", side_effect=queue.Empty):
            with self.assertRaisesRegex(ValueError, "timed out"):
                self.speech.prepare("xtts:cs:ana-florence")
        self.assertIsNone(self.backend.process)
        self.assertIsNotNone(process.poll())
        self.speech.prepare("xtts:cs:ana-florence")
        self.assertNotEqual(self.backend.process.pid, process.pid)

    def test_disabled_or_missing_installation_does_not_spawn_or_fall_back(self):
        (self.root / ".local").mkdir()
        path = self.root / ".local/config.json"
        original = '{"xtts":{"enabled":false}}'
        path.write_text(original)
        self.assertFalse(any(v["installed"] for v in self.backend.voices()))
        with self.assertRaisesRegex(ValueError, "disabled"):
            self.speech.prepare("xtts:cs:ana-florence")
        self.assertEqual(path.read_text(), original)
        self.assertIsNone(self.backend.process)

    def test_app_shutdown_interrupts_an_active_worker_without_waiting_for_timeout(self):
        self.speech.prepare("xtts:cs:ana-florence")
        waiting = threading.Event()
        errors = []
        get = self.backend.responses.get

        def wait_for_response(**kwargs):
            waiting.set()
            return get(**kwargs)

        def synthesize():
            try:
                self.speech.synthesize("block", "xtts:cs:ana-florence")
            except ValueError as error:
                errors.append(str(error))

        with patch.object(self.backend.responses, "get", side_effect=wait_for_response):
            thread = threading.Thread(target=synthesize, daemon=True)
            thread.start()
            self.assertTrue(waiting.wait(timeout=3))
            deadline = time.monotonic() + 3
            while (
                '"text": "block"' not in (self.root / "mika/requests.jsonl").read_text()
                and time.monotonic() < deadline
            ):
                time.sleep(0.01)
            self.assertIn('"text": "block"', (self.root / "mika/requests.jsonl").read_text())
            started = time.monotonic()
            self.backend.shutdown()
            thread.join(timeout=3)
            self.assertLess(time.monotonic() - started, 5)
        self.assertFalse(thread.is_alive())
        self.assertIsNone(self.backend.process)
        self.assertTrue(errors)

    def test_worker_errors_release_speech_lock_and_do_not_change_the_voice(self):
        with self.assertRaisesRegex(ValueError, "CUDA out of memory"):
            self.speech.synthesize("oom", "xtts:cs:ana-florence")
        data, _ = self.speech.synthesize("Hello.", "xtts:cs:ana-florence")
        self.assertGreater(len(data), 44)
        self.assertEqual(self.speech.voice_id, "xtts:cs:ana-florence")

    def test_xtts_voice_choice_persists_in_language_profile(self):
        store = Store(self.root / "store")
        store.patch_settings(
            {
                "speechVoice": "xtts:cs:ana-florence",
                "languageProfiles": {"cs": {"speechVoice": "xtts:cs:ana-florence"}},
            }
        )
        reloaded = Store(self.root / "store").effective_settings()
        self.assertEqual(reloaded["speechVoice"], "xtts:cs:ana-florence")
        self.assertEqual(reloaded["languageProfiles"]["cs"]["speechVoice"], "xtts:cs:ana-florence")


if __name__ == "__main__":
    unittest.main()
