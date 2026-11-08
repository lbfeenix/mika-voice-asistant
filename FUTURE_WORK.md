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

The foundation is implemented: local analysis, microphone/shared audio/WASAPI, procedural dancing with leg IK,
BPM-matched uploaded dance clips, controls and diagnostics in conversation Settings and persistent music preferences.
Current behavior, settings and limitations are described in [README – Avatar dancing to live music](README.md#avatar-dancing-to-live-music).
Animation editor autosave is also complete and documented in [README – Random and event-driven VRMA animations](README.md#random-and-event-driven-vrma-animations).

Remaining work:

- Visually verify the expanded motion and refinements on the user's avatar: soft squat turnarounds, confidence-based attenuation, symmetry and tempo continuity. Also evaluate additional characters and proportions; automated rig tests do not replace visual assessment.
- Evaluate more real music and improve beat-tracking reliability, especially dense syncopation and half/double-tempo ambiguity. The Alok – Love Again excerpt correction and synthetic tests are complete; broader verification remains open.
- Expand dance elements and choreography with steps and alternating foot-lift transitions; current IK maintains foot-floor contact.
- Add an adjustable synchronization offset between movement and audible music, including Bluetooth headphones. Configurable tempo hold, fade and motion start/stop timing are already implemented.
- Add first-beat detection within uploaded dance clips and automatic discovery of their BPM; BPM is currently entered manually and the first authored beat is assumed to be at time zero.
- Implement native Linux capture through PulseAudio/PipeWire monitors; the provider registry is ready, but no working Linux source exists yet.
- Extend shared-audio verification to more browser/device combinations. Existing user verification and Firefox limitations are documented in README.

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
