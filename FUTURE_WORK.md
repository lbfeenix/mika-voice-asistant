# Future work

**English** | [Čeština](FUTURE_WORK.cs.md)

Ongoing list of deferred tasks and decisions agreed with the user; reviewed November 10, 2026.
These are deferred tasks for future consideration, not instructions for immediate implementation.
Completed features and current behavior are documented in [README.md](README.md).

## 💡 Avatar background, floor and environment

Idea recorded November 10, 2026; deferred for future design, do not implement now. This is a separate environment enhancement, not a reopening of the completed lighting work.

Expanded following discussion with the user on November 10, 2026. Three modes are under consideration; the specific appearance, scope and implementation order remain deferred.

- **Outdoor environment:** a skybox (six cube textures) or 360° panorama combined with a real, large floor or terrain that receives the character's shadow. A panorama alone is not a spatial surface and provides no nearby-object parallax when the camera moves; it is not preferred as the sole environment.
- Hide the terrain-to-panorama transition using sufficiently large terrain, matched colors and horizon, fog, or distant hills and vegetation. Constrain the camera so terrain edges, views underneath it and other distracting transitions remain hidden.
- **Indoor environment:** a real, larger room, such as a box with inward-visible walls, a floor, ceiling and objects inside. Individual surfaces can have separate geometry and materials. Reserve enough clear space around Mika for arms, bows, dancing and other animations so she does not pass through furniture.
- Room geometry alone does not provide collisions. Automatically preventing the character from passing through objects would be a separate enhancement; initially plan safe furniture placement based on animation reach and camera constraints against passing through walls and floors.
- **Living picture:** a static background image, animated Mika in front of it, and a static frame, optionally with a mat, over the scene. Lock the camera, including orbiting, zooming, panning and automatic reframing; retain speech, facial expressions, gestures and optionally double-click character interactions.
- In living-picture mode, preserve a shared aspect ratio and composition for the background, character and frame when resizing the window. Choose framing based on animation reach; any hands being cropped by the frame should be a deliberate decision.
- Build environments directly in Three.js or prepare them in Blender and export as glTF/GLB; load the scene separately from the VRM avatar. Verify supported materials, baking procedural materials into textures, and limitations of light and World environment export; do not assume the appearance will match a Blender render.
- Separate the visible background from lighting and reflections. Design appropriate camera behavior, lights and animation space for each environment; consider fixed room lighting instead of the current camera-following light direction, and verify consistency with the character's MToon materials.
- Retain the current simple presentation, optionally with solid-color or gradient backgrounds. Assess chat readability, portrait and full-body framing, the shadow under the feet, asset sizes and performance impact.
- Store environment selection and editable parameters in `.local/config.json` with distribution defaults in `config.defaults.json`; preserve user changes and explicit empty values. Keep images, textures, models and the environment catalog separate from application code so content changes do not require code changes.

## ✔️ Persistent conversation history

Conversation storage, management and export, restart recovery, exchange statuses, backups, recent-context limits
and automatic summaries of older completed exchanges are implemented; see [README.md](README.md#conversation-summaries-and-memories).
Summaries can be inspected with sources, disabled and rebuilt. Remaining work:

- Retrieve relevant original older passages outside the recent context window and include them with the question; the current implementation uses a summary.
- Evaluate summary quality, update frequency and latency when catching up a large archive through actual use.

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

Idea noted November 9, 2026; the user wants to try this later, do not install or implement now.

- Try Bark, Chatterbox Turbo or another generator for laughter, chuckles, sighs and other nonverbal human sounds; Czech support is not required for this experiment.
- Generation does not need to happen in real time: prepare a set of multiple variants for the currently selected voice, store it, and reuse and alternate variants during conversations. Release the generator from GPU memory after preparation.
- The user has no studio or people with matching voices; recording custom samples or sourcing inconsistent downloaded recordings is not the preferred approach.
- Start with a small listening experiment for one voice. Evaluate naturalness, similarity to the speaking voice, preparation time and disk and CPU/GPU requirements; design automatic set preparation only after evaluating the results.
- Bark alone does not guarantee a match to the selected Piper or XTTS voice and does not officially support custom voice cloning. Compare suitable voice presets, a generator with voice cloning, or subsequent voice conversion.
- Consider Bark Small and reuse compatible existing dependencies to avoid another unnecessarily large GPU installation. Verify actual sizes and compatibility before installing.
- Keep sets and their catalog separate from application code and associate them with a specific voice and settings. These are reusable reactions rather than permanent response audio history; audio storage rules are documented in [README – Response voice](README.md#response-voice).

## 💡 Independent speech output language: a subtitled-film experience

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
