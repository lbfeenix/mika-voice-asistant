import io
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import wave

from mika import server
from mika.speech import Speech, spoken_text, add_audio_lead_in
from tests.test_backend import silence


class SpeechInput(unittest.TestCase):
    def test_web_addresses_and_nested_markdown_match_browser_cleanup(self):
        cases = json.loads(
            (Path(__file__).parent / "fixtures/speech-links.json").read_text(encoding="utf-8")
        )
        for example in cases:
            with self.subTest(text=example["text"]):
                self.assertEqual(
                    spoken_text(example["text"]), example.get("spoken", example["clean"])
                )
        self.assertEqual(
            spoken_text("https://www.auto.cz/nakup?test=1", "en"), "www dot auto dot cz"
        )

    def test_preloaded_voice_is_reused_by_synthesis_and_released_on_delete(self):
        with tempfile.TemporaryDirectory() as directory:
            speech = Speech(directory)
            identifier = "cs_CZ-jirka-medium"
            Path(directory, identifier + ".onnx").touch()
            Path(directory, identifier + ".onnx.json").write_text("{}")

            def write_audio(text, audio, **kwargs):
                audio.setnchannels(1)
                audio.setsampwidth(2)
                audio.setframerate(16000)
                audio.writeframes(b"\0\0" * 1600)

            with patch("piper_tts.PiperVoice.load") as load:
                load.return_value.synthesize_wav.side_effect = write_audio
                speech.prepare(identifier)
                speech.prepare(identifier)
                data, metrics = speech.synthesize("Temperature: -10 to +5 °C.", identifier)
                self.assertEqual(
                    load.return_value.synthesize_wav.call_args.args[0],
                    "Temperature: mínus 10 to plus 5 stupňů Celsia.",
                )
                load.assert_called_once()
                self.assertGreater(len(data), 44)
                self.assertLess(metrics["load_seconds"], 0.1)
                speech.delete_voice(identifier)
                self.assertIsNone(speech.voice)
                self.assertIsNone(speech.voice_id)

    def test_preload_validates_voice_and_respects_speech_lock(self):
        with tempfile.TemporaryDirectory() as directory:
            speech = Speech(directory)
            with self.assertRaises(ValueError):
                speech.prepare("../missing")
            with self.assertRaisesRegex(ValueError, "not installed"):
                speech.prepare("cs_CZ-jirka-medium")
            speech.lock.acquire()
            try:
                with self.assertRaisesRegex(ValueError, "being generated"):
                    speech.prepare("cs_CZ-jirka-medium")
            finally:
                speech.lock.release()

    def test_piper_cache_survives_restart_and_evicts_the_least_recently_used_clip(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            models = root / "models"
            models.mkdir()
            identifier = "cs_CZ-jirka-medium"
            for suffix in (".onnx", ".onnx.json"):
                (models / (identifier + suffix)).touch()

            def write_audio(text, audio, **kwargs):
                audio.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
                audio.writeframes(b"\0\0" * 1600)

            with (
                patch("piper_tts.PiperVoice.load") as load,
                patch("mika.speech_audio_cache.MAX_ENTRIES", 2),
            ):
                synthesize = load.return_value.synthesize_wav
                synthesize.side_effect = write_audio
                speech = Speech(models, audio_cache=root / ".local")
                speech.synthesize("Ordinary answer.", identifier)
                self.assertFalse(speech.audio_cache.index.exists())
                original, _ = speech.synthesize("Ahoj.", identifier, cache_audio=True)
                speech.synthesize("Čau.", identifier, cache_audio=True)

                restarted = Speech(models, audio_cache=root / ".local")
                first, metrics = restarted.synthesize("Ahoj.", identifier, cache_audio=True)
                self.assertEqual(first, original)
                self.assertEqual(metrics["synthesis_seconds"], 0)
                self.assertEqual(synthesize.call_count, 3)

                restarted.synthesize("Ahoj.", identifier, speed=0.8, cache_audio=True)
                self.assertEqual(synthesize.call_count, 4)
                index = json.loads(restarted.audio_cache.index.read_text(encoding="utf-8"))
                self.assertEqual(
                    {(entry["text"], entry["speed"]) for entry in index["entries"].values()},
                    {("Ahoj.", 1.0), ("Ahoj.", 0.8)},
                )
                self.assertEqual(len(list(restarted.audio_cache.directory.iterdir())), 2)

    def test_playback_lead_in_preserves_every_original_sample(self):
        # Audible markers at the very first and last sample detect any trimming.
        pcm = b"\xff\x3f" + b"\x12\x34" * 500 + b"\x01\x20"
        output = io.BytesIO()
        with wave.open(output, "wb") as audio:
            audio.setnchannels(1)
            audio.setsampwidth(2)
            audio.setframerate(22050)
            audio.writeframes(pcm)
        padded = add_audio_lead_in(output.getvalue())
        with wave.open(io.BytesIO(padded), "rb") as audio:
            self.assertEqual(audio.getframerate(), 22050)
            self.assertEqual(audio.getsampwidth(), 2)
            self.assertEqual(audio.getnchannels(), 1)
            frames = audio.readframes(audio.getnframes())
        self.assertTrue(frames.endswith(pcm), "The complete original PCM must remain unchanged")
        prefix = frames[: -len(pcm)]
        self.assertAlmostEqual(len(prefix) / 2 / 22050, 0.125, places=4)
        self.assertFalse(any(prefix), "Only silent samples may be prepended")

    def test_emojis_are_not_spoken(self):
        self.assertEqual(spoken_text("Ahoj 😊, mám radost! ❤️ 👍🏽 🇨🇿"), "Ahoj , mám radost!")
        self.assertEqual(spoken_text("Česky :-) a smutně :("), "Česky a smutně")
        self.assertEqual(
            spoken_text("V 8:30, disk C:/Data a 23 °C."), "V 8:30, disk C:/Data a 23 stupňů Celsia."
        )
        self.assertNotIn("1", spoken_text("Volba 1️⃣"))

    def test_numeric_signs_are_spoken_in_the_voice_language(self):
        for language, minus in (("cs", "mínus"), ("en", "minus")):
            degrees = "stupňů Celsia" if language == "cs" else "degrees Celsius"
            for text, expected in (
                ("-10 °C", f"{minus} 10 {degrees}"),
                ("Temperature: -10 to +5 °C.", f"Temperature: {minus} 10 to plus 5 {degrees}."),
                ("Value −2.5 and +0,5.", f"Value {minus} 2.5 and plus 0,5."),
                ("(-10) [+5] {−3}", f"({minus} 10) [plus 5] {{{minus} 3}}"),
                ("**-10** and **+5**", f"{minus} 10 and plus 5"),
                ("- -10 °C\n+ +5 °C", f"{minus} 10 {degrees}\nplus 5 {degrees}"),
            ):
                with self.subTest(language=language, text=text):
                    self.assertEqual(spoken_text(text, language), expected)

    def test_ranges_dates_and_list_markers_are_not_numeric_signs(self):
        for language in ("cs", "en"):
            text = "10-15 unknown; 2026-11-16; A-10; C++; - text; + text"
            self.assertEqual(spoken_text(text, language), text)
            self.assertEqual(spoken_text("- 10 apples\n+ 5 pears", language), "10 apples\n5 pears")

    def test_numeric_sign_translations_are_editable_data(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "symbols.json"
            path.write_text(json.dumps({"cs": {"-": "CUSTOM"}}), encoding="utf-8")
            with patch("mika.speech.SYMBOLS_PATH", path):
                self.assertEqual(spoken_text("-10", "cs"), "CUSTOM 10")

    def test_emoji_only_is_a_silent_cue_without_loading_piper(self):
        with tempfile.TemporaryDirectory() as directory:
            speech = Speech(directory)
            data, metrics = speech.synthesize("😊!", "cs_CZ-jirka-medium")
            with wave.open(io.BytesIO(data), "rb") as audio:
                self.assertEqual(audio.getnframes() / audio.getframerate(), 1.6)
                self.assertFalse(any(audio.readframes(audio.getnframes())))
            self.assertEqual(metrics["synthesis_seconds"], 0)
            self.assertIsNone(speech.voice)

    def test_markdown_cleanup_preserves_czech_answer(self):
        text = "# Ahoj\n**Česká odpověď.** [Odkaz](https://example.test)\n```python\nprint(1)\nprint(2)\n```"
        cleaned = spoken_text(text)
        self.assertIn("Česká odpověď.", cleaned)
        self.assertIn("Odkaz", cleaned)
        self.assertNotIn("https://", cleaned)
        self.assertNotIn("print(1)", cleaned)
        self.assertNotIn("**", cleaned)

    def test_single_line_code_blocks_are_spoken_without_the_fences(self):
        for marker in ("```", "````", "~~~"):
            with self.subTest(marker=marker):
                text = f"{marker}sh\r\ngit restore cesta/k/souboru\r\n{marker[0]}{marker}\r\n"
                self.assertEqual(spoken_text(text), "git restore cesta/k/souboru")
        self.assertEqual(spoken_text("```sh\necho $FILE_NAME | cat\n```"), "echo $FILE_NAME | cat")
        self.assertEqual(spoken_text("```sh\necho $FILE_NAME\n"), "echo $FILE_NAME")
        self.assertEqual(spoken_text("```sh\necho a\n\n```"), "Ukázka kódu je v textu.")

    def test_invalid_requests_and_busy_synthesizer(self):
        with tempfile.TemporaryDirectory() as directory:
            speech = Speech(Path(directory))
            for text, voice, speed in [
                (None, "cs_CZ-jirka-medium", 1),
                ("Ahoj", "other", 1),
                ("Ahoj", "cs_CZ-jirka-medium", True),
                ("Ahoj", "cs_CZ-jirka-medium", 5),
                ("x" * 16001, "cs_CZ-jirka-medium", 1),
            ]:
                with self.subTest(voice=voice, speed=speed), self.assertRaises(ValueError):
                    speech.synthesize(text, voice, speed)
            speech.lock.acquire()
            try:
                with self.assertRaisesRegex(ValueError, "being generated"):
                    speech.synthesize("Ahoj", "cs_CZ-jirka-medium")
            finally:
                speech.lock.release()


class SpeechHttp(unittest.TestCase):
    def test_local_audio_delivery_and_csrf(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(server, "DATA", server.Store(directory)))
        http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=http.serve_forever, daemon=True).start()
        try:
            base = f"http://127.0.0.1:{http.server_port}"
            data = json.dumps({"text": "Ahoj", "voice": "cs_CZ-jirka-medium"}).encode()
            with self.assertRaises(HTTPError) as error:
                urlopen(Request(base + "/api/speech/synthesize", data=data))
            self.assertEqual(error.exception.code, 403)
            with self.assertRaises(HTTPError) as error:
                urlopen(Request(base + "/api/speech/prepare", data=data))
            self.assertEqual(error.exception.code, 403)
            with patch.object(
                server.SPEECH, "prepare", return_value={"load_seconds": 0.2}
            ) as prepare:
                with urlopen(
                    Request(
                        base + "/api/speech/prepare",
                        data=data,
                        headers={"X-Local-Token": server.APP_TOKEN},
                    )
                ) as response:
                    self.assertEqual(json.load(response), {"load_seconds": 0.2})
                prepare.assert_called_once_with("cs_CZ-jirka-medium")
            with patch.object(
                server.SPEECH, "prepare", side_effect=server.SpeechBusy("Speech is busy.")
            ):
                with self.assertRaises(HTTPError) as error:
                    urlopen(
                        Request(
                            base + "/api/speech/prepare",
                            data=data,
                            headers={"X-Local-Token": server.APP_TOKEN},
                        )
                    )
                self.assertEqual(error.exception.code, 409)
            with patch.object(
                server.SPEECH,
                "synthesize",
                return_value=(
                    silence(),
                    {"load_seconds": 0, "synthesis_seconds": 0.2, "audio_seconds": 1},
                ),
            ):
                with urlopen(
                    Request(
                        base + "/api/speech/synthesize",
                        data=data,
                        headers={"X-Local-Token": server.APP_TOKEN},
                    )
                ) as response:
                    self.assertEqual(response.headers["Content-Type"], "audio/wav")
                    self.assertEqual(response.headers["X-Synthesis-Seconds"], "0.2")
                    with wave.open(io.BytesIO(response.read()), "rb") as audio:
                        self.assertEqual(audio.getnframes(), 16000)
        finally:
            http.shutdown()
            http.server_close()


if __name__ == "__main__":
    unittest.main()
