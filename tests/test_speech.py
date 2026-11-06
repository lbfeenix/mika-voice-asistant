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

import server
from speech import Speech, spoken_text, add_audio_lead_in
from tests.test_backend import silence


class SpeechInput(unittest.TestCase):
    def test_playback_lead_in_preserves_every_original_sample(self):
        # Audible markers at the very first and last sample detect any trimming.
        pcm = b'\xff\x3f' + b'\x12\x34' * 500 + b'\x01\x20'
        output = io.BytesIO()
        with wave.open(output, 'wb') as audio:
            audio.setnchannels(1)
            audio.setsampwidth(2)
            audio.setframerate(22050)
            audio.writeframes(pcm)
        padded = add_audio_lead_in(output.getvalue())
        with wave.open(io.BytesIO(padded), 'rb') as audio:
            self.assertEqual(audio.getframerate(), 22050)
            self.assertEqual(audio.getsampwidth(), 2)
            self.assertEqual(audio.getnchannels(), 1)
            frames = audio.readframes(audio.getnframes())
        self.assertTrue(frames.endswith(pcm), 'The complete original PCM must remain unchanged')
        prefix = frames[:-len(pcm)]
        self.assertAlmostEqual(len(prefix)/2/22050, .25, places=4)
        self.assertFalse(any(prefix), 'Only silent samples may be prepended')

    def test_emojis_are_not_spoken(self):
        self.assertEqual(spoken_text('Ahoj 😊, mám radost! ❤️ 👍🏽 🇨🇿'), 'Ahoj , mám radost!')
        self.assertEqual(spoken_text('Česky :-) a smutně :('), 'Česky a smutně')
        self.assertEqual(spoken_text('V 8:30, disk C:/Data a 23 °C.'), 'V 8:30, disk C:/Data a 23 °C.')
        self.assertNotIn('1', spoken_text('Volba 1️⃣'))

    def test_emoji_only_is_a_silent_cue_without_loading_piper(self):
        with tempfile.TemporaryDirectory() as directory:
            speech = Speech(directory)
            data, metrics = speech.synthesize('😊!', 'cs_CZ-jirka-medium')
            with wave.open(io.BytesIO(data), 'rb') as audio:
                self.assertEqual(audio.getnframes()/audio.getframerate(), 1.6)
                self.assertFalse(any(audio.readframes(audio.getnframes())))
            self.assertEqual(metrics['synthesis_seconds'], 0)
            self.assertIsNone(speech.voice)

    def test_markdown_cleanup_preserves_czech_answer(self):
        text = '# Ahoj\n**Česká odpověď.** [Odkaz](https://example.test)\n```python\nprint(1)\n```'
        cleaned = spoken_text(text)
        self.assertIn('Česká odpověď.', cleaned)
        self.assertIn('Odkaz', cleaned)
        self.assertNotIn('https://', cleaned)
        self.assertNotIn('print(1)', cleaned)
        self.assertNotIn('**', cleaned)

    def test_invalid_requests_and_busy_synthesizer(self):
        with tempfile.TemporaryDirectory() as directory:
            speech = Speech(Path(directory))
            for text, voice, speed in [(None,'cs_CZ-jirka-medium',1), ('Ahoj','other',1),
                                       ('Ahoj','cs_CZ-jirka-medium',True), ('Ahoj','cs_CZ-jirka-medium',5),
                                       ('x'*16001,'cs_CZ-jirka-medium',1)]:
                with self.subTest(voice=voice,speed=speed), self.assertRaises(ValueError):
                    speech.synthesize(text,voice,speed)
            speech.lock.acquire()
            try:
                with self.assertRaisesRegex(ValueError,'being generated'):
                    speech.synthesize('Ahoj','cs_CZ-jirka-medium')
            finally:
                speech.lock.release()


class SpeechHttp(unittest.TestCase):
    def test_local_audio_delivery_and_csrf(self):
        http = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=http.serve_forever,daemon=True).start()
        try:
            base = f'http://127.0.0.1:{http.server_port}'
            data = json.dumps({'text':'Ahoj','voice':'cs_CZ-jirka-medium'}).encode()
            with self.assertRaises(HTTPError) as error:
                urlopen(Request(base+'/api/speech/synthesize',data=data))
            self.assertEqual(error.exception.code,403)
            with patch.object(server.SPEECH,'synthesize',return_value=(silence(),{'load_seconds':0,'synthesis_seconds':.2,'audio_seconds':1})):
                with urlopen(Request(base+'/api/speech/synthesize',data=data,headers={'X-Local-Token':server.APP_TOKEN})) as response:
                    self.assertEqual(response.headers['Content-Type'],'audio/wav')
                    self.assertEqual(response.headers['X-Synthesis-Seconds'],'0.2')
                    with wave.open(io.BytesIO(response.read()),'rb') as audio:
                        self.assertEqual(audio.getnframes(),16000)
        finally:
            http.shutdown()
            http.server_close()


if __name__ == '__main__':
    unittest.main()
