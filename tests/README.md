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

Individual tests:

```powershell
.\.venv\Scripts\python.exe -m unittest tests.test_backend -v
node tests/test_settings_view.cjs
node tests/test_avatar_pose.mjs
```

Tests use synthetic responses and temporary storage; they do not sign the user in or send requests to OpenAI.
Sign-in tests exercise Windows DPAPI under the current user and may require environment permission to use it.

`test_recording_diagnostics.cjs` verifies the unified Settings workflow with synthetic audio: manual recording, microphone release (including Stop all), WAV playback/download availability, repeated transcription of the same WAV with different settings, word error rate and JSON export. `test_settings_view.cjs` also verifies that all diagnostics belong to the appropriate dialog sections and no hidden Laboratory remains.

`test_config_defaults.py` and `test_config_defaults.cjs` verify editable distribution defaults, sparse migration, precedence of saved values (including empty text, false and zero), nested language profiles, browser-specific choices, animation defaults and invalid/missing default files.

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
`node tests/test_music_timing.mjs` checks configurable hold/fade and expiry, live changes, quiet overrides and the actual motion attack/release.
Preferences/backend tests cover decimal timing persistence, validation and delivery to the avatar. VRMA and conversation tests verify configurable clip stops without delaying priority actions.

Music motion quality: `node tests/test_music_motion_quality.mjs` verifies smooth squat bottoms,
confidence-based amplitude, frame-rate consistency and all four intensity levels without live audio.

`node tests/test_music_tempo_memory.mjs` checks remembered tempo during partial/full confidence drops,
quiet/pause resets and symmetry of paired body, arm and squat motion.

`node tests/test_music_tempo.mjs` checks stable BPM through missed/extra hits and capture jitter;
motion-quality tests also require fast but smooth startup for a fresh high-confidence beat.

`node tests/test_music_real_excerpt.mjs` replays derived three-band attack envelopes from
[Alok – Love Again](https://www.youtube.com/watch?v=m9qSjxDefus), source time 0:40–1:07, including the reported 0:55 failure.
The fixture contains no audio; the expected pulse is approximately 128 BPM rather than the reproduced 192 BPM.
Tempo tests also exercise competing bass/treble rhythms and genuine 60–200 BPM pulses. Native tests cover
ordered unread-frame batches, sequence cursors, invalid cursors and bounded-backlog overflow.

`node tests/test_music_dance_rhythm.mjs` compares every-beat and every-other-beat styles, source BPM,
live switching, squat range and left/right symmetry at three frame rates. Rig tests exercise both styles at maximum intensity.
