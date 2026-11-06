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
