# Future work

**English** | [Čeština](FUTURE_WORK.cs.md)

Ongoing list of deferred tasks and decisions agreed with the user; reviewed November 10, 2026.
These are deferred tasks for future consideration, not instructions for immediate implementation.
Completed features and current behavior are documented in [README.md](README.md).

## 💡 Camera: presence, greetings, gestures and visual analysis

Ideas confirmed by the user on November 13, 2026. The user has an EMEET PIXY Dual-Camera PTZ 4K Webcam. Record only for now; defer implementation until the user's credit for further work renews. Then jointly select a task from FUTURE_WORK, without automatically starting implementation.

- Detect a person's presence at the computer and react to arrival or return with a greeting, wave or another animation. Distinguish brief absences from longer ones; use delays to prevent false transitions and repeated greetings. Presence detection alone does not establish identity.
- Later use presence to time ordinary reminders and Mika's conversation initiative appropriately. Handle time-critical reminders separately; allow the user to configure whether Mika may initiate speech.
- Recognize simple gestures as an alternative to voice, such as waving to address Mika or raising a palm to stop speech playback. Check for conflicts with the camera's built-in gesture for toggling tracking; its own gesture controls do not automatically expose events to Mika.
- On explicit request, allow showing an object or text to the camera, capturing a photo or short video and attaching it to the conversation for recognition or further analysis. Before designing this, verify image/video support in the selected service/model, limits and possible frame extraction; do not promise direct video analysis without verification. Clearly show what is being captured and sent.
- First verify PIXY's ordinary video input on Windows and simultaneous use with other applications. Separately investigate interfaces for PTZ, tracking status and person position; do not assume access to internal detections or two independent video inputs based on the Dual-Camera name.
- Prefer local processing without video storage for basic presence and gestures; separate this from explicit media capture and submission for analysis. Distinguish “person visible”, “no one visible” and “camera unavailable/off”; missing video is not evidence of departure, and being out of frame does not prove absence from the computer.
- Consider presence and return greetings as the first possible increment, followed by gestures and media analysis. Any avatar eye/head tracking must account for PTZ movement: a person centered in the tracked image does not reveal their direction in the room without the camera's orientation.
- Store settings in `.local/config.json` with defaults in `config.defaults.json`; keep editable greetings, gesture assignments and translations separate from code. Preserve custom and explicitly empty values.

## 💡 Distributable Windows application and desktop companion

Long-term direction recorded with the user on November 12, 2026; a possible eventual project goal serving other users rather than only a personal installation. Record only, do not implement now. Switching between both modes within one application is technically possible; specific technologies and distribution scope remain subject to validation and a later decision.

- Provide one application with a normal window for conversation, settings and libraries, plus an optional desktop companion mode in a transparent frameless window. Switch at runtime while preserving the conversation, settings and voice tasks; both modes should share the backend and data without starting a second independent assistant instance. Animated wallpaper is outside this preferred direction.
- Reuse the current web frontend and Python backend where practical; first evaluate a desktop wrapper with an embedded web engine, such as pywebview/WebView2, and a packaged backend. A complete rewrite is not a prerequisite; tooling has not been selected. Users should not need to manually install development tools or start a server and browser.
- Distinguish one application or installer from literally one EXE file. Evaluate installed and portable distributions, backend and voice process startup/shutdown, a system tray icon, returning from companion mode to the full window, and optional startup at sign-in. For the companion, validate transparency with 3D rendering, dragging, multiple monitors and DPI, an always-on-top option and click-through outside the character.
- The main obstacle is the size of STT/TTS libraries, models and GPU dependencies, including the isolated XTTS environment. Measure download and installation sizes and runtime requirements; design a small core with optional downloadable voice/model packs, reuse of compatible components, removal of unused packs and updates that do not download every model again.
- Define supported Windows versions and hardware profiles; validate operation without an NVIDIA GPU, a CPU option and possible alternative GPU backends rather than assuming universal compatibility. Measure RAM/VRAM, disk space, latency and quality, detect available resources and offer suitable models or clear feature limitations. Evaluate other operating systems separately; Windows packaging does not itself provide that support.
- Before public distribution, inventory licenses for application code, bundled libraries and runtime components, STT/TTS weights, voice references and preset characters, animations, sounds, textures and other assets. Record each item's origin, author, specific license, redistribution and modification permissions, any commercial restrictions and required attribution; resolve missing or unclear permissions through replacement or exclusion from the distribution package. Private use or availability for download does not establish permission to bundle an asset.
- Prepare a clean installation for another user: separate application files from writable settings, models and history, preserve custom content and explicit empty values during updates, and exclude personal data and credentials. Validate installation, updating, uninstallation and first launch on a clean machine; also review distribution terms for the authentication method and external services before release.

## ❌ 3D avatar environment

Idea recorded November 10, 2026; deferred for future design, do not implement now. This is a separate environment enhancement, not a reopening of the completed lighting work.

Expanded following discussion with the user on November 10, 2026. Two types of 3D environment are under consideration; the specific appearance, scope and implementation order remain deferred.

- **Outdoor environment:** a skybox (six cube textures) or 360° panorama combined with a real, large floor or terrain that receives the character's shadow. A panorama alone is not a spatial surface and provides no nearby-object parallax when the camera moves; it is not preferred as the sole environment.
- Hide the terrain-to-panorama transition using sufficiently large terrain, matched colors and horizon, fog, or distant hills and vegetation. Constrain the camera so terrain edges, views underneath it and other distracting transitions remain hidden.
- **Indoor environment:** a real, larger room, such as a box with inward-visible walls, a floor, ceiling and objects inside. Individual surfaces can have separate geometry and materials. Reserve enough clear space around Mika for arms, bows, dancing and other animations so she does not pass through furniture.
- Room geometry alone does not provide collisions. Automatically preventing the character from passing through objects would be a separate enhancement; initially plan safe furniture placement based on animation reach and camera constraints against passing through walls and floors.
- Build environments directly in Three.js or prepare them in Blender and export as glTF/GLB; load the scene separately from the VRM avatar. Verify supported materials, baking procedural materials into textures, and limitations of light and World environment export; do not assume the appearance will match a Blender render.
- Separate the visible background from lighting and reflections. Design appropriate camera behavior, lights and animation space for each environment; consider fixed room lighting instead of the current camera-following light direction, and verify consistency with the character's MToon materials.
- Retain the current simple presentation, optionally with solid-color or gradient backgrounds. Assess chat readability, portrait and full-body framing, the shadow under the feet, asset sizes and performance impact.
- Store environment selection and editable parameters in `.local/config.json` with distribution defaults in `config.defaults.json`; preserve user changes and explicit empty values. Keep images, textures, models and the environment catalog separate from application code so content changes do not require code changes.

## ✔️ Living picture

Avatar → Display settings now combine Background and border: Transparent (no border), Application default (gradient with a thin border), and Image (background image and picture frame selection). Images are stored in the local library and backups. The frame selector offers No frame and the first frame 01, assembled from rotated corners and repeated edges using a data catalog. The decorative layer adapts to the view size and extends beyond the avatar view by the page padding. Remaining original concept: a static background image, animated Mika in front of it, and a static frame, optionally with a mat, over the scene. Lock the camera, including orbiting, zooming, panning and automatic reframing; retain speech, facial expressions, gestures and optionally double-click character interactions.

- In living-picture mode, preserve a shared aspect ratio and composition for the background, character and frame when resizing the window. Choose framing based on animation reach; any hands being cropped by the frame should be a deliberate decision.
- As another optional improvement, allow uploading background videos alongside the current images; idea noted November 15, 2026, with implementation deferred. For the first version, consider short videos in supported formats (such as MP4/WebM), playing automatically in a muted loop, with animated Mika in front and an optional static frame. Retain image background selection and a shared composition when resizing the window. Extend the library, upload validation, storage and backups; define size limits and serve video in portions without loading the entire file into memory. Handle unsupported videos, playback errors and pausing when the view is not visible; verify the impact on performance and backup size. Assess automatic conversion and compression of arbitrary formats separately. This is an option for the living picture within the application, not a change to the preferred desktop-character direction.

## ✔️ Persistent conversation history

Conversation storage, management and export, restart recovery, exchange statuses, backups, recent-context limits
and automatic summaries of older completed exchanges are implemented; see [README.md](README.md#conversation-summaries-and-memories).
Summaries can be inspected with sources, disabled and rebuilt. Remaining work:

- Retrieve relevant original older passages outside the recent context window and include them with the question; the current implementation uses a summary.
- Evaluate summary quality, update frequency and latency when catching up a large archive through actual use.

## 💡 Automatic organization of continuous communication

Design discussed with the user on November 12, 2026; this is future design and implementation work, not an instruction to implement now. Mika is intended to remain continuously available, so normal use should not require manually creating, switching, or ending discussions. The foundation is one continuous stream of received messages with several views over the same record.

- Distinguish time-based **conversations/sessions** from long-lived **topics**. A message may belong to a session and a topic at the same time; brief diversions need not be forced into a topic. Do not duplicate messages across views.
- Provide **Now** (live interaction), **History** (complete searchable chronology), **Conversations** (time groupings and summaries), **Topics** (status, decisions, open questions and related messages), and **Memory** (persistent facts with sources and validity) views. Live interaction remains the default; browsing older content does not by itself change where new messages go.
- The interface should let users resume a topic or message, correct an inaccurate automatic assignment, and explicitly save or forget a memory. A temporary conversation without long-term memory may be a separate user choice. When returning to an old topic, provide an explicit “Resume this” action.
- Create conversations automatically based on inactivity, goodbyes and a subsequent greeting. Boundaries organize history rather than cause a topic to be forgotten; explicit continuity later takes precedence over elapsed time. Allow incorrectly split sessions to be corrected or merged.
- For each question, quickly select bounded context: recent exchanges, the likely topic state, relevant explicit memories, and retrieved original passages when needed. Semantic search can find candidate passages, but must not decide continuity by itself. Avoid permanent assignment when uncertain; ask only when ambiguity changes the answer.
- Update topics and summaries in the background so recomputation does not block the response. Organization failures must not prevent ordinary conversation. Original messages remain authoritative; derived assignments and summaries can be rebuilt after corrections or regeneration.
- Distinguish user statements, assistant suggestions, accepted decisions and uncertain inferences. Automatic topic summaries may capture working state, but persistent personal memories should be created only on explicit instruction or after offering them for approval. Preserve source, time, validity and corrections; a newer explicit correction takes precedence and conflicts must not be silently merged.
- The data design should separate original messages/exchanges, time-based conversation groupings, topics and their links to messages, derived state summaries, and individual memories. Attachments remain linked to their source exchanges. A mention of a possible task does not by itself create a reminder.
- Evaluate Czech and English classification, diversions and returns to similar topics, recovery of open decisions, handling of corrections and conflicts, latency, and traceability of every derived fact to its source. Speech records apply only to communication received as intended for Mika, not continuous storage of ambient audio.
## ✔️ Relevant long-term memory

The manually entered profile, explicit saving and forgetting of memories are complete. The conversation model can recognize flexible wording in the same request, phrase a supplied fact concisely or select a memory ID for removal. Exact local phrases remain the first path without an LLM.
The panel supports adding, correcting, deleting and disabling memory use, retaining sources and creation/update dates.
Basic selection by shared words and recent memories works across conversations without embeddings;
see [README.md](README.md#conversation-summaries-and-memories).
Automatic long-term memory remains deferred. Remaining work:

- Evaluate semantic retrieval, synonyms and possible embeddings to improve relevant-memory selection.
- Design possible automatic memory suggestions, consent rules and conflict handling; currently saving is explicit only.
- Keep distinguishing original messages, summaries and inferred information, including sources and age, when extending the feature.
- Build Mika's memory from its own conversations and explicitly adopted information; do not use ordinary ChatGPT history as shared history or an automatic source of topics. The user talks differently and about different things with each assistant.

## ✔️ Flexible commands and response emoji

Model interpretation of local events, music/dance controls and explicit memory operations is implemented in the normal conversation request, with identifier validation and acknowledgment from the submitting page. Editable response emoji mappings, facial expressions, built-in/VRMA gestures and direct animation previews are also implemented; see [README.md](README.md#flexible-local-commands-through-the-model).

Remaining validation:

- Evaluate Czech/English paraphrases, ambiguous requests, actual STT transcripts and latency with the connected model; synthetic tests do not establish interpretation reliability.
- Visually check emoji timing and animation priority with actual voices, uploaded clips and different avatars; timing remains approximate rather than word-aligned.

## ❌ Other LLM providers

Support for additional providers remains deferred.

- Support providers besides ChatGPT and local models, for example through Ollama.
- Separate the LLM provider from STT, TTS, history and memory so it can be replaced without rewriting the app.
- Handle model selection, streaming, cancellation and providers' different context capabilities.
- Define history/memory sharing between providers and clearly show where text is sent.
- Preserve the user's budget preference: no additional subscription, preferably free and local;
  any spending should stay within about USD 15 once unless the user approves a different budget.

## ❌ Additional bones and custom expressions in VRMA animations

Deferred by agreement on November 6, 2026; do not implement now.

- List actually animated bones/expressions in a clip and compare them with the selected avatar.
- Distinguish supported, missing and not-yet-played tracks; a bone being present in a file does not mean it is animated.
- Investigate cat-ear or tail motion, which may use custom bones/expressions rather than the standard humanoid rig.
- Consider simple per-model custom bone/expression mapping; automatic accessory recognition is not a prerequisite.
- Safely skip missing target bones/expressions and play the rest; clearly report when no usable motion remains.
- Consider expression-only VRMA, currently rejected by the importer without humanoid rotation tracks.
- Preserve the priority of lip sync, blinking and the app's own expressions if file expressions are added.

## ❌ Configurable transitions between animations and poses

Idea noted November 6, 2026; deferred by agreement, do not implement now.

- Consider separate fade-in/fade-out durations per animation, plus hold duration for static poses.
- Distinguish blending inside the clip timeline from a separate transition into its starting pose before playing
  the full clip, and a return transition afterwards.
- Preserve current individual built-in gesture transitions and automatic interruption smoothing until shared controls are designed.
- Longer in-clip fades can suppress movement at the start/end; handle short clips and explain effects on overall duration.
- Interpolation alone does not prevent limb collisions or foot-floor problems; prepare complex transitions/intermediate poses in Blender.

## ❌ Third local speech model alongside Piper and XTTS

Idea noted November 9, 2026; deferred by agreement with the user, do not implement now.

- Evaluate multilingual TTS with Czech support: aim for a more natural voice than Piper and shorter waits than XTTS; the Czech-only Pocket TTS Czech model does not meet the multilingual requirement.
- Compare Supertonic 3, OmniVoice and Chatterbox using the same Czech and other-language samples: naturalness, pronunciation, time to first audio, overall speed and CPU/GPU and memory requirements on the user's computer.
- For Supertonic 3, account for discontinued official support and check for a successor or maintained community version before selection; for Chatterbox, verify the specific Czech variant and its multilingual capabilities rather than assuming the speed of English Turbo/Nano variants applies to Czech.
- Chatterbox was the previously discussed project, but the user has no preference for it. Recommend a specific model only after listening and measurement; currently record the idea without installation or integration.

## 💡 Generated sets of laughter and other vocal reactions

Listening experiment from November 11, 2026: isolated CosyVoice 2 generated a first set of six laughter attempts and three breath expressions using a reference from the saved XTTS Narelle Moon voice. The listening page is at `test-output/vocal-reactions/first-narelle/index.html`; the user confirmed manual playback of the selected pack in the application. Optional sound assignments to events are now implemented.

- Following the user's report of 99% CPU, announce further heavy runs in advance. Preparation, installation and generation use a single logical processor and below-normal priority; inheritance was verified with an actual child process. A supervisor checks available RAM every two seconds and stops generation if it falls below 3 GB. This is not a hard allocation limit; disk and GPU usage are not capped.

- Highest priority is fidelity to Mika's currently selected voice; the model need not speak Czech or generate words for this task.
- Latest user evaluation (November 11, 2026) supersedes the provisional breath/sigh selection: only laughter is useful across several tested voices. Gentle breath and short sigh match the voice but are not useful expressions. Replace them with a longer sigh and audible voiced breathing after listening evaluation. New candidates use the exact original reference in `data/vocal-reaction-breath-followup.json`; do not promote unreviewed candidates to conversion templates.
- Follow-up listening evaluation: five of the six candidates were rejected as unusable. Only `breathing-47` was described as a fairly appealing voiced “hah”, potentially expressing resignation or figuratively waving something off. Retain it as a candidate for that expression, not as breathing or a long sigh; speaker similarity was not assessed. Useful replacements for the original breath and sigh remain unresolved.
- User listening evaluation: `laughter-pair-41` sounds best and resembles Narelle Moon, making it the primary reference for further experiments. `laughter-pair-42` is the second choice and somewhat resembles the voice. Standalone `laughter-42` is appealing as a sound but does not resemble the voice much; sound appeal alone does not meet the voice fidelity priority. For breath expressions, the gentlest `breath-43` ranks first, followed by `breath-41`; they sound feminine, which is appropriate, but the user cannot judge similarity to the specific speaker. Other clips were not explicitly rejected. Preferences and assessments are stored in `data/vocal-reaction-evaluations.json`.
- In the second round, none of `laughter-pair-44`, `45` and `46` surpassed the original `laughter-pair-41` according to the user. The voice coloration of `46` is appropriate, but it is a brief sigh rather than laughter; treat it as a sigh candidate without assuming a ranking against the earlier breaths. A double-laughter tag does not guarantee the actual expression type.
- The user perceives the 0.94 and 1.06 tempo derivatives of `laughter-pair-41` as almost identical to the original; they do not provide meaningful variety. Keep the original as the primary laughter clip.
- The first persistent pack `narelle-moon-v1` contains laughter `41`, gentle breath `43` and short sigh `46`, totaling 144,132 bytes of audio. The user confirmed manual application playback. The pack is strictly matched to its voice ID, with no fallback for other voices; files, labels and assignments live outside application code under `.local/vocal-reactions/`.
- Automatic preparation on voice changes is implemented: existing packs are reused, while missing packs are created by converting vetted data templates using a reference from the selected TTS voice. A single job follows the latest selection; stale requests and cancelled jobs are not published. The UI shows progress, cancellation and retry. Conversion uses one CPU core, below-normal priority and a 3 GB RAM reserve; the reference shares normal TTS without another XTTS copy. Existing and explicitly empty packs are preserved. Actual conversion for Kasandra produced three clips (149,892 bytes) and confirmed reuse without generation. Evaluate new packs for voice similarity by listening; melodic humming and further expression types remain open.
- Events can now be assigned a saved expression type. It plays before response text and respects animation timing, repeat intervals and cancellation of the whole reaction. Missing audio for the current voice is skipped, without substituting another character's voice or synthesis. Existing definitions and explicitly cleared assignments are preserved. Evaluate specific assignments and naturalness in event context; automatic insertion into regular text responses and melodic humming remain further steps.
- The first set uses direct generation with a voice reference. Based on listening, consider subsequent conversion to the same voice, additional laughter types, sighs and a separate melodic humming experiment.
- Generation does not need to happen in real time: prepare a set of multiple variants for the currently selected voice, store it, and reuse and alternate variants during conversations. Release the generator from GPU memory after preparation.
- The user has no studio or people with matching voices; recording custom samples or sourcing inconsistent downloaded recordings is not the preferred approach.
- The initial listening evaluation and clip selection are stored as data. Evaluate further automatically converted packs for naturalness, similarity to speech and unwanted words; successful automatic conversion does not confirm listening quality.
- Bark or another generator used without a voice reference does not guarantee similarity to the selected Piper or XTTS voice; prefer a voice-reference or subsequent-conversion path if listening confirms better similarity.
- Check currently maintained voice converters and their suitability for nonverbal sounds; Seed-VC is archived, so do not treat it as the default without further verification.
- Measure downloaded model sizes and output clip sizes. Store only short compressed clips in a set separate from application code, keyed to voice ID and settings; prepare them in advance and only select and alternate clips during conversation.
- Keep sets and their catalog separate from application code and associate them with a specific voice and settings. These are reusable reactions rather than permanent response audio history; audio storage rules are documented in [README – Response voice](README.md#response-voice).

## ❌ Independent speech output language: a subtitled-film experience

Idea noted November 6, 2026; deferred by agreement, do not implement now.

- Allow the user to speak Czech and receive Czech LLM text responses while listening to their English translation; the goal is an experience like watching a foreign-language film with Czech subtitles.
- Add a separate speech output language, defaulting to the conversation language, and filter voices and the voice library accordingly; preserve independent STT language selection.
- Translate the response into the selected speech output language before TTS. Selecting a foreign-language voice alone does not translate text; keep the Czech original in the chat and history.
- Handle translation during incremental reading, segment ordering, cancellation and replay; assess added latency and preservation of meaning when translating sentence by sentence.
- Design any timing or highlighting of Czech text alongside foreign-language audio later; translation can change sentence lengths and boundaries.
- Preserve the decision not to persist audio; replay should respect the currently selected language and voice.

## ✔️ Avatar dancing to live music

Completed features, settings and limitations are described in [README – Avatar dancing to live music](README.md#avatar-dancing-to-live-music).

Remaining work:

- Visually verify the expanded motion and refinements on the user's avatar: soft squat turnarounds, confidence-based attenuation, symmetry and tempo continuity. Also evaluate additional characters and proportions; automated rig tests do not replace visual assessment.
- Evaluate more real music and improve beat-tracking reliability, especially dense syncopation and half/double-tempo ambiguity.
- Expand dance elements and choreography with steps and alternating foot-lift transitions; current IK maintains foot-floor contact.
- Add an adjustable synchronization offset between movement and audible music, including Bluetooth headphones.
- Add first-beat detection within uploaded dance clips and automatic discovery of their BPM; BPM is currently entered manually and the first authored beat is assumed to be at time zero.
- Implement native Linux capture through PulseAudio/PipeWire monitors; the provider registry is ready, but no working Linux source exists yet.
- Extend shared-audio verification to more browser/device combinations. Existing user verification and Firefox limitations are documented in README.

## ✔️ Avatar direction: retain VRM, MMD only as a future option

VRM/VRMA remains the application foundation; see [README – Avatar](README.md#avatar).
MMD support is not currently planned or required for further development. For possible future evaluation:

- Future support for both MMD models and animations alongside VRM is technically possible, but would require a separate integration and evaluation of a suitable runtime. MMD and VRM are not directly interchangeable; motion transfer requires skeleton, IK and proportion adjustments, facial expressions need their own mapping, and physics does not transfer automatically.
- Existing babylon-mmd demonstrates animation transfer between MMD and humanoid characters, but is not directly integrated into the current Three.js player. This does not guarantee compatibility with every model or animation.
- MMD does not itself generate dancing to arbitrary live music. Adding or changing systems would be substantial work rather than fundamentally impossible; neither is currently planned or required for Mika's development.

## 💡 Context-based conversation initiation

Confirmed plan agreed with the user on November 7, 2026; implement in the future, not as part of recording this note.

- Allow Mika to occasionally initiate an ordinary conversation, beyond task reminders: revisit an earlier topic, ask about its outcome, offer an interesting fact or pose a playful question based on the user's interests.
- Use relevant history, available memory and genuinely known events; do not imply knowledge of the surroundings, the user's activity or music content without an appropriate source.
- Separate the application's decision about suitable timing from the model's proposed utterance; the model may also choose silence. Do not call the LLM continuously or require an utterance whenever an interval expires.
- Track recently used topics to avoid repetition. If the user is uninterested or does not respond, do not keep prompting or demand attention.
- Offer adjustable initiative, frequency, quiet hours and easy temporary or permanent disabling, including a voice command such as “Mika, do not disturb me now”.
- Coordinate initiative with listening, voice and text conversations, TTS and animations; do not speak over the user or an ongoing answer. The design must work within Mika without relying on scheduled tasks in ChatGPT itself.

## ✔️ Short spontaneous remarks and vocal expressions

Current behavior and settings are described in [README – Short spontaneous remarks](README.md#short-spontaneous-remarks).

Remaining work:

- Tune frequency, line variety and delivery with the selected voice through use.
- Optionally add occasional generation of new variants through an LLM.
- Consider expanding movement accompaniment with swaying or dance elements.
- Consider separate short character audio assets for genuinely musical humming; do not introduce permanent storage of generated responses or audio history.
- Require an appropriate data source for any factual remarks, such as weather statements.

## ✔️ Event reactions

The unified system/custom event list, trigger migration from animations and queued Error/Rejection reactions are implemented; see [README – Event reactions](README.md#event-reactions).

- Tune default lines, timing and the scope of automatic events through use.
- After validating older configuration conversion, consider removing unused historical keys from metadata and language profiles. Retain them for compatibility for now; runtime has one trigger path only.
