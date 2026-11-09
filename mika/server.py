"""Local Czech ASR bench. Audio is processed in memory, never saved to disk."""
import argparse
import gc
import io
import json
import os
import secrets
from pathlib import Path
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse, quote
import wave
import webbrowser
from mika.chatgpt import ChatGPT, ConnectionError as ChatGPTError, RequestCancelled
from mika.speech import Speech, SpeechBusy
from mika.xtts_backend import XttsBackend
from mika.voice_library import VoiceLibraryBusy
from mika.location_context import validate_location
from mika.config_defaults import load_defaults
from mika.storage import Store, StorageError, recent_context
from mika.profile_context import profile_from_settings
from mika.assistant_context import assistant_from_settings
from mika.time_context import validate_clock
from mika.attachments import decode_attachments, model_input
from mika.generated_files import generated_files
from mika.stt_quality import transcription_quality, QUALITY_LEVELS
from mika.stt_hints import decode_stt_hints
from mika.avatar_library import AvatarLibrary, MAX_AVATAR_BYTES
from mika.animation_library import AnimationLibrary, MAX_ANIMATION_BYTES
from mika.home_assistant import ConnectionSettings, AssistClient, AssistConnectionCache
from mika.music_capture import MusicCapture, MusicCaptureError, MusicCaptureBusy

ROOT = Path(__file__).resolve().parents[1]
HOME_SETTINGS = ConnectionSettings(ROOT / '.local')
HOME_CONNECTION = AssistConnectionCache()
os.environ.setdefault("HF_HOME", str(ROOT / "models" / "huggingface"))
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
DLL_HANDLES = []
if os.name == "nt":
    for package in ("cublas", "cudnn", "cuda_nvrtc"):
        directory = Path(sys.prefix) / "Lib" / "site-packages" / "nvidia" / package / "bin"
        if directory.is_dir():
            DLL_HANDLES.append(os.add_dll_directory(str(directory)))
            os.environ["PATH"] = str(directory) + os.pathsep + os.environ.get("PATH", "")

STATE = {"phase": "idle", "message": "Ready to transcribe.", "result": None, "job_id": None}
STATE_LOCK = threading.Lock()
JOB_LOCK = threading.Lock()
MODEL_LOCK = threading.Lock()
MODEL = None
MODEL_KEY = None
MODELS = {"turbo", "large-v3"}
APP_TOKEN = secrets.token_urlsafe(32)
MUSIC_CAPTURE = MusicCapture()
SPEECH = Speech(ROOT / "models" / "piper", xtts=XttsBackend(ROOT))
AUTH = None
AUTH_INIT_LOCK = threading.Lock()
CHAT_LOCK = threading.Lock()
CHAT_STATE_LOCK = threading.Lock()
CHAT_CANCEL = threading.Event()
CHAT = {"phase": "idle", "text": "", "question": "", "history": [], "message": "", "turn": 0}
DATA = None
DATA_LOCK = threading.Lock()
CHAT_INIT_LOCK = threading.Lock()


def data_store():
    global DATA
    with DATA_LOCK:
        if DATA is None:
            DATA = Store(ROOT / '.local')
    return DATA


def load_conversation(identifier):
    store = data_store()
    messages = store.messages(identifier)
    history = store.history(identifier)
    store.select(identifier)
    with CHAT_STATE_LOCK:
        CHAT.update(phase='idle', text='', question='', history=history, saved_messages=messages,
                    db_turn=None, pending_attachments=[], question_created_at=None, answer_created_at=None,
                    conversation_id=identifier, message='', sources=[], web_state='',
                    turn=CHAT['turn'] + 1, first_token_seconds=None, total_seconds=None)


def ensure_chat():
    with CHAT_INIT_LOCK:
        if not CHAT.get('conversation_id'):
            load_conversation(data_store().active())


def auth():
    global AUTH
    with AUTH_INIT_LOCK:
        if AUTH is None:
            AUTH = ChatGPT(ROOT / ".local")
    return AUTH


def reset_chat():
    load_conversation(data_store().new_conversation())


def prepare_home_connection(force=False):
    values = data_store().effective_settings()
    HOME_CONNECTION.prepare({**HOME_SETTINGS.snapshot(), 'timeoutSeconds': values['homeTimeoutSeconds']}, force=force)


def answer(question, model, web_search=False, location=None, client_clock=None):
    started = time.perf_counter()
    first_token = None
    checkpoint_at = 0
    sources = []
    db_turn = None
    home_client = None
    home_entry = None
    home_failed = True
    try:
        with CHAT_STATE_LOCK:
            history = [dict(item) for item in CHAT["history"]]
            identifier = CHAT.get('conversation_id')
            db_turn = CHAT.get('db_turn')
            attached = CHAT.get('pending_attachments', [])
        user_message = {"role": "user", "content": question}
        if attached:
            user_message['attachments'] = attached
        history.append(user_message)

        def delta(text):
            nonlocal first_token, checkpoint_at
            if first_token is None:
                first_token = time.perf_counter() - started
            with CHAT_STATE_LOCK:
                if CHAT_CANCEL.is_set():
                    raise RequestCancelled("The response was interrupted.")
                CHAT["text"] += text
                CHAT["first_token_seconds"] = round(first_token, 2)
                partial = CHAT['text']
            if db_turn and time.monotonic() - checkpoint_at >= .8:
                data_store().checkpoint(db_turn, partial, sources)
                checkpoint_at = time.monotonic()

        def web_update(event):
            if CHAT_CANCEL.is_set():
                raise RequestCancelled("The response was interrupted.")
            with CHAT_STATE_LOCK:
                if event.get('state'):
                    CHAT['web_state'] = event['state']
                for annotation in event.get('annotations', []):
                    citation = annotation.get('url_citation', annotation)
                    url = citation.get('url')
                    if not isinstance(url, str) or len(url) > 4096:
                        continue
                    try:
                        parsed = urlparse(url)
                    except ValueError:
                        continue
                    if parsed.scheme not in ('http', 'https') or not parsed.hostname:
                        continue
                    if parsed.username or parsed.password:
                        continue
                    if any(source['url'] == url for source in sources) or len(sources) >= 30:
                        continue
                    title = citation.get('title')
                    sources.append({'url': url, 'title': title[:300] if isinstance(title, str) else parsed.hostname})
                CHAT['sources'] = list(sources)

        # Display-only source metadata must not become extra API input fields.
        values = data_store().effective_settings()
        context = recent_context(history[:-1], values['contextMaxMessages'], values['contextMaxChars']) + [history[-1]]
        prompt_history = model_input(context, data_store().attachment, limits=values)
        options = {'web_search': True, 'on_web': web_update} if web_search else {}
        if location is not None:
            options['location'] = location
        if values['chatTimeoutSeconds'] != 120:
            options['network_timeout'] = values['chatTimeoutSeconds']
        home = {**HOME_SETTINGS.snapshot(), 'timeoutSeconds': values['homeTimeoutSeconds']}
        home_entry = HOME_CONNECTION.acquire(home, CHAT_CANCEL)
        if home['enabled']:
            if home_entry:
                home_client = home_entry['client']
                options.update(home_client=home_client, home_tools=home_entry['tools'])
                def home_update(message):
                    with CHAT_STATE_LOCK:
                        CHAT['message'] = message
                options['on_home'] = home_update
            else:
                options['home_unavailable'] = True
        profile = profile_from_settings(values)
        if profile:
            options['profile'] = profile
        persona = assistant_from_settings(values)
        if persona:
            options['persona'] = persona
        if client_clock:
            options['client_clock'] = client_clock
        text, _usage = auth().answer(model, prompt_history, delta, cancel_event=CHAT_CANCEL, **options)
        home_failed = False
        outputs = generated_files(text)
        assistant = {"role": "assistant", "content": text}
        if sources:
            assistant['sources'] = list(sources)
        history.append(assistant)
        with CHAT_STATE_LOCK:
            if CHAT_CANCEL.is_set():
                raise RequestCancelled("The response was interrupted.")
            saved_after = None
            if db_turn:
                saved_after = data_store().messages(identifier)
                for saved_message in saved_after:
                    if saved_message['turn_id'] == db_turn:
                        saved_message['status'] = 'complete'
                        if saved_message['role'] == 'assistant':
                            saved_message.update(content=text, sources=list(sources))
                generated = data_store().finish_turn(db_turn, text, sources, outputs=outputs)
                if generated:
                    assistant['attachments'] = generated
                    for saved_message in saved_after:
                        if saved_message['turn_id']==db_turn and saved_message['role']=='assistant':
                            saved_message['attachments'] = generated
            CHAT.update(phase="done", history=history, text="", question="", message="Response complete.",
                        total_seconds=round(time.perf_counter() - started, 2))
            if saved_after is not None:
                CHAT['saved_messages'] = saved_after
    except Exception as exc:
        message = str(exc) if isinstance(exc, (ChatGPTError, StorageError, ValueError)) else "Could not complete the response. Check your connection and try again."
        if db_turn:
            try:
                data_store().finish_turn(db_turn, CHAT.get('text', ''), sources, 'interrupted' if CHAT_CANCEL.is_set() else 'error')
            except StorageError as storage_error:
                message = str(storage_error)
        with CHAT_STATE_LOCK:
            if CHAT_CANCEL.is_set():
                CHAT.update(phase="cancelled", message="The previous response was interrupted; it was saved as incomplete and is not sent as context.")
            else:
                CHAT.update(phase="error", message=message)
    finally:
        if home_entry is not None:
            HOME_CONNECTION.release(home_entry, failed=home_failed)
        CHAT_LOCK.release()


def update(**values):
    with STATE_LOCK:
        STATE.update(values)


def validate_wav(data):
    try:
        with wave.open(io.BytesIO(data), "rb") as audio:
            if audio.getnchannels() != 1 or audio.getsampwidth() != 2 or audio.getframerate() != 16000:
                raise ValueError("The recording must be mono WAV, 16 kHz, 16-bit PCM.")
            duration = audio.getnframes() / 16000
            pcm = audio.readframes(audio.getnframes())
            if len(pcm) != audio.getnframes() * 2:
                raise ValueError("The recording is incomplete.")
            if not 0.3 <= duration <= 65:
                raise ValueError("Recording duration must be between 0.3 and 65 seconds.")
            return duration
    except (wave.Error, EOFError) as exc:
        raise ValueError("The file is not a valid PCM WAV recording.") from exc


def load_recognition_model(model_name, device, cached_only=False):
    """Load under MODEL_LOCK; optional preloading never downloads weights."""
    global MODEL, MODEL_KEY
    from faster_whisper import WhisperModel
    from faster_whisper.utils import download_model
    key = (model_name, device)
    if MODEL_KEY == key:
        return
    try:
        model_path = download_model(model_name, local_files_only=True)
    except Exception:
        model_path = None
    if model_path is None or not (Path(model_path) / "model.bin").is_file():
        if cached_only:
            return
        model_path = download_model(model_name)
    MODEL = None
    MODEL_KEY = None
    gc.collect()
    MODEL = WhisperModel(model_path, device=device,
                         compute_type="int8_float16" if device == "cuda" else "int8",
                         cpu_threads=4, num_workers=1)
    MODEL_KEY = key


def prepare_recognition(model_name, device):
    """Best-effort preload; the HTTP handler has already acquired MODEL_LOCK."""
    try:
        load_recognition_model(model_name, device, cached_only=True)
    except Exception:
        # Actual transcription reports loading errors and retains download behavior.
        pass
    finally:
        MODEL_LOCK.release()


def transcribe(data, model_name, device, vad, automatic=False, quality='strict', hints=None, language='cs', tuning=None):
    started = time.perf_counter()
    MODEL_LOCK.acquire()
    try:
        tuning = tuning if tuning is not None else load_defaults()['speechRecognition']
        if MODEL_KEY != (model_name, device):
            update(phase="loading", message="Loading model. First use downloads it from Hugging Face; progress is shown in the server window.")
        load_recognition_model(model_name, device)
        load_seconds = time.perf_counter() - started
        update(phase="transcribing", message="Transcribing recording…")
        started = time.perf_counter()
        segments, info = MODEL.transcribe(io.BytesIO(data), language=None if language=="auto" else language, task="transcribe",
                                         beam_size=tuning['beamSize'], temperature=tuning['temperature'],
                                         **({'hotwords': hints} if automatic and hints else {}),
                                         condition_on_previous_text=tuning['conditionOnPreviousText'],
                                         vad_filter=vad,
                                         vad_parameters={"threshold": tuning['vadThreshold'],
                                                         "min_speech_duration_ms": tuning['vadMinSpeechMs'],
                                                         "min_silence_duration_ms": tuning['vadSilenceMs'],
                                                         "speech_pad_ms": tuning['vadSpeechPadMs']})
        parts, quality_warning = transcription_quality(segments, quality, tuning['qualityLevels'])
        raw_text = " ".join(p["text"] for p in parts)
        rejected = automatic and quality_warning is not None
        elapsed = time.perf_counter() - started
        duration = validate_wav(data)
        result = {"model": model_name, "device": device, "vad": vad,
                  "text": "" if rejected else raw_text, "segments": parts,
                  "raw_text": raw_text, "rejected": rejected, "quality_warning": quality_warning, "quality_level": quality,
                  "audio_seconds": round(duration, 2), "load_seconds": round(load_seconds, 2),
                  "transcribe_seconds": round(elapsed, 2), "rtf": round(elapsed / duration, 3),
                  "language": getattr(info,"language",None) or language, "compute_type": "int8_float16" if device == "cuda" else "int8"}
        update(phase="done", message="Transcription complete.", result=result)
    except Exception as exc:
        # Do not auto-fallback: a CPU result must not be mistaken for a GPU benchmark.
        message = str(exc)
        if "cublas" in message.lower() or "cudnn" in message.lower():
            message += " | NVIDIA library missing. Run setup.cmd and restart the server."
        update(phase="error", message=message, result=None)
    finally:
        MODEL_LOCK.release()
        JOB_LOCK.release()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        # Callback query strings contain authorization codes. Never log them.
        route = urlparse(self.path).path
        if route not in ("/api/status", "/api/chat/status", "/api/app", "/api/speech/library", "/api/speech/cache", "/api/music/frame"):
            print(f"{self.command} {route}", file=sys.stderr, flush=True)

    def local_request(self):
        port = self.server.server_port
        if self.headers.get("Host") not in (f"127.0.0.1:{port}", f"localhost:{port}"):
            self.reply(403, {"error": "This app is only accessible locally."})
            return False
        return True

    def json_body(self, maximum=160_000):
        size = int(self.headers.get("Content-Length", "0"))
        if not 0 < size <= maximum:
            raise ValueError("Invalid request size.")
        self.connection.settimeout(15)
        body = json.loads(self.rfile.read(size))
        if not isinstance(body, dict):
            raise ValueError("Invalid request.")
        return body

    def redirect(self, location):
        self.send_response(303)
        self.send_header("Location", location)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def reply(self, code, payload, kind="application/json; charset=utf-8", extra_headers=None):
        body = json.dumps(payload, ensure_ascii=False).encode() if isinstance(payload, dict) else payload
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        for key, value in (extra_headers or {}).items():
            self.send_header(key, str(value))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass  # Playback was cancelled while local synthesis finished.

    def do_GET(self):
        if not self.local_request():
            return
        route = urlparse(self.path).path
        if route in ('/api/music/sources', '/api/music/frame'):
            if not secrets.compare_digest(self.headers.get('X-Local-Token', ''), APP_TOKEN):
                self.reply(403, {'error': 'Reload the page and try again.'})
                return
            try:
                result = MUSIC_CAPTURE.sources() if route.endswith('/sources') else MUSIC_CAPTURE.snapshot(self.headers.get('X-Music-Session', ''), self.headers.get('X-Music-After'))
                self.reply(200, result)
            except (MusicCaptureError, ValueError) as exc:
                self.reply(400, {'error': str(exc)})
            except Exception:
                self.reply(500, {'error': 'Native music capture failed. Stop and start the analysis again.'})
            return
        if route == '/api/home-assistant':
            try:
                self.reply(200, {**HOME_SETTINGS.public_status(), 'csrf': APP_TOKEN})
            except ChatGPTError as exc:
                self.reply(400, {'error': str(exc)})
            return
        if route in ('/api/animations', '/api/animations/file'):
            try:
                library = AnimationLibrary(data_store())
                if route == '/api/animations':
                    self.reply(200, library.catalog())
                else:
                    identifier = parse_qs(urlparse(self.path).query).get('id', [''])[0]
                    self.reply(200, library.read(identifier), 'model/gltf-binary')
            except ValueError as exc:
                self.reply(404, {'error': str(exc)})
            except (OSError, StorageError):
                self.reply(500, {'error': 'Could not load animation library.'})
            return
        if route in ('/api/avatars', '/api/avatars/model'):
            try:
                library = AvatarLibrary(data_store())
                if route == '/api/avatars':
                    self.reply(200, {**library.catalog(), 'csrf': APP_TOKEN})
                else:
                    identifier = parse_qs(urlparse(self.path).query).get('id', [''])[0]
                    self.reply(200, library.read(identifier), 'model/gltf-binary')
            except ValueError as exc:
                self.reply(404, {'error': str(exc)})
            except (OSError, StorageError):
                self.reply(500, {'error': 'Could not load avatar library.'})
            return
        if route == '/api/settings':
            try:
                self.reply(200, {**data_store().public_settings(), 'csrf': APP_TOKEN, 'warning': data_store().warning})
            except (StorageError, OSError) as exc:
                self.reply(500, {'error': str(exc) if isinstance(exc, StorageError) else 'Storage unavailable.'})
            return
        if route == "/api/app":
            try:
                connection = auth().public_status()
                self.reply(200, {"csrf": APP_TOKEN, "auth": connection})
            except ChatGPTError as exc:
                self.reply(200, {"csrf": APP_TOKEN, "auth": {"connected": False, "accounts": [], "message": str(exc)}})
        elif route == "/api/speech/library":
            self.reply(200, SPEECH.library.catalog())
        elif route == '/api/speech/cache':
            self.reply(200, SPEECH.cache.catalog())
        elif route == "/api/speech/voices":
            self.reply(200, {"voices": SPEECH.cache.catalog()['voices']})
        elif route == "/api/chat/status":
            ensure_chat()
            with CHAT_STATE_LOCK:
                snapshot = dict(CHAT)
            self.reply(200, snapshot)
        elif route == '/api/chat/conversations':
            ensure_chat()
            self.reply(200, {'conversations': data_store().list_conversations(), 'active': CHAT['conversation_id'], 'warning': data_store().warning})
        elif route == '/api/chat/attachment':
            try:
                query = parse_qs(urlparse(self.path).query)
                item = data_store().attachment(query.get('id', [''])[0])
                self.reply(200, item['data'], 'application/octet-stream',
                           {'Content-Disposition': "attachment; filename=attachment; filename*=UTF-8''"+quote(item['name'])})
            except (ValueError, StorageError) as exc:
                self.reply(404, {'error':str(exc)})
        elif route == '/api/chat/export':
            try:
                query = parse_qs(urlparse(self.path).query)
                format = query.get('format', ['json'])[0]
                name, content = data_store().export(query.get('id', [''])[0], format)
                self.reply(200, content, 'application/json; charset=utf-8' if format == 'json' else 'text/markdown; charset=utf-8',
                           {'Content-Disposition': 'attachment; filename="' + name + '"'})
            except (ValueError, StorageError):
                self.reply(400, {'error': 'Could not export conversation.'})
        elif route == "/api/chat/models":
            try:
                self.reply(200, {"models": auth().models()})
            except ChatGPTError as exc:
                self.reply(400, {"error": str(exc)})
            except Exception:
                self.reply(502, {"error": "Could not load model list."})
        elif route == "/auth/launch":
            try:
                ticket = parse_qs(urlparse(self.path).query).get("ticket", [""])[0]
                self.redirect(auth().launch(ticket))
            except ChatGPTError as exc:
                self.reply(400, str(exc).encode(), "text/plain; charset=utf-8")
        elif route == "/auth/callback":
            try:
                auth().callback(parse_qs(urlparse(self.path).query))
                reset_chat()
            except Exception as exc:
                if AUTH is not None:
                    AUTH.message = str(exc) if isinstance(exc, ChatGPTError) else "Could not complete sign-in. Try again."
            self.redirect("/conversation?auth=returned")
        elif route == "/":
            query = urlparse(self.path).query
            self.redirect("/conversation" + ("?" + query if query else ""))
        elif route == "/api/status":
            with STATE_LOCK:
                state = dict(STATE)
            self.reply(200, state)
        elif route in ("/README.md", "/README.cs.md"):
            try:
                self.reply(200, (ROOT / route[1:]).read_bytes(), "text/markdown; charset=utf-8")
            except OSError:
                self.reply(404, {"error": "Help could not be loaded."})
        elif route in ("/confirm-deletion.mjs", "/avatar-clicks.mjs", "/reactions.mjs", "/reaction-runner.mjs", "/music-ui.mjs", "/music-input.mjs", "/music-analysis.mjs", "/music-native.mjs", "/music-sources.mjs", "/music-tempo.mjs", "/music-periodicity.mjs", "/music-timing.mjs", "/avatar-commands.mjs"):
            self.reply(200, (ROOT / "web" / route[1:]).read_bytes(), "text/javascript; charset=utf-8")
        elif route == "/assets/avatar.vrm":
            self.reply(200, (ROOT / "web/assets/avatar.vrm").read_bytes(), "model/gltf-binary")
        elif route in ("/conversation", "/app.js", "/chat.js", "/speech.js", "/speech-stream.js", "/remarks.js", "/remarks-scheduler.js", "/voice-library.js", "/speech-chunks.js", "/listen.js", "/microphone-indicator.js", "/voice-routing.js", "/style.css", "/theme.css", "/theme.js", "/recorder.js", "/lip-sync.js", "/vendor/avatar.bundle.js", "/vendor/markdown.bundle.js", "/settings.js", "/i18n.js", "/locales/en.json", "/locales/cs.json", "/conversation.js", "/home-assistant.js", "/help.js", "/expressions.js", "/location.js", "/boot.js", "/library.js", "/time.js", "/attachments.js"):
            name = "index.html" if route == "/conversation" else route[1:]
            kind = {"html": "text/html", "js": "text/javascript", "css": "text/css", "json": "application/json"}[name.rsplit(".", 1)[1]]
            content = (ROOT / "web" / name).read_bytes()
            self.reply(200, content, kind + "; charset=utf-8")
        else:
            self.reply(404, {"error": "Not found"})

    def do_POST(self):
        if not self.local_request():
            return
        # Only this local web app may submit recordings.
        origin = self.headers.get("Origin")
        if origin and origin not in (f"http://127.0.0.1:{self.server.server_port}", f"http://localhost:{self.server.server_port}"):
            self.reply(403, {"error": "Request origin is not allowed."})
            return
        route = urlparse(self.path).path
        if route in ('/api/music/start', '/api/music/stop'):
            if not secrets.compare_digest(self.headers.get('X-Local-Token', ''), APP_TOKEN):
                self.reply(403, {'error': 'Reload the page and try again.'})
                return
            try:
                body = self.json_body(2048)
                result = MUSIC_CAPTURE.stop(body.get('session')) if route.endswith('/stop') else MUSIC_CAPTURE.start(body.get('session'), body.get('source'), body.get('deviceId', ''))
                self.reply(200, result)
            except MusicCaptureBusy as exc:
                self.reply(409, {'error': str(exc)})
            except (MusicCaptureError, ValueError) as exc:
                self.reply(400, {'error': str(exc)})
            return
        if route == '/api/recognition/prepare':
            if not secrets.compare_digest(self.headers.get('X-Local-Token', ''), APP_TOKEN):
                self.reply(403, {'error': 'Reload the page and try again.'})
                return
            try:
                body = self.json_body()
                model, device = body.get('model'), body.get('device')
                if not isinstance(model, str) or model not in MODELS or device not in ('cpu', 'cuda'):
                    raise ValueError('Unknown recognition model or device.')
            except ValueError as exc:
                self.reply(400, {'error': str(exc)})
                return
            if not MODEL_LOCK.acquire(blocking=False):
                self.reply(200, {'accepted': False})
                return
            threading.Thread(target=prepare_recognition, args=(model, device), daemon=True).start()
            self.reply(202, {'accepted': True})
            return
        if route.startswith('/api/home-assistant'):
            if not secrets.compare_digest(self.headers.get('X-Local-Token', ''), APP_TOKEN):
                self.reply(403, {'error': 'Reload the page and try again.'})
                return
            try:
                body = self.json_body()
                if route == '/api/home-assistant':
                    status = HOME_SETTINGS.save(body)
                    prepare_home_connection(force=True)
                    self.reply(200, status)
                elif route == '/api/home-assistant/test':
                    client = AssistClient({**HOME_SETTINGS.snapshot(), 'timeoutSeconds': data_store().effective_settings()['homeTimeoutSeconds']})
                    try:
                        tools = client.discover()
                    finally:
                        client.close()
                    prepare_home_connection(force=True)
                    self.reply(200, {'tool_count': len(tools[0]['tools']), 'message': 'Home Assistant connection verified. No action was executed.'})
                elif route == '/api/home-assistant/delete':
                    status = HOME_SETTINGS.delete()
                    prepare_home_connection(force=True)
                    self.reply(200, status)
                else:
                    self.reply(404, {'error': 'Not found'})
            except (ChatGPTError, ValueError) as exc:
                self.reply(400, {'error': str(exc)})
            except Exception:
                self.reply(500, {'error': 'Could not update the Home Assistant connection.'})
            return
        if route.startswith('/api/animations/'):
            if not secrets.compare_digest(self.headers.get('X-Local-Token', ''), APP_TOKEN):
                self.reply(403, {'error': 'Reload the page and try again.'})
                return
            try:
                library = AnimationLibrary(data_store())
                if route == '/api/animations/upload':
                    size = int(self.headers.get('Content-Length', '0'))
                    if not 20 <= size <= MAX_ANIMATION_BYTES:
                        raise ValueError('VRMA must not exceed 10 MiB.')
                    self.connection.settimeout(30)
                    name = parse_qs(urlparse(self.path).query).get('name', [''])[0]
                    self.reply(200, {'id': library.upload(name, self.rfile.read(size))})
                elif route == '/api/animations/update':
                    library.update(self.json_body())
                    self.reply(200, library.catalog())
                elif route == '/api/animations/delete':
                    identifier = self.json_body().get('id')
                    if not isinstance(identifier, str):
                        raise ValueError('Invalid animation ID.')
                    library.delete(identifier)
                    self.reply(200, library.catalog())
                else:
                    self.reply(404, {'error': 'Not found'})
            except ValueError as exc:
                self.reply(400, {'error': str(exc)})
            except (OSError, StorageError):
                self.reply(500, {'error': 'Could not write animation library.'})
            return
        if route.startswith('/api/avatars/'):
            if not secrets.compare_digest(self.headers.get('X-Local-Token', ''), APP_TOKEN):
                self.reply(403, {'error': 'Reload the page and try again.'})
                return
            try:
                library = AvatarLibrary(data_store())
                if route == '/api/avatars/upload':
                    size = int(self.headers.get('Content-Length', '0'))
                    if not 20 <= size <= MAX_AVATAR_BYTES:
                        raise ValueError('VRM must not exceed 50 MiB.')
                    self.connection.settimeout(60)
                    name = parse_qs(urlparse(self.path).query).get('name', [''])[0]
                    identifier = library.upload(name, self.rfile.read(size))
                    self.reply(200, {'id': identifier})
                elif route in ('/api/avatars/select', '/api/avatars/delete', '/api/avatars/view'):
                    body = self.json_body(); identifier = body.get('id')
                    if not isinstance(identifier, str):
                        raise ValueError('Invalid avatar ID.')
                    if route.endswith('/view'):
                        if 'camera' not in body:
                            raise ValueError('Avatar view is missing.')
                        library.save_camera(identifier, body['camera'])
                    elif route.endswith('/select'):
                        library.select(identifier)
                    else:
                        library.delete(identifier)
                    self.reply(200, library.catalog())
                else:
                    self.reply(404, {'error': 'Not found'})
            except ValueError as exc:
                self.reply(400, {'error': str(exc)})
            except (OSError, StorageError):
                self.reply(500, {'error': 'Could not write avatar library. Check free space and the .local folder.'})
            return
        if route in ('/api/speech/ensure', '/api/speech/clean'):
            if not secrets.compare_digest(self.headers.get('X-Local-Token', ''), APP_TOKEN):
                self.reply(403, {'error': 'Reload the page and try again.'})
                return
            try:
                body = self.json_body()
                if route.endswith('/ensure'):
                    self.reply(202, SPEECH.cache.ensure(body.get('id')))
                else:
                    values = data_store().effective_settings()
                    protected = {values.get('speechVoice', '')}
                    protected.update(profile.get('speechVoice', '') for profile in values.get('languageProfiles', {}).values())
                    if body.get('id'):
                        SPEECH._item(body['id'])
                        protected.add(body['id'])
                    self.reply(200, SPEECH.cache.clean(protected))
            except (VoiceLibraryBusy, SpeechBusy) as error:
                self.reply(409, {'error': str(error)})
            except ValueError as error:
                self.reply(400, {'error': str(error)})
            except Exception:
                self.reply(500, {'error': 'Could not update the voice cache. Check your connection and free disk space.'})
            return
        if route in ('/api/speech/download','/api/speech/delete','/api/speech/refresh'):
            if not secrets.compare_digest(self.headers.get('X-Local-Token',''),APP_TOKEN):
                self.reply(403,{'error':'Reload the page and try again.'})
                return
            try:
                body=self.json_body()
                if route=='/api/speech/download':
                    self.reply(202,SPEECH.library.start_download(body.get('id')))
                elif route=='/api/speech/delete':
                    self.reply(200,SPEECH.delete_voice(body.get('id')))
                else:
                    self.reply(200,SPEECH.library.refresh())
            except (VoiceLibraryBusy,SpeechBusy) as error:
                self.reply(409,{'error':str(error)})
            except ValueError as error:
                self.reply(400,{'error':str(error)})
            except Exception:
                self.reply(500,{'error':'Could not update the voice library. Check your connection and free disk space.'})
            return
        if route in ("/api/speech/synthesize", "/api/speech/prepare", "/api/speech/stream"):
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                body = self.json_body()
                if route == "/api/speech/prepare":
                    self.reply(200, SPEECH.prepare(body.get("voice")))
                    return
                values = data_store().effective_settings()
                if route == '/api/speech/stream':
                    if not values['xttsAudioStreaming']:
                        raise ValueError('XTTS audio streaming is disabled in settings.')
                    packets = SPEECH.stream(body.get('text'), body.get('voice'), body.get('speed', float(values['speechSpeed'])),
                                            lead_in_ms=values['speechLeadInMs'])
                    try:
                        first = next(packets)
                    except BaseException:
                        packets.close()
                        raise
                    try:
                        self.send_response(200)
                        self.send_header('Content-Type', 'application/x-ndjson; charset=utf-8')
                        self.send_header('Cache-Control', 'no-store')
                        self.send_header('X-Content-Type-Options', 'nosniff')
                        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
                        self.send_header('Connection', 'close')
                        self.end_headers()
                        self.close_connection = True
                        self.wfile.write((json.dumps(first) + '\n').encode())
                        self.wfile.flush()
                        for packet in packets:
                            self.wfile.write((json.dumps(packet) + '\n').encode())
                            self.wfile.flush()
                    except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                        pass
                    except Exception as error:
                        try:
                            self.wfile.write((json.dumps({'ok': False, 'error': str(error) or 'XTTS could not generate speech.'}) + '\n').encode())
                            self.wfile.flush()
                        except OSError:
                            pass
                    finally:
                        packets.close()
                    return
                data, metrics = SPEECH.synthesize(body.get("text"), body.get("voice"), body.get("speed", float(values['speechSpeed'])),
                                                  lead_in_ms=values['speechLeadInMs'])
                self.reply(200, data, "audio/wav", {"X-Synthesis-Seconds": metrics["synthesis_seconds"],
                           "X-Voice-Load-Seconds": metrics["load_seconds"], "X-Audio-Seconds": metrics["audio_seconds"]})
            except SpeechBusy as exc:
                self.reply(409, {"error": str(exc), "code": "speech_busy"})
            except ValueError as exc:
                self.reply(400, {"error": str(exc)})
            except Exception:
                self.reply(500, {"error": "Could not generate speech. Check installation using setup.cmd."})
            return
        if route.startswith("/api/auth/") or route.startswith("/api/chat/") or route.startswith('/api/settings'):
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                values = data_store().effective_settings()
                # Base64 expands binary attachments by roughly one third.
                request_limit = max(15_000_000, values['attachmentMaxTotalMiB'] * 1048576 * 4 // 3 + 1000000)
                data = self.json_body(request_limit if route == '/api/chat/send' else 16 * 1024 * 1024 if route in ('/api/settings', '/api/settings/migrate') else 160_000)
                if route in ('/api/settings', '/api/settings/migrate'):
                    result = data_store().patch_settings(data.get('values'), migrate=route.endswith('/migrate'))
                    self.reply(200, result)
                    return
                if route == '/api/settings/backup':
                    self.reply(200, {'file': data_store().backup()})
                    return
                if route == "/api/chat/interrupt":
                    with CHAT_STATE_LOCK:
                        if CHAT["phase"] in ("answering", "cancelling"):
                            CHAT_CANCEL.set()
                            CHAT.update(phase="cancelling", message="Interrupting previous response…")
                        phase = CHAT["phase"]
                    self.reply(200, {"phase": phase})
                    return
                if route == "/api/chat/send":
                    ensure_chat()
                    question = data.get("question", "")
                    model = data.get("model", "")
                    web_search = data.get('web_search', False)
                    location = validate_location(data.get('location'))
                    client_clock = validate_clock(data.get('client_clock'))
                    attachments = decode_attachments(data.get('attachments'), limits=values)
                    if isinstance(question, str) and not question.strip() and attachments:
                        question = 'Describe or summarize the attached files.'
                    if not isinstance(web_search, bool):
                        raise ValueError('Web search must be on or off.')
                    if not isinstance(question, str) or not 0 < len(question.strip()) <= 12000:
                        raise ValueError("The question must contain 1 to 12,000 characters.")
                    if not isinstance(model, str) or model not in [item["id"] for item in auth().catalog]:
                        raise ValueError("Load and select a model first.")
                    if auth().public_status().get("pending"):
                        raise ValueError("Complete or cancel sign-in first.")
                    if not CHAT_LOCK.acquire(blocking=False):
                        self.reply(409, {"error": "A response is already in progress."})
                        return
                    try:
                        identifier = CHAT['conversation_id']
                        if data.get('conversation_id') and data['conversation_id'] != identifier:
                            raise ValueError('The conversation changed in another tab. Reload before sending.')
                        saved = data_store().messages(identifier)
                        db_turn = data_store().begin_turn(identifier, question.strip(), model, attachments)
                        turn_messages = [m for m in data_store().messages(identifier) if m['turn_id']==db_turn]
                        pending = next(m.get('attachments', []) for m in turn_messages if m['role']=='user')
                        stamps = {m['role']:m['created_at'] for m in turn_messages}
                    except Exception:
                        CHAT_LOCK.release()
                        raise
                    with CHAT_STATE_LOCK:
                        CHAT_CANCEL.clear()
                        CHAT.update(phase="answering", question=question.strip(), text="", model=model,
                                    saved_messages=saved, db_turn=db_turn, pending_attachments=pending,
                                    question_created_at=stamps['user'], answer_created_at=stamps['assistant'],
                                    sources=[], web_state='',
                                    message="Waiting for a response…", first_token_seconds=None,
                                    total_seconds=None, turn=CHAT["turn"] + 1)
                        turn = CHAT["turn"]
                    threading.Thread(target=answer, args=(question.strip(), model, web_search, location, client_clock), daemon=True).start()
                    self.reply(202, {"accepted": True, "turn": turn})
                    return
                if not CHAT_LOCK.acquire(blocking=False):
                    self.reply(409, {"error": "Wait for the response to finish first."})
                    return
                try:
                    if route == "/api/auth/start":
                        location = auth().begin(f"http://127.0.0.1:{self.server.server_port}/auth/callback", data.get("account") or None)
                        self.reply(200, {"launch_path": location})
                    elif route == "/api/auth/logout":
                        message = auth().logout()
                        reset_chat()
                        self.reply(200, {"message": message})
                    elif route == "/api/auth/acknowledge":
                        auth().acknowledge()
                        self.reply(200, {"ok": True})
                    elif route == "/api/auth/cancel":
                        with auth().lock:
                            auth().pending = None
                            auth().launches = {}
                            auth().message = "Sign-in cancelled."
                        self.reply(200, {"ok": True})
                    elif route == "/api/chat/reset":
                        reset_chat()
                        self.reply(200, {"ok": True})
                    elif route == '/api/chat/open':
                        load_conversation(data.get('id', ''))
                        self.reply(200, {'ok': True})
                    elif route == '/api/chat/rename':
                        data_store().rename(data.get('id', ''), data.get('title'))
                        self.reply(200, {'ok': True})
                    elif route == '/api/chat/delete':
                        identifier = data.get('id', '')
                        data_store().delete(identifier)
                        if CHAT.get('conversation_id') == identifier:
                            load_conversation(data_store().active())
                        self.reply(200, {'ok': True})
                    else:
                        self.reply(404, {"error": "Not found"})
                finally:
                    CHAT_LOCK.release()
            except (ValueError, ChatGPTError, StorageError) as exc:
                self.reply(400, {"error": str(exc)})
            except Exception:
                self.reply(500, {"error": "Could not complete the request. Try again."})
            return
        if route != "/api/transcribe":
            self.reply(404, {"error": "Not found"})
            return
        try:
            query = parse_qs(urlparse(self.path).query)
            defaults = data_store().effective_settings()
            model = query.get("model", [defaults["model"]])[0]
            device = query.get("device", [defaults["device"]])[0]
            vad = query.get("vad", [str(defaults["vad"]).lower()])[0] == "true"
            automatic = query.get("automatic", ["false"])[0] == "true"
            language=query.get('language',[defaults['communicationLanguage'] if defaults['recognitionLanguage'] == 'communication' else defaults['recognitionLanguage']])[0]
            if language not in ('cs','en','auto'): raise ValueError('Invalid transcription language.')
            quality = query.get('quality', [defaults['sttStrictness']])[0]
            hints = decode_stt_hints(self.headers.get('X-STT-Hints')) if automatic else None
            if quality not in QUALITY_LEVELS:
                raise ValueError('Invalid transcription strictness.')
            if model not in MODELS or device not in ("cpu", "cuda"):
                raise ValueError("Invalid model or device.")
            size = int(self.headers.get("Content-Length", "0"))
            if not 44 < size <= 2_100_000:
                raise ValueError("The recording is empty or too large (maximum 65 seconds).")
            self.connection.settimeout(15)
            data = self.rfile.read(size)
            validate_wav(data)
        except (ValueError, OSError) as exc:
            self.reply(400, {"error": str(exc)})
            return
        if not JOB_LOCK.acquire(blocking=False):
            self.reply(409, {"error": "A transcription is already in progress."})
            return
        job_id=secrets.token_urlsafe(16)
        update(phase="loading", message="Preparing transcription…", result=None, job_id=job_id)
        threading.Thread(target=transcribe, args=(data, model, device, vad, automatic, quality, hints, language,
                                                data_store().recognition_settings()), daemon=True).start()
        self.reply(202, {"accepted": True, "job_id": job_id})


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--port", type=int, default=load_defaults()["server"]["port"])
    args = parser.parse_args()
    ensure_chat()
    try:
        prepare_home_connection()
    except ChatGPTError:
        print('Home Assistant preparation failed. Check its saved connection settings.', flush=True)
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    server.daemon_threads = True
    url = f"http://127.0.0.1:{args.port}/conversation"
    print(f"\nLocal voice test: {url}\nStop: Ctrl+C. Audio stays on this computer.\n", flush=True)
    if args.open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        HOME_CONNECTION.close()
        SPEECH.xtts.shutdown()
        MUSIC_CAPTURE.close()
        server.server_close()
