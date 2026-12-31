# Getting started and installation

[Documentation index](../README.md)

Mika runs locally on Windows, with NVIDIA GPU support. Local speech recognition works without
an account or API key. Conversation and language template regeneration use the provider and model
selected in Settings. ChatGPT uses Sign in with ChatGPT and the connected subscription’s limits.
Ollama runs separately on your computer. With local transcription, microphone audio stays on the
computer. If you select ElevenLabs, Mika sends audio segments to the service for transcription.
On first use, the local recognizer downloads the selected model weights from Hugging Face.

## Starting the app

Only one server instance can listen on a port. Stop the old server with Ctrl+C before starting an updated version; otherwise the browser can receive new page files alongside settings cached by the old process. Startup rejects an occupied port before loading storage.

1. For the first installation, run `setup.cmd` ([Python 3.13](https://www.python.org/downloads/) and internet access required). The base installs [Piper](https://github.com/OHF-Voice/piper1-gpl) with the Czech female Kasandra voice and the English female Amy voice (both medium); it does not install Whisper STT or XTTS.
2. Run `start.cmd`. It opens http://127.0.0.1:8765/.
3. For voice input, install STT in **Settings → Voice components**. On first installation, you can alternatively run `setup_stt.cmd` and restart Mika. Allow microphone access in Edge / Chrome, select your headset and click **Connect microphone**. Typed conversations and Piper speech work without STT.

After a project update that changes `requirements.txt`, run `setup.cmd` again to install the corresponding library versions. If you use the desktop application, continuous Silero speech detection or camera features, refresh dependencies with `npm ci` when `package-lock.json` changes and run `npm run setup:desktop` or `npm run setup:camera`, depending on the feature you use.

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

**Settings → Voice components** has separate cards for Whisper STT and XTTS. They show runtime/model presence, approximate download and installed sizes, required free space, and measured disk space used by environments and retained models. Estimates are planning reserves, not independently measured complete installations of every optional engine; the catalog is in `data/components.json`. Disk allocation counts hard links once within each folder. Sharing with another cache can reduce the space actually reclaimed by uninstallation. Sizes are measured in the background on first opening, after an operation and after manual refresh.

**Install component** or **Repair or retry installation** starts one background operation. The interface streams installer stages and output; verified XTTS model downloads also report downloaded bytes. When an installer does not report exact bytes, the indicator remains indeterminate. Full logs are in `logs/component-*.log`; the latest operation state in `.local/component-operation.json` lets a restarted server report an interruption and offer retry. In-app STT installation includes the selected local Whisper model. If online transcription is selected, Mika downloads the default Whisper model and keeps the online selection. Standalone `setup_stt.cmd` still installs only the environment. Free space is checked before installation. Concurrent voice processing or model downloads prevent environment changes; typed conversation remains available.

**Uninstall** removes only the default managed `.local/stt-venv` or `.local/xtts-venv`. It retains models, uploaded originals, completed sound variants and custom voice selections. It also disables the component through `componentManagement.disabled` in `.local/config.json`; successful installation enables it again. This prevents immediate automatic XTTS reinstallation or falling back to legacy STT in `.venv`. The default empty list lives in `config.defaults.json`; an explicit empty value is preserved. The main `.venv`, custom paths, shared environments and directory links are not removed through these controls.

**Clear shared installer cache** removes `pip` installation packages from `.local/component-cache/pip`, shared by
Whisper and XTTS. You can clear the cache with the environment still
installed or after uninstalling it. Later installations and repairs download the packages again as needed.
Finish any installation started outside Mika before clearing a cache.

**Remove models** removes the selected component’s models from the default managed location
and disables the component until installation. **Remove Piper models** deletes downloaded Piper voices.
Piper downloads the selected voice again on next use. Changing STT, LLM or TTS providers keeps the files.
Ollama manages its own models.

**Validation status:** component management is implemented, and automated tests cover HTTP protection, progress and errors, retry, concurrent operations, retention of sounds and settings, and preventing automatic reinstallation of uninstalled XTTS. The clean base and synthesis with both voices are independently verified; see the measurements below. Complete fresh installations of all optional engines, manual visual inspection and operation after installation on a clean computer are not yet validated. Remaining work is tracked in [FUTURE_WORK.md](../FUTURE_WORK.md).

### Clean base installation size

On November 17, 2026, a separate clean installation was built on Windows with Python 3.13.7, without Whisper STT or XTTS, downloaded camera components, experimental data, personal settings or history. Server import and actual synthesis with both voices passed without optional engines.

| Part | File size | Disk allocation |
|---|---:|---:|
| Python virtual environment `.venv` | 177.72 MiB | 184.02 MiB |
| Kasandra medium and Amy medium | 120.87 MiB | 120.88 MiB |
| Entire measured base including the application | **313.07 MiB** | **319.83 MiB** |
| Host Python installation, counted separately | 145.10 MiB | 153.60 MiB |

The base plus the host Python used totals **458.17 MiB** of files. The virtual environment depends on that Python: this is not a finished standalone installer, a desktop-wrapper measurement or installation on a clean computer. Allocation is measured through Windows `FileStandardInfo`, accounting for hard links within each folder; sums across folders do not deduct possible sharing between them. Exact values and the versions actually installed are recorded in the [measurement evidence](base-install-measurement.json). Reproduce with `.\.venv\Scripts\python.exe -m scripts.measure_base_install --directory test-output/clean-base-new`; the target must be a new directory and downloads require internet access. Artifacts go to `test-output/`, logs to `logs/`.

Libraries are in `.venv`, models in `models`. Setup does not modify global Python or the NVIDIA driver.
In the current workspace, libraries and the turbo model are already prepared; `start.cmd` can be used directly.
The web interface runs on the PC at `127.0.0.1`. You can enable separate HTTPS endpoints
for [Android phones](mobile.md) and [Quest](avatar.md#mika-on-meta-quest-3s).
Stop the server with Ctrl+C in its window. No separate installation of Ollama, Piper, FFmpeg or an avatar is needed.

## Voice model and playback status

While voice models are being prepared, the main view shows whether speech recognition
is still loading or the reply voice is being prepared. The notice disappears when
preparation finishes; errors remain visible. The interface stays usable during preparation,
but wait before giving voice commands or expecting spoken reactions. Recognition is prepared
when connecting the microphone or starting listening; the reply voice on page load and voice changes.

If the browser blocks autoplay when the page opens, the top bar displays “Audio needs a click”
and the **Enable audio** button. Clicking it plays the queued greeting or answer from the beginning
without submitting a question. A greeting animation configured with speech starts when audio begins.
Allow autoplay for Mika's local address in your browser to hear audio as soon as the page opens.

## In-app help

The **Help** button in the conversation top bar opens a scrollable window with **Readme**,
**Future plans** and **Commands** tabs. Readme gives an introduction and documentation topics in
the interface language. The contents links at the top jump to headings on the open page.
Future plans shows Future Work with links to open tasks on the left and deferred ideas on the right.
On narrow screens the two lists stack. Readme and Future plans load the matching language versions
of the `README`, `FUTURE_WORK` and topic files in `docs/`.

Commands shows current spoken and typed commands for the conversation language and settings.
System events without a trigger phrase in that language appear with a dash in the command column.
Click an action name to open its reaction settings. Close the window with **Close** or Escape.
After scrolling, **Back to top** appears at the bottom center and returns the open tab to the top.

## Core requirement: independent optional components

Permanent application requirement confirmed on November 18, 2026: LLM (conversation), STT (speech recognition), TTS (speech synthesis) and the visual avatar must be mutually independent optional components. A missing installation, model or connection, or a disabled component, must not prevent application startup or block other available features. Future development must preserve this requirement.

- The animated character core must work without LLM, STT and TTS simultaneously: local typed commands, manual controls, animations and configured events do not require conversation or voice models.
- Use **Enable language model (LLM)** in **Settings → AI model and chat (LLM)** to turn the model off. Mika still handles typed and spoken local commands, including configured trigger phrases, local memory commands and supported direct calendar queries. Voice commands require STT to be enabled. Disabling the LLM cancels active model requests, including replies, summaries and translations, and pauses topic classification.
- Without STT, typed commands and controls remain available. Without TTS, spoken responses are not synthesized; command execution and animations must not wait for speech.
- Without a loaded or displayed avatar, other enabled components must remain usable. A required example is a voice assistant using LLM + STT + TTS without a visual character; animation playback must not be a prerequisite for completing a conversation or command.

**Verified status:** code inspection and automated diagnostic tests verified local typed commands with ChatGPT disconnected, typed command handling without microphone or Whisper initialization, animation completion without available speech playback, and server import with STT/TTS modules blocked. This verification did not cover a clean installation without all these components or complete LLM + STT + TTS operation without an avatar; the latter is a binding requirement here, not a claim of completed validation. Enter typed commands in the question field using the **Commands** reference, including the configured address, for example `Ahoj Miko` with the Czech defaults.

## Current implementation

Status on December 4, 2026. Mika supports conversation through ChatGPT or Ollama, a shared work window for dictation and photos, and optional Codex limit monitoring. Presence detection, custom pedestals, optional voice component management and restoration after resource saving are also available.

- Conversation history, backups, automatic source-linked summaries and explicitly managed memories are implemented.
- Topics, background batch classification and summaries with auxiliary request limits, paginated history and manual bulk management are implemented.
- Message and conversation deletion is soft and retains attachments; separate permanent cleanup displays the message count and requires confirmation.
- Exact local commands run without a model; optional model tools interpret flexible event, music, dance and memory requests in the normal conversation request.
- Response emoji mappings are editable, including facial expressions, built-in gestures and uploaded VRMA animations, with animation previews in the editor.
- Avatar lighting profiles, directional shadows, brightness, shadow strength and FPS controls are available. Spatial environments remain deferred.
- Choose local Whisper or ElevenLabs for transcription. Piper, XTTS and ElevenLabs are available for speech synthesis, including streamed reading.
- Generate vocal expressions from text with ElevenLabs. Saved variants play offline.
- The left panel shows Google Calendar events, name days and public holidays.
- Submit development tasks by voice or text to Claude Code, Codex or GitHub Copilot.

Remaining implementation, reported bugs and agreed extensions are tracked in [FUTURE_WORK.md](../FUTURE_WORK.md).

## What is not implemented yet

Model responses stream in as text and can be read locally. Voice mode splits utterances by pauses rather than grammatical
sentence completeness. The avatar is connected; automatic long-term memory and importing ordinary ChatGPT chats remain deferred.
[Faster-whisper](https://github.com/SYSTRAN/faster-whisper) is an implementation of [Whisper](https://github.com/openai/whisper); changing implementation alone does not guarantee more accurate recognition.
Parakeet may be added as another recognizer if needed; it is not part of this prototype.

## Troubleshooting

- Missing cuBLAS / cuDNN: finish `setup.cmd` and restart the server. GPU mode does not silently fall back to CPU.
- Insufficient VRAM: close GPU-heavy applications and use turbo. CPU can be selected manually, but is not a GPU benchmark.
- First download: watch the server window and wait. No credit purchase is needed.
- Port occupied: run `.venv\Scripts\python.exe -m mika.server --port 8766 --open`.
- Sign-in did not open: allow the local page to open its sign-in window and try again. Do not copy tokens or sign-in URLs elsewhere.
- Models did not load: check connection status for errors. Click **Refresh models**, or **Continue with ChatGPT** using the same saved account.
- Subscription use denied/unavailable: check the connection in ChatGPT. Sign-in alone does not authorize subscription usage.
- Subscription limit: the app does not switch to paid API billing. Wait for the limit to reset or return later.

SYSTRAN publishes the faster-whisper weights on [Hugging Face](https://huggingface.co/Systran).
Sign-in: https://developers.openai.com/siwc/token-sharing-open-source/sign-in
Responses: https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference
Limitations: https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations
