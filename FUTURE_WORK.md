# Future work

**English** | [Čeština](FUTURE_WORK.cs.md)

Remaining implementation, validation and deferred ideas; updated November 17, 2026.
Completed features and their controls are documented in [README.md](README.md). Vocal experiment listening history is retained in `data/vocal-reaction-evaluations.json`.
Sections marked 💡 contain open tasks; ❌ sections contain deferred options. Recording a task does not authorize starting its implementation automatically.

## 💡 Google Calendar and Tasks: spoken reminders

Idea confirmed by the user on November 15, 2026; record only for now and defer implementation.

- Connect a Google account through OAuth, initially with read-only access, with selection of calendars and task lists. Use Mika's existing local reminders and speech playback; offer configurable advance warnings for events and an optional daily agenda and task overview.
- Synchronize event changes and cancellations, account for recurring and all-day events and time zones, and guard against duplicates. Design behavior after connection outages or restarts and rules for missed reminders.
- Remind the user of incomplete tasks due today and overdue tasks. The public Tasks API currently exposes the due date without a specific time; verify this limitation again during implementation and offer a separate reminder time in Mika if needed. Leave voice creation and editing of events or tasks as a further, separately agreed enhancement.
- The first version may require both a running backend and an open frontend. Once a Windows application exists, allow synchronization and reminders while minimized, potentially using a system tray icon and Windows notifications. Verify scheduling and speech playback with a hidden window; wrapping the website alone does not provide this behavior. Reminders while the computer is powered off are outside this proposal.
- Protect authentication tokens locally and allow account disconnection. Store settings in `.local/config.json` with defaults in `config.defaults.json`; keep editable text and translations outside code and preserve custom and explicitly empty values.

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
- Before distribution, prepare and validate a default set of avatars, vocal reactions, events including their assignments, backgrounds and frames. Do not implement this set now: vocal reactions must currently consist exclusively of user-uploaded recordings and their conversions, without system laughter, breathing, sighs or automatically created groups. Catalogs in `web/assets/backgrounds/`, `web/assets/animations/` and `web/assets/sounds/` are connected to their libraries and asset routes. They remain empty; preparing and licensing the distribution content is still required. Keep the future distribution set in separate data catalogs, apart from personal content; installation and updates must not overwrite user changes or restore explicitly removed items. Resolve each asset's licensing, redistribution, modification and attribution requirements before inclusion, following the inventory below.
- Before public distribution, inventory licenses for application code, bundled libraries and runtime components, STT/TTS weights, voice references and preset characters, animations, sounds, textures and other assets. Record each item's origin, author, specific license, redistribution and modification permissions, any commercial restrictions and required attribution; resolve missing or unclear permissions through replacement or exclusion from the distribution package. Private use or availability for download does not establish permission to bundle an asset.
- Prepare a clean installation for another user: separate application files from writable settings, models and history, preserve custom content and explicit empty values during updates, and exclude personal data and credentials. Validate installation, updating, uninstallation and first launch on a clean machine; also review distribution terms for the authentication method and external services before release.

## 💡 Small application core and optional voice components

Preferred direction confirmed by the user on November 16, 2026, following the distributable Windows application proposal. Record only for now; this entry does not start implementation or removal of existing environments and models.

- The core should include Piper with one Czech voice and upload, management and playback of vocal sounds. Merely playing these sounds should not require installing their generator or voice conversion tools. Offer additional Piper voices as separate downloads.
- Offer STT, XTTS and CosyVoice as independent optional components installed through a button in the application, including the required Python environment, libraries and model weights. Users may choose XTTS, CosyVoice or both; the core must also work without them and without STT. Preserve local offline operation of voice features after installation.
- Separate CosyVoice sound-template conversion from the extension for full TTS. Preserve and play completed sounds even after uninstalling the generator. Evaluate the already downloaded CosyVoice2-0.5B as another TTS engine: laboratory text generation already exists, but integration with normal speech output is still missing. Czech is not a declared supported language; validate pronunciation, reliability, quality and latency before offering Czech TTS. Installing both engines does not by itself guarantee the best quality for every voice or language.
- Component management should show installation status, download and installed sizes, required free space, progress, errors and options to retry or uninstall. Preserve user sounds and settings; do not remove shared models or dependencies needed by another feature. Build on the existing on-demand XTTS environment installation and model download and the separate CosyVoice installer. Updates should not download unchanged models again.
- The working estimate for a small core without STT/XTTS/CosyVoice is 300–500 MiB; this is an unverified estimate of installed data, not installer size. A core retaining the current GPU STT is approximately 4 GiB. Indicative optional totals: XTTS 8.67 GiB; CosyVoice reaction conversion 6.4 GiB, with another 2.80 GiB for full TTS. Validate through a clean build including the Python runtime and desktop wrapper; exclude working backups, test data and personal assets rather than including them in the core estimate.
- When measuring, distinguish file sizes, actual disk usage and hard links: the current CosyVoice cache and environment share about 5.28 GiB of data, so removing the cache alone does not reclaim its entire apparent size. Evaluate CPU/GPU variants, compatible dependency sharing and environment reduction separately; optional downloading alone does not shrink an installation with every feature enabled.
- Store component configuration in `.local/config.json` with defaults in `config.defaults.json`; keep resource catalogs and translations outside code and preserve custom and explicitly empty values. Before distribution, validate licenses and first installation on a clean machine as described in the related distribution task.

## 💡 Automatic organization of continuous communication

Remaining work from the November 12, 2026 design; status clarified on November 15, 2026. The following list contains only outstanding implementation and validation; [README.md](README.md#topics-and-bulk-message-management) describes completed functionality and its controls. Do not start further work automatically without choosing the next task with the user.

- **Automatic sessions and boundaries.** Create time groupings based on inactivity, goodbyes and subsequent greetings, with correction or merging of incorrectly split sessions. Explicit continuity takes precedence over elapsed time. Boundaries must not mean forgetting a topic; normal use should eventually stop requiring manual discussion creation and switching. Current saved conversations are not yet these automatic sessions.
- **Unified views.** Complete Now, History, Conversations, Topics and Memory views over a shared message stream. Browsing older content must not change where new messages go; do not duplicate messages across views.
- **Resuming a specific message and temporary mode.** Add explicit continuation from a specific older message and design a separate user choice for a temporary conversation without long-term memory; the current global switch for using memories does not replace this choice.
- **Spoken and typed topic-management commands.** Extend validated tools in the normal model request with explicit topic assignment, removal and merging, with the same priority as manual controls. Resolve target messages and topics unambiguously and ask when unclear.
- **More precise topic state and provenance.** The current model is instructed to distinguish user statements, assistant proposals, accepted decisions and uncertain inferences, but a topic stores one text summary. Separately design structured decisions and open questions, per-claim sources, validity, corrections and conflict handling. Persistent personal memories must still require explicit instruction or approval; newer explicit corrections must take precedence. Mentioning a task does not itself create a reminder.
- **Context selection and original-passage retrieval.** Evaluate when current local full-text search, recent topics and bounded source excerpts suffice and when a longer original passage must be retrieved explicitly. Semantic search and synonym recognition are not implemented. Any extension must not automatically add another local LLM when using ChatGPT; similarity alone must not decide continuity. Avoid permanent assignment when uncertain and ask only when ambiguity changes the answer.
- **Real-world validation.** Try classification and summaries with a real model in Czech and English: diversions, returns to similar topics, corrections, conflicts, recovery of open decisions and source traceability. Measure actual ChatGPT usage and tune default batches and limits accordingly. Complete visual and usability review in a browser. Local automated tests alone do not establish model quality, appearance or actual consumption.

## 💡 Further vocal reaction development and validation

- Evaluate naturalness, similarity to ordinary speech, loudness and artifacts across a broader set of male/female sources and multiple voices. Prefer originals that work generally across voices; remove unsuitable sources and upload alternatives. Individual manual edits are not a general converter repair.
- Consider diagnostic assistance for new impulses or cracking by comparing original and converted audio. Flag suspicious regions for listening review; a prominent peak alone does not establish a defect and must not trigger automatic cutting or attenuation.
- Add and evaluate a male sigh source, potentially a longer sigh and further useful laughter types. Breathing remains excluded by user decision. Evaluate melodic humming as a separate experiment.
- Design possible automatic insertion of vocal reactions into ordinary answers, including frequency, timing and interruption. Do not introduce permanent storage of generated responses or audio history.
- Assess additional input formats and compression of stored variants; compare disk space, quality and playback support while preserving originals and voice associations.
- If defects persist, consider comparing other maintained voice converters using identical sources and voice references. Decide from listening and measured resource use, prioritizing fidelity to the selected voice.

## 💡 Context-based conversation initiation

Confirmed plan agreed with the user on November 7, 2026; implement in the future, not as part of recording this note.

- Allow Mika to occasionally initiate an ordinary conversation, beyond task reminders: revisit an earlier topic, ask about its outcome, offer an interesting fact or pose a playful question based on the user's interests.
- Use relevant history, available memory and genuinely known events; do not imply knowledge of the surroundings, the user's activity or music content without an appropriate source.
- Separate the application's decision about suitable timing from the model's proposed utterance; the model may also choose silence. Do not call the LLM continuously or require an utterance whenever an interval expires.
- Track recently used topics to avoid repetition. If the user is uninterested or does not respond, do not keep prompting or demand attention.
- Offer adjustable initiative, frequency, quiet hours and easy temporary or permanent disabling, including a voice command such as “Mika, do not disturb me now”.
- Coordinate initiative with listening, voice and text conversations, TTS and animations; do not speak over the user or an ongoing answer. The design must work within Mika without relying on scheduled tasks in ChatGPT itself.

## 💡 Living picture: composition, camera and video

- Add a living-picture mode with a locked camera: prevent orbiting, zooming, panning and automatic reframing while preserving speech, expressions, gestures and optional double-click interactions.
- In living-picture mode, preserve a shared aspect ratio and composition for the background, character and frame when resizing the window. Choose framing based on animation reach; any hands being cropped by the frame should be a deliberate decision.
- As another optional improvement, allow uploading background videos alongside the current images; idea noted November 15, 2026, with implementation deferred. For the first version, consider short videos in supported formats (such as MP4/WebM), playing automatically in a muted loop, with animated Mika in front and an optional static frame. Retain image background selection and a shared composition when resizing the window. Extend the library, upload validation, storage and backups; define size limits and serve video in portions without loading the entire file into memory. Handle unsupported videos, playback errors and pausing when the view is not visible; verify the impact on performance and backup size. Assess automatic conversion and compression of arbitrary formats separately. This is an option for the living picture within the application, not a change to the preferred desktop-character direction.

## 💡 Retrieval and validation of older history

- Refine targeted retrieval of longer original passages outside the current context. Assess when available summaries, local search and limited excerpts are insufficient; coordinate continuity with topic organization.
- Evaluate summary quality, update frequency and latency when catching up a large archive through actual use.

## 💡 Relevant long-term memory extensions

Automatic long-term memory suggestions remain deferred; first design consent and conflict-handling rules.

- Evaluate semantic retrieval, synonyms and possible embeddings to improve relevant-memory selection.
- Design possible automatic memory suggestions, consent rules and conflict handling; currently saving is explicit only.
- Keep distinguishing original messages, summaries and inferred information, including sources and age, when extending the feature.
- Build Mika's memory from its own conversations and explicitly adopted information; do not use ordinary ChatGPT history as shared history or an automatic source of topics. The user talks differently and about different things with each assistant.

## 💡 Validation of flexible commands and response emoji

- Evaluate Czech/English paraphrases, ambiguous requests, actual STT transcripts and latency with the connected model; synthetic tests do not establish interpretation reliability.
- Visually check emoji timing and animation priority with actual voices, uploaded clips and different avatars; timing remains approximate rather than word-aligned.

## 💡 Extensions and validation of avatar dancing to live music

- Visually verify the expanded motion and refinements on the user's avatar: soft squat turnarounds, confidence-based attenuation, symmetry and tempo continuity. Also evaluate additional characters and proportions; automated rig tests do not replace visual assessment.
- Evaluate more real music and improve beat-tracking reliability, especially dense syncopation and half/double-tempo ambiguity.
- Expand dance elements and choreography with steps and alternating foot-lift transitions; current IK maintains foot-floor contact.
- Add an adjustable synchronization offset between movement and audible music, including Bluetooth headphones.
- Add first-beat detection within uploaded dance clips and automatic discovery of their BPM; BPM is currently entered manually and the first authored beat is assumed to be at time zero.
- Implement native Linux capture through PulseAudio/PipeWire monitors; the provider registry is ready, but no working Linux source exists yet.
- Extend shared-audio verification to more browser/device combinations. Existing user verification and Firefox limitations are documented in README.

## 💡 Extensions and refinement of spontaneous remarks

- Tune frequency, line variety and delivery with the selected voice through use.
- Optionally add occasional generation of new variants through an LLM.
- Consider expanding movement accompaniment with swaying or dance elements.
- Consider separate short character audio assets for genuinely musical humming; do not introduce permanent storage of generated responses or audio history.
- Require an appropriate data source for any factual remarks, such as weather statements.

## ❌ Mika as a ChatGPT companion: successful archived experiment

User decision on November 17, 2026. The bidirectional MCP bridge, local speech, contextual follow-ups,
dancing during conversations, and Google Calendar through ChatGPT were successfully live-tested.
This approach will nevertheless not become the main mode: initial tunnel, client, plugin, and permission
setup is too complex, and use requires opening and arming the panel in the relevant conversation.

Retain the prototype and tests for possible future reference; do not develop it further automatically.
Normal Mika continues through its existing ChatGPT API, sign-in, history, and memory without a plugin or tunnel.
For occasional personal-context sharing, prefer manually transferring a reviewed ChatGPT summary into
Mika's memory; do not implement automatic synchronization or history import now.
Results and limitations are recorded in the [experiment protocol](docs/CHATGPT_BRIDGE_PROBE.md).
The separate proposal for direct Google Calendar and Tasks integration remains listed above with unchanged scope.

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

The general choice of another model remains deferred. The specific evaluation of the already installed CosyVoice and its optional distribution are now tracked under “Small application core and optional voice components”; this does not confirm its suitability for Czech TTS.

Idea noted November 9, 2026; deferred by agreement with the user, do not implement now.

- Evaluate multilingual TTS with Czech support: aim for a more natural voice than Piper and shorter waits than XTTS; the Czech-only Pocket TTS Czech model does not meet the multilingual requirement.
- Compare Supertonic 3, OmniVoice and Chatterbox using the same Czech and other-language samples: naturalness, pronunciation, time to first audio, overall speed and CPU/GPU and memory requirements on the user's computer.
- For Supertonic 3, account for discontinued official support and check for a successor or maintained community version before selection; for Chatterbox, verify the specific Czech variant and its multilingual capabilities rather than assuming the speed of English Turbo/Nano variants applies to Czech.
- Chatterbox was the previously discussed project, but the user has no preference for it. Recommend a specific model only after listening and measurement; currently record the idea without installation or integration.

## ❌ Independent speech output language: a subtitled-film experience

Idea noted November 6, 2026; deferred by agreement, do not implement now.

- Allow the user to speak Czech and receive Czech LLM text responses while listening to their English translation; the goal is an experience like watching a foreign-language film with Czech subtitles.
- Add a separate speech output language, defaulting to the conversation language, and filter voices and the voice library accordingly; preserve independent STT language selection.
- Translate the response into the selected speech output language before TTS. Selecting a foreign-language voice alone does not translate text; keep the Czech original in the chat and history.
- Handle translation during incremental reading, segment ordering, cancellation and replay; assess added latency and preservation of meaning when translating sentence by sentence.
- Design any timing or highlighting of Czech text alongside foreign-language audio later; translation can change sentence lengths and boundaries.
- Preserve the decision not to persist audio; replay should respect the currently selected language and voice.

## ❌ MMD support alongside VRM

MMD support is not currently planned or required for further development; assess any integration separately.

- Before adding MMD models and animations, evaluate a suitable runtime and integration with the current Three.js player.
- Design and verify skeleton, IK, proportion, expression and physics transfer; do not assume direct interchangeability with VRM/VRMA or compatibility with every model.
- Separately assess benefits and implementation cost; MMD support should not be treated as a solution for generating dance to arbitrary live music.
