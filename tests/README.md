# Tests

**English** | [Čeština](README.cs.md)

Tests are separate from application files. Run the commands below from the project root.

Python (in the prepared virtual environment):

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -t . -v
```

JavaScript:

```powershell
npm run test:js
```

Alternatively, use `node tests/run-js.cjs`. This runner sets the working directory to the project root even
when launched elsewhere. JavaScript tests require development dependencies from `npm ci`.

For [Android](../docs/mobile.md#building-the-debug-apk-on-windows), package the avatar assets
and run `.\mobile\gradlew.bat -p mobile :app:testDebugUnitTest`. The pairing test in `androidTest`
requires a device or emulator with access to a test server at `127.0.0.1` and a `testQr` argument
containing the URL-safe Base64 encoded one-time pairing data. The test skips itself if omitted.

To save test output, create `logs/` first and redirect both output streams there:

```powershell
New-Item -ItemType Directory -Force logs | Out-Null
.\.venv\Scripts\python.exe -m unittest discover -s tests -t . -v > logs/python-tests.log 2>&1
npm run test:js > logs/javascript-tests.log 2>&1
```

`logs/` is ignored by Git. Keep non-log artifacts such as WAV files and JSON reports in `test-output/`.

Individual tests:

```powershell
.\.venv\Scripts\python.exe -m unittest tests.test_backend -v
node tests/test_settings_view.cjs
node tests/test_avatar_pose.mjs
```

Tests use synthetic responses and temporary storage; they do not sign the user in or send requests to OpenAI.
Sign-in tests exercise Windows DPAPI under the current user and may require environment permission to use it.
Home Assistant credential tests also use DPAPI. If the sandbox blocks encryption, repeat the tests
outside it under the same Windows user; do not disable encryption to make tests pass.

`test_optional_stt.py`, `test_components.py`, `test_components_http.py` and `test_components.cjs`
cover isolated recognition, operation without optional voice engines, component installation state,
retry, concurrent-operation protection, HTTP authorization and preservation of models and user sounds.
Installer operations are simulated; complete fresh installations remain a separate validation task.

`test_quest.py`, `test_quest_service.py` and `test_quest_relay.py` cover pairing, reconnection,
audio permissions and reaction delivery. `test_media_worker.py` checks shared audio capture and
worker recovery. `node tests/test_quest.mjs` covers hand and controller input, audio playback,
voice questions and dancing. These tests use a simulated headset.
[Mixed reality controls](../docs/avatar.md#mixed-reality-controls).

`test_camera_presence.py`, `test_camera_presence.mjs` and `test_camera_photo.mjs` cover camera
settings, confirmed presence transitions, unavailable video, shared streams, photo previews,
attachments and local commands. These tests do not access a physical camera.
`test_avatar_ground.mjs`, `test_avatar_ground_ui.mjs` and `test_ground_library.py` cover built-in
and uploaded pedestals, placement, settings, GLB validation, deletion and backup restoration.
`test_library_order.mjs` checks translated library sorting and built-in/custom grouping.

`test_bridge_probe.py` and `test_bridge_probe.cjs` cover the archived, opt-in ChatGPT bridge:
MCP discovery, correlated replies, direct speech, cancellation, expiry, origin/token checks,
normal-mode isolation and simulated panel forwarding. No live tunnel or ChatGPT account is required.
See the [experiment protocol](../docs/chatgpt-bridge-probe.md) for live-test results and limitations.

Voice-routing and listening tests cover addressed questions without a greeting, unaddressed follow-ups
in an explicitly opened conversation, stop phrases, paused inactivity timeouts and startup without
automatically opening a conversation. Configuration tests cover removal of the obsolete startup setting.
Microphone tests cover device availability and static two-color indicator states. Recording, music UI
and memory tests check deferred diagnostics and refresh on reopening Settings while processing continues.

`test_recording_diagnostics.cjs` verifies the unified Settings workflow with synthetic audio: manual recording, microphone release (including Stop all), WAV playback/download availability, repeated transcription of the same WAV with different settings, word error rate and JSON export. `test_settings_view.cjs` also verifies that all diagnostics belong to the appropriate dialog sections and no hidden Laboratory remains.

`test_config_defaults.py` and `test_config_defaults.cjs` verify editable distribution defaults, sparse initialization, precedence of saved values (including empty text, false and zero), nested language profiles, browser-specific choices, animation defaults and invalid/missing default files.

`tests/test_i18n.mjs` checks the interface, language profiles, commands and preservation of user content.
`tests/test_languages.py` checks persistence, STT, LLM context and TTS.
Speech queue tests also cover switching Czech/English voices and voice samples.

Native music capture: `python -m unittest tests.test_music_capture`, `node tests/test_music_native.mjs`,
and `node tests/test_music_ui.mjs`. These use synthetic devices/frames; they do not capture live computer audio.
UI tests also cover the conversation header toggle, settings without diagnostics, visible capture errors, pending-source cancellation and Stop all.
`node tests/test_music_conversation_runtime.mjs` exercises the real conversation layout, music panel and avatar frame loop
on the bundled humanoid: unconfirmed background microphone activity must allow dancing, while addressed commands,
answer generation/preparation/playback and manual recording retain priority and release it afterwards.
The same integration test also loads a BPM-tagged VRMA clip, checks next-beat alignment, tempo-scaled playback,
half-speed style, response interruption and preservation of manually started clips.
`node tests/test_music_animations.mjs` checks BPM eligibility, shared idle intervals/cooldowns, alternatives,
tempo/lifecycle gates and cancellation of pending loads. Animation-library tests cover BPM validation, restart and backup;
VRMA/editor tests cover rate-scaled timing and the single dance checkbox beside BPM on uploaded clips only.
`node tests/test_avatar_animation_autosave.mjs` checks typing debounce, immediate changes, preserved open editors/focus/caret,
coalesced serialized writes, system-rule concurrency, invalid drafts, save retry, command-language races, page leave and deletion.

`node tests/test_music_preferences.mjs` checks saved music selections across reloads, server/browser storage boundaries,
asynchronous provider/output restoration, missing devices, invalid/unavailable storage, saved Stop dancing and no automatic capture.
Music tests also cover shared BPM tolerance boundaries (0–50%), persistence between views, invalid/empty values and live rejection of out-of-range clips.
`node tests/test_music_timing.mjs` checks configurable hold/fade and expiry, live changes, silent-break retention and the actual motion attack/release.
Preferences/backend tests cover decimal timing persistence, validation and delivery to the avatar. VRMA and conversation tests verify configurable clip stops without delaying priority actions.

Music motion quality: `node tests/test_music_motion_quality.mjs` verifies smooth squat bottoms,
confidence-based amplitude, frame-rate consistency and all four intensity levels without live audio.

`node tests/test_music_tempo_memory.mjs` checks remembered tempo during partial/full confidence drops,
hold/fade timing, slowdown after the hold, reset after stopping capture and symmetry of the base paired body, arm and squat motion.

`node tests/test_music_tempo.mjs` checks stable BPM through missed/extra hits and capture jitter;
motion-quality tests also require fast but smooth startup for a fresh high-confidence beat.

`node tests/test_music_real_excerpt.mjs` replays derived three-band attack envelopes from
[Alok – Love Again](https://www.youtube.com/watch?v=m9qSjxDefus), source time 0:40–1:07, including the reported 0:55 failure.
The fixture contains no audio; the expected pulse is approximately 128 BPM rather than the reproduced 192 BPM.
Tempo tests also exercise competing bass/treble rhythms and genuine 60–200 BPM pulses. Native tests cover
ordered unread-frame batches, sequence cursors, invalid cursors and bounded-backlog overflow.

`node tests/test_music_dance_rhythm.mjs` compares every-beat and every-other-beat styles, source BPM,
live switching, squat range and left/right symmetry at three frame rates. Rig tests exercise both styles at maximum intensity.

`python -m unittest tests.test_conversation_memory tests.test_backend` checks explicit memory saving, atomic acknowledgment, sources, editing and deletion, restart and backup restoration, context selection and independent disabling. It also checks incremental summaries of completed exchanges only, complete processing of long messages, manual rebuilding, cancellation and preservation of the previous version on failure. `node tests/test_conversation_memory.cjs` checks panel controls, retained drafts after save failures and safe content rendering. Tests do not call a real model; summary quality and spoken commands with actual STT require user validation.

`test_emoji_mappings.cjs`, `test_emoji_editor.cjs`, `test_emoji_playback.cjs` and `test_emoji_config.py` cover editable emoji mappings, emoji variants, editing, empty configuration overrides, timing and active-animation priority.

`python -m unittest tests.test_local_tools tests.test_backend tests.test_event_reactions` checks local model-tool catalogs and validation in the normal request, actual identifiers, exact and semantic forgetting, transactional acknowledgments, single page claims, rejection and interruption. Transport tests use the real SSE parser with a synthetic model and verify final-answer streaming without preliminary classification. `node tests/test_chat_frontend.cjs` verifies page execution without duplicate actions or speech.

`test_resource_saving.py`, `test_recognition_backend.py`, `test_resources_frontend.cjs` and
`test_avatar_render_resources.mjs` cover resource admission, worker shutdown, monitoring thresholds,
resume delays, native reminder handoff and graphics release/restoration. `test_avatar_render_loop.mjs`
and `test_avatar_hidden_reactions.mjs` cover hidden views and reaction timing.
`test_notifications.py` and `test_notifications.cjs` cover persistent reminder history, pagination,
unread counts, explicit read state, retries and deletion independently of delivery acknowledgment.
They also cover one-time legacy migration, transaction rollback on failure, links to source reminders,
and restoration of reminders and history including read state from the shared backup.
`test_tts_notation.py`, `test_xtts_text.py` and speech tests cover signed numbers, units, equations,
Czech ordinal ranges, incremental segmentation and playback silence. These checks use synthetic
inputs; real Windows banners, GPU pressure and audio output require validation on the target machine.

Additional dance tests: `test_music_choreography.mjs`, `test_music_dance_details.mjs` and
`test_music_dance_phrases.mjs` cover motifs, planted toes, heel raises, double shoulder accents,
energy adaptation and empty catalogs. `test_music_dance_expression.mjs`, `test_music_dance_mood.mjs`,
`test_music_dance_style.mjs` and `test_music_dance_phrasing.mjs` cover arm asymmetry, independent
held gaze and facial timing, style changes after a minimum duration and pause, opposite-side
responses, one-beat upper-body holds and priority interruption. `test_music_continuous_tempo.mjs`
checks onset-free tempo estimation; `test_music_break_timing.mjs` and `test_music_tempo_slowdown.mjs`
check silent-break retention, smooth slowdown and recovery. `test_music_sampling_resume.mjs` and
music UI tests cover sampling gaps and capture continuity when the page is hidden.

`test_avatar_motion_tempo.mjs`, `test_avatar_motion_windows.mjs` and
`test_avatar_motion_tempo_ui.mjs` cover local motion-based BPM suggestions, ambiguous/irregular
motion, derived regression features, explicit application and editor persistence. The compressed
fixture contains derived motion features rather than original animation files; suggestions do not
establish the original soundtrack tempo.

`test_companion_states.py` and `test_companion_states.mjs` cover validation, persistence, event
references, state replacement/end, background animation ownership and editor changes.
`test_microphone_devices.cjs` checks permission requests, device names, selection and temporary
stream release; `test_voice_readiness.cjs` and backend tests cover preparation status and notices.
Camera/backend tests also cover the one-time camera-command migration into event reactions,
including custom and explicitly empty lists, preservation of other event settings and restart.
These checks do not establish real microphone, camera, model quality or visual dance quality.

`test_desktop.cjs` and `test_desktop_window.cjs` cover desktop configuration, trusted IPC,
permissions, window bounds, all resize directions and switching modes without reloading.
`node scripts/check_desktop_media.cjs` separately checks synthetic microphone/camera streams
in the installed Electron runtime; it does not open physical capture devices.
`test_media_preferences.cjs` covers shared microphone/camera selections, legacy microphone
migration, matching changed device IDs by a unique label and preserving unavailable choices.

`test_recognition_diagnostics.py`, `test_recognition_reference.py`,
`test_recognition_reference_store.py` and listening tests cover bounded diagnostic retention,
exact WAV preservation, routing reports, target-only word timestamps, persistent references,
corrupt data and local HTTP authorization. Models and transcription results are simulated.
`test_state_transitions.mjs` and companion-state tests cover entry/hold/exit playback, interruption,
fallback transitions and distribution catalogs with explicit empty user overrides.
`test_avatar_pose_maker.mjs` and `test_avatar_vroid_pose.mjs` cover text pose conversion,
single-frame playback, VRM 0/1 axes and approximate hand presets on the bundled avatar.

`test_message_format.py` and `test_message_templates.cjs` verify ICU variables, gender branches, brace quoting and template use in commands and replies. `test_gender_migration.py` verifies preservation of masculine/feminine forms, empty values, backups and restoration. `test_message_translation.py` and `test_chatgpt_structured.py` cover structured responses, batching, retries, resumption, collision repair, concurrent edits and undo without real ChatGPT requests. The large 1005-reply test has a separate 60-second limit to accommodate progress checkpoint writes.

`test_conversation_vocals.cjs` and `test_vocal_group_settings.cjs` verify waiting fillers, listener vocals, reply/warning priority, audio output modes, load cancellation, recording preservation and empty group selections. Backend and camera tests include model event definitions, script availability and photos retained in the next draft. `test_local_llm_probe.py` verifies isolated diagnostics with simulated Ollama without downloading or loading real models.

Verification on November 22, 2026: all 130 JavaScript test files, `npm run format:check` and `npm run build:avatar` passed. The final complete run outside the sandbox executed 559 Python tests: 558 passed; Windows aborted the connection in HTTP test `test_http_round_trip_and_standalone_guard` with error 10053. Its isolated rerun passed; the complete run is therefore not reported as error-free. An earlier targeted run of 51 camera, sign-in, pedestal and Home Assistant tests also passed. Outdated camera event expectations and the short large-translation test timeout were corrected and passed in the final run. Logs: `logs/python-tests-final-20261122.log`, `logs/bridge-recheck-20261122.log`, `logs/python-platform-recheck-20261122.log`, `logs/javascript-tests-20261122.log`, `logs/format-check-final-20261122.log` and `logs/build-avatar-20261122.log`. The initial sandbox run also encountered Windows DPAPI errors; encryption remained enabled and affected tests passed outside the sandbox.

Daily briefing tests cover current-language commands, partial source failures, requesting tasks independently of the briefing, and waiting for speech and recognition readiness before automatic playback. Calendar tests also cover task reminders and the open-task lists in the left panel and Settings.
