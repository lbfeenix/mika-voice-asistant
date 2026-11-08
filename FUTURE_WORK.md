# Future work

**English** | [Čeština](FUTURE_WORK.cs.md)

Notes agreed with the user on November 5, 2026.
These are deferred tasks for future consideration, not instructions for immediate implementation.
Recording these notes does not change application code.

## Persistent conversation history

The foundation was implemented after subsequent user approval: SQLite, conversation management,
JSON/Markdown export, restart recovery, incomplete-response states, daily backups and server-side `config.json`.
Attachments are separate files in `.local/files/`, with metadata in SQLite. Backups include files,
and the app can create TXT/MD/CSV/JSON locally from model responses.
Context currently includes only recent completed exchanges. Automatic summaries and retrieval of older passages remain to be done.

- Store questions and answers so they survive server restarts.
- Support multiple independent conversations and reopening them.
- Provide history management, deletion and export.
- Distinguish completed, interrupted and failed exchanges.
- Design context truncation or summaries for long conversations.

## Relevant long-term memory

A basic manually entered profile is implemented in server configuration: form of address, informal/formal address,
language, response length, user information and custom instructions.
Automatic memory and relevant-information selection below remain deferred.

- Retain important user information, preferences and projects across conversations.
- Select relevant memories and history passages for the current question instead of sending the entire archive.
- Distinguish original messages, summaries and inferred information, including their source and age.
- Let the user inspect, correct and delete memories and control what is retained.

## Importing ordinary ChatGPT conversations

- Investigate importing selected conversations or a user-provided history export.
- Search imported conversations and include relevant excerpts in context.
- Handle repeated imports, updates and duplicates while preserving conversation provenance.
- Recheck official interfaces and permissions available at implementation time.
- Current Sign in with ChatGPT does not grant access to ordinary chats or memories.
  Importing an archive does not itself provide live synchronization of new chats.

## Other LLM providers

- Support providers besides ChatGPT and local models, for example through Ollama.
- Separate the LLM provider from STT, TTS, history and memory so it can be replaced without rewriting the app.
- Handle model selection, streaming, cancellation and providers' different context capabilities.
- Define history/memory sharing between providers and clearly show where text is sent.
- Preserve the user's budget preference: no additional subscription, preferably free and local;
  any spending should stay within about USD 15 once unless the user approves a different budget.

## Decisions deferred

- History storage is SQLite and shared configuration is JSON. Memory search and possible embeddings have not been selected.
- Automatic retention versus explicitly saved memories has not been decided.
- Long-term memory, importing ordinary ChatGPT chats and other LLM providers remain deferred.

## Additional bones and custom expressions in VRMA animations

Deferred by agreement on November 6, 2026; do not implement now.

- List actually animated bones/expressions in a clip and compare them with the selected avatar.
- Distinguish supported, missing and not-yet-played tracks; a bone being present in a file does not mean it is animated.
- Investigate cat-ear or tail motion, which may use custom bones/expressions rather than the standard humanoid rig.
- Consider simple per-model custom bone/expression mapping; automatic accessory recognition is not a prerequisite.
- Safely skip missing target bones/expressions and play the rest; clearly report when no usable motion remains.
- Consider expression-only VRMA, currently rejected by the importer without humanoid rotation tracks.
- Preserve the priority of lip sync, blinking and the app's own expressions if file expressions are added.

## Configurable transitions between animations and poses

Idea noted November 6, 2026; deferred by agreement, do not implement now.

- Consider separate fade-in/fade-out durations per animation, plus hold duration for static poses.
- Distinguish blending inside the clip timeline from a separate transition into its starting pose before playing
  the full clip, and a return transition afterwards.
- Preserve current individual built-in gesture transitions and automatic interruption smoothing until shared controls are designed.
- Longer in-clip fades can suppress movement at the start/end; handle short clips and explain effects on overall duration.
- Interpolation alone does not prevent limb collisions or foot-floor problems; prepare complex transitions/intermediate poses in Blender.

## Response audio: intentionally not stored permanently

User decision from November 6, 2026. This is desired behavior, not a missing feature.

- Do not persist generated response audio in files, SQLite or history backups.
- Regenerate TTS from stored text with the currently selected voice/settings whenever an answer is replayed.
- The user will keep changing/tuning voices; replaying archived audio would bypass current choices.
- Temporary in-memory audio for the current response and sentence queue is fine; do not add automatic permanent audio history.

## Independent speech output language: a subtitled-film experience

Idea noted November 6, 2026; deferred by agreement, do not implement now.

- Allow the user to speak Czech and receive Czech LLM text responses while listening to their English translation; the goal is an experience like watching a foreign-language film with Czech subtitles.
- Add a separate speech output language, defaulting to the conversation language, and filter voices and the voice library accordingly; preserve independent STT language selection.
- Translate the response into the selected speech output language before TTS. Selecting a foreign-language voice alone does not translate text; keep the Czech original in the chat and history.
- Handle translation during incremental reading, segment ordering, cancellation and replay; assess added latency and preservation of meaning when translating sentence by sentence.
- Design any timing or highlighting of Czech text alongside foreign-language audio later; translation can change sentence lengths and boundaries.
- Preserve the decision not to persist audio; replay should respect the currently selected language and voice.

## Avatar dancing to live music

Confirmed plan agreed with the user on November 7, 2026; preparation started subsequently at the user's request.

- Prepared: renderer-independent local analysis (`web/music-analysis.mjs`) and opt-in microphone/shared-audio capture (`web/music-input.mjs`), with automated feature and capture-lifecycle tests. Energy, frequency bands, onset candidates and a provisional weighted beat-grid tempo/confidence are available; this is not yet robust beat tracking. The Laboratory has a source/start/stop panel (`web/music-ui.mjs`) with live readings and tests for controls and cleanup.
- Implemented: an opt-in music-motion adapter (`web/avatar-music.mjs`) with four intensity levels, energy/band/onset responses, gradual provisional-tempo alignment, silence/stale-input fading and stop control beside the avatar. The user confirmed that the first motion follows beats well. Upper-body movement is now 1.5 times stronger, with hip sway/rotation, beat-driven knee bends and a gentle stance opening. Two-bone leg IK (`web/avatar-music-legs.mjs`) preserves foot height/orientation and segment lengths after the pose blend. Voice/manual/VRMA/test actions retain priority; random idle animations yield to music mode. Tests cover transitions, knee direction, foot contact, arm bounds, scaled/reproportioned/rotated skeletons and incomplete-leg fallback. Visual evaluation of the expanded motion on the user's avatar is still needed.
- Updated on November 8, 2026: the user requested a softer lower squat turnaround and much smaller motion when tempo confidence drops. Squats now span two beats with a broad bottom and damped vertical response; onset accents no longer kick the pelvis downward. Smoothed confidence scales body/hip/knee/stance parameters from a small residual motion to full range, with slower recovery than attenuation. Added Very lively (2x). Automated tests cover confidence loss/recovery, smoothness at 30/60/120 FPS and foot contact at the maximum setting. Visual verification of this refinement remains pending.
- Refined tempo continuity and symmetry: a reliable estimate is held for ten seconds through confidence loss, then decays slowly and expires after thirty seconds. A sustained large RMS drop bypasses the hold; a 1.5-second quiet/silent gap or stale/stopped input clears memory. The avatar reports remembered-tempo use separately from raw analysis. Shared pair parameters, aligned sway/twist, matching two-beat squats on both halves of a four-beat pair and suppression of idle sway remove systematic left/right imbalance. Automated tests cover partial/full confidence loss, quiet/pause resets, retained frequency and mirrored body/arm/squat poses. Visual verification on the user's avatar remains pending.
- Faster startup and steadier BPM: fresh confidence of at least 70% accelerates the movement fade-in; tests require most of the range within 0.75 seconds. Replaced the fragile interval-deviation gate with weighted phase-grid evidence, missing/extra-onset tolerance, tempo-change hysteresis and a short confirmation state. Brief sampling gaps no longer discard all history. The Laboratory distinguishes tracking, confirmation and searching. Synthetic tests at 90/120/180 BPM cover skipped/extra hits, jitter and a real tempo change; verification on the user's music is still needed.
- Dance style and response refinement: every-beat movement is now the default; the optional every-other-beat style halves movement cadence without changing detected BPM or restarting audio. A separately integrated movement phase preserves the pose when switching. Both styles retain mirrored motion and speed-matched damping. Fresh confidence of at least 60% reaches most of the movement range within 0.3 seconds in synthetic tests. Full strength now lasts ten seconds through tempo loss, followed by a six-second decay and expiry at thirty seconds; quiet/pause/stale-input exceptions remain unchanged. Tests cover style switching, double cadence, both styles on the rig at maximum intensity and the extended hold.
- Next implementation stage: evaluate actual visual motion and real music on additional characters, expand dance elements and add stepping/foot-lift transitions. Timing offset, more robust beat tracking and broader character-proportion testing remain unimplemented.
- User verification: microphone analysis works. Firefox screen sharing currently returns no usable audio track; the panel explains this limitation and suggests Chrome/Edge with audio sharing enabled. The user confirmed working capture in Chrome with an application or entire screen, but not the selected YouTube window. A temporary visibility change during the source picker no longer cancels the pending request or hides its no-audio error.
- Implemented: a third source, Windows WASAPI loopback, with output selection, browser-independent local capture, derived spectral data only, session ownership and a five-second disconnect lease. The Windows dependency is platform-specific. The user confirmed working WASAPI capture. Automated tests cover capture, spectra, API, lifecycle and UI. The provider registry supports a future fourth source using Linux PulseAudio/PipeWire monitors; Linux capture remains unimplemented.

- Animation editor autosave: system and uploaded settings now save after a 400 ms typing pause or immediately on change, with no manual Save button. Reused editor nodes preserve expanded state, draft values, focus and caret through writes and playback. A serialized coalescing queue prevents stale responses or system-rule writes from losing newer edits; command-language drafts survive switching. Invalid inputs stay local; failed writes retain the draft and expose Retry saving. Upload/delete/reset coordinate with queued writes. Tests exercise slow responses, concurrent changes, validation/retry, languages, page leave and deletion.
- Shared music response timing: Music analysis now exposes server-persisted tempo hold (default 10 s, 0–60), post-hold fade time scale (6 s, 0.1–30), motion attack (0.3 s, 0.1–5) and release (0.5 s, 0.1–5). Both views apply valid changes live without clearing the learned tempo or restarting capture. Memory expiry scales with hold/fade; quiet gaps and stale input retain priority. Procedural attack/release envelopes and music-owned clip stops use the configured timing, while priority actions can interrupt immediately. Tests cover real motion, long/zero holds, quiet overrides, decimal persistence, validation and clip cancellation. An adjustable synchronization offset remains future work.
- Shared dance BPM tolerance: Music analysis now exposes one server-persisted 0–50% integer tolerance (default 10%) for all uploaded dance clips in both views. Matching is relative to each animation BPM; zero requires an exact match. Live changes also validate pending/playing music clips. The animation editor points to this global setting. Tests cover boundaries, invalid/empty values, persistence and live clip rejection.
- Uploaded dance clips: non-system animation settings now have one Dance animation checkbox and a 30–300 BPM field, persisted and validated with backups. The user chose to reuse existing idle interval bounds for frequency; per-animation cooldown and repeat count remain active, with no probability field or second permission checkbox. A separate music scheduler selects matching clips using the shared BPM tolerance (default ±10%), shares cooldown history, avoids immediate repeats, aligns starts to the next beat and adjusts playback rate (including half-speed style). Procedural movement fills gaps; only music-owned clips yield to quiet/stale input, tempo/style changes or priority actions. Manual playback remains unchanged. Scheduler, playback, editor, backend and real conversation-render integration tests cover the feature. Clip beat-offset detection and automatic BPM discovery remain unimplemented.
- Conversation music controls: the main Settings dialog now includes the shared music preferences without diagnostic readings. The header toggles Music analysis / Stop music, handles cancellation while choosing a source, shows startup errors outside Settings and follows capture loss/stop/visibility changes. Stop all also releases music. Laboratory diagnostics and local capture rules are preserved; experiment labels were removed. Tests cover both views, shared saved preferences, localization, unavailable sources and cleanup.
- Persistent music preferences: source and native output are saved per browser; movement permission, intensity and rhythm use server settings. Every beat is the new default, with explicitly saved slower choices preserved. Native outputs restore after asynchronous discovery; a missing device falls back to the system default without erasing its saved ID. Restoring preferences never starts capture, and Stop dancing saves movement as disabled. Tests cover reload, dynamic providers, missing devices, blocked/corrupt storage and server validation.
- Real-recording tempo correction: reproduced approximately 192 BPM in the user's Alok – Love Again excerpt around 0:55. Independent band attack detectors and continuous multiband-envelope autocorrelation now recover approximately 128 BPM in that excerpt. A broad soft tempo prior resolves competing subdivisions without fixing the BPM. WASAPI now delivers all unread spectral frames from a bounded 96-frame queue instead of only the last snapshot. Tests cover the derived real-recording envelopes (without audio), competing 120/192 BPM layers, genuine 60–200 BPM pulses, ordered batches and backlog overflow. Other music still needs evaluation; initial spectral acquisition needs at least 2.5 seconds of history.
- Make Mika dance to music that is actually playing: continuously estimate beat, tempo, energy and frequency bands to control movement timing, intensity and combinations instead of merely replaying the same fixed loop.
- Support a microphone for music in the room and internal capture of computer audio or a selected application/tab for headphone listening; offer a source selector.
- Build on the current web project, Web Audio and Three.js/VRM animations; a standalone Windows application is not a prerequisite. Verify audio sharing in supported browsers, including user confirmation and source availability restrictions; local backend WASAPI loopback is now available for direct capture on Windows.
- Combine multiple dance elements with smooth transitions and responses to quiet passages, strong entrances and music stopping; loudness alone should not drive the dance.
- Handle synchronization between movement and audible music, including an adjustable timing offset for Bluetooth headphones.
- Analyze music locally without requiring STT, an LLM, cloud audio uploads or permanent audio storage; pass only derived music parameters to the animation when appropriate.
- Coordinate with voice conversations, lip sync and existing manual and automatic animations; make dance mode easy to enable and stop.

## Avatar direction: retain VRM, MMD only as a future option

Decision agreed with the user on November 7, 2026; this is not a request to implement MMD support or rewrite the application.

- Retain VRM/VRMA as Mika's foundation. It is a suitable direction for a personal assistant, facial expressions, gestures and the planned live-music dance feature; dancing alone is not a reason to migrate to MMD.
- Distinguish VRM capabilities from current player limitations. A VRM skeleton can also be driven procedurally, with layered motion and added IK; VRMA clips are not the only possible motion source.
- When developing dancing, separate music analysis from the avatar and general behavior from the specific player. Design motion-layer priorities and verify transitions, foot-floor contact and different character proportions early, so problems surface before extensive implementation.
- Future support for both MMD models and animations alongside VRM is technically possible, but would require a separate integration and evaluation of a suitable runtime. MMD and VRM are not directly interchangeable; motion transfer requires skeleton, IK and proportion adjustments, facial expressions need their own mapping, and physics does not transfer automatically.
- Existing babylon-mmd demonstrates animation transfer between MMD and humanoid characters, but is not directly integrated into the current Three.js player. This does not guarantee compatibility with every model or animation.
- MMD does not itself generate dancing to arbitrary live music. Adding or changing systems would be substantial work rather than fundamentally impossible; neither is currently planned or required for Mika's development.

## Context-based conversation initiation

Confirmed plan agreed with the user on November 7, 2026; implement in the future, not as part of recording this note.

- Allow Mika to occasionally initiate an ordinary conversation, beyond task reminders: revisit an earlier topic, ask about its outcome, offer an interesting fact or pose a playful question based on the user's interests.
- Use relevant history, available memory and genuinely known events; do not imply knowledge of the surroundings, the user's activity or music content without an appropriate source.
- Separate the application's decision about suitable timing from the model's proposed utterance; the model may also choose silence. Do not call the LLM continuously or require an utterance whenever an interval expires.
- Track recently used topics to avoid repetition. If the user is uninterested or does not respond, do not keep prompting or demand attention.
- Offer adjustable initiative, frequency, quiet hours and easy temporary or permanent disabling, including a voice command such as “Mika, do not disturb me now”.
- Coordinate initiative with listening, voice and text conversations, TTS and animations; do not speak over the user or an ongoing answer. The design must work within Mika without relying on scheduled tasks in ChatGPT itself.

## Short spontaneous remarks and vocal expressions

Confirmed plan agreed with the user on November 7, 2026; implement in the future, not as part of recording this note.

- Alongside contextual conversations, allow brief standalone expressions unrelated to a task or prior conversation, such as “I am in a good mood today”, “What shall I get up to?” or “La-di-da”; the goal is a livelier avatar personality.
- Start with a library of localized remarks and small vocal expressions without requiring an LLM call on each occurrence; optionally add occasional generation of new variants.
- Pair expressions with a smile, gesture, swaying or dance elements. Consider separate short audio assets for genuinely musical humming, since ordinary TTS may not deliver a suitable sung rendition.
- Distinguish the character's stylized mood from factual claims: use remarks such as “The weather is lovely outside” only with supporting weather data; otherwise choose a nonfactual phrasing.
- Allow configuration and disabling independently of contextual conversation initiation; control frequency, randomized intervals, quiet hours and a long cooldown before repeating the same remark.
- A remark does not require an answer or itself start an active voice conversation; prevent Mika's own audio from triggering recognition or commands. Respect ongoing voice-mode activity and shared do-not-disturb rules.
- Treat any prepared audio assets as separate character resources; preserve the decision not to persist generated response audio or introduce audio history.
