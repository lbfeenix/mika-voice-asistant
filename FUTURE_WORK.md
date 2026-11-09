# Future work

**English** | [Čeština](FUTURE_WORK.cs.md)

Notes agreed with the user on November 5, 2026.
These are deferred tasks for future consideration, not instructions for immediate implementation.
Recording these notes does not change application code.

## More dimensional avatar lighting and shadows

Possible improvement noted November 9, 2026; low priority, deferred by agreement with the user, do not implement now.

- Consider adjusting the balance of overall and directional lighting to make the avatar look less flat.
- Investigate cast shadows between body parts and a subtle shadow under the feet; account for the specific model's materials and performance impact.
- Decide the appearance and implementation scope when revisiting this idea.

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

## Third local speech model alongside Piper and XTTS

Idea noted November 9, 2026; deferred by agreement with the user, do not implement now.

- Evaluate multilingual TTS with Czech support: aim for a more natural voice than Piper and shorter waits than XTTS; the Czech-only Pocket TTS Czech model does not meet the multilingual requirement.
- Compare Supertonic 3, OmniVoice and Chatterbox using the same Czech and other-language samples: naturalness, pronunciation, time to first audio, overall speed and CPU/GPU and memory requirements on the user's computer.
- For Supertonic 3, account for discontinued official support and check for a successor or maintained community version before selection; for Chatterbox, verify the specific Czech variant and its multilingual capabilities rather than assuming the speed of English Turbo/Nano variants applies to Czech.
- Chatterbox was the previously discussed project, but the user has no preference for it. Recommend a specific model only after listening and measurement; currently record the idea without installation or integration.

## Generated sets of laughter and other vocal reactions

Idea noted November 9, 2026; the user wants to try this later, do not install or implement now.

- Try Bark, Chatterbox Turbo or another generator for laughter, chuckles, sighs and other nonverbal human sounds; Czech support is not required for this experiment.
- Generation does not need to happen in real time: prepare a set of multiple variants for the currently selected voice, store it, and reuse and alternate variants during conversations. Release the generator from GPU memory after preparation.
- The user has no studio or people with matching voices; recording custom samples or sourcing inconsistent downloaded recordings is not the preferred approach.
- Start with a small listening experiment for one voice. Evaluate naturalness, similarity to the speaking voice, preparation time and disk and CPU/GPU requirements; design automatic set preparation only after evaluating the results.
- Bark alone does not guarantee a match to the selected Piper or XTTS voice and does not officially support custom voice cloning. Compare suitable voice presets, a generator with voice cloning, or subsequent voice conversion.
- Consider Bark Small and reuse compatible existing dependencies to avoid another unnecessarily large GPU installation. Verify actual sizes and compatibility before installing.
- Keep sets and their catalog separate from application code and associate them with a specific voice and settings. These are reusable reactions rather than permanent response audio history; the decision below still applies.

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

Current behavior and settings are described in [README – Short spontaneous remarks](README.md#short-spontaneous-remarks).

Remaining work:

- Tune frequency, line variety and delivery with the selected voice through use.
- Optionally add occasional generation of new variants through an LLM.
- Consider expanding movement accompaniment with swaying or dance elements.
- Consider separate short character audio assets for genuinely musical humming; do not introduce permanent storage of generated responses or audio history.
- Require an appropriate data source for any factual remarks, such as weather statements.

## Event reactions

The unified system/custom event list, trigger migration from animations and queued Error/Rejection reactions are implemented; see [README – Event reactions](README.md#event-reactions).

- Tune default lines, timing and the scope of automatic events through use.
- After validating older configuration conversion, consider removing unused historical keys from metadata and language profiles. Retain them for compatibility for now; runtime has one trigger path only.
