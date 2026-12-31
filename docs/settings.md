# Settings, profiles and privacy

[Documentation index](../README.md)

## Android phone

In **Settings → Android phone**, choose the PC address and start [pairing](mobile.md#installation-and-connection).
You can also revoke access for individual phones, refresh notes or stop access for all phones here.
Rhythm sharing lasts until Mika closes. Enable the separate chat option to include
[watch summaries](mobile.md#on-the-go) with questions.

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

Distribution defaults are in [`config.defaults.json`](../config.defaults.json), included in the repository root. Edit this file to change defaults without editing Python, JavaScript or rebuilding the avatar bundle; restart the server and reload the page afterwards. `settings` contains all shared preferences, language profiles and built-in animation rules; `device` contains browser-specific preferences; `animationRules` contains uploaded animation defaults; `server.port` controls the default port (`--port` takes precedence); `homeAssistant` contains initial connection options. Never put access tokens in this distributed file: use the protected Home Assistant connection form.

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
| `startMs` | 160 ms; 10–1000 | Time required above threshold to begin speech. Brief dips may total half this interval and do not count as speech. Increase to ignore bumps or decrease for short, quiet commands. |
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
Text conversations, summaries and explicitly saved memory entries are stored in SQLite; automatic memory inference remains in [FUTURE_WORK.md](../FUTURE_WORK.md).

## Appearance

Open **Settings → Application settings → Appearance** on the conversation page.
Choose a **Dark / Light** theme and an **Amber, Blue, Gray, Green, Purple, Rose or Turquoise** palette.
**Gray** uses shades of gray for surfaces, text, controls and the hologram. Status colors for
errors, recording and other meaningful indicators retain their color.
**Turquoise** uses Jarvis’s original shades. In the dark theme it pairs a nearly black base
with a turquoise accent. It also works in the light theme, independently of the avatar background.
Jarvis’s rings and glow follow the selected palette. **Turquoise** retains the original hue.
Changes immediately affect forms, chat, Markdown, statuses, notifications and the avatar background.
They do not alter the VRM model's lighting or materials.

`themeMode` and `themeColor` are saved in shared server configuration and backups.
Other pages load them along with the rest of the settings. A small copy of the last theme in `localStorage`
(`hlas.theme.v1`) supports first paint and is then replaced by server settings; it is not the only theme store.
The default is dark green. Themes require no CDN or additional service.

Verification: `node tests/test_theme.cjs` checks all ten combinations and a minimum 4.5:1 contrast for primary
text, buttons and errors; `tests/test_settings_view.cjs` checks immediate updates and persistence across pages.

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
The profile is not automatically imported from ordinary ChatGPT or filled by automatic guesses. It is separate from the [memory used across conversations](conversation.md#summaries-and-memories).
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

## Assistant profile

The **Assistant profile** tab in conversation settings independently controls the assistant's name, conversational role, personality and self-reference gender. For example: **Mika**, **friendly virtual companion**, feminine gender and a calm, direct style. Feminine gender produces “ráda”, “připravená”; masculine produces “rád”, “připravený”. Automatic and neutral choices are unavailable; gender is selected explicitly.

Settings are saved automatically as `assistant*` fields in `config.json` and included with each question when enabled.
They are independent of the user profile and apply to new chats. The checkbox disables them without clearing values.
The name does not change the user's address, Czech voice, avatar model or start phrase; configure those separately.
A role does not grant actual capabilities or tools. Changes apply from the next question and do not delete older messages.
Tests: `python -m unittest tests.test_assistant tests.test_backend tests.test_chatgpt`; `node tests/test_settings_view.cjs`.

## Automatic resource saving and Windows notifications

In **Settings → Resource saving**, choose **Off** (default), **Automatically on Windows** or **Always save resources**. The choice is saved as `resourceMode` in `.local/config.json`. Detection is independent of Firefox focus: native Windows counters sample other processes every 3 seconds. Default triggers are at least 60% 3D utilization or 85% overall CPU with another application in the foreground for 6 seconds, or less than 768 MiB of free NVIDIA VRAM. CPU utilization with another foreground application estimates overall system load; it does not attribute that CPU usage to the application. Mika and its descendants are excluded from 3D detection; common browsers and the system desktop are ignored by default.

Enter executable names under **Games that should always take priority**, one per line (`resourceGames`). A listed process triggers saving at the next sample even without high utilization. For listed games and applications detected through 3D load, saving remains active through menus, loading screens and Alt+Tab until the process exits, followed by the configured quiet period (45 seconds by default). Configured games and CPU detection remain available without GPU counters; free-VRAM monitoring requires NVIDIA NVML. Automatic detection responds to observed load and cannot guarantee that a game never encounters memory pressure. A memory-allocation failure during voice processing triggers immediate admission blocking and subsequent cleanup in automatic mode, without automatically retrying the failed request.

Saving stops listening, speech playback, music analysis and vocal preparation, interrupts Whisper and XTTS worker processes and releases voice models. The avatar deliberately loses its WebGL context when supported by the browser, releasing GPU textures and geometry too. Its CPU copy remains ready for restoration; this does not shut down Firefox or guarantee zero driver VRAM usage. The backend, saved data and scheduled reminders continue. Returning restores graphics and previously enabled listening. Mika prepares Whisper when listening resumes and prepares the selected voice if **Enable voice playback** is on. An explicit **Stop all** during saving cancels automatic listening resumption.

Whisper and XTTS worker processes on Windows are protected by separate Job Objects that automatically terminate them when the server exits. Protection is attached before worker code starts and covers descendants, including another Python process launched by a venv. If the server crashes or is forcibly terminated, Windows terminates these processes without application cleanup, preventing them from retaining voice models in VRAM. If protection cannot be attached, the worker terminates before loading a model and the request reports an error. This protection operates independently of resource saving; it does not terminate the browser or other applications or address graphics-driver faults. It takes effect after restarting the updated server.

The temporary pre-saving state stays only in page memory; it is never written to configuration or browser storage and does not survive a page reload. Returning resumes previously running microphone or native music analysis and dancing according to the current selection. A hidden page defers music restoration until visible; shared audio requires clicking **Start music analysis** and confirming sharing again. A manually started repeated animation restarts with its normal fade-in. The camera stays in memory, and random animation and remark countdowns pause. Interrupted speech, recordings and one-shot gestures do not resume. Setting changes and explicit stops take precedence over the temporary state; **Stop all** also cancels music and manual animation restoration.

Mika automatically uses Windows notifications when it cannot [read a reminder aloud](calendar-and-weather.md#reminders).
Notifications are silent, contain the reminder text, and open the local app when clicked. The first
notification creates a **Mika Local Assistant** Start menu shortcut. Mika retries failed notifications
after 60 seconds and shows the error in Settings. **Test Windows notification** checks acceptance by
Windows. Banner visibility depends on permissions and Do Not Disturb. Add Mika to Windows priority
notifications to display banners during games. Keep the server running and the computer awake.

The collapsible **Automatic resource saving** group exposes five main controls at runtime: **Sustained load before saving** (`resourceEnterSeconds`, default 6 s, range 0–120), **Quiet time before resuming** (`resourceResumeSeconds`, default 45 s, range 0–600; zero resumes at the next check, usually within 3 s), **External 3D GPU load** (`resourceGpuPercent`, 60%, 1–100), **Overall CPU load** (`resourceCpuPercent`, 85%, 1–100), and **Minimum free VRAM** (`resourceMinFreeVramMiB`, 768 MiB, 0–65536). Values are saved under `values` in `.local/config.json` and apply at the next monitoring sample without a restart. To trigger less often, increase the delay and CPU/GPU thresholds or lower the VRAM reserve; zero disables only the low-free-VRAM trigger. The delay also applies to low VRAM, but listed games and allocation failures bypass it. Threshold changes do not cancel the wait for an already detected GPU application to exit.

The polling interval and ignored processes remain in the advanced `resourceMonitor` section; changing these requires a server restart. Existing personal thresholds and quiet time in that section remain inherited until overridden in settings. Quiet time can be changed at runtime, including while waiting to resume; shorter values can cause more frequent model unloading and loading under fluctuating load. Restart the server and reload the page after updating the code.

Resource-saving diagnostics are automatically saved to `logs/resource-saving.jsonl`, one JSON record per line. Each record includes local time with its UTC offset, the server PID and a run identifier. `saving_started` marks activation, `resources_released` actual completion of resource release, and `saving_ended` successful permission to restore resources, including saving duration and quiet time. Records contain the reason (`application`, `cpu`, `game`, `gpu`, `manual`, `memory` or `monitor`), measurements, current thresholds and names/PIDs of related detected games and GPU applications. Low free VRAM is distinguished from allocation failure through `source` and the `allocation_failure` event. The log also records reason and mode changes, monitoring errors and recovery; ordinary three-second samples do not fill it. `monitor_started` and `monitor_stopped` distinguish startup and orderly shutdown; shutdown during saving is not reported as voice restoration. A process crash may leave no final record. The file survives refreshes and server restarts, rotates at approximately 1 MiB and retains three older files with suffixes `.1` through `.3`. Conversation text and audio are excluded. Logging starts after restarting the updated server.

## Privacy and configuration

When the app first starts after this feature is introduced, it opens [Privacy and online services](privacy.md). Online AI sends no data until the user saves a choice. Local mode is also intended for children. Online mode requires adult confirmation and must not send children's personal data. Selecting a child age profile blocks online mode. Automatic ChatGPT requests require separate consent. The choice can be changed at any time in Help. Disabling online mode preserves saved provider settings and history.

The selected provider receives the question and available context according to your settings.
Context can include history, summaries, memory entries, profile data, attachments and data from enabled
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

## Updates between the interface and server

Chat and sign-in updates share an HTTP long poll: the server waits up to 25 seconds for a change. Unchanged chat history is omitted on timeout. Reminder events use a separate long poll with the same wait limit and include the current reminder list. Failed connections retry after five seconds; unacknowledged due reminders remain available for playback retries. WebSockets are not required.
