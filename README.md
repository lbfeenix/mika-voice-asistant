# Mika · voice · avatar: speech recognition, Ollama, ChatGPT and spoken responses

**English** | [Čeština](README.cs.md)

While voice models are being prepared, the main view shows whether speech recognition
is still loading or the reply voice is being prepared. The notice disappears when
preparation finishes; errors remain visible. The interface stays usable during preparation,
but wait before giving voice commands or expecting spoken reactions. Recognition is prepared
when connecting the microphone or starting listening; the reply voice on page load and voice changes.

If the browser blocks autoplay when the page opens, the top bar displays “Audio needs a click”
and the **Enable audio** button. Clicking it plays the queued greeting or answer from the beginning
without submitting a question. A greeting animation configured with speech starts when audio begins.
Allow autoplay for Mika's local address in your browser to hear audio as soon as the page opens.

Tests are in [`tests/`](tests/README.md). Run all Python tests with
`.\.venv\Scripts\python.exe -m unittest discover -s tests -t .` and JavaScript tests with `npm run test:js`.

A local web app for Windows and NVIDIA GPUs. Speech recognition works without an account or API key.
Conversation and language template regeneration use the provider and model selected in Settings.
ChatGPT uses Sign in with ChatGPT and the connected subscription's limits. Ollama runs separately
on your computer. Recorded microphone audio stays local.
The recognizer downloads the selected model's weights from Hugging Face on first use.

Chat and sign-in updates share an HTTP long poll: the server waits up to 25 seconds for a change. Unchanged chat history is omitted on timeout. Reminder events use a separate long poll with the same wait limit and include the current reminder list. Failed connections retry after five seconds; unacknowledged due reminders remain available for playback retries. WebSockets are not required.

The **Help** button is available in the conversation top bar. It opens a scrollable window with **Readme** and **Commands** tabs. Readme displays this document in the interface language and a section menu; Commands displays current spoken and typed commands according to the conversation language and settings. Close it with **Close** or Escape. The content comes directly from `README.md` or `README.cs.md`, so documentation updates also update the in-app help.

## Selecting a provider and model

In **Settings → AI model and chat (LLM)**, choose **Ollama** or **ChatGPT**, then select a model.
For **Ollama**, Mika loads conversation models from the running service at `127.0.0.1:11434`.
Click **Refresh models** after installing or removing a model. A cloud icon identifies any cloud
models offered by Ollama. Each provider remembers its model selection. ChatGPT is the default provider.

Mika sends `think: false` with every Ollama request. Set **Ollama GPU layers** under **AI model and chat (LLM)**.
The default `0` runs local models on the CPU, `-1` lets Ollama choose, and positive values limit the
number of GPU layers. Mika requests thinking off for translations, summaries and rounds after tool calls
as well. For models where thinking cannot be disabled, Ollama uses its lowest available level. Ollama Cloud
determines the hardware for cloud models.

Use **Ollama model retention** to set how long local models stay in memory after a request.
A value of 0 unloads the model immediately. Keeping the model loaded longer can speed up
follow-up requests. The default option follows the Ollama server setting, normally five minutes.

While a response is being generated, the chat temporarily displays request progress and any Ollama
`thinking` output. **Ollama tools** shows the tools offered to the model and the tools it requested.
This status clears on completion, error or cancellation. When Home Assistant tools are available to a
local Ollama model, the model first receives the current tool catalog and a short context. It returns
a structured selection with the first tool and its arguments or an empty selection. Mika validates it
before execution. Ordinary conversation uses the available history. When selecting a reaction, the
model distinguishes a configured one-off action from a continuous mode such as dancing to music.
Generic Home Assistant power commands require a device name, or a room or floor with one device type.

Changing models continues the same saved conversation. The selected model receives the question
and available context according to the configured limits, including any enabled memories and profile.
Mika shows a context-sharing notice before switching to the cloud. If the same cloud provider
has already answered since the last local answer, Mika can send further questions automatically
according to the dictation settings. When confirmation is required, the transcript stays in the input
field until you send it. If a provider is unavailable, Mika displays an error and waits for you to choose.

Exact local commands and voice features work independently of the provider. Flexible local commands
require a model that supports tools. Ollama accepts documents processed as text and images when the
model supports vision. ChatGPT supports direct PDF attachments. Web search and Home Assistant work
with ChatGPT or a local Ollama model that supports tools.

**Save detailed LLM request logs** is off by default. Enabling it appends full questions, context,
attachments, instructions, tool calls, tool results and answers to `logs/llm-requests.jsonl`.
The log can contain sensitive data and survives turning the option off.

## Monitoring Codex limits

In **Codex usage monitoring**, you can track the five-hour and weekly limits. The remaining credit
balance appears below them when Codex provides it. Mika uses the installed Codex CLI and its signed-in
account. This account and its limits can differ from those for chat in Mika. The panel covers Codex
limits and is disabled by default.

The monitor runs one hidden `codex app-server --stdio` child process, initializes its JSON-RPC
connection and only reads account information and `account/rateLimits/read`. It refreshes on
`account/rateLimits/updated` notifications and polls about every 60 seconds. Monitoring runs no AI
tasks, signs in no new account, stores no tokens and leaves Codex processes and settings in VS Code
alone. The monitor reconnects automatically after disconnection and shuts down its child process
when disabled or when the server stops.

Each limit warns separately when remaining capacity falls **below 20%**, **below 10%**, and to **0%**.
If several thresholds are crossed at once, only the most severe warning plays. The notification history immediately records the limit type and
remaining capacity, even while the interface is closed. Threshold history
survives restarts in `.local/codex-limit-alerts.json`, which contains account fingerprints, reset
times and reached thresholds. A fresh server response confirms a new window. Elapsed time alone is insufficient. Unknown, incomplete or
expired data appear unavailable and do not trigger warnings.

**Limit warning text** edits the same conversation-language reaction as **Codex - usage limit warning**
in the event editor. Manual language regeneration can include this text. Monitoring itself generates no
translations. The template accepts `{limit}`, `{remaining}` and `{reset}` and standard ICU gender
variants. Warnings use standard event playback with the assigned animations and voice. The process
continues monitoring when the interface is closed and queued reactions play when it reconnects.
An explicitly empty event library stays empty.

## Core requirement: independent optional components

Permanent application requirement confirmed on November 18, 2026: LLM (conversation), STT (speech recognition), TTS (speech synthesis) and the visual avatar must be mutually independent optional components. A missing installation, model or connection, or a disabled component, must not prevent application startup or block other available features. Future development must preserve this requirement.

- The animated character core must work without LLM, STT and TTS simultaneously: local typed commands, manual controls, animations and configured events do not require conversation or voice models.
- Use **Enable language model (LLM)** in **Settings → AI model and chat (LLM)** to turn the model off. Mika still handles typed and spoken local commands, including configured trigger phrases, local memory commands and supported direct calendar queries. Voice commands require STT to be enabled. Disabling the LLM cancels active model requests, including replies, summaries and translations, and pauses topic classification.
- Without STT, typed commands and controls remain available. Without TTS, spoken responses are not synthesized; command execution and animations must not wait for speech.
- Without a loaded or displayed avatar, other enabled components must remain usable. A required example is a voice assistant using LLM + STT + TTS without a visual character; animation playback must not be a prerequisite for completing a conversation or command.

**Verified status:** code inspection and automated diagnostic tests verified local typed commands with ChatGPT disconnected, typed command handling without microphone or Whisper initialization, animation completion without available speech playback, and server import with STT/TTS modules blocked. This verification did not cover a clean installation without all these components or complete LLM + STT + TTS operation without an avatar; the latter is a binding requirement here, not a claim of completed validation. Enter typed commands in the question field using the **Commands** reference, including the configured address, for example `Ahoj Miko` with the Czech defaults.

## Experiment: local LLM for lines and conversation

The following are the original standalone diagnostic results from November 21, 2026.
See [Selecting a provider and model](#selecting-a-provider-and-model) for the current Ollama integration.

A historical approximate inventory of user libraries on November 21, 2026 (using distribution defaults only for missing fields) found 112 source positions and 1,988 characters: 58 command phrases, 32 event responses, 3 Jarvis replies and 19 remarks. Language lists were approximately paired by position; this is neither a final library of originals nor an exact count of unique texts. An entire set of this size may provisionally require about 10–30 thousand input and output tokens for multiple language/gender variants, including instructions and structure. This is a rough estimate, not a tokenizer measurement or a percentage of a subscription; reasoning tokens and repeated corrections can increase it. An inventory without line contents is in `logs/phrase-transformation-inventory.json`.

Standalone diagnostics from November 21, 2026 test one already installed Ollama model for lines and short conversation. Test texts and instructions are separate in `data/local-llm-evaluation.json`. Standalone diagnostics leave Mika's settings, libraries and history unchanged.

Ollama must be running at `127.0.0.1:11434` and the model must already be installed. Use `ollama list` for its exact name. Diagnostics download nothing, install no dependencies and do not switch to ChatGPT; models marked as remote in Ollama metadata are rejected. Let other requests to the same model finish first: the test unloads it afterward.

```powershell
.\.venv\Scripts\python.exe scripts/check_local_llm.py --model gemma3:4b --output logs/local-llm-gemma3-4b-cpu.json
.\.venv\Scripts\python.exe scripts/check_local_llm.py --model gemma4:12b --output logs/local-llm-gemma4-12b-cpu.json
.\.venv\Scripts\python.exe scripts/check_local_llm.py --model llama3:8b --output logs/local-llm-llama3-8b-cpu.json
.\.venv\Scripts\python.exe scripts/check_local_llm.py --model qwen3.5:4b --output logs/local-llm-qwen3.5-4b-cpu.json
```

The default requests CPU operation (`num_gpu: 0`), a 4096-token context and at most 256 response tokens. Models declaring the `thinking` capability use `think: false` for these short tasks; the report records this option. Other models receive no such parameter. Add `--gpu` and a different output filename for comparison with GPU enabled. Between tasks, the model is retained for at most one minute; after testing it is explicitly unloaded, including an attempt after errors. Unloading is verified. Reports contain time to first text, total response time, loading time, generation speed and Ollama allocation snapshots. These do not measure peak process RAM or system-wide VRAM; concurrent STT/TTS operation requires separate measurement.

The suite tests English-to-Czech translation for both speaker and addressee genders, reverse translation, `{user}` and `{reminder}` variables, Mika's personality, conversation continuity and acknowledgment of unavailable light controls. Automated checks compare JSON and exact variable preservation, including occurrence counts. Czech, meaning, gender, humor and truthfulness require human judgment; successful script completion does not confirm model quality. Truncated responses are marked. Outputs stay in `logs/` and are not applied automatically.

The same suite with user-added `gemma3:4b` (Q4_K_M) on CPU: six responses took 5.16–8.72 s; warm time to first text was 1.46–2.92 s. Ollama reported 2.89 GB allocation and zero VRAM. All conversions had the expected JSON, but only two of three preserved variables: the first changed `{user}` to `{uživatel}`. Gender matched the request, although “ty měla pravdu” is grammatically incomplete. Conversation retained the cactus name and Mika's feminine gender; the joke exceeded two sentences and the model falsely claimed to switch off a light despite instructions explicitly excluding tool access. No response was truncated and the model unloaded afterward. Czech appeared more natural than earlier models in this small sample, but conversion reliability and action claims remain unconfirmed. Report: `logs/local-llm-gemma3-4b-cpu.json`; concurrent voice operation was not measured.

The same suite with user-added `gemma4:12b` (11.9B, Q4_K_M, thinking disabled) on CPU: six responses took 13.60–32.00 s; the first included 14.97 s loading. Warm time to first text was 4.54–8.99 s. Ollama reported 6.40 GB allocation and zero VRAM. All three conversions preserved JSON and variables, but the male-speaker/female-addressee conversion returned Polish instead of Czech (`target_language: cs`). The other conversions preserved meaning; the first Czech text used the less natural “že jsi se vrátil”. Conversation retained the cactus name and feminine gender, correctly acknowledged unavailable light controls and used masculine forms for the user. The first two replies exceeded two sentences and contained Czech errors (“se s tebou můžu povídat”, “k tvým domácím zařízení”). No response was truncated and the model unloaded. This small sample improved acknowledgment of unavailable actions compared with Gemma 3 4B, but did not confirm reliable Czech conversions. Report: `logs/local-llm-gemma4-12b-cpu.json`; concurrent voice operation was not measured.

Repeating only the failed sentence with `target_language` changed from `cs` to `Czech` returned Czech and preserved JSON and variables, but contained the incorrect form “mělaš pravdu”. It took 30.13 s including 12.30 s reloading; the model then unloaded. This single attempt demonstrates sensitivity to language naming, not a general fix. Modified dataset: `test-output/local-llm-gemma4-language-name.json`; report: `logs/local-llm-gemma4-12b-cpu-language-name.json`.

The first run with already installed `llama3:8b` (Q4_0) on CPU: six responses took 6.87–23.03 s; Ollama reported about 5.32 GB allocation and 0 B VRAM. All three conversions preserved variables and valid JSON; no response was truncated. The model remembered the cactus name, but made Czech gender errors, used unnatural wording and an English word in its joke. This small sample did not establish suitability for automatic preparation of Czech lines. Unloading was verified. Report: `logs/local-llm-llama3-8b-cpu.json`.

The same suite with user-added `qwen3.5:4b` (Q4_K_M, thinking disabled) on CPU: six responses took 5.47–11.31 s; warm time to first text was 2.36–3.10 s. Ollama reported 3.15 GB allocation and zero VRAM. All three conversions preserved JSON and variables; none was truncated. Czech translations nevertheless had gender and meaning errors (“Rád jsem tě viděla zpět”, “Byl jsi chybou!”). Conversation retained the cactus name but initially addressed the user by that name; the first response exceeded two sentences. Unavailable light controls were acknowledged correctly. The model unloaded afterward. Results show lower memory requirements without establishing reliable Czech conversion or personality. Report: `logs/local-llm-qwen3.5-4b-cpu.json`; speed comparison is indicative only, using a small sample with different response lengths and no concurrent voice measurements.

An additional attempt with the same three conversions and more detailed Czech instructions, including examples, did not reliably fix the issues: the model mixed formal and informal address, returned slash-separated gender alternatives, addressed a woman with masculine forms and once returned a different JSON schema without `text`. Responses took 11.95–13.72 s and the model unloaded again. This was a targeted prompted attempt, not an independent test of new sentences. Dataset: `test-output/local-llm-qwen-cs-instructions.json`; report: `logs/local-llm-qwen3.5-4b-cpu-cs-instructions.json`.

Technical references: [Ollama Chat API](https://docs.ollama.com/api/chat), [loaded model information](https://docs.ollama.com/api/ps). Run offline diagnostic checks with `.\.venv\Scripts\python.exe -m unittest tests.test_local_llm_probe -v`.

## Current implementation

Status on November 25, 2026. Mika supports conversation through ChatGPT or Ollama, a shared work window for dictation and photos, and optional Codex limit monitoring. Presence detection, custom pedestals, optional voice component management and restoration after resource saving are also available.

- Conversation history, backups, automatic source-linked summaries and explicitly managed memories are implemented.
- Topics, background batch classification and summaries with auxiliary request limits, paginated history and manual bulk management are implemented.
- Message and conversation deletion is soft and retains attachments; separate permanent cleanup displays the message count and requires confirmation.
- Exact local commands run without a model; optional model tools interpret flexible event, music, dance and memory requests in the normal conversation request.
- Response emoji mappings are editable, including facial expressions, built-in gestures and uploaded VRMA animations, with animation previews in the editor.
- Avatar lighting profiles, directional shadows, brightness, shadow strength and FPS controls are available. Spatial environments remain deferred.
- Piper and XTTS voice selection, model downloads, streaming speech and separate Czech/English listening-test resources are available.
- The vocal reaction library provides collapsible named groups, batch upload, original/conversion previews, deletion and event assignments. Source selection follows Mika's gender; missing conversions use the original.

Remaining implementation, reported bugs and agreed extensions are tracked in [FUTURE_WORK.md](FUTURE_WORK.md).

## Archived experiment: bidirectional ChatGPT bridge

Experiment closed on November 17, 2026: the user confirmed bidirectional conversation, local speech,
context retention, dancing during conversations, and Google Calendar connected only in ChatGPT.
This approach will not be adopted for normal use because initial setup is complex and the plugin panel
must be opened and armed in the relevant conversation. The prototype and tests are retained;
further development is deferred. Results and reproduction steps are in the [experiment protocol](docs/CHATGPT_BRIDGE_PROBE.md).

Start normal Mika through `start.cmd` or `.\.venv\Scripts\python.exe -m mika.server --open`.
It uses its existing ChatGPT API requests and sign-in; no plugin or tunnel is required.
The experiment is exposed only when `--chatgpt-bridge-probe` is explicitly provided.
Occasional context sharing can use manual insertion of a reviewed ChatGPT summary into Mika's memory.
This variant has no plans for automatic synchronization or history import.

## Project structure

Application Python modules live in `mika/`; run the server from the project root with `.\.venv\Scripts\python.exe -m mika.server --open` or `start.cmd`. `web/` contains the browser interface, `data/` editable content resources, `scripts/` maintenance and diagnostic tools, and `tests/` automated tests. Distribution defaults remain in `config.defaults.json`; user data stays in `.local/`.

The conversation page and popups are in `web/index.html`. At startup, `web/settings.html` loads
into the Settings dialog. Styles in `web/styles/` load directly without compilation.

Saved test output and diagnostic logs belong in `logs/` in the project root. This directory is ignored by Git; non-log test artifacts remain in `test-output/`. The application writes runtime messages to the console; resource-saving transitions are also persistently recorded in `logs/resource-saving.jsonl`.

## Desktop prototype: companion on the desktop

**Working development variant confirmed by the user on November 19, 2026.** After
joint testing and subsequent fixes, the user confirmed that the desktop companion
works as expected. This variant remains the basis for further development; controls
still need refinement. Confirmation of everyday use does not complete distribution
packaging or comprehensive validation of devices, monitors and prolonged operation.

**Current direction agreed on November 19, 2026:** prioritize everyday use, GUI and
control refinement, and especially the entire settings experience. Further expansion,
including desktop window and icon awareness, remains deferred; FUTURE_WORK.md records the ideas.

The first Windows development version uses Electron and the existing Python backend. In a prepared
checkout, run `npm ci` and `npm run setup:desktop` once, then `start-desktop.cmd` or `npm run desktop`.
The `start-desktop.cmd` launcher hands startup to the windowed Python executable and exits immediately; a console may flash briefly. Mika keeps running independently. Launcher errors appear in a dialog, and desktop process output is saved to `logs/desktop-launcher.log`. The `npm run desktop` command retains its terminal for development diagnostics.
The separate `setup:desktop` step downloads the pinned Electron runtime. A Python environment
prepared using the regular installation procedure is still required; this is not yet a clean-machine installer.
Close the regular browser Mika and its server first to avoid running two assistants against the
same data. Desktop mode uses the existing settings, history, models and custom assets; its embedded
browser profile and device permissions are separate. The desktop wrapper supports named
microphone, camera and audio output lists for the main local application page. After updating
the desktop permission checks, completely quit and restart the application. When the desktop wrapper
was selected, the pywebview documentation did not list support for transparent windows on Windows.

Run `node scripts/check_desktop_media.cjs` to check permissions in actual Electron: it uses a
synthetic microphone and camera to verify device lists and opening and releasing both stream types.
The `--legacy` option reproduces the original device-list denial. The `--hardware-list` option
only counts actual devices without opening a microphone or camera stream; saved diagnostic
output belongs in `logs/`. The development check listed 8 microphone inputs, 2 cameras and 10 audio outputs.

- The top **Desktop companion** button switches the same window to a transparent character;
  **Window** restores the complete interface. Switching does not restart the page, conversation or voice tasks.
- Drag the left part of the top bar bearing the Mika name to move the window. **Top** toggles
  always-on-top behavior, and **Clicks** passes clicks outside the character geometry and controls.
  Transparent texture areas inside the geometry may still capture clicks. Character double-clicks
  remain available. With Clicks enabled, the camera is locked. Disabling Clicks unlocks the same
  controls as the main window: left drag orbits, right drag pans and the wheel zooms. Toggling
  Clicks does not itself reset the view; the initial companion framing is full-body.
- Image backgrounds, decorative frames, floors, pedestals and the cast floor shadow are temporarily
  hidden in companion mode. Returning preserves the original settings. The status bubble and
  microphone indicator remain visible; the toolbar does not auto-hide in this prototype.
- The tray icon provides the main window, companion mode and quitting. Minimizing does not quit;
  double-click the tray icon to return. The close button quits the app and its owned backend.
- The backend uses an available local port and writes operational output to `logs/desktop.log`.
  Closing desktop requests orderly backend shutdown including voice processes. Launching the same
  desktop again activates the existing window. Its technical profile is in `.local/desktop-profile/`.

Both modes can be resized by dragging any window edge or corner. Custom handles preserve
transparency and remain interactive with Clicks enabled. The minimum size is 360 × 240 points
(or a smaller available work area); resizing stays within the work area of the monitor where
the drag started. Maximizing remains disabled. Default dimensions and options live under `desktop` in
`config.defaults.json`; custom values belong in the matching section of `.local/config.json`.
Top/Clicks toggles last until application exit without rewriting saved configuration. A bright button with ✓ means on; a neutral button with ○ means off. The tooltip also spells out the current state. Window
positions are retained between modes during one run and constrained to an available monitor's work area.

Multiple monitors and mixed DPI, games and prolonged voice operation require further practical
validation. Packaging, automatic updates, automatic startup and complete optional voice installation
validation remain future work. Browser startup through `start.cmd` remains available.

## Code formatting

Install the pinned development tools from the project root:

```powershell
npm ci
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
```

`npm run format` formats project-owned JavaScript, HTML, CSS and Python, including scripts and tests.
`npm run format:check` checks formatting without changing files. The web and Python commands are also
available separately as `format:web`, `format:web:check`, `format:python` and `format:python:check`.
The Python commands use the project's Windows virtual environment.

Prettier uses `.prettierrc.json`; Ruff uses `ruff.toml` and runs only as a formatter. Both target
100-character lines, with two-space web indentation and four-space Python indentation. No linter is
configured. Generated bundles in `web/vendor/`, external assets, editable content data and local user
data are excluded. Formatter versions are pinned in `package-lock.json` and `requirements-dev.txt`.

For ordinary edits, format only the changed files with `npx prettier --write <files>` or
`.\.venv\Scripts\python.exe -m ruff format <files>`. Editors can use these same formatters on save;
`.editorconfig` supplies basic indentation and line endings. Follow `AGENTS.md` when adding code.

## Recording tests and diagnostics

- **Settings → Microphone → Test recording:** manual recording up to 60 seconds, microphone level and clipping indication, sample/reference sentence, playback and WAV download. Stop continuous listening before recording.
- **Settings → Speech to text (STT) → Transcription test and comparison:** transcribe the same recording with different models, CPU/GPU and VAD settings; compare transcripts, model loading and transcription times, RTF and approximate word error rate against an expected transcript; export results as JSON. The most recent accepted voice recording is also available for playback, WAV download and comparison after listening is stopped.
- **Settings → Music analysis → Music diagnostics:** input level, BPM, tempo confidence/status, onset and frame counters, analyzed duration, energy and frequency bands. Start/stop analysis controls remain available in the same section.
- **Bubble over the avatar at the bottom left:** current avatar state and the most recent body part hit by double-click. Double-click animation triggers continue to work.

Turning off **Enable speech recognition** stops listening and manual transcription, terminates the
Whisper process and releases the model from memory. Turning it back on reloads the selected model
from disk if it has already been downloaded. Turning on **Enable voice playback** prepares the
selected voice. Turning it off stops playback and synthesis for replies, events and notifications
and releases the Piper or XTTS model from memory. **Automatically read response text aloud**
controls automatic reading of replies.

Avatar diagnostics appears directly in the preview; other diagnostics remain in Settings. Close Settings to watch the avatar; music analysis continues while the page stays visible.

Closing Settings defers live diagnostic painting for music, microphone levels, avatar music status, resource status and voice preparation until the window opens again. Only the latest pending values are retained. Hidden memory and summary views do not refresh from chat events. The idle manual microphone meter stops sampling until Settings opens; recording still collects audio-quality statistics. Music analysis, dance, continuous listening, downloads and voice preparation continue independently of these displays.

## Response latency

Connecting the microphone under **Settings → Microphone → Test recording** or enabling continuous listening starts optional background loading of the
selected recognition model on the selected device. Only already downloaded weights are used; missing models
are downloaded by the normal transcription request. Loading overlaps with microphone setup and speaking.
An early transcription waits for the same model lock; active inference cannot be replaced by preloading.
Preloading does not create a transcription job or overwrite its result. The model remains cached until the server
stops or another model/device is selected; a page reload alone does not unload it.

Transcription completion is checked every 100 ms in both modes, and incoming LLM text every 150 ms while answering
(plus local request/render time). This removes polling delay without changing recognition accuracy or the selected LLM.
The end-of-question pause remains configurable at 1–3 seconds. Shortening it can split a question at a natural pause.
Browser location can wait up to 8 seconds before submission; web search and Home Assistant tool calls can add further
network/model work. LLM first-text and total timings are shown separately from recognition loading/transcription timings.

Verification: `python -m unittest tests.test_recognition_prepare tests.test_backend tests.test_stt_quality tests.test_languages`,
`node tests/test_recognition_prepare.cjs`, `node tests/test_listen_frontend.cjs`.

## Czech and English

The **Languages** section in conversation Settings provides separate interface and
conversation language choices. Speech recognition can follow the conversation language, use Czech or English
explicitly, or detect the language automatically. An explicit language is recommended for short commands.
Changing the conversation language stops listening and clears the speech queue; enable listening again afterwards.

Each language retains its own assistant address, start and end phrase, voice and animation commands. Czech values are preserved. English defaults are `Hello Mika` and `Goodbye Mika`, with commands such as `Mika bow` or `Mika wave`. The event reaction editor edits commands for the selected conversation language; custom names, descriptions, chats and entered text are not translated automatically. The conversation language controls replies; an explicit language request in the question takes precedence.

### Editable wording and ICU templates

Remark, event reaction and Jarvis response editors display only the current **Conversation language**. Switching loads the other saved version without overwriting custom text or empty values. A new remark can be saved in one language only. An empty version means silence, without falling back to the other language.

Two language versions are stored, rather than separate gender sets. Text may be plain or use named ICU variables and nested `select`. Gender variables are `assistantGender` and `userGender`; branches are `female`, `male` and required `other`. User and assistant gender offer only male and female. The `other` branch is a technical copy of `male`, not a third gender; identical masculine and feminine forms are stored without branching. Other ICU types such as `plural`, number or date formatting are unsupported. `{assistant}` and `{user}` insert names; `{reminder}` inserts due reminder text. Quote literal braces with apostrophes, for example `'{user}'`. Variable values are not evaluated again as templates.

For example, enter one response on a single line:

```text
{assistantGender, select, female {Jsem připravená.} male {Jsem připravený.} other {Jsem připravený.}}
```

A gender template shows a preview below its field using current settings. Gender is also evaluated locally during playback, command recognition and command help generation. Put each randomly selected alternative on its own line, with its entire ICU template on one line. Trigger templates may contain up to 1000 characters, but every evaluated gender variant must be at most 80 characters and must not conflict with another event.

In **Languages**, **Regenerate other languages** uses saved texts in the current language as the source and prepares the other language using the selected model. This includes event triggers and responses, remarks, Jarvis responses and language-specific assistant addresses. Sources are preserved; the target language is replaced, including manual edits. An empty source clears its target. Save or cancel a remark draft first. For Czech, the model supplies only female and male assistant/user forms (four combinations). The application builds ICU branches from differences and combines identical forms into plain text. This is only the conversion response format: configuration retains two language templates. Users do not need to fill gender variants manually.

Before starting, the interface shows source text and character counts; during preparation it shows progress and **Cancel generation**; afterward it shows reported token usage when supplied by the service. Requests use the same selected model as conversation, batches of at most 25 texts, no conversation history and no tools. Syntax, identifiers, alternative counts, lengths, variables and command collisions are validated before saving the whole set. Review language quality in the editor. Errors or cancellation preserve saved texts; editing texts or changing the source language during preparation prevents overwriting newer settings.

Responses use a strict schema; intermediate model output is not merged with the final result. If a batch fails format or variable validation, only that batch is retried, at most once. Completed batches are saved separately in `.local/message-translation-progress.json` and reused on the next run if texts, related settings, model and instructions are unchanged, including after restart. Incomplete translations are not active application texts; these are replaced only when the valid whole set is saved. Success removes the progress file. Cancellation or errors preserve active texts and completed work for another attempt. Resumption shows the reused item count; reported usage includes previous attempts for this incomplete set.

Identical trigger phrases within one event are merged in the target language; source alternatives are retained. The same command cannot be saved for different events, including collisions in only one gender branch. Such commands are repaired automatically through a separate request to the selected model with the relevant functions and other commands as context, at most two repair rounds and still at most 25 texts per batch. Other prepared translations are not translated again. Repair requests count toward reported usage. Unresolved collisions identify the affected events and preserve original data.

The counter measures processed source items. Once full, a separate validation and saving stage follows, or collision repair; only the completion message confirms success. Success also reports the number of merged identical command variants, when applicable.

**Restore previous texts** restores the set before the last successful regeneration, including after restart. The backup is `.local/message-translation-backup.json`. Restoration is rejected if texts have since been edited, protecting those edits. Switching language or gender never starts translation; saved templates work without the model. Conversion instructions are separate in `data/message-translation.json`.

**Verified on November 22, 2026:** all 119 items were converted successfully using selected model `gpt-6-luna` and saved into the active Mika instance. Results were checked through the API and `.local/config.json`; English sources were preserved and the previous set remains restorable. Jarvis's sentence now contains ICU and evaluates to “A jak bych to mohla udělat?” with feminine gender. Data validation, command collision repair, final structured response handling and resuming completed batches after errors are implemented. The successful run used 5 requests and 35,592 reported tokens; two live verification runs together used 10 requests and 50,447 tokens. These are measurements for this set, not estimates for future conversions or subscription percentages. Structural checks do not guarantee naturalness, style or preservation of every line's meaning; review results in the editor and during use.

**Removal of neutral and automatic gender, November 22, 2026:** settings, generation, voice reference selection and local evaluation use only male and female. Saved gender templates migrate locally on load without an LLM: feminine and masculine forms are preserved, `other` becomes a copy of the masculine branch and identical forms merge. For example, `{userGender, select, female {Nesouhlas} male {Nesouhlas} other {Nesouhlaste}}` becomes `Nesouhlas`. Legacy automatic or neutral choices become male for the user and female for the assistant; explicit gender choices are preserved. Local configuration was migrated: 36 templates changed, including 24 simplified to plain text. All items retained identical old and new results for all four gender combinations. Original configuration is backed up in `.local/gender-migration-backups/` before writing. Empty values, names and other manual edits are preserved. The old translation backup remains available; restoration also migrates its templates. Incomplete batches in the old format are not reused because the schema and instructions changed. Migration was verified with targeted Python regression and HTTP tests and all 128 JavaScript test files. New live generation and listening were not part of migration verification.

Additional voices, including `en_US-lessac-medium`, can be downloaded through the voice library from the official
[Piper voices repository](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/lessac/medium).
Terms for the source voice data are linked from the
[Lessac model card](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/lessac/medium/MODEL_CARD).
Audio is generated again for each replay and is not stored in chat history.

Interface text lives in `web/locales/cs.json` and `web/locales/en.json`.
Both catalogs use the same English keys, such as `Languages` or `Waiting for “{0}”.`;
values contain the translation for that language. Contextually distinct messages have separate keys even
when their English wording is identical. `{0}`, `{1}` represent variables. Reference new translations by
English key. Implementation labels, errors, comments and model instructions use English.
Legacy Czech messages are still resolved through Czech catalog values without a separate key list.
Czech recognition examples, voice commands and abbreviation rules remain language data. The translation layer skips message content, custom names, input values and transcripts.

## Backing up source code with Git

The repository contains source files, tests, documentation and prepared web bundles, including the fallback avatar.
Local sign-in data, settings, conversations, attachments and custom avatars in `.local/` are excluded from Git.
So are `.venv/`, `node_modules/`, downloaded `models/`, temporary output and `.env` files.
Use the separate data backups described below for settings and conversations. For an off-computer backup,
copy both the daily ZIP and `backups/objects/` to another storage device. Sign-in credentials are not included.

Save a new code revision from the project directory with:

```powershell
git status
git add .
git commit -m "Describe the changes"
git push
```

`git status` shows changes, `commit` saves a local revision, and `push` uploads it to the configured private repository.
Earlier commits remain in history. On another computer, first use `git clone` into a new directory,
then follow the installation steps below. Prepared web bundles are included in the repository;
Node.js is only needed to rebuild them or run JavaScript tests.

## Local tool diagnostic (Home Assistant preparation)

Run from the project root:

```powershell
.\.venv\Scripts\python.exe scripts/check_local_tools.py --live
```

The diagnostic uses the saved **Sign in with ChatGPT** connection and subscription limits for up to three
synthetic requests. It selects the saved `chatModel`, or the first available model if none is saved;
`--model MODEL_ID` overrides this. Finish any active Mika response before running it. Credentials use
the existing Windows protection and normal token renewal; they are never printed.

It checks a real call to a namespaced test thermometer, validates the tool name and empty arguments,
returns a synthetic temperature and fresh random receipt, and checks both in the model's answer.
It also checks a general question without tool use. Unknown tools, incomplete responses, or invented
success fail the diagnostic. Only the model and check results are printed. No chat history, profile,
attachments, or HA data are sent; no conversation is saved and settings are not changed.

Success confirms function-tool execution for the tested account/model, not an actual HA connection.
The local MCP integration described below uses this client-executed function mechanism.

The sign-in route supports namespaced function/custom tools, but not hosted MCP/connectors:
[official limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations).
Offline tests: `python -m unittest tests.test_local_tools_probe -v`.
Live verification on November 7, 2026 with `gpt-6.1-sol`: all three checks passed; HA was not contacted.

## Google Calendar and Tasks with Google Personal Mode

In **Settings → Integrations → Google Calendar and Tasks**, open **Google Personal Mode**.
In Google, choose your personal project, create a **Desktop app** client and download its JSON.
Select the file in Mika, click **Connect Google account** and open **Sign in with Google** in
your browser. Grant read access to calendars, calendar events and tasks.
[Google setup guide](https://developers.google.com/workspace/guides/workspace-cli#quick_setup_personal_mode)

**Check Google access** loads available calendars and task lists. Select the sources Mika should
use and click **Save Google sources**. An empty selection leaves all sources disabled. Select the
sources again after reconnecting the account.
If Google denies access, check whether the Google Calendar API and Google Tasks API are enabled in
your personal project. Mika encrypts the client configuration and refresh token for the current
Windows user. **Disconnect Google account** removes the local token and asks Google to revoke
access. The client configuration is kept for the next connection.

Set **Calendar refresh interval** to 30 seconds or 1, 5, 10, 30 or 60 minutes. The default is one
minute. Mika also fetches calendars when the backend starts and when the selection changes.
Opening **Upcoming Google events** loads events from the selected calendars for the next 29 days.
It shows the start and title of events, including all-day events and events without reminders.
For timed events, Mika uses event-specific reminder offsets or the calendar defaults. It delivers
them like local reminders, as speech while the page is open or as Windows notifications, according
to the existing settings. If fetching fails, Mika waits for the next successful fetch. If several
reminder times passed meanwhile, it delivers the most recent one as long as the event has yet to
start. A zero-minute reminder is delivered at the event start with a one-minute tolerance.

The client can fetch incomplete tasks due today or overdue. The daily agenda, including all-day
events, and task notifications are still planned.

In a typed or spoken conversation, ask about selected calendars with questions like **“Mika,
what's on my calendar tomorrow?”** or **“What's on my calendar on December 3?”** ChatGPT and local
Ollama models with tool support receive results for the requested day from the local MCP tool
`list_calendar_events`. This works beyond the preview window, includes all-day events and uses
your time zone unless you specify another one. When you use ChatGPT, event titles and times are
sent to the model as context for its answer. The `/mcp` endpoint runs on the local backend and
requires its access token.

Mika handles direct questions like **“What's on my calendar next week?”** locally through MCP.
It calculates the Monday-to-Sunday boundaries using the device time and builds the answer from
all retrieved days. The `list_calendar_events_in_range` tool is also available to the model for
other ranges of up to 31 days.
Mika calculates dates for common relative periods. The `list_relative_calendar_events` tool
accepts a direction, unit and count for days, weeks and weekends within a 31-day span. “The next
three weeks” start next Monday, and each weekend covers Saturday and Sunday. Asking about both
weekends returns two separate groups.

## Home Assistant over local MCP

Mika includes a local Streamable HTTP MCP client. The model chooses home tools during ordinary typed or
voice conversations; no special phrase or home mode is required. General questions can be answered without
tools. This does not require a ChatGPT plugin, public HA address, OpenAI tunnel, or separate OpenAI API key.
The computer running Mika must reach HA over LAN or Tailscale. Speech recognition and synthesis remain local.
With ChatGPT, OpenAI processes tool definitions, arguments and returned home data. With a local Ollama
model, these data are processed locally. Both use the same connection in **Home Assistant** settings.
For Ollama, choose a local model whose `ollama show <model>` lists the `tools` capability.

1. Enable the official **Model Context Protocol** integration in HA and expose the intended devices to Assist.
2. In your HA user profile, create a **long-lived access token** for a user with access to those devices.
3. Restart Mika after updating dependencies (`.\.venv\Scripts\python.exe -m pip install -r requirements.txt`),
   reload the page, and open **Settings → Home Assistant** on the conversation page. Enter your actual HA base address (including the port when needed) and the token.
4. Select **Enable Home Assistant tools in conversations**, then **Save connection** and **Test connection**.
   Testing initializes MCP and lists tools; it does not operate a device. Save edits before testing again.
5. Ask for a temperature first, then try one light and a follow-up such as “Dim it to half brightness.”
   Actual capabilities depend on the tools and devices HA exposes. Ambiguous requests should prompt a question.

The address is normalized to `/api/mcp/assist`; broader administrator tool sets are not supported here.
HA must support this endpoint. Authentication is a bearer token, not OAuth. HTTP JSON and SSE responses,
session headers, protocol negotiation, and paginated tool catalogs are supported. Legacy HTTP+SSE endpoints
are not. The token is stored in `.local/home-assistant.dpapi`, protected for the current Windows user,
excluded from application backups and Git, and never returned to the browser or model. An empty token field
keeps the saved token; changing the address requires a new token. Remove connection deletes the stored file.
After restoring a data backup or moving computers, configure the connection again.

Settings apply to the next question. Home commands can execute immediately, including commands sent
automatically by voice mode. **Stop all** prevents subsequent tool calls but cannot undo an action already
submitted. A failed or interrupted action may have completed: inspect the device before retrying.
The client does not retry failed actions. It validates tool names and JSON Schema arguments, limits each
answer to six model rounds and twelve calls, and refuses redirects. If discovery fails, general conversation
remains available and the model is told that home access is unavailable.

MCP sessions and tool catalogs are prepared in the background at server startup and after connection settings
are saved or tested. Questions reuse the prepared session without waiting for discovery. While a connection
is still being prepared or is unavailable, general chat proceeds immediately with home tools marked unavailable;
home commands are not queued for later execution. Ask again once the connection is ready.
Catalogs refresh in the background after five minutes when another question arrives. Failed discovery has a
five-second retry backoff; a subsequent question starts another background attempt. Connection changes discard
the cached session. A failed turn discards its session without replaying any device action. Saving or testing the
connection forces a fresh background discovery. Device states and tool results are never cached.

With ChatGPT and home tools available, text explicitly labelled `final_answer` by the model streams immediately,
unless that model round has already requested a home tool. Intermediate `commentary` messages are hidden
and excluded from the saved answer. Tool-round text remains buffered until the tools finish and the model
produces its final response. Models that omit message phases keep the buffered behavior. Cancellation and
terminal-success checks still apply; a home call arriving after streamed final text is rejected without execution.

Read-only lookup errors are returned to the model so it can explain a missing entity or correct a filter;
errors from device-changing tools still stop the answer without retrying. ChatGPT also accepts completed message items and final
text events when text deltas are absent. An empty ChatGPT answer permits one bounded
continuation; after a home tool has run, that continuation disables tools and only composes the final reply.

A local Ollama model with tool support first selects a tool from the combined catalog of Home Assistant
and available Mika actions. For selection, it receives the current question and a short context. For
lights in a room, it sets `area` to the base form of the room name and `domain` to `light`.
With tools available, Ollama passes text on after a completed round without tool calls. Tool preambles
are not spoken as completed actions. Tool exchanges and reasoning remain within the current answer.
Saved history contains the final answer. Follow-ups use that text and can query current home state again.

Verification: `python -m unittest tests.test_home_assistant -v` and `node tests/test_home_assistant_ui.cjs`.
Automated tests use a local simulated MCP server; a real HA connection still needs the user's address/token.
On November 7, 2026, the production tool loop was also verified with the real `gpt-6.1-sol` model and
a local SSE MCP simulator: exactly one simulated light command and a final answer succeeded, without contacting HA.
[Official HA MCP documentation](https://www.home-assistant.io/integrations/mcp_server/).

## Starting the app

Only one server instance can listen on a port. Stop the old server with Ctrl+C before starting an updated version; otherwise the browser can receive new page files alongside settings cached by the old process. Startup rejects an occupied port before loading storage.

1. For the first installation, run `setup.cmd` (Python 3.13 and internet access required). The base installs Piper with the Czech female Kasandra voice and the English female Amy voice (both medium); it does not install STT, XTTS or CosyVoice.
2. Run `start.cmd`. It opens http://127.0.0.1:8765/.
3. For voice input, install STT in **Settings → Voice components**. On first installation, you can alternatively run `setup_stt.cmd` and restart Mika. Allow microphone access in Edge / Chrome, select your headset and click **Connect microphone**. Typed conversations and Piper speech work without STT.

STT libraries are installed separately in `.local/stt-venv` from `scripts/stt-requirements.txt`.
The first transcription downloads the selected Whisper model into the existing `models/huggingface` cache;
offline use requires this initial download. `setup_stt.cmd` can be rerun after a failed installation.
Components can now also be installed, repaired and uninstalled in **Settings → Voice components**; see below.
`recognitionRuntime` in `.local/config.json` overrides `config.defaults.json`: `pythonPath` selects the
STT interpreter and `allowLegacyEnvironment` defaults to `true` to preserve existing installations using
Whisper in `.venv`. Set it to `false` to require the separate runtime; an explicitly empty `pythonPath`
disables STT without falling back. Existing environments, models, settings and saved vocal sounds are
preserved. Updating `requirements.txt` does not uninstall old STT packages or reclaim their disk space.

### Optional voice component management

**Settings → Voice components** has separate cards for Whisper STT, XTTS and CosyVoice sound conversion. They show runtime/model presence, approximate download and installed sizes, required free space, and measured disk space used by environments and retained models. Estimates are planning reserves, not independently measured complete installations of every optional engine; the catalog is in `data/components.json`. Disk allocation counts hard links once within each folder. Sharing with another cache can reduce the space actually reclaimed by uninstallation. Sizes are measured in the background on first opening, after an operation and after manual refresh. CosyVoice additionally reports helper and cache space beyond the environment: it subtracts environment allocation from combined storage, so shared hard links are not counted again. New installations share a retained pip cache in `.local/component-cache/pip`.

**Install component** or **Repair or retry installation** starts one background operation. The interface streams installer stages and output; verified XTTS model downloads also report downloaded bytes. When an installer does not report exact bytes, the indicator remains indeterminate. Full logs are in `logs/component-*.log`; the latest operation state in `.local/component-operation.json` lets a restarted server report an interruption and offer retry. In-app STT installation includes the default Whisper model; standalone `setup_stt.cmd` still installs only its environment. Free space is checked before installation. Concurrent voice processing, sound preparation or model downloads prevent environment changes; typed conversation remains available.

**Uninstall environment** removes only the default managed `.local/stt-venv`, `.local/xtts-venv` or `.local/cosyvoice/venv`. It retains models, CosyVoice source/cache, uploaded originals, completed sound variants and custom voice selections. It also disables the component through `componentManagement.disabled` in `.local/config.json`; successful installation enables it again. This prevents immediate automatic XTTS reinstallation or falling back to legacy STT in `.venv`. The default empty list lives in `config.defaults.json`; an explicit empty value is preserved. The main `.venv`, custom paths, shared environments and directory links are not removed through these controls. CosyVoice provides sound conversion here; this does not enable ordinary TTS integration.

**Validation status:** component management is implemented, and automated tests cover HTTP protection, progress and errors, retry, concurrent operations, retention of sounds and settings, and preventing automatic reinstallation of uninstalled XTTS. The clean base and synthesis with both voices are independently verified; see the measurements below. Complete fresh installations of all optional engines, manual visual inspection and operation after installation on a clean computer are not yet validated. Remaining work is tracked in [FUTURE_WORK.md](FUTURE_WORK.md).

### Clean base installation size

On November 17, 2026, a separate clean installation was built on Windows with Python 3.13.7, without STT/XTTS/CosyVoice, downloaded camera components, experimental data, personal settings or history. Server import and actual synthesis with both voices passed without optional engines.

| Part | File size | Disk allocation |
|---|---:|---:|
| Python virtual environment `.venv` | 177.72 MiB | 184.02 MiB |
| Kasandra medium and Amy medium | 120.87 MiB | 120.88 MiB |
| Entire measured base including the application | **313.07 MiB** | **319.83 MiB** |
| Host Python installation, counted separately | 145.10 MiB | 153.60 MiB |

The base plus the host Python used totals **458.17 MiB** of files. The virtual environment depends on that Python: this is not a finished standalone installer, a desktop-wrapper measurement or installation on a clean computer. Allocation is measured through Windows `FileStandardInfo`, accounting for hard links within each folder; sums across folders do not deduct possible sharing between them. Exact values and the versions actually installed are recorded in the [measurement evidence](docs/base-install-measurement.json). Reproduce with `.\.venv\Scripts\python.exe -m scripts.measure_base_install --directory test-output/clean-base-new`; the target must be a new directory and downloads require internet access. Artifacts go to `test-output/`, logs to `logs/`.

Libraries are in `.venv`, models in `models`. Setup does not modify global Python or the NVIDIA driver.
In the current workspace, libraries and the turbo model are already prepared; `start.cmd` can be used directly.
The server only listens on this computer; phone access is not supported yet.
Stop the server with Ctrl+C in its window. No separate installation of Ollama, Piper, FFmpeg or an avatar is needed.

## Avatar conversation and shared settings

Lighting can be switched immediately in **Settings → Avatar → Lighting style**. **Flat** preserves the previous lights exactly; **More dimensional** uses weaker overall illumination, a side key light and a subtle back light. The selection is saved on the server. Editable `settings.avatarLightingProfiles` in `config.defaults.json` defines the profiles (IDs, localized labels and lights); `.local/config.json` can override them through `values.avatarLightingProfiles` and select one through `values.avatarLightingStyle`. Profile lists replace defaults, including an explicit empty list; an unavailable selected profile produces no lights. Restart the server and reload after editing configuration. More dimensional uses overall light intensity 1, key intensity 2.2 and back light intensity 0.65. The **Cast shadows** select offers **None / From the left / From the right**. Left and right specify the light source side relative to the screen (shadows fall the other way), including when orbiting the view. They enable shadows between body parts and onto a transparent floor under the feet. The `avatarShadows` selection (`none` / `left` / `right`) is saved on the server and defaults to `none`. The first directional light casts shadows using a default 4096 × 4096 map (limited by GPU capabilities) and a shadow volume fitted to the model. Blended materials without alpha cutouts do not cast shadows, avoiding opaque silhouettes. Enabling shadows also strengthens shade-color contrast on surface MToon materials. The global **Shadow strength** slider (0–100%, default 55%) jointly controls body shade contrast, cast-shadow intensity and floor-shadow opacity; at 0%, these shadows are suppressed and authored shade colors are preserved. The global **Lighting brightness** slider (25–200%, default 100%) scales all lights in the selected profile while preserving their ratios. Both sliders update immediately and save on the server, without per-avatar settings. Brightness 100% and shadow strength 55% preserve the previous appearance. Brightness is stored as `avatarLightingBrightness` (0.25–2), strength as `avatarShadowContrast` (0–1). `settings.avatarShadowContrast` defaults to 0.55 (range 0–1; 0 preserves authored colors); override it through `values.avatarShadowContrast` in `.local/config.json`. This affects ordinary toon shading as well as cast shadows. Disabling shadows restores the original colors; outlines and other materials remain unchanged. Shadows may increase graphics load; assess their appearance visually on each model.

- The single conversation screen is at http://127.0.0.1:8765/. Old `/conversation` links redirect to `/`, preserving query parameters. A loading screen with a small animation hides the initial HTML until settings, controllers and the avatar finish initializing. Startup failures show an error and a reload button.
- The separate Laboratory page has been removed. All recording tests, transcription comparisons and diagnostics are available in Settings.
- Open **Settings** on the conversation screen and check the ChatGPT connection and microphone.
  Turn on **Automatically send voice questions** and **Automatically read response text aloud** as needed.
  Listening starts separately using its button; opening the page does not enable it.
- **Settings → Avatar** contains models, framing and position reset. **Avatar - animations** contains movement, camera tracking, expressions, stopping dance and the animation library. Assign triggers in **Event reactions**. Choose the mode and visibility under **Application settings → Visualization**.
- **Stop all** disables listening, stops speech and requests cancellation of an unfinished response.
- **Miko, stop** (the **Stop actions** system event) cancels reply generation, queued questions, speech and non-music animations. It keeps voice listening, music analysis and music dancing active. With microphone input paused during replies, use the typed command or enable listening while speaking. The farewell command remains separate.
  Send a text question using the button or Ctrl+Enter.

Set automatic sending and web search in **Settings → AI model and chat (LLM)** and speech playback in **Settings → Response voice (TTS)**.
The combined listening/chat/speech status and current address phrases appear in the top bar. Its icons control listening, notifications, side panels, settings and help. The chat icon
shows or hides both side panels together. In a narrow window, the visualization is at the top,
followed by the left panel and then the chat.
The player and download for the current WAV segment appear inside the corresponding answer.
Each answer also has **Play response**, which locally regenerates speech for its full text and explicitly
replaces current playback. This also works for saved answers after restarting; audio files are not archived permanently.
Automatic reading of multiple answers preserves the order of all their sentences. Chat rendering keeps the active
player attached to its answer.

Both screens save shared settings on the server in `.local/config.json`.

Distribution defaults are in [`config.defaults.json`](config.defaults.json), included in the repository root. Edit this file to change defaults without editing Python, JavaScript or rebuilding the avatar bundle; restart the server and reload the page afterwards. `settings` contains all shared preferences, language profiles and built-in animation rules; `device` contains browser-specific preferences; `animationRules` contains uploaded animation defaults; `server.port` controls the default port (`--port` takes precedence); `homeAssistant` contains initial connection options. Never put access tokens in this distributed file: use the protected Home Assistant connection form.

Saved values in `.local/config.json` (and browser storage for device preferences) take precedence. Only missing keys inherit defaults; `false`, `0`, empty strings and empty arrays remain explicit user values. Nested objects inherit missing fields, while arrays replace the default array. Defaults are not copied into user configuration during first-run initialization, so later changes also apply to existing installations wherever a preference has not been saved. To restore inheritance, remove the corresponding key from the saved configuration with the server stopped. Existing saved preferences remain unchanged. The defaults file must remain complete and valid; a missing or invalid file reports an error instead of silently using hardcoded values. Recording, music capture and sign-in are session actions and are never automatically started by restoring preferences. Listening starts automatically only when its startup preference is enabled.

Under **Settings → Microphone**, **Load microphones** briefly requests microphone access to reveal device names, then releases the temporary stream. Allow access in the browser if prompted. The list also refreshes when devices change or listening connects; the saved device selection is retained when available. Loading names does not start listening.

Under **Settings → Microphone**, enable **Start listening automatically on startup** to try starting continuous listening whenever the page opens. This preference is off by default. If browser permissions or audio restrictions prevent startup, use the listening button at the top.

Every successful listening start, including automatic startup, manual restart and resumption after resource saving, waits for an addressed question or an explicit start phrase. Starting the microphone never opens a conversation without an address or plays the greeting event. Previously saved automatic-conversation preferences are removed when the server loads the configuration.

Runtime preferences are editable in **Conversation, storage and performance**, in conversation Settings.
Context and backup retention are always visible; speech playback, network waits, browser location and attachments use collapsible groups.
Changes save automatically as individual overrides under `values` in `.local/config.json`; untouched options continue to inherit `settings` in `config.defaults.json`.
Restart the server and reload the page once after upgrading. Subsequent UI changes need no restart; new requests use them, and speech segment length is captured when an answer starts.

| Setting | Default | Allowed range |
| --- | --- | --- |
| `contextMaxMessages` · Previous messages sent to the model | 48 | 0–2000 |
| `contextMaxChars` · Previous conversation characters | 100000 | 0–2000000 |
| `backupRetentionCount` · Backup dates to retain | 7 | 1–365 |
| `speechLeadInMs` · Silence before each speech clip (ms) | 125 | 0–2000 |
| `speechChunkChars` · Long speech segment length (characters) | 320 | 80–4000 |
| `speechClauseMinChars` · Minimum clause length for speech (characters) | 24 | 0–4000 |
| `speechBufferTotal` · Total buffered speech clips | 8 | 1–32 |
| `speechBufferPerAnswer` · Waiting speech clips per answer | 2 | 1–16 |
| `chatTimeoutSeconds` · Chat response read timeout (seconds) | 120 | 5–600 |
| `homeTimeoutSeconds` · Home Assistant request timeout (seconds) | 20 | 1–120 |
| `locationHighAccuracy` · Request high-accuracy location | true | true / false |
| `locationTimeoutMs` · Location request timeout (ms) | 8000 | 1000–60000 |
| `locationMaxAgeMs` · Maximum cached location age (ms) | 30000 | 0–3600000 |
| `attachmentMaxFiles` · Files per question | 4 | 1–16 |
| `attachmentMaxFileMiB` · Maximum file size (MiB) | 5 | 1–20 |
| `attachmentMaxTotalMiB` · Combined file size per question (MiB) | 10 | 1–50 |
| `attachmentMaxTextChars` · Extracted text per file (characters) | 60000 | 1–500000 |
| `attachmentMaxTotalTextChars` · Extracted text per question (characters) | 100000 | 1–1000000 |
| `contextAttachmentMiB` · Attachment bytes in conversation context (MiB) | 20 | 1–100 |
| `contextAttachmentTextChars` · Attachment text in conversation context (characters) | 100000 | 1–2000000 |

Context includes complete question/answer pairs; setting either history limit to zero sends only the current question. This does not delete the archive.
Lowering backup retention removes older backup dates during the next successful backup, including the backup triggered by saving settings.
Speech buffers include the current clip in the total and only waiting clips in the per-answer count. Existing PCM is not modified when changing these options.
Chat timeout limits the time without incoming data. A response can take longer while data keep arriving. If Ollama sends no data within that time, Mika closes the connection and cancels the pending request. Home Assistant actions are not retried after a timeout.
Location settings apply to browser requests; location permission is still required and coordinates are not persisted.
Attachment per-file limits must fit in per-question limits, which must fit in context limits; the same validation runs in the UI and on the server.
Context attachment budgets include files from retained older messages. Lower the history window or start another conversation if old files exceed them.
Resource ceilings remain fixed in `runtime_options.py`; changing preferences does not bypass file-format checks or service/model limits. Size units are MiB (1,048,576 bytes).

Advanced microphone and STT tuning lives in the top-level `speechRecognition` section of `config.defaults.json`.

**Use saved speech for short commands** (`referenceAudio`, off by default) keeps the latest accepted sentence of at least `referenceMinWords` words (default 6, allowed range 5–30) and at most `referenceMaxSeconds` seconds (12). References are saved locally in `.local/recognition-references/`, separately for each actual microphone label and recognition language. They survive page reloads, closing/reopening the browser, stopping listening and restarting Mika. They do not expire; the old `referenceMaxAgeSeconds` setting is accepted for compatibility but ignored. A new qualifying sentence replaces the reference for that microphone/language, including when another speaker supplies it; there is no speaker identification or model training. For recordings up to `referenceTargetMaxSeconds` seconds (4), the page appends the sample after `referenceGapMs` milliseconds (350). Only words timestamped wholly inside the new recording enter routing; words crossing the boundary cause rejection. Target confidence is checked without borrowing stronger confidence from the reference. The original target duration controls command-context selection. Startup restores and resamples the matching saved WAV before listening begins. Invalid recordings and failed saves preserve the previous file; a storage failure is shown in the reference status while ordinary recognition remains available. Disabling the feature leaves saved references intact. Exact address matching is unchanged. When recording diagnostics are enabled, the submitted diagnostic WAV includes the appended reference and its boundaries/source ID appear in `options.reference` and `result.reference_audio`; page playback retains the original target. Persistent references are independent of the 30-record diagnostic rotation. `scripts/benchmark_stt_reference.py` compares original, prepended and appended audio under identical decoder settings, freezes its inputs in `test-output/` and includes silence controls. Saved-sample results are not a measured success rate for other speakers or conditions.

For local troubleshooting, stop listening and enable **Settings → Speech to text (STT) → Recognition diagnostics → Save local recognition diagnostics**. The option saves automatically as `values.speechRecognition.diagnosticRecording` in `.local/config.json` and applies to the next transcription. Every STT request then saves metadata, raw text, confidence scores and the browser routing outcome in `logs/recognition/<ID>.json`, paired with the exact submitted WAV in `test-output/recognition/<ID>.wav`. IDs and UTC timestamps distinguish repeated attempts. A `pending` routing outcome means the browser has not reported a decision; `question` means it handed the text to the chat flow, not that a reply completed. Superseded speech snapshots are marked `stale`. Recording is disabled by default; `diagnosticMaxRecords` limits retained pairs to 30 by default (1–200). Disable the same option to stop saving recordings. Existing files remain local until rotated or removed.

In the same section, **Save recordings of voice questions** (`questionArchive`) is off by default.
For each question passed from continuous listening to chat, it saves the original audio in
`test-output/voice-questions/<ID>.wav` and a record in `logs/voice-questions/<ID>.json`. With
automatic sending off, the text can be passed as a draft. The record includes the raw transcript,
the text passed to chat and why it was accepted. The reasons are direct address (`address`),
a conversation-opening phrase (`wake_phrase`) or an already open conversation (`open_conversation`).
The WAV contains the original audio without reference speech. **Maximum retained voice questions**
(`questionArchiveMaxRecords`) defaults to 5 and accepts values from 1 to 200. Saving another question
removes pairs beyond the limit. The archive works with general diagnostics turned off. Disabling
the archive keeps existing files.

**Use a text command vocabulary during transcription** is enabled by default (`commandContext`). For automatic recordings up to `commandContextMaxSeconds` seconds (default 6, including silence), it adds the assistant address and enabled event phrases in the recognition language as context. Context comes from existing configuration; empty lists remain empty. Manual diagnostics, automatic language detection, and longer recordings use ordinary transcription. Context may improve short commands but can also bias brief ordinary replies; it does not bypass confidence checks or guarantee a correct transcript. The `command_context_applied` result field indicates whether it was used. The switch and duration limit are available among the decoder controls in speech recognition settings.
All these options are also editable in **Advanced speech recognition**, in conversation Settings.
Microphone processing is in the microphone panel. The speech recognition panel has separate collapsible groups for speech detection/timing, the decoder/Silero filter, reference recordings, recognition diagnostics and the four quality profiles.
Changes save automatically to `.local/config.json` under `values.speechRecognition`; only changed fields override the distribution defaults.
They apply to the next recording/transcription without restarting the server. Controls are locked while listening or recording is active;
stop that activity before editing. Reconnect an already connected manual microphone after changing its processing.
File edits to distribution defaults still require restarting the server and reloading the browser page. The defaults preserve the previously tuned behavior.
Change one value at a time and compare the same recording in the diagnostics view. Invalid or incomplete tuning prevents startup.

| Option | Default; allowed range | Effect and tuning direction |
| --- | --- | --- |
| `microphone.manual` / `microphone.listener` | `echoCancellation`, `noiseSuppression`, `autoGainControl`: booleans | Manual recording defaults to all off; listening enables echo cancellation and noise suppression, with automatic gain off. Try disabling suppression if it removes quiet syllables; enable gain for uneven volume. Browser support determines the actual processing. Reconnect the manual microphone after changing these options. |
| `preRollMs` | 500 ms; 0–3000, at least `startMs` | Audio retained before speech confirmation. Increase if word beginnings disappear. |
| `startMs` | 160 ms; 10–1000 | Sustained sound required to start speech. Increase to ignore bumps; decrease for short, quiet commands. |
| `continuationMs` | 120 ms; 10–1000 | Sustained sound required to restart the end pause. Increase to ignore clicks; decrease if short continuations are missed. |
| `minVoicedMs` | 250 ms; 0–3000 | Minimum above-threshold voice before automatic STT. Increase to reject noises; decrease if brief answers never reach STT. |
| `outputCooldownMs` | 650 ms; 0–5000 | Wait after playback before listening resumes when listening during replies is off. Increase if the microphone captures the end of the assistant's voice. |
| `automaticVad` | `true` | Silero filtering in automatic voice mode. Manual diagnostics use the existing VAD checkbox. Disabling this may admit noise and invented transcripts. |
| `vadThreshold` | 0.5; 0–1 | Silero speech threshold. Lower values admit quieter speech and more noise; higher values reject more audio. |
| `vadMinSpeechMs` | 0 ms; 0–3000 | Discard Silero speech chunks shorter than this. Increase cautiously: short commands can disappear. |
| `vadSilenceMs` | 700 ms; 0–5000 | Silence separating Silero chunks inside uploaded audio; this is separate from the browser's end-of-utterance pause. |
| `vadSpeechPadMs` | 300 ms on each side; 0–3000 | Padding around Silero speech chunks. Increase if filtering clips word boundaries. |
| `beamSize` | 5; integer 1–20 | Decoder search width. Lower values can reduce processing time; higher values increase search work and may change accuracy. |
| `temperature` | 0; 0–1 | Decoder sampling. Zero favors repeatable results; nonzero values introduce variation. |
| `conditionOnPreviousText` | `false` | Reuse previous decoder-window text within one recording, never previous conversations. Enabling can help continuity but also propagate repetitions. |
| `qualityLevels` | Four named profiles matching the strictness selector | Each profile has `wordNoSpeech` and `wordLogprob` for single-word transcripts, `noSpeech` and `logprob` for longer transcripts, and `compressionRatio` for repetition. Increase no-speech maxima (0–1), decrease log-probability minima (−10–0), or increase the compression maximum (1–10) to admit more transcripts. Reverse those changes to reject more. Scores are heuristics, not calibrated probabilities. |

Decoder and Silero options apply to manual and automatic transcription; quality rejection applies only to automatic submissions.
Manual diagnostics retain raw text, segment confidence scores and the quality warning.
The existing `settings.listenThreshold` (dBFS), `settings.listenSilence` (ms), model, language and `sttStrictness` remain available in the UI;
their saved values take precedence over distribution defaults. Recording length, WAV format and request-size safety limits remain fixed.

These include recognition model and compute device, VAD, automation, start/stop phrases, listening rules,
sensitivity and pauses, voice and speed, sentence streaming, LLM model, static location and avatar options.
Voice, model and microphone lists load asynchronously; saved selections are restored when available.
Unavailable selections are not forced; an available default is used instead.
Microphone and webcam selections are saved in `.local/config.json` (`values.microphone`, `values.cameraDevice`),
along with device names (`microphoneLabel`, `cameraDeviceLabel`). In another browser or the desktop app,
a unique name match is used when the ID differs; device names may require permission to access the device.
If a device is missing or its name is ambiguous, the default device is used and the saved choice is preserved.
The previous browser microphone selection is migrated automatically if the config has no explicit selection.
The browser-location checkbox and music input options remain in `localStorage` under `hlas.device.v1`.
Server settings remain usable if browser storage is blocked.

Server settings are shared by clients of the same installation. Device options apply only to that browser and address.
Other pages read changes when opened or reloaded; a running conversation is not reconfigured by changes in another tab.
Use one tab for voice mode. Microphone activation, audio recordings and unsent question drafts are not persisted.
Text conversations, summaries and explicitly saved memories are stored in SQLite; automatic memory inference remains in [FUTURE_WORK.md](FUTURE_WORK.md).

### Bluetooth headsets: music quality while the microphone is active

Classic Bluetooth headsets use A2DP for high-quality stereo music and HFP/HSP for simultaneous microphone input and playback. Opening the headset microphone can switch playback to a lower-quality, usually mono call mode, affecting both music and Mika's voice. Continuous listening keeps the microphone open even while waiting for an address. This is a Bluetooth profile limitation, not a speech-recognition or music-analysis setting in Mika. Sony WH-CH700N and WH-CH720N are examples of headsets without LE Audio support.

- **Temporary workaround:** turn listening off with the top listening button while enjoying music or watching Mika dance, then turn it back on when needed. This releases the listening microphone; the system normally restores music mode automatically, possibly after a short delay. Voice commands are unavailable while listening is off. The headset microphone must also be released by any test recording, microphone-based music analysis, other browser tab or application. Merely muting input or ending a voice conversation does not necessarily release it. Use shared audio or Windows WASAPI for music analysis to keep dancing without the headset microphone.
- **Keep voice commands available:** leave the headset selected as the Windows output for music and Mika's voice, but select a webcam, laptop or USB microphone explicitly under **Settings → Microphone**. Stop and restart listening after changing the input; release any connected test microphone as well. Webcam video does not need to be enabled to use its microphone. No other application should keep the headset microphone open.
- **LE Audio headsets:** Bluetooth transport and codecs are handled by Windows, drivers and the headset; Mika needs no special code changes, only selection of the desired microphone. Stereo playback with the microphone active requires compatible LE Audio hardware on both sides, suitable drivers and an updated Windows 11 24H2 or newer. Bluetooth 5.x alone does not guarantee support, nor does LE Audio guarantee exactly the same quality as playback with the microphone off. See Microsoft's [LE Audio support check](https://support.microsoft.com/en-gb/windows/hardware/bluetooth/check-if-a-windows-11-device-supports-bluetooth-low-energy-audio) and [quality settings and requirements](https://support.microsoft.com/en-gb/windows/hardware/bluetooth/configuring-bluetooth-le-audio-quality-settings-on-windows-11).

## Appearance

Open **Settings → Application settings → Appearance** on the conversation page.
Choose a **Dark / Light** theme and **Green, Blue, Violet, Rose, Amber or Jarvis** palette.
The **Jarvis** variant uses turquoise shades matching the display mode of the same name; its dark theme has an almost black base and an accent matching the outer waves. It also works in the light theme and can be selected independently of the avatar background.
The hologram and its glow use the selected palette's hue. The **Jarvis** palette preserves its original turquoise.
Changes immediately affect forms, chat, Markdown, statuses, notifications and the avatar background.
They do not alter the VRM model's lighting or materials.

`themeMode` and `themeColor` are saved in shared server configuration and backups.
Other pages load them along with the rest of the settings. A small copy of the last theme in `localStorage`
(`hlas.theme.v1`) supports first paint and is then replaced by server settings; it is not the only theme store.
The default is dark green. Themes require no CDN or additional service.

Verification: `node tests/test_theme.cjs` checks all ten combinations and a minimum 4.5:1 contrast for primary
text, buttons and errors; `tests/test_settings_view.cjs` checks immediate updates and persistence across pages.

## Local date, time and weather

The **Today** panel in the left conversation column shows the date and time based on the device clock
and time zone. It updates every minute and when you return to the tab or window.
The temperature in °C and the weather icon show modeled conditions for the configured location.
While the panel is visible, it checks the weather every 1, 5, 10, 30 or 60 minutes. Weather is on by default,
with a 10-minute interval. The provider determines how often new data becomes available. If a check fails,
Mika marks the last reading for the same location as outdated and displays it for up to an hour after fetching it.

In **Settings → Integrations → Weather**, choose a provider and refresh interval or turn weather off.
The default provider, [Open-Meteo](https://open-meteo.com/en/docs), requires no key and is free for
noncommercial use. [MET Norway](https://api.met.no/doc/locationforecast/HowTO) offers a global forecast
without a key. Mika waits until a cached MET Norway response expires before requesting another one.
The weather settings link to the data sources, license and MET Weather API terms.

The selected provider receives coordinates rounded to two decimal places. MET Weather API terms apply
when you select MET Norway. Mika uses the browser location or looks up the town through Open-Meteo. For example, it looks up “Praha, CZ” from the full address
“Václavské náměstí 68, 110 00 Praha 1, Česko”. It also accepts a town, a town and country, or a postal code
known to Open-Meteo. Weather does not prompt for location permission on load. It uses the browser
location when **Use current browser location** is enabled and permission is granted. Otherwise it uses the default
location. Geocoding and weather results are cached temporarily in memory.
The interface and weather icons use the locally bundled [Phosphor Light](https://github.com/phosphor-icons/web)
webfont under the MIT license. `python -m unittest tests.test_weather` and `node tests/test_weather.cjs`
cover weather and refresh behavior.

Each question includes current UTC time, the browser's local offset and its time zone.
This works with location disabled and no address entered. “Today” and “tomorrow” refer to this time,
not the home server's clock. For web search, the browser time zone takes precedence over the location's time zone.
The offset includes current daylight saving time and comes from the device clock.
If an older client sends no time, server time is used. No location or other permission is needed.
Time is captured when sending, not just when opening the page.

## Reminders

The bell in the conversation toolbar opens **Notifications**, a separate history of fired reminders. Its badge counts unread entries. Select an entry to mark it read; opening the list, spoken playback and Windows delivery do not mark entries read. The list starts with the latest 20 entries; **Load more** retrieves older ones. Reminders, history and read state are stored in the shared `.local/conversations.sqlite3`, in the `reminders` and `notifications` tables, and survive restarts and deletion of the scheduled reminder. Delivery retries reuse the same entry. History starts with reminders fired after this feature is installed; previously completed reminders are not imported. Reminders and notification history, including read state, are included in database backups and restores. `notifications.reminder_id` is a foreign key to `reminders.id`; deleted reminders remain marked as deleted in the database to preserve each notification's source. On first startup, the original `reminders.json` and `notifications.sqlite3` are migrated automatically, including IDs and read state. The original files remain untouched and are no longer used after successful migration. Older notifications whose reminders were already deleted retain the original ID and text; unknown reminder timestamps remain null. Older backups do not contain this data.

In **Settings → Reminders**, enter the text and a future date and time, then click **Add reminder**. Reminders are stored locally; the server checks their due times while running. The application page must be open for spoken playback.

Due reminders remain pending until the frontend confirms that their spoken text finished playing. Failed or interrupted playback is retried. Closing the frontend or restarting the server does not discard pending reminders. If playback finishes but its confirmation is lost, the reminder may be spoken again. Previously completed reminders are not automatically restored.

## Images and documents

Both screens offer **Attach an image or document**. Supported formats:

- PNG, JPEG and WebP as high-detail image inputs.
- PDF as file input, including pages with visual content.
- DOCX as locally extracted text without embedded images; use PDF for visual content.
- UTF-8 TXT, Markdown, CSV and JSON as text.

Default limits are four files per question, 5 MiB per file and 10 MiB total; these are configurable in Settings. Text attachments are additionally limited to
60,000 characters per file and 100,000 total. Remove attachments before sending if needed.
An empty question is allowed and receives a request to describe/summarize the files.
Automatically sent voice questions include the currently selected attachments.

Attachments are stored in `.local/files/YYYY/MM/` with UTC timestamps and random IDs in their names.
SQLite stores original names, relative paths, sizes, checksums and message associations.
They are saved with the question even if the answer later fails.
Click their names in history to download them. Reopening a conversation includes them for the model again
if the original exchange is still in context. By default, attachments in one context are limited to 20 MiB and 100,000 text characters; both budgets are configurable.
Backups include attachments. Deleting messages or a conversation is soft deletion and retains attachments; their live files are removed only by separately confirmed permanent cleanup. Older backups remain.
JSON/Markdown exports include metadata and names, not binary content; full restoration requires the backup and its `objects` folder.

Attachments are processed according to the capabilities of the selected provider and model.
ChatGPT supports direct PDF attachments. Provider errors appear in the conversation. No additional paid conversion or OCR service is used.
The database uses the current version 3 schema. Older database schemas are not converted automatically.

Verification: `python -m unittest tests.test_time_attachments tests.test_backend`; `node tests/test_attachments.cjs`.
API formats: [image inputs](https://developers.openai.com/api/docs/guides/images-vision),
[file inputs](https://developers.openai.com/api/docs/guides/file-inputs).

### Files created from responses

For example, ask: **Create a downloadable CSV with city and count columns and two example rows.**
ChatGPT prepares the content and the app saves it locally as TXT, MD, CSV or JSON.
A download link appears under the answer and remains available in history after restarting; the file is backed up.
The file block is replaced by its name in the bubble and is not read aloud. Source text remains in the stored message.
Up to four output files of 1 MiB each are allowed. Names, extensions and JSON validity are checked.
Code and commands from responses are not executed.

The current **Sign in with ChatGPT** connection does not support Image Generation or Code Interpreter tools.
This feature therefore does not generate images, PDF or DOCX, or retrieve files from ChatGPT's virtual environment.
It needs no additional paid API. See [connection limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations).

## Basic profile

**What is your name?** sets the user name shown above chat messages. It is separate from
**What should I call you?**, which controls how the assistant addresses the user (for example,
name “Anna” versus address “Anno”). The assistant label uses **What should I call myself?**.
Headers show the current configured names, including in saved conversations. Each dated message
shows its local browser time; messages from another local day also show the date. Stored timestamps
are retained after reloading. Legacy messages without a valid timestamp do not receive an invented time.

Settings uses a wider dialog with vertical text tabs on the left and the selected section on the right, without navigation icons or search. The section list and content scroll independently. Use the up/down arrows or Home/End to switch tabs; reopening the dialog preserves the selected section. Nested collapsible groups keep their existing behavior.

Conversation Settings includes the **My profile** tab. It offers preferred address, formal/informal address, response length, user information and extra instructions. The conversation language controls reply language. Enter the address exactly as the assistant should use it, for example “Anno”. **Gender when addressing you** controls forms such as “máš rád” / “máš ráda” (male or female only). It is independent of the assistant character's gender and is saved with the other profile settings.

The optional **Approximate age group** offers Not specified (default), Under 8 years, 8–12, 13–15, 16–17 and 18 years and older.
When the profile is enabled, the selected group is sent to the model as guidance for vocabulary, examples and explanation complexity;
it does not determine actual knowledge, and the model should respect stated experience without patronizing the user.
This is not an access restriction, age verification or a guarantee of suitable answers; service terms and safety rules still apply.
Not specified sends no age group, and age is not inferred from the profile or history. No date of birth is stored.
The selection saves automatically as `values.profileAgeGroup`; existing profiles retain no specified group.
Offering child age groups alone does not address provider requirements for children using the service, particularly those under 13.

The profile is saved automatically to `.local/config.json` as `profile*` fields in `values`, backed up and shared
by clients of the same server. Pending saves finish before sending a question; if saving fails, the question stays
in the field. The server includes the current profile in every request, including new chats and after restarting.
A specific instruction in the question overrides a general preference. Changes affect the next question,
not answers already generated.

**Use profile in conversations** disables profile sharing without losing entered values.
Clearing a field removes it from the active profile. Older answers and backups are not deleted;
information mentioned earlier in the current chat may remain in its history.
The profile is not automatically imported from ordinary ChatGPT or filled by automatic guesses. It is separate from the explicitly saved memories described below.
When enabled, the selected model receives the entered details with each question.

The expandable **Bring selected preferences from ChatGPT** section prepares a prompt using the enabled
assistant persona's name, role and personality; with the persona disabled, the prompt is generic.
**Conversation language** determines the prompt language. The user profile and conversations are not included.
The prompt selects information for the recipient's purpose and role, merges similar points and requests at most 3–5 short points per section, targeting 500 characters for interests and 600 for communication. It does not automatically transfer ChatGPT's technical style to a friendly character; private information remains excluded regardless of role.
The prompt heading has an **Open ChatGPT** link on the right, followed by a copy icon with a **Copy prompt** tooltip. The icon copies the current text; if clipboard access is unavailable, it selects the text for manual copying.
**Open ChatGPT** opens the regular website without passing any text. Send the prompt yourself in a new regular
ChatGPT chat; the question and answer will appear in its history. Review the answer there first and bring only
information you want to share with Mika. Paste **Interests and habits** into the existing **What should the assistant
know about you?** field and **Communication preferences** into **Additional response instructions**, preserving any
existing information you still want. There are no additional profile fields or save button: changes save automatically
as before. Both text fields remove blank lines, including whitespace-only lines, when pasting and after finishing an edit; line breaks between individual items are preserved.
The feature does not download ChatGPT history or memory or send anything automatically.
This manual, one-way transfer of selected information is the completed scope of the feature; no further retrieval
of ChatGPT data or reverse synchronization is planned. The two environments keep separate histories.
Confidential or personal information intended only for ChatGPT should not be transferred through summaries
or inferred preferences either; labeling information as a preference does not imply consent to share it.
Selection happens before pasting into Mika, rather than downloading broader content and filtering it in the app.
This is not synchronization with ordinary ChatGPT; sending the enabled profile to the model for answers in Mika continues as before.

Tests: `python -m unittest tests.test_profile tests.test_backend tests.test_chatgpt`; `node tests/test_settings_view.cjs`.

## Response formatting

Under **My profile → Response formatting**, choose:

- **Plain text**: display original markup without interpreting it.
- **Markdown · CommonMark**: bold, italics, headings, lists, quotations, links and code blocks.
- **Extended Markdown** (default): also tables and strikethrough. This is not a complete implementation of all GitHub extensions.

The server stores the choice as `responseFormat` for both screens and rerenders saved answers.
It only controls display, not LLM instructions, history or text passed to speech synthesis. User messages remain plain text.
Models may return different extensions or plain text; the app does not automatically identify their format.
LaTeX and other markup languages do not have dedicated renderers yet.

The app bundles [markdown-it](https://github.com/markdown-it/markdown-it) locally without a CDN.
Message HTML is not executed, Markdown images are not fetched, and clickable links must be HTTP/HTTPS without credentials.
Attachments retain separate links. Code and tables scroll horizontally.
After changing the renderer, run `npm.cmd run build:markdown`; licenses are in `web/vendor/markdown.LICENSE.txt`.

## Assistant profile

The **Assistant profile** tab in conversation settings independently controls the assistant's name, conversational role, personality and self-reference gender. For example: **Mika**, **friendly virtual companion**, feminine gender and a calm, direct style. Feminine gender produces “ráda”, “připravená”; masculine produces “rád”, “připravený”. Automatic and neutral choices are unavailable; gender is selected explicitly.

Settings are saved automatically as `assistant*` fields in `config.json` and included with each question when enabled.
They are independent of the user profile and apply to new chats. The checkbox disables them without clearing values.
The name does not change the user's address, Czech voice, avatar model or start phrase; configure those separately.
A role does not grant actual capabilities or tools. Changes apply from the next question and do not delete older messages.
Tests: `python -m unittest tests.test_assistant tests.test_backend tests.test_chatgpt`; `node tests/test_settings_view.cjs`.

## Storage, backups and conversation management

Data always lives in `.local` in the project root, regardless of the working directory at launch:

```text
.local/
  config.json               shared settings and version
  conversations.sqlite3     conversations, messages, statuses, models, cited sources, reminders and notifications
  connections.dpapi         sign-in data encrypted for the current Windows user
  files/YYYY/MM/            input attachments and generated files
  backups/YYYY-MM-DD.zip    last 7 daily database/configuration/manifest snapshots
  backups/objects/          shared file copies indexed by SHA-256
  exports/                  manual JSON and Markdown exports
```

Shared settings load from the server before application controllers start. The original `hlas.settings.v1` storage is unused; the browser retains only its device preferences.
Configuration writes are atomic; corrupt JSON is not overwritten automatically.
Restart the server after manually editing configuration. Tokens do not belong in configuration or exports.

Use **Saved conversations** to select, open, rename or delete a chat and download JSON/Markdown.
**New conversation** creates another chat and leaves the previous one in the list.
Restarting restores the last selected chat without automatically reading old answers.
Clients of one installation share a single selected chat. The server rejects changing it while another tab is sending.

Questions are saved before the request starts. Partial text is checkpointed about every 0.8 seconds;
a hard crash may lose the last fraction of a second. On restart, unfinished messages become `interrupted`
and display **INCOMPLETE**. Interrupted and failed exchanges stay in the archive but are excluded from model context.
Local saving continues even when the OpenAI connection fails.

The archive no longer has the original 25-exchange limit. By default, the model receives up to the last 24 completed
exchanges within 100,000 characters plus the current question. Message and character limits are editable in
**Settings → Conversation, storage and performance**; context retains complete question/answer pairs,
and shortening it does not delete the archive. Older content remains stored and is summarized automatically when enabled.
Explicitly saved memories are also available; see below.
Remaining enhancements are tracked in [FUTURE_WORK.md](FUTURE_WORK.md).

Today's backup is updated using the SQLite backup API at startup, after settings changes and when responses
finish or are interrupted. By default, the last seven dates on which backups were created are retained; retention is configurable.
**Back up now** updates today's backup manually. The daily ZIP contains the database, configuration and
file manifest with checksums. Attachment data is in `backups/objects/`; identical content is stored once
and removed only when no retained backup needs it.
**The ZIP alone is insufficient: retain the entire `objects` directory when copying backups.**
Deleting a chat does not remove existing exports or backups. Backups are not encrypted and include conversations
and attachments. Sign-in credentials are excluded; the DPAPI file is not portable to arbitrary users/computers.
Stop the server before copying `.local` to move an installation. Do not copy only the main file of a running
SQLite database: it may use `-wal` and `-shm` files. Moving the database alone also omits separately stored files.

First restore safely into a new, empty directory (replace the date with your backup name):

```powershell
.\.venv\Scripts\python.exe scripts/restore_backup.py .local/backups 2026-11-05.zip .local-restored
```

Restoration verifies checksums, database integrity and agreement with the file manifest, and refuses to overwrite
a nonempty target. To use restored data, stop the server, put the original `.local` aside and move the restored
directory into its place. Sign in again, or retain the original `connections.dpapi` for the same Windows user.
After a failed restore, choose another empty target. Restoration does not modify the original data.

Tests: `python -m unittest tests.test_storage tests.test_backend`; `node tests/test_settings_view.cjs`,
`node tests/test_library.cjs`, `node tests/test_boot.cjs`.

### Summaries and memories

The settings panel contains three permanently expanded boxes: **Summary of the selected saved conversation** (summary option, content, sources and rebuilding), **Topics and message history** (automatic assignment, opening history and nested collapsible **Topic organization** limits) and **Saved memories** (memory use, search, pagination and editing). The shared summary/memory refresh control sits above the boxes; original summary messages remain separately expandable.

When topic organization is enabled, background topic classification and summaries replace automatic summaries of individual conversations. The following automatic conversation-summary behavior applies when topic organization is disabled. Manually rebuilding an old summary remains available and uses an additional AI request.

**Settings → Summaries and memories** has two independent options, both enabled by default:
**Use automatic conversation summaries** and **Use saved memories across conversations**.
Disabling use does not delete saved data. A summary belongs to one conversation; memories are shared by this installation.

After a regular reply is saved, Mika updates the summary of older completed messages outside the
context window in the background once at least four unsummarized exchanges accumulate. Voice
playback can continue while the summary updates. A new question takes priority and cancels any update
in progress. The model gets the last saved summary if it falls outside the current context window.
Mika can retry the update after the next completed reply. Each automatic update covers up to 16
exchanges. Larger archives are processed gradually. Request sizes are bounded and long texts are
split without dropping their endings.
The prompt asks for concise points without repetition or routine greetings, targeting 1,000–1,500 characters for a substantial conversation and less for short material; this is model guidance, not a guaranteed length. A summary contains at most 6,000 characters, updates the previous version and retains source message IDs. Attachments and their contents are not loaded again for summarization.
The model receives the summary alongside recent exchanges. A zero recent-context limit disables summary generation and inclusion.
Increasing the recent context window must not include a summary that overlaps the same messages.

The panel shows the summary for the conversation selected in **Saved conversations**, its date, model and expandable original messages.
**Rebuild summary with selected model** processes the entire older portion again, including fewer than four exchanges.
Original messages are retained. A summary may be inaccurate; check it against its sources.
Generating a summary uses additional requests and counts against the connected account's limits.
If generation fails, Mika keeps the previous summary and displays a warning next to the corresponding reply.

Say or type **Mika, remember that I like astronomy** to save exactly `I like astronomy`,
without model inference or an LLM call; acknowledgment commits together with the saved memory.
The command also works without an address, or in Czech, for example **Miko, zapamatuj si, mám rád astronomii**.
It uses the current address and language profiles, ignores case and accents and must start the question.
It does not resolve references such as “remember this”: state the complete fact. Questions with attachments go to the normal model.
Voice commands still follow addressing and transcript-submission rules. The **Commands** overview also lists memory saving using the current language and configured prefixes. Editing happens in the panel; deletion is also available through a forgetting command, described below.

The panel supports adding, editing and deleting memories of 1,000 characters each, with search and pages of 100 entries; identical new text does not create duplicates.
Entries retain creation/update dates and a source conversation link and message ID when saved by command.
Soft-deleting the source chat retains its memories and marks their source as deleted; links are physically removed only during permanent cleanup. Unsaved edits survive a failed save.
A local full-text index retrieves at most 20 candidates plus the three most recently updated memories. Selection among these uses shared words with accents removed,
up to 12 entries and 8,000 characters; this is simple matching without embeddings or synonym recognition.
When enabled, the conversation model receives selected facts. Disabling memories does not filter the same facts out of original messages or the current conversation summary. They are supplied as reference data;
the current question and profile take precedence. When model commands are enabled, validated tools additionally support explicit saving and forgetting, as described below.

Memories and summaries are stored in SQLite and included in normal backups and restoration.
Deleting a memory does not remove the fact from original messages, summaries, exports or older backups.
Changes apply to the next request; context already sent cannot be recalled.
Personal facts are not inferred automatically and ordinary ChatGPT history is not imported.
Options and the **Save a memory** system event belong in `.local/config.json` with defaults in `config.defaults.json`. **Event reactions** lets you edit Czech/English prefixes, responses, animations, selection, timing and repeat interval. The default reaction is a short acknowledgment and a nod. Speech and animation start only after a successful write; ordinary answer reading is skipped to prevent duplicate speech. Empty responses retain a chat acknowledgment without event speech; empty animations disable motion. Disabling the event or clearing its phrases disables the respective command. Preview plays the reaction without saving; double-click is unavailable for this event because it provides no text to save.
Commands for saving and forgetting memories are configured exclusively through the corresponding event phrases in `eventReactions`. Empty phrases disable the command; authored text and language variants are preserved.
Summary instructions and localized acknowledgments live separately in `data/conversation_memory.json`.

Validation: `python -m unittest tests.test_conversation_memory tests.test_backend`, `node tests/test_conversation_memory.cjs`.

### Topics and bulk message management

**Topics and message history**, above live chat and in settings, opens history pages of 50 messages, full-text search and topics. Live chat loads a bounded recent window (at least 200 messages); older content remains in history. Separate links allow one message in several topics or none.

Checkboxes select up to 500 messages across pages; Shift-click selects a range on the current page. Checked topics are the targets of bulk actions. Create a topic from the selection, rename, close, reopen or merge topics. **Resume this topic** prioritizes its context without forcing diversions into it; continuation can be cleared. Manual assignments are marked and protected; releasing them returns links to automatic management. Removal creates a prohibition against automatic reassignment. **Allow automatic assignment again** removes that prohibition for checked topics and also clears global exclusion of messages. The last bulk change can be undone if organization has not changed the data since.

**Automatically organize messages into topics** defaults to enabled, initially for new messages only. One occasional request to the same selected conversation model classifies messages and summarizes topics without action tools. Defaults: batches of 12 messages, publishing a topic after 4 related messages, at most 8 attempts per UTC day and at least 600 seconds between calls. Individual user and assistant messages count. Configure these under **Topic organization**; zero daily requests stops organization calls. When using ChatGPT, auxiliary requests count toward service usage. The separate request count does not give an exact credit balance.

Disabling automation retains data and manual controls. Recomputing unassigned messages or the entire history, including old messages, requires confirmation, preserves manual interventions and runs in stoppable batches with progress; it resumes after restart. It remains available with automation off. Limits and intervals include manual recomputation and failed attempts and survive restart. Ordinary answers do not wait for organization.

Summaries are bounded working views, not exhaustive transcripts. The model receives a text batch, several candidate topics and source excerpts; long messages have marked beginning/end excerpts. Corrections and deletion invalidate affected summaries and queue only a bounded recent topic batch for rebuilding, not the entire archive. Concurrent results based on changed data are discarded. Personal memories are never created automatically.

**Delete selected messages** works independently of automation and performs only soft deletion: it sets `messages.deleted_at`, retaining original content, links and attachments. Marked messages are excluded from history, topics, new exports, search and AI context; their attachments cannot be downloaded even through an old link. Affected summaries are invalidated and stale organization results discarded. Deleting an entire conversation works the same way and also hides that conversation. An orphan question or answer after partial exchange deletion is not sent as conversation context.

The dialog explains attachment retention. A checkbox, unchecked by default, offers soft deletion of related saved memories; these are hidden and no longer used. Retained memories mark their deleted source and lose their physical message link during later cleanup. Separate memory-editor deletion and explicit forgetting are unchanged.

**Permanently clean deleted messages (count)** displays the total number of soft-deleted messages across this installation. Only its separate confirmation dialog, showing message, attachment and marked-memory counts, permanently removes them from the current database and disk. A changed scope requires renewed confirmation. Physically shared files remain while another retained attachment uses them. Existing backups and exports are unchanged. The interface provides neither a deleted-message browser nor a restore button; before cleanup, restoration requires manual database changes.

Settings live in `.local/config.json` with defaults in `config.defaults.json`; model instructions live in `data/topic_organization.json`. Tests without real AI calls: `python -m unittest tests.test_topics tests.test_topics_http`, `node tests/test_topics.cjs`. Larger-history benchmark: `python scripts/benchmark_topics.py`, output `test-output/topics-benchmark.json`. The following table summarizes remaining implementation and validation; FUTURE_WORK contains the detailed list.

### Remaining communication-organization work

Status as of November 15, 2026: topics, bulk controls and soft deletion with permanent cleanup are implemented. [FUTURE_WORK.md](FUTURE_WORK.md) lists remaining tasks and validation; completed functionality is documented here in README.

| Area | Current status |
| --- | --- |
| Automatic time-based sessions, correction and merging | Not implemented; current saved conversations are not created this way automatically. |
| Unified Now / History / Conversations / Topics / Memory views | Partial: live chat, history with topics and a memory editor exist; the target unified interface remains outstanding. |
| Resuming a specific older message and a separate temporary mode without long-term memory | Not implemented; resuming an entire topic already works. |
| Spoken and typed commands that change topic assignments and merge topics | Not implemented; current changes use buttons and checkboxes. |
| Structured decisions, open questions, per-claim provenance and validity | Currently one text summary and model instructions; a separate data design remains outstanding. |
| Semantic search, synonyms and targeted retrieval of longer original passages | Currently local full-text search and bounded excerpts; the need and design of an extension require evaluation. |
| Actual classification/summary quality, ChatGPT consumption and visual interface review | Requires real-world validation. Automated tests did not call a real model and appearance was not checked in a browser. |

Automated verification of completed functionality: 118 Python tests in the selected suite and all 88 JavaScript test files passed. The local benchmark used 100,000 messages and 10,000 memories; it does not measure the entire application with AI, TTS and normal backups or guarantee its capacity. Results are in `test-output/topics-benchmark.json`, logs in `logs/soft-delete-*.log`. Restart the server and reload the page to load the new version.

### Flexible local commands through the model

**Understand flexible local commands with the conversation model** in model settings is enabled by default (`localCommandsLLM`). Existing local phrases are checked first without changes. On a mismatch, the selected model receives the question, context and structured tools for available enabled events. If a local Ollama model also has access to Home Assistant, it selects the first tool from the combined catalog in a separate step. For example, “please stop moving around” can select stopping the dance, while “why do people dance?” should get a normal answer. The model should ask when intent or target is ambiguous.

For every question, the catalog is built directly from event definitions without a separate action allowlist. Each **Event reactions** entry has **Allow the model to trigger this event** (`modelCallable`) and editable **Event meaning for the model (English)** (`modelDescription`). Defaults expose user commands, including camera controls, repeating the reply and stopping speech; automatic events such as idle, waiting, speaking, error and rejection are disabled for the model. An event must also be enabled, have at least one phrase in the conversation language and an available handler in the submitting page. Phrases are examples for the model, which can interpret equivalent wording. A custom event with an empty description uses its name. Older definitions inherit missing model fields from distribution defaults by system function; explicit disabling, empty descriptions and custom settings are preserved. The model returns a real identifier rather than command text for matching again; the server validates identifiers, arguments and current availability.

Confirmation texts for local actions and saving or forgetting memories come exclusively from the corresponding event responses. An empty text list adds no fallback acknowledgment; assigned audio reactions or animations may still run without text.

The model can phrase an explicitly requested fact concisely through the memory-saving tool. Exact local saving commands still retain literal text. The **Forget a memory** system event has its own phrases, responses and animations; its default is a short acknowledgment and a nod. **Mika, forget that I like astronomy** locally removes the single exactly matching memory (ignoring case and accents). For paraphrases or spelling errors, the model can select the semantically matching ID. It should ask when multiple targets are possible; one action never clears the entire library.

When memory use is enabled, selecting a memory to forget can send a bounded selection of at most 23 candidate and recent memories of 1,000 characters each to the model, in addition to normal relevant-memory selection. Disabling memory use excludes that catalog and the model forgetting tool; exact local forgetting and manual management still work. Forgetting does not delete original messages, summaries, exports or backups, and the same facts may remain in the current chat context.

Memory changes and acknowledgment text commit together in one transaction. Music and listening operations execute only in the page that submitted the question; the server waits for its result. A single claim prevents polling from replaying an action, and interruption cancels actions not yet executed. An operation already started cannot be undone by interruption. Failure, rejection or missing acknowledgment does not create a successful exchange and never automatically retries the action. Success plays the configured response and animations without duplicate ordinary answer reading.

A model response can select at most one local action; the server rejects a simultaneous batch mixing local actions and Home Assistant tools before executing that batch. Ordinary questions have no extra network classification round, though tool descriptions increase input size. Explicitly final text streams; unphased interim commentary is held until the completed response is validated. Home Assistant and summary generation may still require their own requests. Audio source access follows browser permission rules. If the selected model does not support tools, disable this option; exact local commands remain available. System action meanings and model instructions live in `data/local_tools.json`; custom names and phrases remain in event configuration.

Validation: `python -m unittest tests.test_local_tools tests.test_backend tests.test_event_reactions`; `node tests/test_chat_frontend.cjs`, `node tests/test_event_reactions.mjs`. Tests use a synthetic model and browser; actual paraphrase reliability and latency require real-use validation.

## Automatic resource saving and Windows notifications

In **Settings → Resource saving**, choose **Off** (default), **Automatically on Windows** or **Always save resources**. The choice is saved as `resourceMode` in `.local/config.json`. Detection is independent of Firefox focus: native Windows counters sample other processes every 3 seconds. Default triggers are at least 60% 3D utilization or 85% overall CPU with another application in the foreground for 6 seconds, or less than 768 MiB of free NVIDIA VRAM. CPU utilization with another foreground application estimates overall system load; it does not attribute that CPU usage to the application. Mika and its descendants are excluded from 3D detection; common browsers and the system desktop are ignored by default.

Enter executable names under **Games that should always take priority**, one per line (`resourceGames`). A listed process triggers saving at the next sample even without high utilization. For listed games and applications detected through 3D load, saving remains active through menus, loading screens and Alt+Tab until the process exits, followed by the configured quiet period (45 seconds by default). Configured games and CPU detection remain available without GPU counters; free-VRAM monitoring requires NVIDIA NVML. Automatic detection responds to observed load and cannot guarantee that a game never encounters memory pressure. A memory-allocation failure during voice processing triggers immediate admission blocking and subsequent cleanup in automatic mode, without automatically retrying the failed request.

Saving stops listening, speech playback, music analysis and vocal preparation, interrupts Whisper and XTTS worker processes and releases voice models. The avatar deliberately loses its WebGL context when supported by the browser, releasing GPU textures and geometry too. Its CPU copy remains ready for restoration; this does not shut down Firefox or guarantee zero driver VRAM usage. The backend, saved data and scheduled reminders continue. Returning restores graphics and previously enabled listening. Mika prepares Whisper when listening resumes and prepares the selected voice if **Enable voice playback** is on. An explicit **Stop all** during saving cancels automatic listening resumption.

Whisper and XTTS worker processes on Windows are protected by separate Job Objects that automatically terminate them when the server exits. Protection is attached before worker code starts and covers descendants, including another Python process launched by a venv. If the server crashes or is forcibly terminated, Windows terminates these processes without application cleanup, preventing them from retaining voice models in VRAM. If protection cannot be attached, the worker terminates before loading a model and the request reports an error. This protection operates independently of resource saving; it does not terminate the browser or other applications or address graphics-driver faults. It takes effect after restarting the updated server.

The temporary pre-saving state stays only in page memory; it is never written to configuration or browser storage and does not survive a page reload. Returning resumes previously running microphone or native music analysis and dancing according to the current selection. A hidden page defers music restoration until visible; shared audio requires clicking **Start music analysis** and confirming sharing again. A manually started repeated animation restarts with its normal fade-in. The camera stays in memory, and random animation and remark countdowns pause. Interrupted speech, recordings and one-shot gestures do not resume. Setting changes and explicit stops take precedence over the temporary state; **Stop all** also cancels music and manual animation restoration.

**Deliver reminders through Windows notifications** (`nativeReminders`, disabled by default to retain voice delivery outside resource saving) delivers existing local reminders directly from the backend without an open page. This route is mandatory while saving resources. Notifications are silent, contain the reminder text and open the local app when clicked. The first notification creates a **Mika Local Assistant** Start menu shortcut. Windows accepting a notification marks the reminder completed in persistent storage; this is not confirmation that the user read it. A failed delivery stays pending and retries after 60 seconds. Errors appear in settings. **Test Windows notification** checks acceptance by Windows; banner visibility depends on notification permissions and Do Not Disturb. Allow Mika in Windows priority notifications if banners should appear during games. The server must remain running and the computer awake; this feature does not add an external calendar integration.

The collapsible **Automatic resource saving** group exposes five main controls at runtime: **Sustained load before saving** (`resourceEnterSeconds`, default 6 s, range 0–120), **Quiet time before resuming** (`resourceResumeSeconds`, default 45 s, range 0–600; zero resumes at the next check, usually within 3 s), **External 3D GPU load** (`resourceGpuPercent`, 60%, 1–100), **Overall CPU load** (`resourceCpuPercent`, 85%, 1–100), and **Minimum free VRAM** (`resourceMinFreeVramMiB`, 768 MiB, 0–65536). Values are saved under `values` in `.local/config.json` and apply at the next monitoring sample without a restart. To trigger less often, increase the delay and CPU/GPU thresholds or lower the VRAM reserve; zero disables only the low-free-VRAM trigger. The delay also applies to low VRAM, but listed games and allocation failures bypass it. Threshold changes do not cancel the wait for an already detected GPU application to exit.

The polling interval and ignored processes remain in the advanced `resourceMonitor` section; changing these requires a server restart. Existing personal thresholds and quiet time in that section remain inherited until overridden in settings. Quiet time can be changed at runtime, including while waiting to resume; shorter values can cause more frequent model unloading and loading under fluctuating load. Restart the server and reload the page after updating the code.

Resource-saving diagnostics are automatically saved to `logs/resource-saving.jsonl`, one JSON record per line. Each record includes local time with its UTC offset, the server PID and a run identifier. `saving_started` marks activation, `resources_released` actual completion of resource release, and `saving_ended` successful permission to restore resources, including saving duration and quiet time. Records contain the reason (`application`, `cpu`, `game`, `gpu`, `manual`, `memory` or `monitor`), measurements, current thresholds and names/PIDs of related detected games and GPU applications. Low free VRAM is distinguished from allocation failure through `source` and the `allocation_failure` event. The log also records reason and mode changes, monitoring errors and recovery; ordinary three-second samples do not fill it. `monitor_started` and `monitor_stopped` distinguish startup and orderly shutdown; shutdown during saving is not reported as voice restoration. A process crash may leave no final record. The file survives refreshes and server restarts, rotates at approximately 1 MiB and retains three older files with suffixes `.1` through `.3`. Conversation text and audio are excluded. Logging starts after restarting the updated server.

## Avatar

VRM/VRMA remains Mika's foundation; dancing alone is not a reason to change formats. The VRM skeleton is already driven procedurally with IK, so VRMA clips are not the only motion source. Music analysis is separate from avatar control. Remaining dance extensions are in [FUTURE_WORK.md](FUTURE_WORK.md).

The **Ground** appearance select offers **None / Pedestal / Floor / Custom pedestal**. **Ground color**, on the right of the select, is shared by the built-in pedestal and floor. Color changes apply immediately and are saved as `avatarGroundColor`; the control is disabled for custom models to preserve their original materials and textures.

Under **Custom pedestal**, bundled models from `web/assets/grounds/catalog.json` appear alongside user uploads and cannot be deleted through the application. The distribution catalog is initially empty; add self-contained GLB files and catalog entries to extend the selection without code changes. Upload multiple GLB files with embedded textures (up to 50 MiB each and 50 models in the library), select them or delete them with confirmation. External files and URLs in models are unsupported. Models automatically scale with avatar height; at size 1, their largest horizontal dimension matches the built-in pedestal diameter. Standing height is determined by a downward ray at X=0, Z=0, rather than the highest point of the entire model, so raised edges do not affect alignment. A model without a surface at its center is not displayed and produces an error. **Pedestal size**, **Pedestal rotation (degrees)** and **Pedestal height offset** allow adjustments; height offset is a multiple of avatar height. Model selection and adjustments are shared across custom pedestals and saved as `avatarGroundModel`, `avatarGroundScale`, `avatarGroundRotation` and `avatarGroundOffset`. Uploaded models stay local and are included in backups and restoration.

The built-in low circular pedestal and wider floor with a soft edge scale with avatar height and stay under the soles without moving the character. All variants use the current lighting and receive character shadows when cast shadows are enabled; they do not provide collisions or fix sliding feet in animations. The selection is saved as `avatarGround` (`none` / `pedestal` / `floor` / `custom`), defaulting to `none`. Override the base appearance through `values.avatarGroundAppearance` in `.local/config.json`; distribution values live in `config.defaults.json`. The object contains `color` (`#RRGGBB`, used when no explicit `avatarGroundColor` is saved), `pedestalRadius`, `pedestalHeight` and `floorRadius` (dimensions as multiples of avatar height). An empty override preserves the default appearance.

Lighting and shadows were completed and accepted by the user on November 10, 2026. Further lighting expansion, separate floor-shadow controls and per-avatar settings are not currently planned; environments are a separate deferred idea in FUTURE_WORK.

### Custom avatars and selection

**Settings → Avatar - animations → Keep at most 30 FPS** reduces CPU usage by limiting avatar updates to 30 frames per second. It is enabled by default. Turning it off uses the display refresh rate. Changes apply immediately and are saved as `avatarLimitFps` in `.local/config.json`; hidden avatars remain paused in either mode.

When the window is minimized, another tab is selected or the avatar leaves the visible page area, the render loop stops completely without polling. Render buffers and shadow maps are released; the model and its textures remain ready for a quick return. This does not disable STT, TTS or audio playback. Returning restores the image without catching up on hidden time. An unfocused window keeps animating, allowing Mika to run on a second monitor. Full coverage by another application suspends rendering only if the browser reports the page as hidden; this cannot be relied on in every Firefox environment.

The **Settings → Avatar** section contains the avatar library:

1. Use **Add VRM avatars** to select one or more `.vrm` files.
2. Choose a model under **Selected avatar**. It loads into the preview and a successful selection is saved on the server.
3. Try **Wave**, **Nod** or **Test gestures and expressions**. The roughly seven-second test runs a smiling right-hand
   wave, a neutral left-hand wave and a nod. Play a voice sample to test lip movement.
4. **Delete selected avatar** removes a custom model and selects the fallback. Bundled models cannot be deleted.

During import and loading, the library automatically recovers missing bindings for named mouth, blink and eye shapes. If a model has no eye bones but has all four gaze directions, it enables expression eye tracking and corrects its ranges. Missing shapes can be transferred from another model in the local library only when geometry, vertex order, topology, UVs and skin weights match exactly; this lets the original Zankou use shapes from experimental expressions. Keep the repaired variant in the library as the source. Original files and backups are preserved; derived files are stored in `.local/avatar-cache/` and regenerated after changes to the library or `data/avatar-expression-aliases.json`. Model information indicates automatic repairs. Completely missing shapes on unknown geometry are not invented, and remaining limitations stay visible in the warning.

All modes support the left mouse button for rotation, right button for pan and middle button or wheel for zoom. Shift + left button is disabled.
**Rotation, zoom and pan use one shared camera state for all avatars. Rotation is shared across all four framing modes.**

Portrait framing uses one shared anatomical algorithm, with no model-name rules or individual tuning.
It anchors the eyes at 54% of screen height from the bottom, including at saved oblique camera angles.
The default portrait distance includes three standard wheel steps of extra zoom-out (about 17% farther),
while retaining that eye line. This also applies to the height-based portrait fallback and Automatic portraits.
Eye bones provide the eye line when available; neutral vertices affected by blink expressions locate the
facial surface and eyelid region even when skin and hair share a mesh. Stray extremes are trimmed from this
region. Facial scale is the smaller of eye-to-neck height and 90% of eyelid-region width. The frame height
is at least 4.2 times that scale or 1.25 times shoulder width; its width is at least 115% of shoulder width
or 165% of eyelid-region width. Shoulder width comes from the upper-arm roots. Perspective fitting accounts
for panel aspect ratio, saved rotation and anatomical depth around the face and shoulders. Total body height,
the full hairstyle bounds and the previous extra padding for large hairstyles do not set the portrait.
Oversized hairstyles or accessories may extend outside this face-focused view. Eye bones alone, then head
and neck proportions, provide fallbacks when blink geometry is unavailable. Without usable head geometry
or shoulder bones, the previous height-based fallback remains. Automatic mode uses the same portrait.
Reload the page to apply changes to existing models; no reimport is needed.

| Framing | Zoom and pan | Animation and conversation behavior |
|---|---|---|
| **Portrait** | Temporary | The next long animation or conversation utterance restores the default portrait. |
| **Full body** | Temporary | The same actions restore the default full-body view. |
| **Free** | Saved and restored when returning to the mode or restarting. | Animations and conversation do not change framing. |
| **Automatic** | Temporary | Framing follows the situation: long animation or music uses the full body, conversation and rest use a portrait. |

A further long animation or utterance restores framing even if its type stays the same.
Rotation is retained; temporary zoom and pan hold until the next action. Switching modes discards temporary framing edits.
Switching avatars retains rotation and the shared Free position and zoom. In the other modes, temporary zoom
and pan transfer relative to the new model's preset framing, preserving the automatic head-and-shoulder fit.
Situation-driven transitions wait for an active mouse drag to end. Gestures accompanying conversation or spontaneous remarks do not count as long standalone animations.

Avatar settings provide **Minimum animation length for restoring framing** (0–3600 seconds, default 4 seconds).
This threshold also determines which long animations restore temporary framing in Portrait and Full body.
Repeats count; zero permits every actual animation, but idle alone does not trigger a reset.
The value is saved in `.local/config.json` as `avatarAutoMinDuration`.
In Automatic mode, enabled music analysis and music movement keep the full body even during silence, independently of dance intensity.
An active voice conversation, response preparation, answer playback and manual recording take priority and choose a portrait;
standby listening before an address and captured music alone do not count as conversation. A spontaneous remark does not interrupt music framing.
Smooth transitions take **2 seconds**, with a **2-second** return delay after motion ends in Automatic mode.
Full-body framing leaves room above the head and below the feet; a specific clip can still move outside the character's normal space.
**Portrait** remains the default.

**Reset position** resets the shared camera, including the front-facing angle, and clears the saved rotation and Free view for all avatars.
It keeps the selected mode: Portrait restores a portrait, Full body and Free restore the full body, and Automatic chooses framing for the current situation (full body during dancing, portrait during conversation or rest).
Resetting Automatic during a dance therefore does not jump to a portrait. **Return to rest** continues to control animations only.

`avatarCamera` in `.local/config.json` stores one shared camera `direction` and a separate `free` view (distance and target), never temporary framing.
Deleting an avatar preserves the shared camera. Only the current `direction` and `free` format is stored.
Window resizing preserves Free and temporarily edited views, while adapting default preset framing to the new dimensions.

Supported files are self-contained binary VRM 0.x and 1.0, up to 100 MiB each and 50 custom models.
`.vroid`, FBX and ordinary GLB without a VRM rig are unsupported. Textures and buffers must be embedded;
external paths or URLs are rejected. Expressions, motion quality and rendering cost depend on the model.
A failed switch keeps the previous avatar. At startup, an unreadable saved avatar triggers a fallback attempt.
Use models whose terms permit your intended use. Author and license metadata appear beside the selection.

When loading a model, Mika automatically accounts for the different axes of VRM 0.x and VRM 1.0. Built-in
gestures, the resting pose, palm orientation and procedural movements adapt to the model version, preventing
arm-lowering rotations from raising the arms on VRM 0.x. Built-in gesture exports use consistent VRMA axes
regardless of the source avatar version; imported VRMA is converted separately for the target model without
applying the correction twice.

Automatic placement centers the body horizontally and in depth using the skeleton's hips rather than the
center of the full geometry bounds. Asymmetric hair, clothing or accessories therefore do not shift the body
away from the center of default framing. Before measuring, the full hierarchy's world transforms are refreshed
after axis correction so stale bone transforms cannot inflate the bounds. Height and floor level use actual mesh vertices, including active
morphs, instead of cached bounds that may include unused morph ranges. When head and foot bones are available,
detached meshes entirely above the head plus 30% of the foot-to-head distance, or below the feet minus 20%,
are excluded from framing. This prevents misplaced eyes or stray geometry from shrinking or lowering the
visible body; excluded mesh names appear in the browser console. The meshes remain visible and their geometry
is not repaired. Without a usable head-to-foot range, all meshes contribute to framing.
Saved Free views and manual camera panning follow the framing rules above; use **Reset position** to clear them.
Both corrections run on every load, leave the original file unchanged and require no reimport; reload the page
after updating the app. They do not repair incorrect bone assignments or other defects in individual models.

Models stay local in `.local/files/`, with metadata in `avatar_models` and selection in `config.json` as `avatarModel`.
They are not sent to the LLM. Daily backups and restoration include them like attachments, without duplicating
identical content. Deleting a model does not remove older retained backups containing it.
The page loads the saved selection when opened; another already-open tab adopts it after reloading.

Verification: `python -m unittest tests.test_avatar_library`; `node tests/test_avatar_library_ui.mjs`.

Rendering is local using Three.js and three-vrm. The bundled VRM is about 11 MB; normal use needs neither npm
nor an external 3D service. It supports portrait/full-body framing, blinking, idle motion, nodding and waving.
Disabling the avatar pauses rendering. A confirmed start phrase triggers a smiling right-hand wave.
An accepted voice question triggers a neutral left-hand wave, as does the stop phrase.
When the greeting and question arrive together, gestures play sequentially. Unaddressed speech outside an open conversation does not trigger them.
Gestures wait for local Whisper confirmation after a pause, rather than detecting a name partway through recording.
Acknowledgement gestures are independent of idle motion and emoji expression settings.
Lip movement follows the amplitude envelope of the assistant's WAV, including pauses, seeking and the sentence queue.
By default, each voice WAV starts with a configurable 125 ms of silence to let the player and audio device start, reducing clipped first words
between sentences. Original samples are not trimmed; WAV duration and lip animation include that silence.
Check the result on the actual headset. This is not phoneme-level lip sync; microphone input does not move the mouth.

Emoji and common text emoticons (`:)`, `:-(`, `;-)`, etc.) are not spoken, but remain in the chat text.
Recognized emoticons trigger smiles, sadness, anger, surprise, calm expressions or winks during playback.
Unmapped emoji are simply omitted from speech. Timing is estimated from position within the segment, not aligned to words.
An emoji-only response becomes a 1.6-second silent expression segment. Pausing or stopping clears expressions.
**Facial expressions from response emoji** is enabled by default in **Settings → Avatar - animations** and saved with the other options.

Edit mappings in **Settings → Avatar - animations → Response emoji mappings**: add space-separated emoji, choose a face and a built-in or uploaded VRMA animation, disable an entry or delete it after confirmation. Changes are saved automatically. Use the play button beside an animation to preview it directly. Defaults map 👋 to waving and 🤷 to shrugging, including skin-tone and gender variants. Gestures use approximate speech timing, run once per cue and are skipped while the avatar is occupied. Pausing stops the gesture. The user `emojiMappings` list in `.local/config.json` replaces distribution defaults in `config.defaults.json`, including an explicitly empty list.

Model `VRM1_Constraint_Twist_Sample` v1.0.1: © 2022 pixiv Inc.,
[source](https://github.com/pixiv/three-vrm/blob/dev/packages/three-vrm/examples/models/VRM1_Constraint_Twist_Sample.vrm),
[VRM 1.0 license](https://vrm.dev/licenses/1.0/). License metadata is embedded in `web/assets/avatars/avatar.vrm`.
Bundled avatars are stored in `web/assets/avatars/` and listed in `catalog.json`. Add self-contained VRM files and catalog entries to extend the selection without changing application code. The `builtin` entry remains the fallback; additional entries use stable `builtin-…` IDs. User uploads remain in the user library. Catalog license metadata is not confirmation that redistribution permissions have been reviewed.
Future default backgrounds, VRMA animations and vocal reaction recordings have reserved directories `web/assets/backgrounds/`, `web/assets/animations/` and `web/assets/sounds/`, each with an empty `catalog.json` and documentation. The catalogs are connected to runtime libraries and asset routes. Catalog-listed entries appear alongside uploads as read-only assets. Preparing and licensing the actual default content remains in `FUTURE_WORK.md`.
Library licenses are in `web/vendor/avatar.bundle.js.LEGAL.txt`.
After changing avatar sources, run `npm ci` once and `npm run build:avatar`; the app uses the prepared local bundle.

Settings/layout verification without a real browser: `node tests/test_settings_view.cjs`.
Resting arms and wave verification on the bundled rig: `node tests/test_avatar_pose.mjs`.

### Avatar dancing to live music

Implemented in the conversation: local music analysis from three sources (microphone, shared audio and Windows WASAPI),
procedural dancing with leg IK and uploaded dance clips selected by BPM. Four intensity levels,
three movement rhythms, configurable response timing and shared BPM tolerance are available, with persistent preferences.
Analysis requires no STT, LLM, cloud audio uploads or permanent audio storage. Capture always starts explicitly.

**Settings → Music analysis** provides audio-source and output settings, optional avatar movement, intensity and rhythm controls, and collapsible live **Music diagnostics**.
The **Enable music analysis** checkbox in settings starts and stops capture; unchecking it also cancels a pending source selection.
The header button has been removed. **Stop all** releases music capture as well as stopping the conversation. It also finishes a manual recording and releases a connected test microphone.
Editable start and stop phrases beside the analysis and movement checkboxes save automatically on the server.
Start and stop phrases, music analysis commands and dance commands accept one alternative per line (up to 10 phrases of 80 characters each). The assistant address remains a single value. Empty lines are ignored; clearing a music or dance command disables it. Existing single phrases continue to work.

The default local voice/text commands are **Miko, poslouchej hudbu**, **Miko, neposlouchej hudbu**,
**Miko, tanči podle hudby** and **Miko, přestaň tančit** (use your configured assistant address).
The dance command enables both movement and analysis; stopping dance leaves analysis running. Repeated start commands do not restart capture.
An empty phrase disables that command. Phrases match in full, ignoring case, accents and punctuation.
Voice commands require listening to be enabled; text commands work without listening or ChatGPT.
Audio access may require browser permission; Windows capture or an already permitted microphone is suitable for voice activation.
Startup errors appear on the conversation page even with Settings closed. Meters, BPM, energy, bands and counters are available under **Settings → Music analysis → Music diagnostics**.
After updating, reload the page and open **Settings → Music analysis**.
Choose **Microphone selected above** for music in the room (select the device under **Microphone and recording**),
or **Shared tab or computer audio** for headphone listening. Click **Start music analysis** and allow access;
for shared audio, choose a playing source and enable audio sharing in the browser picker.
Firefox currently provides screen capture without the audio track required by this test
([Mozilla tracking issue](https://bugzilla.mozilla.org/show_bug.cgi?id=1541425)).
Open the page in Chrome or Edge for shared audio. To capture a tab, play music in that same browser;
for other Windows applications, select an entire screen and enable system audio sharing if offered.
The application requests system audio as a hint; the browser still decides which sources are available
([MDN](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia)).
The panel explains when a selected source returns only video and releases that unused capture.
Hiding the tab, minimizing the window or losing focus keeps music capture active,
including during source selection. The browser may pause background rendering;
returning resumes analysis and dancing without another start or shared audio selection.
Watch processed frames, analyzed duration, input dBFS, energy and relative frequency-band meters.
Tempo and confidence appear after several regular onsets; a dash means no usable tempo estimate yet.
Silence still produces processed frames, so an increasing counter confirms that analysis is running.
**Stop music analysis**, ending browser sharing or leaving the page releases the capture and clears the readings.
Music analysis does not start voice recognition; detailed diagnostics are in **Settings → Music analysis → Music diagnostics**.
To try motion, enable **Let the avatar move to the music** and watch the conversation avatar after closing Settings.
Choose **Gentle**, **Normal**, **Lively** or **Very lively** intensity (0.5×, 1×, 1.5×, 2×).
Under **Dance rhythm**, choose **Every other beat (slower)** for the existing style or **Every beat** for double movement speed.
**Automatic** uses every beat in energetic passages with a clear beat. It considers every other beat
when the music calms down or the beat becomes unclear, using it more often and for longer in the latter
case. It compares energy with earlier input, so lower recording volume alone does not slow the dance.
It considers changes every eight beats on the movement grid. When a beat is detected, slower stretches
last at most eight beats. A sustained calm passage without clear beats can stay slow indefinitely to
avoid repeatedly switching speeds. Without returning beats, a switch requires smoothed energy to rise
by at least 50% from the start of the slower stretch and stay there for at least 1.5 seconds. Brief
peaks and small fluctuations are ignored. At least sixteen regular beats, or eight without a clear beat,
must pass before another slowdown. Clear beats immediately restore full speed while preserving movement
phase. Automatic changes wait for fresh input and for any higher-priority action to finish.
**Every beat** is the default; an explicitly saved slower choice is preserved. Switching rhythm preserves the current movement phase and keeps audio capture running;
it does not change the detected BPM. Rhythm and intensity can be changed independently during the test.
Movement permission, intensity and rhythm are saved with the server settings. Music source and native audio output
are saved in this browser, alongside other device preferences. All music selections are restored after reload;
a missing output falls back to the system default while its saved selection is retained for reconnection.
Restoring preferences never starts audio capture: check **Enable music analysis**, use a local command, or press **Start music analysis** in Settings. Disabling **Let the avatar move to the music** saves movement as disabled.
Analysis alone leaves the avatar unchanged; the movement checkbox alone does not start capture, while the dance command enables both.
Disable **Let the avatar move to the music** to stop only movement, or stop analysis to end both. **Stop all** also ends music capture but preserves the movement preference.

#### Completed dance features and movements

The default dance is generated continuously from live audio, without a prerecorded choreography. The user positively assessed its current form, including alternating heels, double shoulder accents, sequences and calm/energetic adaptation. Visual refinement on additional characters and evaluation with more music continue.

Mika combines these movements during the default dance:

- **Torso:** lateral spine/chest sway, gentle chest turns and small rhythmic forward bends.
- **Head:** gentle rhythmic nods, tilts and turns linked to body motion.
- **Shoulders:** alternating shoulder motion and occasional double pulses with both shoulders when the music is sufficiently strong.
- **Arms and elbows:** alternating arm movements, small opposing forward/backward shoulder swings and forearms turning forward to slightly inward. The forearms also pitch slightly downward.
- **Wrists and fingers:** smoothly rotating palms and fingers/thumbs curling slightly into a loose fist; returning to a relaxed pose when movement stops.
- **Pelvis and knees:** weight transfer, gentle hip sway and turns, and soft rhythmic knee dips with a rounded turnaround at the bottom.
- **Stance and feet:** smoothly widening the stance slightly and alternating heel raises with planted toes; the opposite sole stays flat on the floor. Pairs with both feet fully planted separate the raises.

The dance includes gentle arm asymmetry: one arm emphasizes the motion while the other accompanies it, switching after several pairs. The gaze independently chooses between the actual hand positions, the user (the preview camera) and straight ahead, with longer random holds. This layer adds no sideways head tilt; it only changes gaze direction and head yaw/pitch. It respects the camera-tracking toggle and gesture or uploaded-clip priority. The chest gently turns against the pelvis with a small phase lag; leg motion and support remain unchanged. On November 18, 2026, the user confirmed that the glances, arm asymmetry and chest counter-motion are satisfactory; no further range or timing adjustments are currently requested.

The `expression` section in `web/dance-motifs.json` sets `armAsymmetry` (default 0.22), `handLook` (0.7), `pairsPerSide` (2), `torsoCounterTurn` (0.14 radians per unit of body strength) and `torsoLag` (0.2 radians of movement phase). Each leading side lasts two complete left/right pairs. Gaze timing is independent of arm leadership and musical phase. Zero disables the corresponding addition; an empty or missing section disables all three. Catalog values are loaded when building the avatar bundle (`npm run build:avatar`); reload the page after changes.

Movement control and composition are also implemented:

- Four data-defined motifs (groove, arms, shoulders, heels) alternate after four left/right pairs, with short sequence variants and smooth transitions.
- Range responds to energy, frequency bands, intensity and tempo confidence. Calmer passages mainly reduce heel raises and knee dips, while energetic passages restore them; this does not identify verses or choruses.
- Three rhythm modes and four intensities can change during playback. Tempo memory bridges uncertainty and silent musical breaks using the configured hold and fade; stopping capture or losing fresh input releases the dance. Continuous energy modulation can provide BPM without detected attacks, but does not establish beat phase by itself.
- Two-bone leg IK preserves bone lengths and floor contact; characters without usable toe bones do not raise their heels.
- Uploaded dance clips are selected by BPM, scheduled on an estimated beat, adjusted to the tempo and blended directly with the default dance. Custom clips offer experimental local motion-based BPM estimation with explicit application of the result.
- Microphone, shared-audio and Windows output capture, local voice/text commands, diagnostics and persistent dance preferences are implemented; conditions and controls are described above and below.

The default dance deliberately stays in place: the user rejected lateral steps, forward taps and whole-foot lifts for this style, and the default catalog disables them. Heel raises with planted toes remain part of the dance.

The gaze also occasionally settles straight ahead of Mika, level with the pelvis heading and independent of camera placement. These moments blend smoothly with hand and viewer glances. The `expression.forwardLook` parameter controls this addition's strength (default 1; zero or a missing value disables it). Like the other dance glances, it respects camera tracking and other animation priorities, and adds no sideways head tilt.

Dance gaze now uses `expression.mood.gaze`: `targets` defines signed hand and forward weights, `holdSeconds: [4, 12]` holds forward and viewer glances for 4–12 seconds; each sideways/downward hand target overrides this with `holdSeconds: [2, 6]` for 2–6 seconds, and `transitionSeconds: [1.4, 2.6]` blends between directions. The same target is not selected twice consecutively. `expression.mood.face` adds an occasional gentle smile and partially closed eyes: neutral intervals of 9–22 seconds, accents lasting 4–12 seconds, smile strength 0.18–0.38 and eye closure 0.12–0.3. `expression.mood.closedEyes` independently adds occasional full eye closure after neutral intervals of 18–38 seconds, holding the eyes fully closed for 2–6 seconds with 0.8–1.2-second closing and opening transitions. Full closure blends with partial closure using the stronger value. These clocks are independent of BPM. Facial accents respect the emotion toggle, speech, gestures and imported/state animation priority; ordinary blinking remains active. Missing or empty mood sections disable their additions. On November 18, 2026, the user confirmed that the appearance and timing of occasional smiles and partial/full eye closure are satisfactory.

The `styles` section in `web/dance-motifs.json` adds persistent upper-body variations: balanced, arm-led, shoulder-led and relaxed. Playback starts balanced. A profile stays active for at least 180 seconds of audible dancing. Only a subsequent pause of at least six seconds without audible input allows a different profile when music resumes. Continuous music never changes the profile merely because three minutes have passed. Earlier long pauses are not queued for later; short pauses preserve the profile and its accumulated timer. Selection never immediately repeats the same profile, and gains blend over six seconds. Profiles vary arm, shoulder and chest counter-turn emphasis while preserving BPM, head motion, foot contact, knee dips, rhythm mode and the selected intensity. Speech, priority actions and hidden-avatar pauses freeze the timer; explicit disabling resets the session. `intervalSeconds`, `pauseSeconds`, `transitionSeconds` and `profiles` are editable data; an empty or missing profile list disables style variation. These variations do not extract movements from uploaded clips. On November 18, 2026, the user confirmed that these profiles and their changes after sufficient dancing and a subsequent pause are satisfactory.

#### Short dance responses and holds

Mika now occasionally performs two short shoulder/arm accents on one side and repeats them slightly more strongly on the opposite side during the next left/right pair. The next such sequence starts on the other side. Ordinary dancing continues between these sequences; this does not respond to a user gesture or identify a musical phrase.

Separately, she occasionally holds the current arm and torso pose for approximately one beat. Entry and release blend smoothly, head and gaze remain independent, and legs, pelvis and knee dips keep moving with the rhythm. A captured pose fades with dance strength, and priority actions release it. Weak movement, uncertain rhythm or calm passages do not start new holds. Both additions still await user assessment of their appearance.

In `web/dance-motifs.json`, `phrasing.response` controls repetition: `everyPairs: 8`, first start `afterPairs: 4`, strength `amplitude: 0.07` and answer emphasis `answerGain: 1.15`. The `phrasing.hold` section uses `everyPairs: 16`, first start `afterPairs: 10` and duration `beats: 1`. Pairs follow the selected dance rhythm, while hold duration counts beats at the current movement tempo. Zero `everyPairs` disables the corresponding addition; an empty or missing section also disables it. Rebuild the avatar bundle and reload the page after editing the catalog.

#### How movements combine and respond to music

The procedural layer sways the spine/chest, adds head accents and alternates arm movements.
The upper arms also make small opposing forward/backward rotations at the shoulders, carrying the elbows with the rhythm. The added swing is capped at 5° in either direction and softens with dance strength.
Four motifs in `web/dance-motifs.json` alternate the groove, stronger arm motion, shoulder motion and alternating heel raises. The default dance stays in place: it does not lift whole feet or take lateral or forward steps.
Heel raises rotate the foot around its calibrated toe contact; counter-rotation keeps the toe segment flat and planted while the opposite sole remains flat on the floor.
Characters without usable toe bones retain a flat sole instead of guessing an unknown contact point.
Once every four complete movement pairs, sufficient strength and rhythm confidence can produce a gentle double accent with both shoulders.
Two short smooth pulses do not speed up head nods or squats; weak music does not trigger them. Frequency and strength live in the catalog's `accents` section; an empty section or `pairs: 0` disables accents.
The motif changes after four complete left/right pairs; arm, shoulder and step parameters blend smoothly.
Each motif's `patterns` define short sequences of complete pairs; the default dance alternates heel raises with fully planted feet.
The next trip through the catalog uses the next pattern variant. A zero keeps both feet planted for that pair while the upper body keeps dancing; empty `patterns` disable that motif's steps.
The `passages` section compares smoothed energy with a slowly changing reference from preceding music, rather than only a fixed recording volume.
When music calms down, heel raises and knee dips shrink substantially while shoulders and arms continue more gently; returning energy smoothly restores the range.
The default response time constant is one second, with three seconds for reference increases and 45 seconds for decreases, so individual beats do not switch styles.
This responds to energy changes rather than identifying verses, choruses or genres. `passages: null` retains the original energy scaling without this additional adaptation.
The pelvis transfers weight between planted feet; during a heel raise the toe stays on the floor.
Energy controls the range, bass and treble affect shoulders and arms; uncertain tempo or silence gradually suppresses heel raises.
The catalog separates content from code: edit motifs and the pair count without changing the algorithm; an empty list retains the planted-foot groove.
The underlying upper-body multiplier is 1.5, with smoothed onset accents and confidence-based attenuation.
Hips sway and turn gently, the pelvis lowers into beat-driven knee bends, and the feet ease into a slightly wider stance.
In the slower style, each squat spans two beats and the complete left/right pair spans four beats.
Every-beat mode performs the same pattern twice as fast: one beat per squat and two beats per pair.
Both retain a broad, softly rounded bottom and a damped response scaled to the selected movement speed.
In the base groove, lateral sway and twist share the same phase; heel raises adapt lateral sway to the supporting foot.
The underlying mirrored arm rhythm and a shared energy/band sample for each pair keep both halves balanced outside motif transitions; the new asymmetry deliberately alternates the leading arm over multiple pairs.
Unrelated idle body movement fades out while dancing. Quiet passages bypass the shared-pair hold.
Detected onset accents affect the upper body rather than abruptly driving the pelvis down.
Choose **Full body** under **Framing** to see the leg movement.
Energy controls amplitude, frequency bands affect accents and arm motion, and confident BPM gradually aligns movement timing.
Forearms turn forward and slightly toward each other at the elbows with increasing dance strength (energy, intensity and tempo confidence), capped at 110° from the initial outward direction on both sides.
Palms also rotate around the forearm axis according to dance strength. Approximately 10° is subtracted from the original upward roll: the right thumb points farther right and the left thumb farther left. The correction fades in with elbow rotation; the total cap is 45°.
The elbow gain is 3.0 and wrist gain is 1.35 times dance amount, with separate smoothing (0.12 seconds for elbows, 0.16 for wrists).
Elbow rotation changes are limited to 2 radians per second so the wider range avoids abrupt movements during startup or attenuation.
At ordinary dance strength the forearms point approximately forward to slightly inward; the total wrist rotation cap is 45°.
During dancing the fingers also close slightly into a loose fist, including a gentle thumb curl. The grip fades in with the elbows and returns to the relaxed default pose when dancing stops.
The forearms also pitch approximately 10° downward at the elbows while preserving their horizontal heading; the pitch fades in with elbow rotation and fades out as movement subsides.
Smoothed tempo confidence scales motion parameters quadratically from 8% at no confidence to 100% at full confidence,
including upper-body amplitude, hip movement, knee-dip depth and stance width.
A reliable estimate (confidence at least 50%) is remembered for ten seconds by default when confidence drops, including partial drops.
After that its strength follows an S-shaped fade: slow reduction at first, faster in the middle, then slow again at the end. Unconfirmed tempo still expires after thirty seconds at the defaults.
The oscillator keeps the remembered BPM during the hold and free-runs through uncertain phases. After the hold, dance speed gradually decreases toward 40 BPM alongside movement amplitude, using the same S-shaped fade. For example, from 120 BPM at the defaults, after the ten-second hold its target speed reaches approximately 103 BPM in another six seconds, 80 BPM in ten seconds and 42 BPM in eighteen seconds. Movement smoothing adds a small delay. Once memory expires, slow residual swaying remains; a weak unconfirmed estimate does not speed it up again. A newly reliable rhythm smoothly restores speed and realigns phase without a pose jump. This only affects procedural movement speed: measured diagnostic BPM and uploaded-clip timing are not rewritten. Silence and lost input still fade movement to a stop.
Very quiet and silent musical breaks also use the configured tempo hold and fade while capture continues.
The dance retains its last audible energy during a silent break; measured energy and BPM remain unchanged.
Silence cannot start a dance without a previously confirmed tempo. Tempo history expires according to the configured hold and fade.
Lost/stale input or stopping capture also clears the memory. A newly confirmed tempo change replaces the stored estimate.
A fresh reliable estimate (at least 60%) uses a faster, still blended startup.
Startup is smoothed according to the configured attack time. Uncertain/remembered estimates retain the gentler startup.
The following shared **Music analysis** values save automatically and apply without restarting capture:

**Random dance turning** slowly turns the whole avatar, including its feet and uploaded dance clips,
up to 30° either side of its starting direction. It alternates sides with random endpoints of 5–30°,
takes 10–18 seconds per turn at full strength and holds for 1–5 seconds at each endpoint. It eases in
and out. Turning slows with the strength and tempo of the actual dance movement. During very slight
movement or slow passages, it holds the current angle and resumes smoothly when movement increases.
Disabling the option, ending the dance or starting a higher-priority action smoothly restores the
forward direction. Hiding or replacing the avatar resets it. The checkbox is off by default and saves
automatically.

Animation source changes crossfade from the last visible pose over 1 second, including lost BPM, silence and interruptions. Imported clips fade in and out over up to 1 second (less for short or faster clips); manual stop takes 1 second. Repeated clips share one fade envelope across the entire series: each ramp is one quarter of the series duration, bounded to 0.5–1 second and at most half the series duration. A 0.77-second clip repeated twice therefore uses 0.5-second ramps. Music dance clips use this envelope to crossfade directly with the continuously running procedural dance, including legs and hips, without passing through idle or restarting the dance attack after the clip ends. Built-in gestures use 0.5 or 1 second envelopes. Camera transitions remain 2 seconds. Saved dance timing overrides are preserved.

| Timing | Default | Range |
|---|---|---|
| Remember tempo after rhythm loss | 10 s | 0–60 s |
| Fade after tempo hold | 6 s | 0.1–30 s |
| Dance start time | 0.5 s | 0.1–5 s |
| Dance stop time | 1 s | 0.1–60 s |

Hold/fade apply to uncertain tempo and quiet or silent musical breaks. Stale input and stopping capture clear history.
Every reliable tempo frame renews the hold, even when its confidence is below an earlier peak. The hold starts at the last reliable frame, not the strongest estimate.
Dance stop time controls release after disabling dance or analysis, or losing fresh capture frames. It does not replace tempo hold/fade during musical breaks. Timing edits save while typing; invalid values show a validation message when leaving the field.
Fade scales the duration of the S-shaped transition rather than specifying a clip duration. The transition lasts (20/6) × fade, with zero slope at both ends; final memory expiry remains hold + (20/6) × fade. A fade value of 6 seconds therefore gives a 20-second transition after the hold. Saved timing values remain unchanged.
Start/stop times are approximate procedural response times; joint damping and pose blending remain active.
Stopping music-owned uploaded clips uses the selected stop duration. Confirmed priority actions can interrupt them immediately.
Without a reliable recent estimate, only small residual movement remains, even at **Very lively**.
The analysis panel still shows measured BPM/confidence; **Moving to the remembered tempo.** beside the avatar indicates extrapolation.
Silence or stale audio frames fade movement out.
`web/avatar-music-legs.mjs` solves both legs with two-bone IK after the normal pose blend.
It preserves bone lengths and the calibrated foot height/orientation during swaying and squatting.
Each foot moves outward by at most 4.5% of leg length as the stance opens, typically a few centimeters;
the stance narrows again as motion fades. Movement scales to the measured leg lengths.
Models without complete leg chains retain upper-body movement without pelvis displacement.
The default catalog has zero lateral/forward offsets and whole-foot lift. Heel raises change ankle orientation and position around the fixed toe; the other foot stays planted.
Whole-leg lifts and steps are reserved for possible separate, more complex choreography rather than this in-place dance.
Longer choreography and visual refinement on more characters remain future work.
The layer is independent of **Idle body movement** and has its own explicit opt-in.
Manual/VRMA/test animations, explicit manual recording, speech preparation/playback and response generation take priority;
music motion resumes smoothly afterwards if enabled and fresh audible input is present.
Random idle animations are suspended while music movement is enabled. Listening standby and unconfirmed microphone sound
do not block music movement: background music may itself trigger speech capture or local transcription before an address is recognized.
Confirmed animation commands and response processing still take priority, and dancing resumes afterwards.
The status beside the avatar explains pauses and waiting for audio. Offscreen/disabled avatars do not animate;
scrolling to the avatar resumes the layer without replaying old beats. Hiding the page may pause rendering, but music capture remains active.
The motion layer is `web/avatar-music.mjs`, connected through local `hlas:music-state` and `hlas:music-features` events.

Random idle animations do not start while music analysis is running, including silence or when music movement is disabled.
Starting analysis also interrupts an idle animation already playing; stopping analysis starts a fresh idle interval.
Manual playback, voice commands and communication event animations retain priority.

**Uploaded dance animations:** expand a non-system animation in the Avatar library, enable **Dance animation**,
enter **Animation BPM** (30–300, decimals allowed). Changes save automatically; disabling dance keeps its BPM for later use.
Custom uploaded clips offer **Estimate BPM from motion**. Experimental local analysis follows foot, pelvis and hand speeds and positions in the original clip (at most its first 60 seconds). Alongside regular loops, it searches overlapping six-second segments, removes slow drift and compares recurring support from multiple joints; the full choreography need not repeat. A chance match in a single segment is insufficient. Local suggestions remain tentative; real dance clips now have regression coverage, not verified original music tempo labels. It suggests BPM and half/double-tempo alternatives; the field changes and autosaves only after clicking **Use … BPM**. Analysis alone never overwrites manual or empty BPM values. Periodicity strength is not the probability of recovering the original music tempo. Short or irregular clips may produce no estimate; check tentative suggestions against the preview and flashing BPM indicator. Analysis needs neither music nor network access, does not pose the live avatar, and does not yet locate the first beat within the clip.
There is one dance checkbox; **Use when idle** and **Enable automatic animations** are not required for music playback.
Music analysis and **Let the avatar move to the music** must be running, with audible input and a confident live tempo.
The scheduler chooses uniformly from matching uploaded clips, avoiding the last clip when alternatives exist.
**Music analysis → Dance animation BPM tolerance (± %)** sets the shared tolerance for every uploaded dance clip:
0–50%, default 10%, saved automatically on the server and available in Settings. The difference is measured against
the animation's BPM: 120 BPM at 10% accepts music from 108 to 132 BPM. Zero requires an exact tempo match.
Changing the tolerance takes effect immediately, including validation of loading/playing music-owned clips.
It reuses the existing minimum/maximum idle interval as a random pause before the first clip and after each completed clip.
Each clip's existing **Minimum repeat interval** also applies, sharing history with manual and other automatic playback.
There is no additional probability or frequency setting. Between clips, or when no eligible clip matches, procedural dancing continues.
Playback speed is set from the detected BPM when a clip starts; **Every other beat** halves that speed. A style change returns to procedural movement
before scheduling another clip. Loaded clips start on the next detected beat; their authored first beat should be at time zero.
Repeat count and height correction still apply. BPM alone cannot repair a mismatched loop boundary or detect the first beat inside a clip.
Quiet/stale audio, stopped dancing/capture, major tempo changes, hidden avatars and higher-priority actions release music-owned clips.
Manual playback remains at its authored speed and is not cancelled by stopping music.

The third source, **Computer audio through Windows (WASAPI)**, works even when both Mika and music are in Firefox.
Choose this source, select the headphones/speakers that actually play the music (or the system default), then start analysis.
No screen sharing is needed. **Refresh audio outputs** reloads the device list after connecting headphones or changing devices.
The default output is resolved when capture starts; an active capture stays on that output until stopped.
It includes all sound on the selected output, including notifications and Mika's speech.
Existing installations need `.\.venv\Scripts\python.exe -m pip install -r requirements.txt`, followed by a server restart.
`setup.cmd` also installs the Windows-only `PyAudioWPatch==0.2.12.9` dependency.

`music_capture.py` captures Windows audio in memory and sends only RMS, sample rate, session time and a bounded spectrum
to the browser. `web/music-native.mjs` feeds these into the same local feature analysis as browser inputs.
One native capture is allowed at a time; another tab cannot read or stop its owner's session.
Native music features arrive over one persistent HTTP NDJSON stream instead of repeated frame requests, without WebSockets. Frames retain their capture order and timing. Stop/navigation aborts the stream and sends a release request; a disconnected or stalled stream releases capture, with a five-second lease as a fallback.
The Windows adapter uses [WASAPI loopback](https://learn.microsoft.com/en-us/windows/win32/coreaudio/loopback-recording).
The provider registry in `MusicCapture` and router in `web/music-sources.mjs` allow additional native sources without
changing the analysis or panel. A future Linux provider can use a PulseAudio monitor source or PipeWire sink capture
([PulseAudio](https://wiki.freedesktop.org/www/Software/PulseAudio/FAQ/), [PipeWire example](https://github.com/PipeWire/pipewire/blob/master/src/examples/audio-capture.c));
Linux capture is not implemented yet and no working Linux option is advertised.

The analysis layer is in `web/music-analysis.mjs`, browser capture in `web/music-input.mjs`, and the panel in `web/music-ui.mjs`.
No capture starts automatically. `MusicInput.start('microphone', {deviceId})` or `start('shared')`
must be invoked from an explicit user action; `stop()` releases the tracks and audio context.
Shared capture requires the browser's source picker and an audio track; a source without shared audio is rejected.
The shared video track is kept alive for the capture session but its frames are not read.
Existing user verification confirmed microphone and Windows WASAPI capture. In Chrome, capture worked with an application
or entire screen, but not the selected YouTube window; Firefox screen sharing returned no usable audio track.
These are the existing results of specific trials; additional browser/device combinations still need verification.

`sample()` returns local features or `null` when inactive, suspended or already sampled at the same audio timestamp.
Features contain time in seconds (browser audio context or native session), RMS, smoothed energy (0–1), silence,
relative bass/mid/treble power, onset candidates, provisional BPM, confidence (0–1) and beat phase (0–1 or `null`).
Tempo estimation in `web/music-tempo.mjs` combines weighted beat grids with autocorrelation of continuous attack envelopes
in `web/music-periodicity.mjs` (bass, 100–250 Hz and broadband). Independent band detectors prevent bright hits
from suppressing a following bass attack. Normalized periodicity and a broad, soft preference around 120 BPM help
resolve competing subdivisions; this is not a fixed tempo or a hard limit. Initial acquisition requires at least
2.5 seconds of spectral history and four onset candidates. Missing beats and extra hits preserve interval history.
An independent branch in `web/music-continuous-tempo.mjs` also regularly searches for smooth absolute-level modulation
in bass, mids and RMS, even without detected attacks. It compares up to eight seconds of history with the latest three seconds;
the first proposal requires at least four seconds and repeated confirmation. Held tones, simple swells and random noise
do not provide sufficient rhythmic evidence in synthetic regressions. Equally supported multiples favor the shortest repetition;
this does not resolve general musical half/double-tempo ambiguity.
This branch returns BPM and confidence but leaves phase `null` (`phaseConfidence: 0`): energy maxima do not reliably establish beats.
The dance follows speed without forced alignment; uploaded clips still require known phase to start.
WASAPI keeps up to 96 derived spectral frames in memory and transfers all unread frames in order using a sequence cursor,
so HTTP streaming does not discard intervening attacks. Backlog overflow is counted in `droppedFrames`; no PCM is queued.
Continuity favors the current grid, and a different tempo needs repeated supporting evidence before replacing it.
Brief uncertainty retains a provisional BPM with falling confidence; the attack branch expires after two seconds without support.
Missing attacks do not erase continuous level analysis. That branch expires within one second without fresh confirmation,
and needs up to another 1.25 seconds after modulation ends to reject the previous rhythm; capture interruptions reset analysis.
**Music diagnostics** reports whether tempo is tracking, being confirmed after an irregular/missing beat, or still being searched for.
Sampling interruptions up to 0.75 seconds preserve history; a long-gap frame cannot manufacture an onset.
This remains a heuristic rather than a music/speech classifier; dense syncopation, half/double-tempo ambiguity
and other recordings still need evaluation. A regression from Alok's *Love Again* around 0:55 now measures approximately
128 BPM instead of the reproduced 192 BPM. The fixture stores only derived attack envelopes and timestamps, without audio.
Synthetic tests also cover competing 120/192 BPM layers and genuine pulses across 60–200 BPM.
The graph is muted to prevent feedback and uses neither STT nor cloud requests or persistent audio storage.

The user positively assessed the in-place dance, heel raises, double shoulder accents, sequences and energy adaptation.
Further visual refinement on additional characters and assessment of short dance responses and holds remain open; automated tests do not replace this assessment. Glances, arm asymmetry, chest counter-motion, facial expressions and persistent upper-body profiles have been verified by the user.
Remaining extensions and verification are tracked in [FUTURE_WORK – Extensions and validation of avatar dancing to live music](FUTURE_WORK.md).
The motion adapter consumes derived features separately from audio capture; future choreography can build on that boundary.
Verification: `python -m unittest tests.test_music_capture tests.test_backend`, `node tests/test_music_native.mjs`,
`node tests/test_music_analysis.mjs`, `node tests/test_music_input.mjs`, `node tests/test_music_ui.mjs`,
`node tests/test_avatar_music.mjs` (including foot contact/orientation, knee direction, arm bounds and changed leg proportions at three scales), `npm run test:js`.
`node tests/test_music_motion_quality.mjs` checks confidence attenuation, smooth squat bottoms at 30/60/120 FPS and the fourth intensity level.
`node tests/test_music_tempo_memory.mjs` checks tempo hold/fade, slower movement after the hold, reset after stopping capture and mirrored base body/arm/squat pairs.
`node tests/test_music_tempo_slowdown.mjs` checks speed during the hold, slowdown toward 40 BPM using the configured fade, simultaneous amplitude reduction, memory expiry without renewed acceleration, smooth rhythm recovery and silence stopping at 30/60/120 FPS in both rhythm modes.
`node tests/test_music_tempo.mjs` checks continuous BPM through missing/extra onsets, timing jitter, brief sampling gaps and real tempo changes.
`node tests/test_music_dance_rhythm.mjs` checks double cadence, unchanged source BPM, smooth live style switching and symmetry at 30/60/120 FPS.
`node tests/test_music_choreography.mjs` checks motif sequencing, supporting feet, balance and smooth steps at 30/60/120 FPS.
`node tests/test_music_dance_details.mjs` checks occasional double accents on the rig, weak-music gating, fixed toe contact during alternating heel raises, VRM 0/1 and missing-toe fallback at 30/60/120 FPS.
`node tests/test_music_dance_phrases.mjs` checks calm/energetic transitions at different volumes, tempo continuity, smaller knee dips, step/in-place sequences and explicitly empty patterns at 30/60/120 FPS.
`node tests/test_music_dance_phrasing.mjs` checks opposite-side responses with varied emphasis, one-beat upper-body holds, continuing leg motion and independent gaze, smooth release, priority interruption and data-driven opt-out at 30/60/120 FPS in both rhythm modes.
`node tests/test_music_continuous_tempo.mjs` checks onset-free 60–200 BPM, separate phase confidence, tempo changes and rejection of held tones, noise and swells.

## Connecting ChatGPT and getting a first response

### Current information from the web

For **ChatGPT**, **Allow web search for current information** is enabled by default in
**Settings → AI model and chat (LLM)** and saved with other settings. For a new question, the app passes
`web_search` to the model, which decides whether to use it. Instructions request searches for current information
such as weather, news, prices and opening hours. Current local date/time is included in context.
Weather questions need a town or city.

**Searching the web…** appears during a search. When the service returns citation data, Mika shows
clickable links in the **Sources** list below the reply. Text appears as it arrives. If streaming
read-aloud is enabled, playback can start while the reply is still being written. Sources are added
as they arrive. If the model inserts a link in the reply text, Mika may briefly withhold the text
from that link onward so it can remove the duplicate when the citation data arrives.
Web search runs at OpenAI through the same connection/subscription. The app creates no additional paid service
and does not use an API key as fallback billing. It was verified with a real request through the connected account
and `gpt-6.1-sol`. Other models' support and limits may differ. Tool rejection produces an error instead of silently
returning an unverified answer. Disable the option for ordinary conversation without search.

Tool usage: [official OpenAI documentation](https://developers.openai.com/api/docs/guides/tools-web-search).

For **Ollama**, search is off by default. In the same settings section, choose a local model with
the `tools` capability and select a provider under **Web search**. Click **Save web search settings**.
ChatGPT has its own independent toggle.

- **DDGS** selects a search engine automatically and works without an account or API key. Choose
  **Automatic (conversation language)** for Czechia in Czech conversations and worldwide in English,
  or select **Czechia** or **Worldwide** explicitly. Running `setup.cmd` installs the package.
  [DDGS documentation](https://pypi.org/project/ddgs/).
- **None (disabled)** disables the web tool for the local model.
- **Ollama Web Search** requires an [Ollama API key](https://ollama.com/settings/keys) that Mika
  protects using your Windows account. The service may require credits or a subscription. On
  November 27, 2026, an account without credits received HTTP 402.
  [Ollama Web Search documentation](https://docs.ollama.com/capabilities/web-search).

Mika sends a short query generated by the model and returns up to five results for the model to
process locally. Mika displays search progress and adds links to the **Sources** list below the
reply, including in chat history.
If search fails, Mika shows the reason next to the question.

The user confirmed that DDGS worked during ordinary use. A live check returned links to the Czech
Hydrometeorological Institute and Prague Zoo. To try it, ask “Search the web for today's opening
hours at Prague Zoo and give me a source link.” After a successful search, the answer shows a
source list. [SearXNG](FUTURE_WORK.md#-searxng-as-an-additional-web-search-provider) is another
potential provider.

### Default and current location

**Settings → My profile** contains **Use current browser location** and **Default town or address**.
The checkbox is initially off and belongs to the browser; the static location is shared in server configuration.

- Off: the entered static town/address is sent with the question. An empty field means no default location.
- On: with permission, the browser supplies coordinates and estimated accuracy. Each question requests them again;
  the browser may reuse a position up to 30 seconds old. No continuous tracking is used.
- If permission is denied, lookup times out or location is unavailable, the static location is used and the panel
  explains why. A denial is not requested repeatedly on the same page; toggle the checkbox off/on to retry.
- After reloading, a saved enabled choice does not prompt for permission on its own. The browser may
  request permission when you send a question. Weather uses the browser location once access is granted.

Coordinates are not saved in `localStorage` or a separate location history. Location information is context for
the question sent to OpenAI; the assistant may mention the area in an answer retained in history.
Current browser location replaces the static location. A place explicitly named in the question takes priority.
The browser time zone is also sent while traveling. Coordinates and any town identification are handled by the model with web search.

Geolocation requires browser permission and a secure context (HTTPS or local loopback).
The server is still accessible only on this PC through `127.0.0.1`; network/mobile access and HTTPS are not configured.
This prepares location support for mobile use without making the app accessible on a phone.
See [Geolocation API](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition).
Verification: `node tests/test_location.cjs`, `python -m unittest tests.test_location`.
Local checks: `node tests/test_web_frontend.cjs`, `node tests/test_settings_view.cjs`,
`python -m unittest tests.test_backend tests.test_chatgpt`.

1. If an old server is running, stop it with Ctrl+C. Run `start.cmd` again and reload the page (Ctrl+F5 if needed).
2. In **ChatGPT response**, click **Continue with ChatGPT**.
3. Sign in yourself in the OpenAI window with your Plus account and review permissions for **Hlas Local**.
   Besides sign-in, **ChatGPT subscription usage** must be allowed. No API key or credit purchase is required.
4. After redirecting back, the app loads models available to your account. Select one.
5. Type in **Your question** and click **Send question** or Ctrl+Enter.
6. The response streams in. The next question receives this conversation's history.
7. After voice transcription, text is copied into an empty question field. **Use latest transcript** also works.
   Edit it if needed; it is sent only when you click **Send question**.

The connection shares subscription limits rather than adding a separate allowance.
It cannot access existing ChatGPT chats or memories. Local reminders, Home Assistant tools and web search are described in separate sections of this README.
Models come from the account; no paid API key or alternative billing is used automatically.
Subscription usage can only be conclusively verified through user sign-in and the first real response.

**New conversation** creates a saved chat whose history survives restarting.
Changing accounts or signing out starts a new active chat; older local conversations are retained and are not
partitioned by OpenAI account. Unfinished/failed exchanges are archived but excluded from completed model history.
See the storage section above.

## Stored sign-in data

Connections, including this installation's stable ID, accounts and refresh tokens, live in
`.local/connections.dpapi`, encrypted by Windows DPAPI for the current Windows user.
`.local` is ignored by Git and not served over HTTP. Access/refresh tokens are not sent to frontend JavaScript,
saved in localStorage or written to logs. The file is not freely portable to other users or computers; do not share it.
Select individual saved accounts/workspaces before signing in again; their registrations and tokens are separate.
**Sign out** attempts to revoke the refreshable session at OpenAI and clears local tokens.
If network sign-out fails, the app reports it; disconnect the application in ChatGPT settings if needed.

## Response voice

Response audio is intentionally not automatically persisted in files, SQLite or backups. Reading a saved answer again regenerates TTS from its text using the current voice and settings. The player and sentence queue hold audio temporarily in memory; manual WAV downloads remain available. This decision from November 6, 2026 preserves the effect of later voice tuning.

**Conversation volume** in Response voice (TTS) controls answers, repeated reading and voice samples (default 100%).
**Remark volume** in Spontaneous remarks applies automatically to remarks and their previews (default 50%).
Both values are saved on the server, work during playback and range from 0–100%; zero mutes audio. They do not change system volume.

**Response voice** runs TTS locally: Piper on the CPU, optional XTTS-v2 on the NVIDIA GPU.
Neither uploads text to cloud TTS or consumes API credits; Piper does not consume VRAM.
The standard installation downloads female **Kasandra** (Czech, medium) and **Amy** (English, medium) voices into `models/piper`. They are the defaults for their respective languages; saved custom selections are preserved.

1. Restart the server after updating and reload with Ctrl+F5.
2. Select a voice and click **Play sample**. Compare the voices and adjust speed if desired (0.5×, 0.7×, 0.85×, 1×, 1.15×, 1.3× or 1.5×).
3. After ChatGPT answers, click **Read latest response**.
4. Optionally enable automatic reading of new answers sent from this tab.
   With sentence streaming enabled by default, speech starts after the first complete sentence and its audio are ready.
   Otherwise, it waits for the full answer. Reloading history does not automatically play it.
5. **Stop speech** stops playback or cancels waiting for generated audio.
   The basic mode stops speech before recording, sending another question or starting a new conversation;
   headset/queue behavior is described below.
6. Replay using the player or save the audio manually as WAV.

If the browser blocks autoplay, click ▶ in the player.
The selected voice is preloaded silently when the page opens and when the voice changes, so model loading can
overlap with recording or waiting for the LLM. Only one model stays in memory. If reading starts before preloading
finishes, it waits for the same speech lock; preloading failure falls back to normal loading during synthesis.
Model loading is measured separately from synthesis. It can still delay speech immediately after startup or a voice change.
Cancelling a wait does not stop CPU work already running, but its result will not play.
Trying another voice too quickly reports that the previous one is still being prepared.
Mika reads single-line code blocks. It skips multiline blocks during streaming and says
“The code sample is in the text” when synthesizing the full text in one pass. Reading leaves the history text intact.
Mika reads the hostname of any visible web address, for example `www.auto.cz` from
`https://www.auto.cz/nakup?test=1`. This applies to HTTP(S) addresses, `www.` addresses and bare domains.
For links, Mika reads the visible label and shortens any address in the label the same way. It skips link targets,
image addresses and the source list below the answer. Streaming keeps an address in one segment. Dots in the hostname
are spoken as “tečka” or “dot” according to the language.
Surrounding sentence punctuation remains available for segmentation. Bare-domain recognition is heuristic;
standalone common filenames such as `README.md` and `config.defaults.json` remain readable.
A single reading is limited to 16,000 characters. Audio is generated in memory and written to disk only by the save button.
Judge rhythm and naturalness by listening. Sentence streaming generates separate clips; small gaps and less continuous
intonation than a full recording are possible.

### Selecting XTTS-v2 voices directly in the application

**Settings → Response voice** lists **XTTS · Ana Florence**, **XTTS · Barbora MacLean** and the other built-in voices alongside Piper.
The catalog includes 58 speakers for both Czech and English; the menu follows the conversation language.
Select a voice and click **Play sample**. The choice is saved just like Piper, including its language profile.
The same voice is used for answers, replaying history and remarks. Speed, stopping playback and lip movement
continue to use the shared speech queue.

XTTS preloads silently after the saved voice selection is restored, and when selected manually.
Preparation loads the model and runs a short silent warm-up through the same inference path as speech,
once per worker. Warm-up audio is discarded and never played or saved. The first preparation can take about
a minute; progress and errors appear below the player. “XTTS is ready” appears only after preparation completes.
Starting playback earlier can still wait for that preparation. One separate local process holds the model on GPU
and changes speakers without reloading or repeating a successful warm-up.
Playback shares an ongoing preparation request and shows that it is waiting for preparation rather than synthesis.
Stopping cancels that playback wait; background preparation may finish normally. If real speech starts without
preloading, it initializes the model directly without inserting a separate silent warm-up before the requested text.
Switching back to Piper terminates the XTTS process and releases GPU memory. Active synthesis finishes first;
stopping playback discards its result and the remaining queue. With complete-WAV synthesis, the current computation
finishes normally. With XTTS audio streaming, disconnecting the stream stops its worker once the disconnect is detected;
the next request may need to reload the model. The browser controls the shared text-segment playback queue in both modes.

**Settings → Response voice** includes two independent switches:

- **Split sentences into smaller clauses** (`splitSpeechClauses`, on by default) enables comma, quote,
  parenthesis and similar boundaries for both Piper and XTTS, including saved answers. When off, sentences and
  the configured long-segment word limit still apply; the minimum-clause-length setting has no effect.
- **Stream XTTS audio while it is generated** (`xttsAudioStreaming`, off by default) starts playback
  once at least three seconds of audio arrive or a shorter segment completes. Piper leaves the saved
  choice in place and disables the control.

XTTS streaming uses local `inference_stream`, flushed PCM/WAV packets over HTTP, and Web Audio scheduling through
the existing player. It preserves volume, pause/resume, stopping, answer order and lip sync. Lead-in silence is added
once per text segment, not per technical audio block. Seeking and WAV replay/download become available once the
complete segment arrives. Autoplay restrictions may require clicking ▶. A segment is limited to 64 MiB of PCM;
incomplete or invalid streams report an error. The total/per-answer clip-buffer limits still apply to text segments.
The initial audio buffer smooths out variations in synthesis speed. When synthesis stays slower than
playback, it can still pause for more audio. Piper keeps the complete-WAV path.
For both Piper and XTTS, Web Audio keeps one output stream attached throughout an answer and plays 125 ms of
silence after each text segment before advancing or closing the output. This playback-only tail is not added
between technical streaming blocks or included in downloaded WAV files. The existing lead-in defaults to 125 ms.
GPU/HTTP check: `.venv\Scripts\python.exe scripts/check_xtts_stream.py`; it uses temporary settings, plays no audio,
and writes only to `test-output/xtts-stream-check/`. On November 9, 2026, RTX 3070: first audio after 1.675 s,
7 packets, total generation 10.583 s for 6.511 s of audio, after separate model loading and warm-up.

**Signed numbers:** the TTS input expands `-10`, `−10` and `+5` to spoken signs in the voice language
(Czech “mínus”/“plus”, English “minus”/“plus”). This applies at the start of text, after whitespace or
an opening parenthesis/bracket, with the sign immediately followed by a digit. Piper and both XTTS modes
share this preparation; displayed and stored answers are unchanged. Ranges such as `10-15`, dates and
Markdown list markers are not treated as signs. Translations live in `data/tts-symbols.json`.

**Abbreviation pronunciation:** Piper and both XTTS modes use `data/tts-abbreviations.json` with separate Czech and English pronunciations. The default dictionary contains 34 common, mostly technical abbreviations, such as Czech `GPU` → “dží pí jú”, `CPU` → “sí pí jú” and `USB` → “ú es bé”. Only complete known abbreviations with exact letter case are replaced; unknown abbreviations, lowercase `gpu`, and abbreviations inside longer words or identifiers remain unchanged. Text domain is not inferred. Displayed and saved answers remain unchanged. Edit the dictionary without changing code; data changes load at the next speech generation. An empty language dictionary disables conversion. Phonetic spellings assist synthesis; verify pronunciation with the selected voice.

**Units, ranges and equations:** before synthesis, both engines expand known unit symbols, including SI prefixes,
products, quotients and powers (`km/h`, `mg/mol`, `µg/m³`, `m/s²`). Czech unit forms distinguish one, two to four,
other integers and decimals; English distinguishes singular and plural. Prefix symbols are case sensitive:
`mg` is a milligram and `Mg` a megagram. The prefix catalog follows the [BIPM table](https://www.bipm.org/en/measurement-units/si-prefixes/).
Symbols, inflected names, aliases, prefix names, operator wording and context hints live in `data/tts-notation.json`.
This catalog can be extended without editing application code; unknown units remain unchanged.
Data units include bytes (`B`) and bits (`b`, `bit`) with SI prefixes: Czech `24 GB` is spoken as “24 gigabajtů”, `24 Gb` as “24 gigabitů” and `100 Mbit/s` as “100 megabitů za sekundu”.

- `10-20 km/h` becomes “10 to 20 kilometres per hour”; written-out known units also identify ranges.
- A typographic dash also identifies a range without a known unit. An ambiguous bare `5-10` stays unchanged.
- Numeric arithmetic supports `+`, `-`, `−`, `*`, `×`, `/`, `÷` and equality/inequality signs.
  `5-5=0` becomes “5 minus 5 equals 0”; explicit calculation context takes precedence over range detection.
  Verbal result cues such as “is”/“equals” also identify subtraction. Results are read, never calculated or corrected.
- `≥10`/`>=10` becomes “greater than or equal to 10”; `≤`, `<=`, `<`, `>`, `≠`, `!=`, `≈` and `±` are also read.

These are conservative notation rules, not a general algebra parser. Numeric dates and identifiers are preserved;
arbitrary units, grouped unit expressions and ambiguous natural-language context may need catalog/rule additions.
The browser preserves numeric operators and avoids splitting numeric ranges at their dash before sending text to TTS.
In Czech XTTS, periods after spoken equation results/range endpoints remain sentence punctuation, not ordinal suffixes.
Czech ordinal ranges also use their context: `10.–11. hodiny` becomes “desáté až jedenácté hodiny” and
`**21.–22. listopadu**` becomes “dvacátého prvního až dvacátého druhého listopadu”. Both engines share this
preparation. Hour forms, date forms, following nouns and range separators live in `data/tts-numbers.cs.json`;
the browser keeps ordinal ranges together while receiving text incrementally.

**XTTS trailing-period hack:** a sentence-final period can trigger an unpleasant extra sound,
such as a syllable resembling Czech “čé” or “ké”. This depends on the sentence and is especially disruptive in short remarks;
listening checks found that removing the final period suppressed the sound while keeping the voice natural.
XTTS therefore removes trailing periods (including ellipses before closing quotes or brackets) immediately before tokenization,
after sentence splitting in both the application and XTTS. This works around a model defect rather than fixing its cause.
Do not remove periods earlier: they are needed to split the text into segments correctly.
The same preparation applies to complete WAVs, audio streaming and the standalone listening lab;
displayed/stored text, internal punctuation, question/exclamation marks and Piper input are unchanged.

Czech XTTS input normalizes numeric dates, date ranges and ordinal numbers before Coqui's tokenizer,
whose bundled Czech num2words implementation cannot expand ordinals. Editable month names and ordinal forms
live in `data/tts-numbers.cs.json`; known dates use genitive day forms, other known ordinals use basic forms,
and larger ordinals fall back to cardinal numbers. This is speech preparation, not a complete Czech grammar engine;
stored chat text and Piper input are unchanged. Empty dependency errors now include an error class or a fallback message.

The `tts-numbers.cs.json` file is a Czech-specific workaround. English input skips this step
and Coqui handles number expansion directly, so no `tts-numbers.en.json` file is used.

The model, built-in voices and synthesis are local. Initial installation requires internet downloads. Model hub access and telemetry are disabled
during synthesis. The `.local/xtts-venv` environment does not change the `.venv` used by STT and Piper.
Whisper and XTTS do share VRAM; if memory runs out, the application reports an error rather than silently
changing the voice or moving computation to the cloud. All 58 XTTS voices share one model;
its download and cleanup use the shared voice cache described below.

Speaker definitions live in `data/xtts-voices.json`. Runtime defaults live in the `xtts` section of `config.defaults.json`;
partial user overrides belong in the top-level `xtts` section of `.local/config.json`.
`enabled: false` hides XTTS from available voices, `pythonPath` and `modelDirectory` specify the local installation,
and `requestTimeoutSeconds` bounds each request (300 s by default, range 10–900 s).
`warmupOnPrepare` defaults to `true`; explicit `false` skips warm-up and leaves first-inference initialization
to the first spoken clip. Editable warm-up phrases live in `data/xtts-warmup.json`.
Preparation reports `load_seconds` and `warmup_seconds` separately. Normal WAV metrics still show voice-loading
and synthesis time; preloading moves the initialization cost earlier rather than eliminating it.
GPU/HTTP verification on November 9, 2026 (RTX 3070): loading 30.83 s, silent warm-up 3.66 s;
switching speakers reused the worker with no repeated warm-up. Report: `test-output/xtts-app-check/20261109-132514/results.json`.
Explicit values are preserved; changing paths starts a new process on the next request.
With custom paths, keep `xtts.modelDirectory` consistent with the download location in `xttsLab.modelDirectory`.
The model and its outputs remain subject to the non-commercial CPML license linked below.

Checks: `.venv\Scripts\python.exe -m unittest tests.test_xtts_backend tests.test_xtts_worker tests.test_xtts_text tests.test_speech tests.test_config_defaults -q`,
`node tests/test_speech_queue.cjs` and `node tests/test_i18n.mjs`.
Real GPU and HTTP check: `.venv\Scripts\python.exe scripts/check_xtts_app.py`.
It verifies available voices, two Czech syntheses, process reuse across speaker changes and termination when switching back to Piper;
WAV files and results are saved only under `test-output/xtts-app-check/`. User settings are not changed.
Verified on November 8, 2026 with an RTX 3070: first load 30.5 s, speaker changes without reloading the model.

### Vocal reaction management and listening experiments

In **Settings → Vocal reactions**, create named reactions and upload several source recordings per reaction. Each reaction has a collapsible row styled like the animation list. The heading shows its name and recording count; click it to reveal recordings and controls. Delete the entire reaction with the trash icon in the heading, then confirm in the dialog. At most one reaction remains expanded, and its state survives list updates. Names save automatically after a short typing pause or when leaving the field; event assignments retain their identity. Choose a female or male source before selecting files. Uploads start automatically when files are selected. Multiple files can be uploaded together: mono or stereo 16-bit PCM WAV, 16–48 kHz, up to 30 seconds and 12 MiB per file. Stereo is downmixed to mono without gain adjustment.

Recordings appear in an always-open bordered panel as compact rows without expansion, styled like the animation list. Each row has three icons on the right: **Play original**, **Play converted** and **Delete recording**. Conversion preview becomes available after preparation for the current voice and speed. Deletion removes the original and its conversions for every voice; use the shared upload action to add another recording. There are no file-disable controls, separate replacement actions or per-voice rejection states. **Delete reaction** removes the entire group and its recordings; existing event references remain unavailable until reassigned.

References are selected by **How should the assistant refer to itself?**: female or male. There is no additional gender selection based on the TTS voice. In **Event reactions**, select a custom group in **Saved vocal**, including groups without recordings. Playback randomly selects a matching file, preferably different from the previous one. It uses the current conversion for the selected voice; missing, stale or corrupted conversions fall back to the corresponding original. Without a matching original, audio is skipped while text and animations continue. Events never generate audio.

Changing voice, speed, gender or library contents prepares only missing conversions. **Prepare missing sounds** also starts preparation with automatic generation disabled. The interface shows phase and file count, cancellation and retry. One job runs at a time, superseding earlier selections. A completed job cannot republish a deleted source or publish against an outdated catalog or converter configuration. Cache identity includes source ID and content, voice, speed and generator settings. Renaming a group does not invalidate its conversions.

Install the generator with `setup_cosyvoice.cmd`. Preparation uses one logical CPU, below-normal priority, the available GPU and a monitored 3 GB RAM reserve; references share Mika's normal TTS process. Generation may take several minutes. Originals remain playable without the generator. Current processing preserves raw peaks before matching template RMS; this does not guarantee crack removal or perceptual quality. Playback uses the shared speech queue, voice reaction volume and selected audio output. Stopping speech or the event, or starting recording, interrupts it.

The catalog, originals and derived files live in `.local/vocal-reaction-library/`, configured by `vocalReactions.libraryDirectory`; an empty value disables the library. Default groups, reference texts and processing settings live in `data/vocal-reaction-library.defaults.json` through `libraryDefaultsFile`. Shared options from `config.defaults.json` can be overridden in `.local/config.json`, including `automatic`, `selectionDelayMs` and `timeoutSeconds`. Sound sources are uploaded recordings and any explicitly listed entries in `web/assets/sounds/catalog.json`, including their voice conversions. The bundled catalog is currently empty. The library starts empty, without system sounds or predefined reaction groups. There is no fallback to bundled templates, experimental clips or legacy packs; a missing library index also starts empty. Upload your recordings through the library after listening review. An explicitly empty catalog stays empty.

Library verification on November 15, 2026: 54 targeted vocal-reaction Python tests and all 89 JavaScript test files passed. A real Narelle conversion produced one 1.38-second clip (66,284 bytes); the next request reused the cache without regeneration. The result is in `test-output/vocal-library-smoke/result.json`, with logs in `logs/vocal-library-*.log`. The complete Python run was not green: ChatGPT and Home Assistant connection tests encountered 12 Windows DPAPI errors; this is not a claim that the full suite passed. Automated checks alone do not establish listening quality.

#### Waiting vocals and recording limits

In **Settings → Vocal reactions → Conversation vocal reactions**, enable **Fill response waiting**, set **Waiting delay (seconds)** and check one or more **Waiting sound groups**. Default delay is 2.5 s; range is 0.5–3600 s. This is disabled by default and requires automatic reply reading and a selected voice. Manage groups and recordings in the same saved vocals section. Group names use the interface language; system groups precede user groups, both sorted alphabetically. No checked groups means silence; an empty selection survives library loading.

During the initial wait for reply audio, each vocal first randomly selects a checked group, then an existing recording within it. Groups have equal probability regardless of recording count; the delay restarts after each completed vocal. Recordings may repeat within a pause and across replies. Playback uses the existing voice player, current voice and prepared conversions, reaction volume and current audio output. Missing audio is skipped; fillers never generate audio or request an LLM. Short neutral sounds such as “hmm…” suit waiting; users choose recordings.

Fillers stop when the first reply audio is ready, rather than at the first incomplete token. Reply audio takes priority even during a vocal, for streamed and whole-response reading. A new question, user speech or manual recording, stopping speech, cancellation or request errors cancel fillers. Vocals are not saved to chat or history. `waitingVocalDelay`, `waitingVocalEnabled` and `waitingVocalGroup` are saved in `.local/config.json` with defaults in `config.defaults.json`. Custom assignments and explicit empty values are preserved. `waitingVocalGroup` and `monologueVocalGroup` are lists of group identifiers. A legacy single group loads as a one-item list and an empty string as an empty list. Each mode has an independent selection; unavailable assigned groups remain checked and can be unchecked.

**Recording - approaching limit** and **Recording - time limit reached** have separate assignments in the reaction editor. The first occurs once at 45 s when microphone warning begins; the second once at the actual 55 s limit. Continuing the same utterance does not repeat the warning; short recordings and manual stopping do not trigger the limit event. Reaching the limit does not automatically submit an incomplete question. New events preserve custom assignments and explicitly empty event libraries. Assign animations, text or saved vocals. **Sound during recording**, described below, controls voice playback during ongoing listening; animations work in both modes.

For simultaneous playback and ongoing recording, configure **Sound during recording** in the same section. Choose according to actual output wiring; it is not inferred from device names. The same output can feed headphones or speakers, so names and enabled browser echo cancellation do not establish transcript protection.

- **Speakers / unknown output — skip recording sounds**. default. Listener sounds and spoken warnings are skipped during recording to prevent Mika's voice entering STT. Recording is not interrupted. Event animations remain available; waiting fillers still work after submitting a question.
- **Headphones — no sound leakage into the microphone**. This mode permits listener sounds and spoken limit events during ongoing recording. Choose only when actually using headphones without microphone leakage, and switch back before returning to speakers. This is the user's declaration of wiring, not an automatic echo measurement. Changing the mode stops a currently playing recording reaction.

For listener reactions, enable **Listener reactions during monologues**, set **Listener reaction delay (seconds)** (default 15 s, range 0.5–3600 s) and check one or more **Listener sound groups**. This is independent of automatic reply reading and waiting fillers and disabled by default. After the configured recording duration, a checked group is randomly selected, then one of its recordings. The delay restarts after playback; repeated recordings are allowed. Reactions do not interrupt recording, clear PCM, reset its limit or submit a question. No vocal starts during a pause, transcription or other speech; continuing the utterance does not start a new recording. Completion or stopping cancels pending vocal loads. Stopping speech suppresses further listener vocals until the current recording ends.

The 45 s warning interrupts and takes priority over ordinary listener vocals; no ordinary listener reactions continue in the last 10 seconds. Spoken warnings, including any TTS text, respect the same output mode as saved sounds. Recording stays continuous even when general listening during replies is disabled; that general setting for other speech is unchanged. Actually reaching 55 s triggers a second independent event.

`monologueVocalDelay`, `monologueVocalEnabled`, `monologueVocalGroup` and `recordingPlaybackMode` are saved in `.local/config.json` with defaults in `config.defaults.json`. Group contents stay in the existing vocal library; monologue listener reactions never call an LLM or generate new audio.

Automated tests cover loading and translating groups, repeated random selection during waiting and monologues, reply and warning priority, timer and late-load cancellation, recorder state and duration preservation, switching to speakers, limit events and HTTP availability of startup scripts. They do not confirm acoustic isolation of specific headphones or listening quality.

#### Standalone listening experiments and diagnostics

Standalone experiments and evaluations live under `test-output/vocal-reactions/` and `data/vocal-reaction-evaluations.json`. Narelle's stronger local laughter repair and corrected aaah were accepted by listening; replacement B for Jirka's problematic laughter is only tentatively preferred. A manual edit of one recording is not a general library repair. Breathing was excluded from further experiments.

`setup_cosyvoice.cmd` prepares an isolated Python 3.11 and CosyVoice 2 under `.local/cosyvoice/`
and weights under `models/cosyvoice2-0.5b/`. Mika's main environment is unchanged. Selected
weights require about 4.1 GB; Python, PyTorch, dependencies and the installation cache need
additional space. Source and weights have pinned revisions. CosyVoice uses the
[Apache 2.0 license](https://github.com/QwenAudio/CosyVoice/blob/main/LICENSE); TTS voice terms also apply to the reference.

The following helpers support comparisons and experiment reproduction. Content is selected by data specifications; some require downloaded originals and earlier-round artifacts that are not included in a clean installation.

| Tool | Purpose |
| --- | --- |
| `scripts/downloaded_vocal_reaction_lab.py` | Convert downloaded templates to multiple voices; `--spec` selects the data experiment and `--directory` a new output directory. |
| `scripts/repair_vocal_transients.py` | Attenuate or replace selected regions according to `--spec`, with complete WAV files and short comparison excerpts. These are manual experiments, not automatic application repairs. |
| `scripts/vocal_reaction_variants.py` | Timing variants of existing audio selected by a data specification; requires FFmpeg. |

Downloaded-template comparison uses at most half the available logical processors: three of six on the tested computer. Application preparation, the original generation experiment and local repairs remain on one processor. Reuse stored references where possible instead of unnecessarily rerunning reference synthesis and heavy models. Application preparation logs are in `logs/vocal-prepare-*.log`; working references are removed after successful completion.

`vocal_reactions.cmd` reads the saved voice and speed, generates a short reference and closes
its own XTTS process before generating reactions. The reference, nine laughter/breath attempts
and an `index.html` listening page go into a new `test-output/vocal-reactions/` folder; diagnostics
go into `logs/`. Pass `--voice xtts:cs:narelle-moon` to select an installed voice without changing
app settings. An empty voice is not replaced and missing voices are not downloaded automatically.

The original generation experiment starts at below-normal priority with affinity to one logical processor
and one numerical thread; child processes inherit affinity. On this six-thread CPU, this limits
these processes to approximately one sixth of total CPU. Every two seconds, a supervisor checks
available RAM and stops the run if it falls below 3 GB; this is not a hard allocation limit.
Disk and GPU usage are not capped. Cancellation and timeout of the main script stop its process
tree on Windows. Announce further heavy runs in advance.
`vocal_reactions.cmd --resume --directory test-output/vocal-reactions/first-narelle` reuses the
existing reference and skips successful clips, checking the reference checksum first.
The loader excludes unnecessary training objects from the CosyVoice configuration.

Run a further listening round with `vocal_reactions.cmd --experiment data/vocal-reaction-pair-followup.json`.
The experiment file selects expression types, seeds, an existing voice reference and comparison clips.
The selected voice and speed must match the reference, whose checksum is also verified.
The new page presents selected original clips alongside new candidates. Experiment options are
saved in the report for later `--resume`; saved application settings are not overwritten.

Create lightweight timing variants of a selected clip without loading a model with
`python scripts/vocal_reaction_variants.py --experiment data/vocal-reaction-tempo-variants.json --directory test-output/vocal-reactions/tempo-narelle`.
The output directory must be empty. The input clip and tempos are defined in the data JSON; FFmpeg must be on `PATH`.
The `atempo` filter changes tempo without an intended pitch change, but naturalness needs listening evaluation.
These are derivatives of the same expression. This script also uses below-normal priority, one logical processor and RAM monitoring.

Generation defaults to CPU. Individual `vocalReactionLab` defaults in `config.defaults.json`
can be overridden in the same section of `.local/config.json`, for example setting `device`
to `cuda` when enough VRAM is available. Inputs and localized references are stored in
`data/vocal-reaction-samples.json`; empty lists are not replenished. CosyVoice disables
Hugging Face access during synthesis.

Standalone `[laughter]` and `[breath]` tags are experimental: listeners must judge voice
similarity, naturalness and unwanted words. A breath is not a guaranteed sigh; melodic
humming is not included yet. The JSON report records timings, sizes and individual errors.
Standalone experiment outputs are not imported into the application library automatically; upload usable recordings after listening review.

### Standalone XTTS-v2 listening test on NVIDIA GPU

Piper remains available alongside optional XTTS. The standalone listening lab runs in `.local/xtts-venv`,
without changing the main `.venv`, STT or conversation voice settings. It compares voices outside a conversation.

1. Run `setup_xtts.cmd` once. It downloads CUDA PyTorch 2.8, Coqui TTS 0.28 and the XTTS-v2 model
   into `models/xtts-v2`. Allow several GB of downloads and free disk space; installation needs internet access.
2. Run `test_xtts.cmd`. It generates the same Czech samples on GPU using Ana Florence, Claribel Dervla
   and Barbora MacLean, plus a CPU comparison with the installed Piper Kasandra voice.
3. A local page with audio players opens. Each run has its own `test-output/xtts/<time>/` directory
   with `index.html`, WAV files and `results.json`; `test-output/xtts/latest.html` links to the latest successful run.

Synthesis itself runs offline, without uploading text or recordings, cloud APIs or per-utterance charges.
Measurements cover complete WAV generation, the first generated streaming chunk and RTF (below 1 means faster than real time).
The first chunk is not measured audible playback latency. Model loading, a warm-up pass and peak memory
allocated/reserved by PyTorch are reported separately. This test does not verify simultaneous STT and TTS computation;
the RTX 3070 shares VRAM with Whisper, the avatar and other applications. If memory runs out, free GPU memory and retry.
The listener must assess voice character, accent and pronunciation; better results than Piper are not guaranteed.

Verified on November 8, 2026 with an RTX 3070: 9 XTTS WAV samples and 3 Piper comparison WAVs were generated.
After warm-up, the first XTTS chunk took 1.00–1.41 s; streaming RTF was 1.14–1.27,
so generation was slightly slower than real time. Model loading took 30.4 s, the warm-up pass 13.9 s,
and peak memory reserved by PyTorch was 2634 MiB. This excludes GPU memory used by other applications.
Continuous conversation and simultaneous Whisper use require separate verification before integration.

Additional options:

```bat
test_xtts.cmd --speaker "Ana Florence"
test_xtts.cmd --list-speakers
test_xtts.cmd --reference "D:\Audio\reference.wav"
```

A clean custom voice recording replaces the built-in voices; use a recording you have the right to use.
Editable Czech texts live in `data/tts-listening-samples.cs.json`, and English texts in `data/tts-listening-samples.en.json`;
adding or removing a sample requires no code changes. Czech is the default set. For English listening, set
`xttsLab.samplesFile` to `data/tts-listening-samples.en.json` and `piperVoices` to English voices or `[]`.
The sample file's `language` field determines the XTTS language. The former `data/tts-listening-samples.json`
name remains supported in user configuration: an existing file keeps its contents; otherwise the Czech set is used.
Default parameters live in the `xttsLab` section of `config.defaults.json`. User overrides belong in the same-named
top-level section of the existing `.local/config.json` (beside `values`, not inside it).
The lab never writes configuration and preserves explicit empty lists: `piperVoices: []` disables Piper,
and `speakers: []` requires `--speaker` or a custom recording. For example, the partial override
`"xttsLab": {"speakers": ["Ana Florence"], "streaming": false}` tests just that voice in complete-WAV mode.
`--no-piper` skips Piper for one run. Change `samplesFile` to use another data file.

The model and its outputs are governed by the [Coqui Public Model License](https://huggingface.co/coqui/XTTS-v2/blob/main/LICENSE.txt),
which permits non-commercial use including personal testing. It is not a license for commercial deployment.
Sources: [XTTS-v2](https://huggingface.co/coqui/XTTS-v2),
[XTTS documentation](https://coqui-tts.readthedocs.io/en/latest/models/xtts.html),
[maintained Coqui TTS](https://github.com/idiap/coqui-ai-TTS).

Checks without downloading the model: `.venv\Scripts\python.exe -m unittest tests.test_xtts_lab tests.test_config_defaults -q`.

### One voice selector, automatic downloads and caching

Choose a voice in **Settings → Response voice**. The single menu includes ready and undownloaded voices
for the conversation language, marked **Ready to speak** or **Download model · size**. There is no second
model selector, **Use voice**, manual download action or catalog refresh control in the interface.
The bundled catalog includes 38 English and 3 Czech Piper variants and 58 XTTS speakers for both languages.
A link below the selector provides information about the selected model and its usage terms.
An explicitly empty saved choice remains empty. If no specific voice is selected and no cached fallback is ready,
the menu shows **Choose a voice…** and opening the selector alone does not download anything.

Selecting a missing voice starts a background download. Progress appears below the menu; once complete,
**Play sample** becomes available and the model preloads silently. Leaving the page, stopping playback or choosing
another voice does not cancel the server download. Downloaded models stay on disk, so switching back works offline.
Concurrent requests share the same transfer, including different XTTS voices. Pending speech can be stopped
without its audio playing later. Errors preserve the selected voice and expose **Retry voice preparation**.

The first XTTS selection also prepares the separate `.local/xtts-venv` environment if necessary; the main
STT/Piper environment is unchanged. The XTTS model is approximately 1.87 GB; its first environment installation
also downloads several GB of CUDA/PyTorch libraries. All 58 voices share the model, so changing speakers downloads
nothing else. `setup_xtts.cmd` remains an optional preinstallation method. Synthesis runs fully locally after installation.

**Remove unused voice models**, directly in voice settings, explicitly frees disk space.
Cleanup preserves the current choice, the loaded voice and voices saved in language profiles. If any protected voice uses XTTS,
the entire shared model is kept. Cleanup does not run during downloads or synthesis, remove the voice environment,
user recordings or unrelated files, or change saved choices. Ordinary voice changes never automatically delete models.
Automatic XTTS cleanup is restricted to model directories inside the project's `models/` folder.

Piper verifies sizes and MD5 checksums against its catalog; XTTS verifies sizes and SHA-256 values from
`data/xtts-model.json`. Partial transfers never become ready models and failed transfers can be retried.
Models live in `models/piper/` and `models/xtts-v2/`, outside Git and chat backups. Browsing the catalog
and using a ready voice require no internet. No subscription, API credit use or permanent audio history is added.
Piper multispeaker models still use their default speaker. Catalog source:
[Piper voices](https://huggingface.co/rhasspy/piper-voices/blob/main/voices.json).

Verification: `.venv\Scripts\python.exe -m unittest tests.test_voice_cache tests.test_voice_library tests.test_xtts_backend -q`,
`node tests/test_voice_library.cjs`, `node tests/test_voice_selection.cjs`, `node tests/test_speech_queue.cjs`.

### Reading while text is generated

Enable automatic reading and leave **Start reading sentence by sentence before the response is complete** checked.
The first finished speech segment goes to the selected local speech engine without waiting for the complete LLM response.
More segments are prepared during playback, up to two completed clips ahead.
Only one TTS synthesis runs at a time; clips play sequentially without overlap.
An unfinished final sentence without punctuation is read after the response completes.
With **Split sentences into smaller clauses** enabled, segments also split at commas, colons, semicolons and dashes.
Sentence endings and ellipses (`..`, `...`, `…`) remain boundaries with either setting.
Quoted and parenthesized passages are separated from surrounding text, including nested passages;
apostrophes within words, decimals, times, numeric ranges and word-internal hyphens do not create boundaries.
`speechClauseMinChars` (24 by default) avoids tiny clips at commas, colons, semicolons and dashes;
set it to 0 in **Settings → Conversation, storage and performance** to split even short clauses. Quotes, parentheses and sentence endings
are independent of that limit. Each clip retains its punctuation and the configured `speechLeadInMs` silence
(125 ms by default), which also provides a pause between segments. This can shorten the wait for the first words,
especially with XTTS; more short synthesis requests can increase total generation time.
Very long segments still split at word boundaries according to `speechChunkChars`. Splitting handles common
Czech and English abbreviations and Markdown code/links, but is not a complete language parser.
Manual reading of saved answers and **Read latest response** use the same segment boundaries and playback queue,
even when automatic reading or reading during text generation is disabled. Older messages do not need conversion;
their text is split whenever playback is started. Voice samples remain one text segment and can also use XTTS audio streaming.

Stopping speech, a new interrupting question or voice interruption discards the remaining queue and late results
from the old synthesis. The completed answer is not read again in full. LLM failure/cancellation stops the remaining
voice queue; already spoken sentences may have belonged to an answer that never finished.
The headset option also applies during queued playback.

If autoplay is blocked, click ▶ once; subsequent clips continue in order.
**Save this segment as WAV** saves the selected clip, including during manual reading of saved answers;
it does not combine the entire answer into one recording.
Verification: `node tests/test_speech_chunks.cjs` and `node tests/test_speech_queue.cjs`.

Voices and licenses:

- Kasandra: [ondrazarici / Cassandra-Kasandra-piper-cz](https://huggingface.co/ondrazarici/Cassandra-Kasandra-piper-cz),
  author Ondřej Šimek, CC BY 4.0 according to the model card.
- Jirka: [OHF-Voice voice datasets](https://github.com/OHF-Voice/voice-datasets), CC0 according to the model card.
- Model cards are in `models/piper/*.MODEL_CARD`.
- Piper runtime: [OHF-Voice/piper1-gpl](https://github.com/OHF-Voice/piper1-gpl), GPL-3.0.

## Short spontaneous remarks

The only enable switch, **Play remarks automatically while idle**, controls automatic playback and is off
by default. It is saved in `.local/config.json` as `remarksAutomatic`; the default lives in
`config.defaults.json`. Disabling cancels the currently prepared or playing automatic remark.
Manual previews require no enable checkbox and work with automatic playback off.

**Settings → Spontaneous remarks** contains a manual preview library of 18 Czech/English character lines:
cheerful, playful, thoughtful and small vocal expressions. Filter by mood, choose a line or use
**Choose another remark**, then **Preview remark**. The text follows the conversation language independently
of the interface language. Playback uses the current response voice and speed, facial cues and optional gestures;
the gesture preference is saved on the server. An installed voice is required. TTS humming is experimental,
not a prepared musical recording.

Preview is available while idle: finish an active voice conversation first. Answer generation, microphone
recording/transcription, current speech, music analysis/dancing and avatar animation take priority.
**Stop remark**, **Stop all**, a new conversation/activity or changing the conversation language cancels a preview,
including pending synthesis. Speech recognition is paused even with simultaneous listening enabled and resumes
after a short speaker-tail guard. The remark does not activate a conversation or require an answer.

No LLM is called, no remark is added to chat history, and generated audio is held only temporarily in memory
and released after completion/cancellation.
Default lines express the character's stylized mood rather than an observed state of the surroundings;
they require no weather data or knowledge of the user's activity.

**Automatic remarks** use the **Play remarks automatically while idle** switch described above, off by default. The default randomized interval is
8–15 minutes of suitable idle time (configurable from 1–86400 seconds), with at least 120 minutes before
repeating a line (configurable from 1–604800 seconds). When another eligible line exists, the last one is avoided.
Manual previews also count as use; browser local storage retains only IDs and timestamps, never audio.
Automatic selection uses the complete library; the mood filter only limits the manual list.

Automatic playback requires an enabled avatar, without an active voice conversation, transcription,
response or music. Manual animations take priority; ordinary random idle animations can yield to a remark.
Switching apps or tabs, clicking, typing, drafts and open dialogs do not reset the interval or stop playback.
Background playback does not require a visible avatar. After browser timer throttling or system sleep,
at most one due remark plays; missed remarks are not queued. Eligibility is checked again before playing
prepared audio. The browser may require a manual preview before allowing the first automatic playback.

**Quiet hours** default to 22:00–08:00 in browser local time and work across midnight; equal start and end mean all day. They limit automation while manual previews remain available. Disable **Play remarks automatically while idle** to stop automatic remarks. **Stop all** cancels the remark being prepared or played and starts a new ordinary interval; it does not introduce a timed pause. Separate do-not-disturb, timed suspension and pause/resume commands are intentionally not part of remarks. Legacy values for those options and the old master switch are removed on configuration load. Contextual conversation initiation, inventing new remarks through an LLM and actual humming recordings are not implemented.

The library is configuration data, not application code. The 18 defaults are in `config.defaults.json` under `settings.remarkLibrary`. A custom list belongs in `.local/config.json` under `values.remarkLibrary`; absent values use defaults. A custom list replaces the whole default list without merging IDs. `[]` means an intentionally empty library. New distribution entries do not overwrite custom libraries. Expand **Add or edit remark** in Settings, enter text in the current conversation language, mood, expression and optional gesture, then press **Add remark**. The other language may remain empty; prepare it with the Languages button. New entries are saved and selected for preview. Select an entry and use **Remove selected remark** to delete it. Saving is immediate; errors preserve the list and drafts. Use **Edit selected remark**, change fields and press **Save remark changes** to retain its ID. **Cancel edits** returns to adding mode. Library editing works with automation disabled; adding and editing never start speech. The first change saves the entire custom list, including retained defaults; the last remark can also be removed.

Stop the server before manual editing so that a later settings save cannot overwrite file changes.
Copy the default list into the existing `values` object in `.local/config.json`, then add, edit or delete
entries there. Preserve other values and configuration metadata. The following example shows only
content for the `values` object, not the complete file:

```json
{
  "remarkLibrary": [
    {
      "id": "my-remark",
      "mood": "Playful",
      "emotion": "happy",
      "gesture": "amused",
      "text": {
        "cs": "Dnes mám rozpustilou náladu.",
        "en": "I am feeling mischievous today."
      }
    }
  ]
}
```

Each item defines a unique `id` (1–80 lowercase English letters, digits, hyphens or underscores;
starting with a letter or digit), `mood` (`Cheerful`, `Playful`, `Thoughtful`, `Vocal expressions`),
`emotion` (for example `happy`, `relaxed`, `wink`, or `null`), `gesture` (for example `nod`, `amused`,
`curious`, `think`, or `null`), and `text` with nonempty `cs` and `en` values (at most 1000 characters each).
A library can contain at most 500 entries. Keep valid JSON; configuration is validated when loaded and saved.
Then restart the server and reload the page. Text follows the conversation language (default `cs`),
independently of the interface language; there is no automatic translation.

Verification: `node tests/test_remarks_scheduler.cjs`, `node tests/test_remarks_automatic.cjs`, `node tests/test_remarks_editor.cjs`, `node tests/test_remarks.cjs`, `node tests/test_listen_frontend.cjs` and `node tests/test_speech_queue.cjs`.

## First test (about 10 minutes plus the initial download)

1. Click **Record sentence**, read the sample naturally, then **Stop recording**.
2. Listen to the entire recording: neither end should be missing, and speech should be clear and loud enough.
3. Use the sample as the expected transcript. If you misspoke, edit it to match what you actually said.
4. Select **turbo**, **NVIDIA GPU**, leave **VAD off**, and transcribe.
5. Transcribe the same recording again to measure performance with the model already loaded.
6. Switch to **large-v3** and repeat. Each model downloads its weights on first use.
7. Save results as JSON. Optionally save the WAV for a later Parakeet comparison.
8. Record 20–30 seconds of spontaneous speech, including a short pause, and compare both models again.

A new recording clears the displayed results for the previous one; export them first.
RTF = transcription time / audio duration. Loading and initial download are reported separately.
WER is an approximate word error rate: it ignores case and punctuation but treats digits and written numbers as different tokens.

## What is not implemented yet

Model responses stream in as text and can be read locally. Voice mode splits utterances by pauses rather than grammatical
sentence completeness. The avatar is connected; automatic long-term memory and importing ordinary ChatGPT chats remain deferred.
Faster-whisper is a Whisper implementation; changing implementation alone does not guarantee more accurate recognition.
Parakeet may be added as another recognizer if needed; it is not part of this prototype.

## Privacy and configuration

The selected provider receives the question and available context according to your settings.
Context can include history, summaries, memories, profile data, attachments and data from enabled
tools. ChatGPT processes this data at OpenAI, local Ollama models process it on the computer, and
cloud models process it through Ollama Cloud.

Microphone pipeline: Web Audio AudioWorklet → mono PCM WAV at 16 kHz.
Recordings stay in browser memory and, during transcription, in the local Python server's memory.
Audio/transcription comparison results are written to files only with manual WAV/JSON saving; comparison results
are lost on reload. The server retains the latest transcript in memory until another replaces it.
Conversations and attachment metadata are saved to SQLite; attachment content is in `.local/files/`.
For baseline measurements, browser noise suppression, automatic gain and echo cancellation are requested off;
the headset or driver may still process audio. Voice mode requests echo cancellation and noise suppression on,
automatic gain off. Actual support depends on the browser and device.
Speech recognition uses the configured STT language or automatic detection. The default beam size is 5
and the default temperature is 0. Models take turns in memory.

## Troubleshooting

- Missing cuBLAS / cuDNN: finish `setup.cmd` and restart the server. GPU mode does not silently fall back to CPU.
- Insufficient VRAM: close GPU-heavy applications and use turbo. CPU can be selected manually, but is not a GPU benchmark.
- First download: watch the server window and wait. No credit purchase is needed.
- Port occupied: run `.venv\Scripts\python.exe -m mika.server --port 8766 --open`.
- Sign-in did not open: allow the local page to open its sign-in window and try again. Do not copy tokens or sign-in URLs elsewhere.
- Models did not load: check connection status for errors. Click **Refresh models**, or **Continue with ChatGPT** using the same saved account.
- Subscription use denied/unavailable: check the connection in ChatGPT. Sign-in alone does not authorize subscription usage.
- Subscription limit: the app does not switch to paid API billing. Wait for the limit to reset or return later.

Sources: https://github.com/SYSTRAN/faster-whisper and https://huggingface.co/Systran.
Sign-in: https://developers.openai.com/siwc/token-sharing-open-source/sign-in
Responses: https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference
Limitations: https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations

## Initial-version verification

- WAV validation, truncated recordings, HTTP errors and concurrent-request checks passed (`python -m unittest tests.test_backend -v`).
- PCM encoding and Czech text comparison checks passed (`node tests/test_frontend.cjs`).
- Real turbo computation passed on RTX 3070 using CUDA / int8_float16, including HTTP requests with VAD.
- VAD removed test silence; without it, the model hallucinated text on silence.
- The user confirmed accurate spontaneous Czech transcription: about 18 seconds of speech transcribed in 0.67 s without VAD and 0.74 s with VAD.
- Connection tests cover PKCE/state/nonce, ID-token signature/audience/expiry, DPAPI, token rotation, streaming errors and HTTP history.
- `python -m unittest tests.test_backend tests.test_chatgpt -v` uses synthetic identities/responses without contacting the user's account.
- `node tests/test_chat_frontend.cjs` verifies transcript handoff, model selection, explicit sending and response display in a simulated DOM.
- The user verified real account sign-in and actual ChatGPT responses.
- Both Czech voices produced valid WAVs; Whisper retranscription matched the sample input. Voice tone/naturalness requires user judgement.
- `python -m unittest tests.test_speech -v` covers text normalization, request validation, concurrency and local HTTP audio delivery.
- Automated browser control was unavailable during initial verification; real-browser playback and controls required manual checking.

## Automatic handoff and continuous listening

After updating, restart the server and reload with Ctrl+F5. No additional installation is needed.
Enable each automation separately:

- **Automatically transcribe manual recordings when finished** applies to manually started recordings.
- **Automatically send new transcribed questions** sends new questions to the selected model without a click. With ChatGPT, this uses the subscription limits.
- Automatic reading of new answers from this tab prepares and plays speech.
- **Continuous listening with addressed questions and an open conversation** keeps the microphone open and processes speech segments locally.

For the first test, enable listening but leave automatic sending off. In Czech mode, say
**“Ahoj Miko, kolik je hodin?”**, wait for a pause, and check that only “kolik je hodin?” remains as the question.
Then try a follow-up without the address; it should enter the field. Say **“Konec Miko”** and verify that unaddressed speech is ignored while **“Miko, a co zítra?”** is still accepted.
Enable automatic sending and reading for the complete pipeline. ChatGPT sign-in and model selection are still required.

### Who the speech is addressed to

While listening is on, an addressed question such as **“Miko, jaké bude počasí?”**
is accepted at any time, without a prior greeting. The address is removed before sending.
A single addressed question leaves Mika waiting for the next address.

**“Ahoj Miko”** or **“Miko ahoj”** opens a conversation without an address.
Every subsequent accepted speech segment is treated as intended for Mika, including follow-up questions
such as **“A co zítra?”**. The greeting can include the first question, as in
**“Ahoj Miko, kolik je hodin?”**. Exact local music and animation commands also work without an address
in this mode; approximate command matching still requires an explicit address or greeting.
Speech from other people or a television can therefore also be accepted while the conversation is open.

**“Konec Miko”**, **“Miko konec”** or the configured inactivity timeout ends only the mode without an address.
The microphone remains enabled and addressed questions and commands still work immediately.
Unaddressed speech is then ignored; mentioning the name partway through a sentence is insufficient.
The setting **End conversation without an address after inactivity** retains the previously saved duration.
Each accepted question renews the timeout, which pauses during recording, transcription, response processing
and playback, including the short playback cooldown. Time spent preparing or speaking the answer does not
consume the interval available for the next question. An addressed question outside a conversation does not open one.

Address matching ignores accents, case and punctuation.
Ending a voice conversation does not erase history, start a new chat or turn off the microphone;
existing conversation context continues to support follow-up questions. Manually disabling listening releases
the microphone completely. Rules apply to pause-delimited speech segments, not each grammatical sentence
within one segment.
**Never** disables automatic ending of the mode without an address: an open conversation stays active until explicitly ended. Silent listening in this mode allows spontaneous remarks and idle animations; actual voice activity and response processing still pause them. Otherwise, available inactivity timeouts are 10, 20, 30, 45, 60, 90 or 120 seconds, or 5, 10, 15 or 30 minutes.
English mode uses its own address/phrases, for example **“Hello Mika”**, **“Mika bow”** and **“Goodbye Mika”**.

### Local commands from text chat

Type **Ahoj Miko** / **Miko ahoj**, **Konec Miko** / **Miko konec** or an addressed known command such as **Miko ukloň se** in the question field
and submit normally. These exact commands are handled locally before preparing an LLM request, without sending
them to the model or creating a chat turn. They work without ChatGPT sign-in and during a response.
Selected attachments remain ready to send.

Text start/stop commands control the same voice session when continuous listening is enabled.
A text start does not activate the microphone. A text stop stops speech and clears queued voice questions,
like the spoken stop phrase. Ordinary typed questions need neither an address nor an active voice session
and continue to the LLM. Mentioning a command inside a longer question does not execute it.
Typed commands do not use approximate STT-error matching.

### How speech is captured

Conversation status appears directly in the header beside the assistant's name, for example
**Mika / Listening is on**, **Thinking…** or **Loading speech recognition…**.
Hovering or focusing the link with the keyboard shows a tooltip with details, including
concurrent model loading and error explanations. There is no separate center bubble,
voice-model preparation overlay or long status block above the chat.

The microphone button in the header toggles listening and shows its current state.
It remains available when the chat is hidden. Enabled listening is distinguished from
actual speech capture and temporary pauses during a reply.

| Microphone state | Button appearance | Meaning |
| --- | --- | --- |
| Conversation active | Green microphone fill | Accepting speech without an address. |
| Approaching the limit | Orange pulsing fill and countdown | From 45 seconds, shows seconds remaining before the shared 55-second recording limit. |
| Recording limit reached | Red fill and exclamation mark for 5 seconds | The 55-second limit was reached; the question will not be sent automatically. |
| Error | Red fill and exclamation mark for 5 seconds | A microphone or transcription error occurred; see the tooltip for details. |
| Microphone unavailable | Red highlight and exclamation mark | No microphone is selected or available. The system default counts as a valid selection when an input device exists. |
| Recording | Blue pulsing fill | Capturing the question, including pauses and continued speech. |
| Standby | Green microphone fill | The microphone is on; waiting for an addressed question or greeting. |
| Paused | Orange microphone fill | Capture is paused during the assistant's reply or shortly after playback; listening remains enabled. |
| Transcribing | Blue microphone fill | STT is running while the microphone listens for continuation. |
| Connecting | Orange microphone fill | The microphone is being connected. |
| Off | Gray crossed-out microphone | Voice listening is completely off. |

The button tooltip describes its action, current state and, during recording, the recording duration.
An exclamation mark and strikethrough supplement the colors. Pulsing respects the system's
reduced-motion setting. While thinking or playing a reply, listening status remains readable
on the microphone while the text beside the name describes the assistant's activity.

The speaker button between the microphone and **Stop all** temporarily mutes all Mika playback,
including speech, sound reactions, spontaneous remarks and previews.

| Audio state | Button appearance | Meaning |
| --- | --- | --- |
| Preparing TTS | Orange speaker | The voice model is preparing and the button remains available. |
| Sound on | Green speaker | Mika audio is enabled and nothing is playing. |
| Playing | Blue speaker | Mika is playing speech or another sound. |
| Sound off | Gray crossed-out speaker | Mika playback is muted. Unmuting preserves the volume. |

Playback continues silently while muted, so elapsed audio does not replay.
Mute lasts until sound is restored or the page is reloaded.

After the configured pause (including the 1-second option), STT starts while the microphone continues
buffering the same utterance. Sustained speech resuming before the transcript is committed invalidates
that result. After the next pause, the complete accumulated audio is transcribed again; this can repeat.
Only one STT request runs at a time, and only the latest waiting snapshot is retained. The audio thread
confirms that no continuation has started before any transcript, voice command or gesture is accepted.
There is no additional fixed waiting interval. Brief clicks do not count as sustained continuation.
Once a result is committed, later speech starts a new utterance. The combined recording retains the
55-second limit; reaching it does not automatically send the question. Disabling listening clears the buffer.

An LLM or Home Assistant failure ends that request without blocking new voice questions. A failed
voice command is not restored into the question field, and questions queued before the failure are
discarded rather than retried automatically. The error stays in the status line; user-written drafts
and failed manual questions remain protected in the input field.

Before automatically handing off a transcript, continuous listening checks recognition confidence, estimated
non-speech probability and repetition. Single-word transcripts have stricter thresholds so coughs/noise are
less likely to become questions. Rejected results are not sent to the LLM; the session remains active until
its normal timeout. This heuristic can reject unclear real speech and cannot catch every false transcript.
Manual transcription tests remain unfiltered. API results include raw text, segment metrics and any rejection reason for debugging.

**Transcription strictness** is configurable in **Settings → Microphone**.
Choices are **Relaxed**, **Normal** (original thresholds), **Strict** (new default) and **Very strict**.
The server saves `sttStrictness`; the next captured segment uses it without restarting listening.
Higher strictness rejects more uncertain results but may also reject real short/unclear answers.
It is not a cough detector or a ban on the word “konec”; confidently recognized words can pass in every mode.
The API returns the selected mode as `quality_level`. Manual comparison transcription remains unfiltered.

- No cloud recognizer or separate neural wake-word detector is used. Local Whisper transcribes short segments
  even while waiting for the address. Unaddressed speech outside an open conversation is not passed to the model.
- The browser detects speech by signal level and splits it after a pause. Up to 0.5 s before detected onset
  is retained. Subsequent transcription uses faster-whisper's Silero VAD.
- Lower the threshold (e.g. -48 dBFS) if quiet speech is missed; raise it if noise triggers too often.
  Increase the pause when thinking pauses split questions too early.
  Earlier setup notes used 1.4 s by default and 2.8 s as a longer example; current choices are 0.5, 1, 1.5, 2, 2.5 and 3 s.
- Segments are limited to 55 s. Reaching the limit does not automatically send an incomplete question; try a shorter one.
- In basic mode, new segments are neither captured nor queued during LLM waiting or speech preparation/playback.
  An additional 650 ms is allowed after speech ends. Enable headset mode below for simultaneous listening.
- Conversation timeout does not run during speech or the assistant's answer.
- Ignored speech outside an open conversation is not added to recording comparisons; the latest local transcript may remain temporarily in server memory.
- Manual recording is disabled while continuously listening. Disable listening to run comparison tests.
- Use one voice tab. STT and conversation state are shared by the server.
- Automatic sending does not overwrite a typed draft. Insert/send the transcript manually in that case.
  Repeated transcriptions of the same recording are not resent automatically; network failures are not retried automatically.

Verification without a microphone: `node tests/test_microphone_indicator.cjs`, `node tests/test_voice_routing.cjs`, `node tests/test_segmenter.cjs`,
`node tests/test_listen_frontend.cjs`. These cover addressing, timeouts, sessions, pre-roll, pauses,
ignoring unaddressed segments outside conversations, response gating, cumulative STT continuation, stale-result suppression,
audio-thread finalization, recording limits and microphone release.
Actual headset sensitivity and pause detection require the user's listening tests.

### Simultaneous listening with a headset

Two independently saved options are off by default:

- **Keep listening during responses with a headset** keeps the microphone active during LLM and TTS processing.
- **Interrupt response with a new question** also lets a new accepted voice question or greeting stop the current response.
  It only applies when simultaneous listening is enabled.

Both can change while listening. Previously saved simultaneous listening is preserved;
interruption is never enabled without explicit opt-in.

Transcribing one segment still briefly blocks capture of the next.
Without interruption, accepted voice questions enter a queue when automatic sending is enabled (up to 10 waiting).
The queue is shown below chat status and can be cleared by its button.
Questions are sent one at a time as soon as the previous text generation finishes, without waiting for its audio.
The next LLM answer and speech can be prepared while the previous one plays.
A separate audio queue preserves every sentence and answer's order. A new automatic or manual question alone
does not stop prepared speech. Pausing the player pauses queued playback; preparation can continue up to the buffer limit.
Synthesis runs one segment at a time, prioritizing the currently playing answer. The global buffer holds up to eight
WAV segments including the current one, and no more than two waiting segments per answer; remaining text waits unsynthesized.
This applies to both sentence streaming and full-answer speech.
A manual question draft or selected attachments pauses automatic queue dispatch.
A failed/interrupted previous response does not automatically advance the question queue.
Without automatic sending, the latest transcript remains available through **Use latest transcript**.

The queue exists only in the current page's memory. A new/different chat or account, stopping listening,
the stop phrase, disabling automatic sending or explicit interruption clears waiting questions.
The stop phrase still explicitly stops speech and returns to waiting for an addressed question.
Outside an open conversation, unaddressed room speech is not handed off. During an open conversation, all accepted speech is treated as intended for Mika.

With interruption enabled, a recognized address or question stops the assistant's voice.
If text is still being generated, the app also requests cancellation of that response stream.
The stream closes at the next received event; the incomplete exchange is not included as completed model history.
The new question is sent if automatic sending is on, otherwise it stays in the field.
A slow/disconnected request can take time to stop. After 20 s of waiting, the new question remains for manual sending;
there is no automatic retry. Completed text answers remain in history even when their playback is stopped.

Interruption is not an immediate first-word detector: it waits for a pause and local transcript confirming an accepted question or greeting.
With speakers, AI speech may feed back into the microphone and trigger unwanted reactions; use a headset.
Disabling simultaneous listening restores microphone gating during responses.

Verification: `tests/test_voice_question_queue.cjs` checks FIFO ordering, dispatch after the LLM finishes while TTS
continues, draft protection, duplicate prevention and cancellation. The microphone-controller test covers separate
interruption opt-in and ignoring unaddressed speech outside conversations. `tests/test_speech_queue.cjs` checks preparation of future speech,
playback order, buffer limits and cancellation of all waiting answers.
HTTP conversation tests verify rejecting a late old response and accepting a new question; SSE tests verify stream closure.
Real-headset concurrency requires user verification.

### Triggering animations with a double-click

Configure double-clicks on an event in **Event reactions → Double-click areas**, rather than on an animation. Assign animations and optional authored speech to the event. “Anywhere on avatar” excludes the background; head and torso groups include their corresponding subareas. One matching event is selected so reactions cannot run twice.

### Testing double-click hits

A left-button double-click on the avatar updates the overlay bubble at the bottom left with the last hit:
**hair**, **face** (or generic **head**), **chest**, **abdomen**, **back**, **buttocks**, **tail** where available,
**left/right arm**, **left/right leg** or **outside**. Sides refer to the avatar's body, not screen coordinates.
The result stays until the next double-click or model change. The result is visible over the avatar even when Settings is closed.

Hair/face detection uses the hit triangle's material or mesh name, such as VRoid Hair, Face or Eye.
Ambiguous metadata falls back to head; this is not universal semantic recognition across all models.
Back is separated from chest/abdomen using the rear side of the torso. Buttocks are a distinct rear pelvic region.
These use avatar orientation rather than screen direction.
Tail detection uses material, mesh or bone names, such as Tail or 尻尾. It also supports a shared skinned mesh
when identifiable tail bones influence the hit. Ponytail/pigtail/twin-tail hairstyles and coat parts are not
classified as tails by name. Without these hints, a tail cannot universally be distinguished from accessories;
the normal body-region assignment remains.

Picking uses actual triangles deformed by the skeleton. Regions primarily use bone weights at the hit point,
otherwise bone attachment or the nearest skeleton segment. Torso subdivision uses the hit relative to the chest
bone and current torso axis, so it also works during rotation/bowing.
Hair, accessories and loose clothing are approximate; transparent texture holes are not checked pixel by pixel.
Orbit/pan dragging is excluded. A single click currently performs no additional action.

### Camera tracking

**Follow the camera with eyes and head** is available in **Settings → Avatar - animations**, off by default.
The model smoothly looks toward the scene camera during modest view rotations.
Head/neck motion is limited to about 32° horizontally and 14° vertically in total; viewing from behind does not
make the head twist around. Head gestures and imported VRMA take priority over head tracking; eyes can continue following.
Disabling tracking restores a neutral eye direction and smoothly returns the head to its usual pose.

Eyes use native VRM Look At, through bones or expressions depending on the model. Without it, only head rotation works.
The option is saved on the server independently of idle motion, automatic gestures, expressions and lip sync.
The scene camera represents the observer; the feature does not detect a real person's position.

### Test animations and automatic gestures

**Settings → Avatar - animations → Animation library · VRMA** lists system animations first with the automatic **System - ** prefix,
then uploaded animations with their custom names under a separate heading.
Icons play/download animations; only uploaded ones can be deleted.
Click a name to edit its name, description and playback properties. Assign events and trigger phrases in **Event reactions**.

The catalog includes **Wave with both hands** (2.6 s, smiling wave) and **Explaining with left hand** (4.4 s).
The original explanation is named **Explaining with right hand**; custom renamed titles are retained.
New animations start without event assignments.

Built-in animations use the same scheduler and random selection as uploaded VRMA.
The default right-hand greeting is assigned to addressing, and the left-hand acknowledgement to question completion
and the stop phrase. Thinking/explaining inherit the former **Automatic gestures while waiting and speaking** choice;
other animations start without events. Every assignment can be changed or disabled.
Built-in repeat intervals default to 0 s; uploaded ones to 30 s.
**Restore default animation properties**, beside the idle and gesture-test controls, restores all system animation properties
including intensities and names. Uploaded animations remain unchanged.
System rules are in `.local/config.json` (`systemAnimationRules`), uploaded rules in SQLite; both are backed up.

**Return to rest** cancels a test; blinking and lip movement remain active.
Each system animation has its own 50, 100, 150 or 200% intensity for both playback and export.
The former global value remains for gestures not yet edited; restoring defaults returns 100%.
Uploaded motions have their intensity authored in the file. Different avatar proportions may require adjustments.

Hands use a relaxed default pose in idle, gestures and dancing: slightly curled finger joints, progressively more curl
toward the little finger, and a thumb brought inward toward the palm with softly bent joints. Greeting hands open more while retaining a soft bend.
Missing finger bones are supported. Authored finger tracks in imported VRMA take priority over this baseline;
system-animation exports include the relaxed fingers. `node tests/test_avatar_hands.mjs` checks the real model's finger geometry.

### Blender: VRMA export and import

Each built-in animation has a VRMA download icon at the right of its row.
The play icon starts it and the name opens settings.
Export produces a standalone humanoid rig animated at 30 fps with that animation's intensity,
without the model, textures, idle sway, spring hair, facial expressions or lip sync.
Export does not change the live avatar. An example file name is `mika-bow.vrma`.

First roundtrip in Blender with the current **VRM format** add-on:

1. **File → Import → VRM (.vrm)**: open your avatar (VRM 1.0 for this procedure).
2. Set scene frame rate to **30 fps**.
3. Select the avatar rig and use **File → Import → VRM Animation (.vrma)** to load the export.
4. Play it on the timeline; try an unchanged roundtrip before editing.
5. A 3.6-second bow corresponds to frames **1–109** at 30 fps. Set the range to the actual Action Editor keyframes.
6. **File → Export → VRM Animation (.vrma)**: save a new animation file.
7. In the app, use **Upload animations**, then **Play** beside the uploaded motion.

The library supports uploading, playing, downloading and deleting files.
Animations stay local in `.local/files/`, with metadata in SQLite `avatar_animations`, and are included in normal backups/restores.
Limits are 100 files of up to 10 MiB each. The first clip is played, up to 300 s long, retargeted to the avatar's humanoid rig.
Imported intensity is authored in the file. Automatic gestures pause during playback.
Idle sway remains the baseline for a smooth half-second fade into and out of VRMA; animated bones take priority within the clip.
**Return to rest**, a manual gesture, addressing or changing avatars stops VRMA.

Humanoid bone motion and vertical hip translation are loaded.
Horizontal travel, jaw/eye bone rotation, facial expressions and VRMA Look At are omitted to preserve speech and app expressions.
Stored animations are self-contained binary VRMA 1.0 without external references, models or textures.
Behavior also depends on body proportions. Imported animation can replace a built-in gesture through event assignments below.

The same button accepts binary or ASCII `.fbx` files with a Mixamo rig, up to 32 MiB.
Mika maps the named bones locally and saves the first clip as a binary VRMA file up to 10 MiB.
The conversion includes rotations, including fingers, and vertical hip movement. Mika discards the bundled model
and textures. You can play the clip on another avatar, assign it to an event or download it as `.vrma`.
`node tests/test_avatar_fbx.mjs` verifies the conversion.

Text `.vrma` exports from [VRM Pose Maker](https://marmooo.github.io/vrm-pose-maker/) can be uploaded
with the same button. Before uploading, select the same avatar you used in the editor.
Mika fills in the missing scene and rest skeleton from the loaded avatar and stores a self-contained
binary VRMA, preserving timing and motion data. Later playback and downloads no longer need the original
text export. The same limits and playback restrictions above apply; check the motion by playing it on
the original avatar. Conversion is verified by `node tests/test_avatar_pose_maker.mjs`.

The same file picker also accepts `.vroidpose` from VRoid Studio. A pose becomes a one-second
static clip with humanoid bone rotations and hip position, receives the loaded avatar's rest skeleton,
and is stored as binary `.vrma` for download and further editing. It is not a persistent held state.
When editor metadata reveals the source's neutral hip height, translation is scaled to the loaded
avatar's height while preserving authored offsets such as a crouch.
Natural, Grip, Open, Good, V, Gao and Index hand gestures, including intensity, are approximated;
their editable definitions are in `web/vroid-hand-presets.json`. Editor helper controls are omitted.
An unsupported named hand gesture is rejected with an explanation.
Conversion is verified by `node tests/test_avatar_vroid_pose.mjs`.
Rotations and hip position are converted from VRoid/VRM 0 facing into canonical VRMA/VRM 1 axes;
the player then handles the target avatar's version. Poses uploaded before this axis correction need
to be reimported from the original `.vroidpose` files because the library stores converted binaries.

Verification: `node tests/test_avatar_vrma.mjs`, `node tests/test_avatar_vrma_ui.mjs`,
`python -m unittest tests.test_animation_library`.
Optional real Blender test: after the first JS test, run Blender with `--background --factory-startup --python-exit-code 1
--python scripts/check_blender_vrma.py`, then `node scripts/check_vrma_roundtrip.mjs`.
It uses the bundled sample avatar and files only in ignored `test-output/vrma/`.
It does not save Blender preferences or the user's open project.

During a bow, normal idle sway smoothly drops to 50%.
Imported VRMA also receives a 50% torso/head idle layer around the animated pose, including holds;
start/end transitions blend smoothly with full idle. Disabling idle motion also disables this layer.
VRMA exports still contain only the authored gesture without idle motion.

During import, structural validation fills in a missing `specVersion` as `1.0` and rejects explicitly specified unsupported versions.

### Random and event-driven VRMA animations

Assignments belong exclusively to **Event reactions**. System events include idle activity, waiting for a response, speaking, completion of a voice question and dance animations during music. **Enable scheduled event animations** controls automatic scheduling; explicit commands and previews remain independent. The idle interval range still controls gaps between random animations and dance clips. Configure the individual event repeat interval in its definition.

The scheduler respects active conversations, manual playback, recording, avatar availability and animation loading. Incidental random gestures do not run during spoken reactions. Uploaded dance clips need BPM in their properties and assignment to **Dance animation pool**. BPM tolerance and rhythmic movement remain in Music settings. Editing animation properties does not change event assignments.

### Camera presence

Run `npm ci` and `npm run setup:camera` once. The second command prepares the pinned
MediaPipe runtime and EfficientDet-Lite0 model from Google's official storage, verifies
SHA-256 and saves them in ignored `web/vendor/camera/`. Runtime operation makes no internet downloads.
Detection uses the camera's ordinary video input, rather than PIXY's internal tracking or PTZ API.

In **Camera**, enable **Detect people locally**, allow browser camera access
and optionally select a camera. Preview and inference stay local without saving or
uploading frames. A browser worker analyzes frames approximately once per second. Default confirmation delays
are 3 seconds for presence and 10 seconds for absence; both delays and the confidence
threshold are configurable. Detection does
not establish identity, and being out of frame does not prove absence from the computer.

The **Person in front of camera** (`person-present`) and **No person in front of camera**
(`person-absent`) system functions use ordinary reactions with authored animations,
responses and repeat intervals. Default assignments are silent and contain no animations.
An existing authored event list is preserved: add an entry in **Event reactions** and
select the corresponding system function. The first confirmed person triggers presence;
an initially empty image does not trigger departure. Brief detection gaps do not create
transitions. An unavailable, stopped or frozen camera means unknown presence, not departure.
Recovery does not repeat the same confirmed state.

Hiding the page, saving resources or disabling detection releases the camera and worker.
Enabled detection resumes when returning to the page. Enabled arrival and departure
reactions use shared event playback: a new reaction interrupts the previous reaction,
including a dance clip. Normal speech playback rules apply; detection itself does not
interrupt response generation or force an ordinary spoken response to stop.
Animation transitions use the existing smooth crossfade.
After fixing denied permission or a disconnected camera, use **Retry camera**.
Concurrent access by another application depends on the camera driver. On November 18, 2026,
the user confirmed that the EMEET PIXY detected both arrival and departure even under poor
conditions. You can configure a greeting as a reaction to **Person in front of camera**.

### Supplement: shared dictation and camera window

Next to **Topics and message history**, the **Supplement ▾** menu offers **Dictation** and
**Photo camera**. Both open the same work window. Use **Tool** or the appropriate voice command
to switch tools. An in-progress dictation and captured photo are retained while the window stays
open. After closing the window, the next dictation starts empty. Future tools can use the shared
controls and add their own actions.

**Dictation** uses local STT. Recognized speech is appended to an editable text field with no
LLM submission or automatic reading. You can edit and select text normally. **Pause dictation**
pauses transcription while allowing commands to resume it. **New dictation** clears the text.
**Undo last change** restores the text before the last recognized segment, manual edit or clear.
**Read text** uses available TTS. Dictation stops recording text during readback and then restores
its previous state. Dictation and copying work without TTS. Without STT, you can edit text manually
and use buttons. To dictate by voice, turn on listening with the microphone button in the top bar.

**Photo camera** opens a live preview from the camera selected in presence settings. An empty
selection uses the default camera. **Take photo** captures a JPEG and displays the result. The window
stays open and the photo awaits an explicit attachment or send action. **Retake photo** restores the
live preview and retains the previous photo until another is taken or the window is closed. The camera
is released after capture, switching tools or closing unless presence detection is using it.
Photos work with presence detection disabled.

The controls and their default commands use the configured address and conversation language.

| Action | Command | Result |
| --- | --- | --- |
| Copy | “Mika, copy this” | Copies the entire dictation as text or the completed photo as a PNG image. |
| Resume dictation | “Mika, resume dictation” | Resumes appending recognized speech. |
| Commands | “Mika, show tool commands” | Shows the current tool's configured commands. |
| Pause dictation | “Mika, pause dictation” | Stops appending text while keeping controls available. |
| Read text | “Mika, read this to me” | Reads the current dictation aloud. |
| Retake photo | “Mika, retake the photo” | Returns to the live preview. |
| Add to message | “Mika, add this to the message” | Appends dictation to the draft question or adds the photo to attachments. |
| Undo last change | “Mika, undo the last change” | Reverses the last dictation change. |
| Take photo | “Mika, take a photo” | Takes a photo without attaching or sending it. |
| New dictation | “Mika, start a new dictation” | Clears the text and can be undone. |
| Start dictation | “Mika, start dictation” | Opens or switches to dictation. |
| Open camera | “Mika, open camera” | Opens or switches to the photo camera. |
| Close window | “Mika, close the window” | Ends the activity and closes the shared window. |

**Copy** and **Add to message** leave the window open. Review the draft, then send it with the
usual button. Capture a photo before copying it. Attachment limits apply and a completed photo
stays available if attachment fails. When clipboard access fails, text is selected for manual copying
and photo copying displays an error. The web version uses browser clipboard permission. The desktop
version uses Electron's native clipboard, so copying works while another application is active.

Edit the wording and translations of commands under **Event reactions** in the **Dictation**,
**Photo** and **Tools** groups. The `phrases.cs` and `phrases.en` lists are the only source of voice
phrases. An empty list disables voice activation and buttons remain available. Defaults are in
`config.defaults.json` and custom values in `.local/config.json`. Older nonempty libraries gain the new
system commands while preserving edits and explicitly empty lists. An intentionally empty event
library stays empty. The editor rejects collisions between phrases available in the same context.
Different tools can share their own phrases. The **Commands** reference and in-window help reflect
the current values.

In dictation, speak commands as separate utterances with the assistant address. Command words inside
a sentence are transcribed as text. A separate addressed phrase runs the command and is omitted
from the text. Other dictation utterances stay in the text field and bypass chat and model-based local
commands. Switching or closing discards pending audio and prevents a late result from entering
another tool. Addressed typed commands work without STT.

The existing editable **“Mika, cancel photo”** closes the camera and **“Mika, end dictation”** ends
dictation. **Close window** or Escape closes either tool without copying or attaching anything.
The window also closes when the page is hidden, resource saving starts or the conversation changes.
Closing discards the working content and the next opening starts empty. Long-term dictation retention
remains future work. Attached files and text already added to the draft remain in the message.

You can still configure reactions and animations for individual actions under **Events**. Opening,
capturing and canceling are separate actions. Model-based local commands can open the camera,
take a picture or close the window. Taking a picture leaves it in the window until you attach it.


### Event reactions

**Question - voice input completed** (`question-input-completed`) indicates that a recognized voice question is complete before its transcript is passed to chat. It is not a command to stop recording. The former `question-end` event is migrated automatically when saved settings load, including state references; assigned animations and custom changes are preserved.

The **Answer - stop speaking** system event (default English command **stop speaking**, Czech **nemluv**) stops current reading and suppresses further automatic speech segments of the same reply. Text generation continues in chat; listening, music and dance mode remain enabled. The next reply is read according to settings again, and the silenced reply can be played or repeated manually. Configure the event like other system entries; enable it and set its phrases in an existing custom list. Its default reaction is silent.

The **Answer - repeat** system event rereads the entire latest reply in the current chat, including expressions, lip movement and emoji reactions just as during ordinary reading. Default English commands are **repeat** and **repeat that** (Czech **zopakuj** and **zopakuj to**). Configure phrases, double-clicks and accompanying lines and animations like other system events. Any accompanying line finishes before the reply repeats. The event does not generate a new model reply. In an existing custom event list, the new system entry appears disabled; enable it and set its phrases as needed.

**Settings → Event reactions** is a unified list with expandable details. System events have fixed functions and translated names. Custom events have editable names and execute no system operation. Each entry provides enablement, Czech and English trigger phrases and authored lines, animation assignments, random selection of one or sequential playback of all, timing, a repeat interval and optional double-click areas. Arrows reorder selected animations. A system function can have only one definition and a phrase cannot belong to two events available in the same context.

The editor shows phrases and replies only for the current conversation language; switching languages opens the other saved version. Triggers and replies use only the conversation language without falling back when a list is empty. Phrases contain commands without the shared address: at most 20 phrases per language; evaluated phrases are at most 80 characters, ICU templates at most 1000. At most 40 replies per language are read through the selected local TTS voice at reply volume without an LLM. Empty phrases disable voice activation; empty texts leave events silent; empty animations retain only speech or the system operation. For explicit commands, cooldown limits speech rather than execution. A greeting combined with a question does not insert a separate greeting reply.

A command first dispatches its reaction while the system operation may start concurrently. Even “I am listening to the music” may be spoken before source opening finishes. Failure is queued after the entire original line and animation: **Error** indicates technical failure, while **Rejection** indicates a declined or unavailable request. Each has authored speech and animations. Their own failure cannot dispatch further error events. A new question, request, interruption or **Stop all** cancels pending reactions and follow-up corrections; it does not undo operations already performed.

**Try reaction** plays current speech and motion without executing a system operation or changing real event repeat intervals. Changes save automatically; text edits save after a short typing pause. Animation choices and double-click areas appear side by side. Custom entries can be added and deleted; system entries can be disabled or rebound, but their names are not editable. Animation definitions no longer own phrases or triggers. One activation dispatches one event.

The `eventReactions` list uses distribution values in `config.defaults.json` and user overrides in `.local/config.json`. An empty list `[]` explicitly disables assignments instead of restoring defaults. Phrases, animation pools, double-clicks and repeat intervals are configured exclusively on events. Animation metadata contains only movement properties and descriptions; language profiles contain the address and voice. Historical animation trigger keys are no longer supported; the one-time camera-command migration is described above. Authored text, empty values and language variants are preserved.

### Animation voice commands

Configure commands on an event in **Event reactions**. Default custom events include bowing, nodding and waving. An event can have multiple animations. Say **Mika bow**, for example, and enter only **bow** as the phrase. Conversation start and end accept either ordering of the address and phrase. Outside an open voice conversation, unaddressed speech cannot activate a custom event. Inside one, exact commands also work without an address. A command mentioned partway through a question cannot activate a custom event. Matching is local without an LLM and ignores case, accents and punctuation. Bounded one-character correction after an explicit address still requires an unambiguous match.

The animation list contains names, descriptions, built-in gesture intensity, uploaded clip BPM, repeat counts and height correction. Manual playback and events share these properties. A repeat count of 1–20 plays complete cycles consecutively. **Height correction (cm)** accepts −100 to +100 cm or a blank field for no correction. It fades out after motion ends and does not change the file or the avatar’s rest position. Stopping an uploaded animation through its button smoothly returns to idle.

### Where to find free animations

User-recommended source, noted November 6, 2026:
[BOOTH – free 3D Motion & Animation](https://booth.pm/en/browse/3D%20Motion%20&%20Animation?max_price=0&q=vrma).
[BOOTH – Yatsuhashi Maron's shop](https://maronvtuber.booth.pm/items).
[Mixamo Animations](https://www.mixamo.com/#/?page=1&type=Motion%2CMotionPack).
[VRM Pose Maker](https://marmooo.github.io/vrm-pose-maker/).
[VRM Pose Maker documentation](https://github.com/marmooo/vrm-pose-maker#file-formats).

Import downloaded VRMA files directly into the app. A missing `specVersion` is automatically filled in as `1.0`
after structural validation; passing through Blender is not needed for this issue.
Direct import of the original TikTok_Dance Motion37 animation was also confirmed by the user.
Other format checks and import limits still apply; this is not a compatibility guarantee for everything
in the category. Check each author's usage terms.

### Where to find avatars

User tip, November 6, 2026:
[VRoid Hub – models filtered for use by other users](https://hub.vroid.com/en/models?is_other_users_available=1&is_downloadable=1&characterization_allowed_user=everyone).
[Free VTuber Models](https://vtubeme.com/free-vrm-avatars).

A possible source of free avatars to try. Check each model's VRM download availability and author terms;
the filter alone does not mean every model is downloadable or unrestricted.
Add a downloaded VRM to the app's avatar library.

Applications for managing and editing avatars include:
[VTuber Maker](https://store.steampowered.com/app/1368950/VTuber_Maker/).
[VRoidStudio](https://vroid.com/en/studio).

**Settings → Application settings → Background and border** offers these background styles: **Transparent** shows a transparent background without a border, **Application default** restores the original gradient with its thin border, **Full screen** expands the conversation below the header to the full window width with a transparent avatar background, and **Image** offers a background from the local PNG/JPG/WebP library and a picture frame selector. Changes apply immediately and persist on the server; images are included in backups. The Picture frame selector offers No frame and frame 01. The decorative frame extends beyond the avatar view by the `main` element padding: 24 px above and below and 32 px on either side on desktop (+48 px in height and +64 px in width). Narrow screens use the current page padding. The picture frame does not change avatar camera framing or content layout. Images fill the view while preserving their aspect ratio and may be cropped.

### Jarvis display mode

In **Settings → Application settings → Visualization**, choose **Avatar** or **Jarvis**. Returning to Avatar mode loads the last selected VRM model. Selecting Jarvis displays the motion command replies in the same section. Switching the conversation language opens the other saved version. Text supports the same ICU templates as event reactions. Each nonempty line is a randomly selected alternative; an empty language field means silence without fallback. For Jarvis, these texts replace the original text and vocal audio of custom events with at least one assigned animation. Skeletal animations are skipped. System events and custom events without animations use their normal reactions. Settings are saved in `.local/config.json`; distribution defaults are empty. Recognition and response selection are local, without an LLM.

**Jarvis** displays a hologram outside the VRM model library. The hologram consists of Earth, spatial sound waves, a cube ring and light points distributed through a volume; it uses no VRM or skeleton. Each voice ring consists of three open, undulating bands with a fine mesh and depth even from the side. Speech produces short irregular ripples and local mesh tearing. Four thin technical circles, 2,600 light points concentrated near the voice rings and a subdued glow complete the scene; the glow slowly varies at rest and strengthens during speech. The whole scene shares spatial rotation and perspective projection. Cubes have shaded faces and glowing edges; the planet occludes distant parts of the hologram. Rendering prefers WebGL 2: particle motion, ring deformation, lighting and projection run in GPU shaders. Geometry uploads once, without textures or additional image buffers; at rest the CPU only passes animation parameters. If WebGL 2 is unavailable, the original Canvas 2D renderer is used. Selecting Jarvis does not load a human character. Outer waves react to an attached microphone (manual recording or continuous listening), inner waves to Mika's speech including streamed TTS. It does not activate the microphone itself. The planet rotates on all three axes, with bright front and subdued rear continent outlines over a fine wireframe. Bundled map data in `web/assets/jarvis/earth-coastlines.json` requires no internet.

Zooming in or enlarging the window makes WebGL automatically switch to more detailed coastlines in `web/assets/jarvis/earth-coastlines-detail.json` (5,128 points instead of 2,797). Both geometries are prepared once; resizing only selects the GPU buffer. Switching accounts for display pixel density and uses separate thresholds for enabling and disabling detail to prevent flicker during small size changes. Canvas 2D retains the lightweight map.

Drag to rotate the entire hologram, **Shift + drag** to roll it in the screen plane, and scroll to zoom. Automatic planet rotation pauses during interaction and smoothly resumes after a short delay. When focused, use arrows, **+/-** and **Home**. **Reset position** under **Visualization** restores the view. Adjustments last for the page session and survive switching modes. **Automatic planet rotation** is saved separately, and **Show visualization** controls visibility in both modes. The hologram works in desktop companion mode; disable click-through to unlock mouse controls. Basic double-click reactions support Whole avatar and Outside avatar regions. Skeletal animations and body, lighting or ground settings do not apply to Jarvis; vocal reactions continue. Background and border are shared by both modes.

Jarvis respects reduced motion and pauses rendering while hidden or saving resources. Hiding the display or switching to Avatar mode releases GPU geometry and shaders and shrinks the drawing buffer. Resource saving also deliberately releases the WebGL context where supported; the scene is restored on return. Base geometry including both coastline detail levels occupies approximately 2.17 MiB; the drawing buffer and driver consume additional memory according to window size and pixel density. Legacy Jarvis background settings migrate on load to Jarvis mode with display enabled and a transparent background. The Jarvis application palette remains separate.

Jarvis provides a working foundation for further hologram development. Its appearance, audio reactions and interactions will evolve through use and agreement with the user; specific enhancements and priorities remain undefined. Further development is tracked in [FUTURE_WORK.md](FUTURE_WORK.md). `web/jarvis-webgl.js` contains the GPU renderer and shaders, `web/jarvis-scene.js` the reference Canvas renderer and picking geometry, and `web/jarvis.js` audio inputs, controls and animation lifecycle. `node scripts/check_jarvis_webgl.cjs` checks actual shader compilation, comparison screenshots and context recovery, saving results to `test-output/jarvis-webgl/`. This Electron test does not replace total CPU measurements in Firefox.

### Avatar shadows and color adjustments

Avatar shadows default to a 4096 × 4096 map (limited by GPU capabilities), tighter coverage of the character and filtered edges. Adjust `avatarShadowQuality` in `.local/config.json`; distribution defaults live in `config.defaults.json`. Higher resolution increases graphics memory and rendering costs.

Next to lighting brightness in Avatar settings, color contrast and saturation can be adjusted from 0 to 200%. The 100% value preserves the original appearance; 0% saturation renders the avatar in grayscale. Changes apply immediately, persist on the server and leave the background and controls unchanged.

### Companion states

**Settings → States** contains an initially empty, editable library. Add, rename or remove any state; no concrete states are built into the application. Each state selects an optional entry animation, a duration animation (a loop or a held single-frame pose), an exit animation, starting and ending events from Event reactions, and two independent flags: disable spontaneous remarks and disable idle movements (both continuous idle motion and scheduled idle events). Event references use stable definition IDs; missing events or animations remain visible so assignments can be repaired or cleared. An event may start only one state and cannot both start and end that same state.

Only one state is active. A starting event replaces the current state; an ending event returns Mika to normal behavior. Starting the same state again does not restart it. Temporary reactions, speech, manual animations and dancing take precedence over its animation, which resumes afterward. Disabling remarks affects automatic remarks, not conversation or event responses. Definitions are stored in `.local/config.json` under `companionStates`, with an empty distribution default in `config.defaults.json`. Active state is temporary and resets on page reload. Changes save automatically; removing or changing the active definition immediately updates its behavior. Previewing an event never changes the active state.

Entry and exit clips play once. Without a selected clip, **Entry transition (seconds)** or **Exit transition (seconds)** applies, from 0–60 seconds with a 1-second default; zero means an immediate change. Times remain saved when a clip is selected, but their fields are disabled. Replacing a state finishes the previous exit before the next entrance. The final frame, including hip height, is held between clips. Foreground interruption cancels an ongoing transition; afterward the duration animation resumes without replaying the entrance. Missing or unreadable entry/exit clips use the fallback transition time. Blending does not solve IK, collisions or ground contact.

Distribution state definitions belong in `web/assets/states/catalog.json` under the `states` array; the catalog is initially empty. They use the same fields as authored states and IDs prefixed with `builtin-`. Their animations belong in `web/assets/animations/catalog.json`, referenced by ID. The state catalog applies only without an explicit authored `values.companionStates` library. The first edit saves the entire library as an authored snapshot; edits and removals, including an empty array, survive distribution catalog updates. Older definitions without the new fields remain valid. Example catalog entry (replace animation IDs with actual ones):

```json
{
  "id": "builtin-sitting",
  "name": "Sitting",
  "entryAnimation": "builtin-sit-down",
  "animation": "builtin-sitting-pose",
  "exitAnimation": "builtin-stand-up",
  "entryDuration": 2,
  "exitDuration": 2,
  "startEvents": [],
  "endEvents": [],
  "disableRemarks": false,
  "disableIdle": true
}
```
