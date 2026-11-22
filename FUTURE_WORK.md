# Future work

**English** | [Čeština](FUTURE_WORK.cs.md)

Remaining implementation, confirmed outcomes and deferred ideas; updated November 22, 2026.
Completed features and controls are documented in [README.md](README.md). Vocal experiment listening history is retained in `data/vocal-reaction-evaluations.json`.
Sections marked 💡 contain open tasks; ✔️ sections contain confirmed outcomes; ❌ sections contain deferred or rejected options. Recording a task does not authorize starting implementation automatically.

## 💡 Dictation mode: prioritize existing local STT

Intent confirmed by the user on November 20, 2026; implement as soon as possible as a first phase before possible automatic insertion into target applications. Record in the task list now; this entry does not start implementation. Reuse working local STT to dictate text for Codex, VS Code or any other application through the clipboard.

- **Copying:** a separate voice command “Miko, zkopíruj to” or **Copy** button copies all current content to the clipboard; dictation continues. The user can then paste it into any application. Add the same logic to the photo popup so a photo can also be copied to the clipboard.
- **Control commands:** recognize them as separate utterances and exclude them from dictated text; merely mentioning command words inside a dictated sentence must not trigger an action. Keep editable phrases and translations outside application code.
- **Reading aloud:** a separate “Miko, přečti mi to” command or **Read** button reads current content using TTS. Pause dictation during reading so Mika's voice is not transcribed, then resume. Dictation and copying must not depend on LLM or TTS availability.
- **Text retention:** eventually preserve the last dictation after closing the popup and offer continuation or a new dictation on reopening; ending should not accidentally erase text. Defer this for now: a new dictation clears the text without a continuation decision. Keep future retention recorded for later design.
- **Ending:** a separate “Konec diktátu” command, **End** button or closing the popup ends dictation mode and closes the window.
- **Starting and writing:** “Miko, budu diktovat” opens a popup similar to the photo window, with an editable text field. Append subsequent recognized speech continuously without sending it to an LLM or reading it automatically. Allow manual corrections, selection and ordinary text copying.

## 💡 Switchable assistant profiles: an idea to explore

User idea from November 20, 2026; record for later exploration only, without implementation now. Allow switching between separate personalities: for example, Jarvis as a male technical expert remembering technical matters, and Mika as a female entertaining assistant for lighthearted conversations.

- **Identity and behavior:** each profile has its own name, gender, personality, role and communication style.
- **Settings:** switching profiles also switches LLM settings including instructions and parameters, voice, avatar settings and other related preferences. A profile is broader than avatar selection alone.
- **Memory and history:** design separation of context, history and long-term memory so Jarvis follows technical topics and Mika her conversations. Shared information and rules for transferring it remain to be explored.
- **Switching and persistence:** explore simple controls, behavior when switching during a conversation and the scope of shared versus profile-specific settings. Keep editable profile data outside application code; build on `.local/config.json` and `config.defaults.json` while preserving user edits and explicitly empty values.
- **Line sets:** agreement from November 21, 2026: a profile references a separately stored set of originals and prepared language and gender variants. Different personalities may use different wording and tone. Allow a shared foundation with individual differences; editing one profile must not accidentally change another. Switching profiles only selects a matching saved variant, without automatic conversion or downloads; mark missing variants as a mismatch. Offer manual preparation for all existing profiles during one model load. The scope of shared versus profile-specific language and user details remains to be explored.

## 💡 Google Calendar and Tasks: spoken reminders

Idea confirmed by the user on November 15, 2026; record only for now and defer implementation.

- Connect a Google account through OAuth, initially with read-only access, with selection of calendars and task lists. Use Mika's existing local reminders and speech playback; offer configurable advance warnings for events and an optional daily agenda and task overview.
- Synchronize event changes and cancellations, account for recurring and all-day events and time zones, and guard against duplicates. Design behavior after connection outages or restarts and rules for missed reminders.
- Remind the user of incomplete tasks due today and overdue tasks. The public Tasks API currently exposes the due date without a specific time; verify this limitation again during implementation and offer a separate reminder time in Mika if needed. Leave voice creation and editing of events or tasks as a further, separately agreed enhancement.
- The first version may require both a running backend and an open frontend. Once a Windows application exists, allow synchronization and reminders while minimized, potentially using a system tray icon and Windows notifications. Verify scheduling and speech playback with a hidden window; wrapping the website alone does not provide this behavior. Reminders while the computer is powered off are outside this proposal.
- Protect authentication tokens locally and allow account disconnection. Store settings in `.local/config.json` with defaults in `config.defaults.json`; keep editable text and translations outside code and preserve custom and explicitly empty values.

## 💡 Jarvis: further system-avatar development

Intent confirmed by the user on November 20, 2026. [Jarvis](README.md#jarvis-system-avatar) is already an implemented system avatar: a complete spatial holographic scene with a planet, voice waves, cube ring, technical circles, points and glow. It replaces the VRM character, reacts separately to the microphone and Mika's voice, and supports rotation and zoom of the whole hologram.

Continue gradually extending and refining it through everyday experience and agreement with the user, especially its visual appearance, audio reactions and interactions. Determine specific features, scope and priorities as development proceeds; this entry establishes no fixed enhancement list. Preserve clarity and switching between Jarvis and VRM avatars, and verify performance during ordinary voice operation.

User idea from November 20, 2026: eventually add cities, places of interest or elevations on Earth as additional data layers. The downloaded map currently contains only coastlines, so these require separate sources. Design presentation and scope later with clarity and performance in mind. Record as future work only, without implementation.

User idea from November 20, 2026: when commanding Jarvis to dance to music, enable music visualization through its waves. Drive them using the actual amplitude and frequency spectrum of captured music; volume affects wave size and frequency components their shape. Reuse the application's music input so visualization also works with system audio capture, not only a microphone. Record as future work only, without implementation. Do not add other ideas from this discussion, such as a custom hologram bow, to the list.

## 💡 Camera: presence, greetings and visual analysis

Ideas confirmed by the user on November 13, 2026. The user has an EMEET PIXY Dual-Camera PTZ 4K Webcam. On November 17, 2026, the user requested the first implementation of local person detection and presence events; the other enhancements remain future work.

The first part is implemented: optional local MediaPipe/EfficientDet detection in a browser worker, camera selection, preview, configurable delays and confidence threshold, and `person-present` / `person-absent` system events in the reaction editor. Missing images mean unknown status; hiding the page and resource saving release the camera. Assignments default to silence and existing user lists are preserved. On November 18, 2026, the user verified departures and arrivals with PIXY, including poor conditions. Users can assign automatic greetings to presence events.

- Later use presence to time ordinary reminders and Mika's initiative appropriately. Handle time-critical reminders separately and allow users to control unsolicited address.
- Photos are implemented: a button or local voice command opens a live preview; another captures a JPEG and closes it. The photo is attached to the draft with a thumbnail and sent only with the question; capture can be cancelled. The camera is shared with presence detection and released after capture when detection is disabled. Consider adding short video. Before designing video, verify service/model support, limits and possible frame selection; do not promise direct video analysis without verification.
- Investigate PTZ interfaces, tracking state and person position; do not infer access to internal detections or two separate image inputs from the Dual-Camera label.
- Process basic presence locally without saving video, separately from explicit media capture and submission for analysis. Distinguish person visible, nobody visible and camera unavailable/off; missing images do not prove departure, nor does absence from the frame prove absence from the computer.
- On November 17, 2026, the user approved photo preview with button and voice controls; this is implemented. Gesture controls are rejected, see the separate ❌ section. Avatar eye/head tracking must account for PTZ movement: a person centered in a tracked image does not reveal room direction without camera orientation.
- Keep settings in `.local/config.json` with defaults in `config.defaults.json`; keep editable greetings and translations separate from code. Preserve custom and explicit empty values.

## 💡 Distributable Windows application and desktop companion

On November 19, 2026, the user authorized the desktop prototype and confirmed the repaired result matched expectations after trying it together. The result is also recorded in the ✔️ section below; this open section tracks extensions and distribution. The implemented Electron wrapper uses the existing frontend and Python backend, one window with two modes without reload, a tray icon, a free port and controlled shutdown. Start it with `start-desktop.cmd`; README describes controls and limits. Distribution to other users remains the long-term goal rather than a personal installation; installer packages and automatic updates are not implemented.

- The prototype preserves the web frontend and Python backend in Electron. Pywebview was not selected because its current documentation does not list transparent Windows window support. Investigate wrapper requirements and packaging the backend with its own Python runtime. End users should not install development tools or start servers and browsers manually.
- Design optional hiding of the desktop character toolbar.
- Distinguish a single application or installer from literally one EXE file. Consider installed and portable distribution and optional startup after login. Backend and voice-process lifecycle, tray icon and return to the main window are implemented in the prototype; verify reliability in the packaged application.
- Build on the small base and optional voice component management. Complete download, full installation and runtime measurements for distribution, including Python and the desktop wrapper; verify updates preserve downloaded models. Basic management and environment removal are no longer open implementation work.
- Define supported Windows versions and hardware profiles; verify operation without NVIDIA, CPU variants and possible other GPU backends. Measure RAM/VRAM, disk, latency and quality, detect available resources and offer suitable models or clear feature limits. Other operating systems require separate assessment.
- Before distribution, prepare and verify a default set of avatars, vocal reactions, events and assignments, backgrounds and frames. Do not implement this set now: vocal reactions must exclusively use user-uploaded files and conversions, without system laughter, breathing, sighs or automatically created groups. Catalogs in `web/assets/backgrounds/`, `web/assets/animations/`, `web/assets/sounds/` and `web/assets/grounds/` are connected to libraries and HTTP routes but remain empty; distribution content and licenses are outstanding. Store future distribution content in separate data catalogs, apart from personal content; installation and updates must not overwrite customizations or restore explicitly removed items. Resolve licensing, redistribution, modifications and attribution for each asset under the following inventory.
- Before public distribution, inventory licenses for code, bundled libraries and runtimes, STT/TTS weights, voice references, preset characters, animations, sounds, textures and other assets. Record origin, author, specific license, redistribution/modification permission, commercial restrictions and attribution; replace or exclude items with missing or unclear rights. Private use or download availability does not establish redistribution rights.
- Prepare clean installation for another user: separate application files from writable settings, models and history, preserve custom content and explicit empty values during updates, and exclude personal data and credentials. Verify installation, update, removal and first launch on a clean computer; review applicable sign-in and external service distribution terms before release.

## 💡 Small application core and optional voice components

Remaining work after the November 17, 2026 implementation. The completed base with Kasandra medium and Amy medium, isolated STT and in-app STT/XTTS/CosyVoice management are described in [README.md](README.md#optional-voice-component-management). Managed-environment uninstallation retaining models and sounds is implemented and is not listed again as future implementation. A clean base environment passed server import and synthesis with both voices; exact measurements and limitations are in the [measurement evidence](docs/base-install-measurement.json).

- **Exact optional component requirements.** Use clean installations to refine download, installed size and temporary free-space estimates in `data/components.json`, including auxiliary environments, sources and caches. Distinguish file size, occupied space and hard links shared across directories. Old approximate XTTS/CosyVoice totals do not establish current package sizes. Verify CPU/GPU variants, compatible dependency sharing and environment reduction separately; optional downloads do not reduce an installation with every feature enabled.
- **Scope of further cleanup.** Existing controls remove only managed environments and deliberately preserve models, sources and shared caches. Before extending cleanup to these data, design a separate option and cross-feature usage checks; preserve user sounds and settings. Continue avoiding automatic removal of custom paths and shared environments.
- **CosyVoice for ordinary TTS.** Separate uploaded vocal template conversion from full TTS and investigate already downloaded CosyVoice2-0.5B. Laboratory text generation exists; ordinary speech output integration is missing. Czech is not a declared supported language; verify pronunciation, reliability, quality and latency before offering it. Installing both engines does not guarantee the best quality for every voice or language.
- **Standalone distribution and clean computer.** Finish packaging with its own Python runtime and desktop wrapper and measure actual size, first installation, update and removal on a clean machine. Existing base measurements of 313.07 MiB files / 319.83 MiB on disk and 458.17 MiB files including host Python are not a finished installer size. Exclude work backups, test data and personal assets. Follow the related distributable Windows application task for licensing and distribution terms.

## 💡 Automatic organization of continuous communication

Remaining parts of the November 12, 2026 proposal, clarified November 15. The following list contains only remaining implementation; [README.md](README.md#topics-and-bulk-message-management) describes completed features and controls. Do not start further work automatically without choosing a task with the user.

- **Automatic sessions and boundaries.** Group activity by inactivity, farewells and renewed address; allow correcting or merging incorrectly split sessions. Explicit continuity takes precedence over elapsed time. Boundaries must not mean forgetting a topic; normal use should gradually stop requiring manual creation and switching of discussions. Current saved conversations are not these automatic sessions.
- **Unified views.** Complete Now, History, Conversations, Topics and Memory views over one message stream. Browsing old content must not change the destination of new messages; never copy messages between views.
- **Replying to a specific message and temporary mode.** Add explicit continuation from an older message and design a separate temporary conversation option without long-term memory; globally disabling memories does not replace it.
- **Voice and text commands for topic management.** Extend validated tools in the ordinary model request with explicit topic assignment, removal and merging at the same priority as manual controls. Resolve target messages and topics unambiguously and ask when unclear.
- **More precise topic status and provenance.** The current model is instructed to distinguish user claims, assistant proposals, accepted decisions and uncertain estimates, but stores one topic summary text. Design structured decisions and open questions, claim sources, validity, corrections and contradiction handling separately. Permanent personal memories must still be explicit or approved; newer explicit corrections take precedence. Mentioning a task alone must not create a reminder.
- **Context selection and source retrieval.** Determine when current local full-text search, recent topics and bounded source excerpts suffice and when longer source passages are needed. Semantic search and synonym recognition are not implemented. Extensions should not automatically add another local LLM when using ChatGPT; similarity alone must not decide continuity. When uncertain, avoid permanent classification and ask only when ambiguity changes the reply.
- **Usage and limits.** Measure actual ChatGPT usage for classification and summaries and adjust default batches and limits accordingly.

## 💡 Further vocal reaction development

- Consider diagnostics for newly introduced impulses or crackling when comparing originals and conversions. Flag suspicious passages for listening; a strong peak alone does not prove an error and must not cause automatic cutting or muting.
- Add a male sigh reference, possibly longer sighs and useful laughter types. Breathing is excluded by user decision. Consider melodic humming as a separate experiment.
- Design possible automatic insertion of vocals into ordinary replies, including frequency, timing and interruption. Do not permanently retain generated replies or audio history.
- Evaluate additional input formats and compression of saved variants; compare disk use, quality and playback support while preserving originals and voice links.
- If defects persist, consider other maintained converters on the same references and target voices. Decide through listening and measured requirements, prioritizing fidelity to the selected voice.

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

## 💡 Retrieving older history

- Refine targeted retrieval of longer original passages outside current context. Determine when summaries, local search and bounded excerpts are insufficient; coordinate continuity with topic organization.

## 💡 Central shared memory for Mika and ChatGPT through MCP

**Confirmed intent on November 22, 2026:** the user wants this extension implemented. Create a shared long-term context store accessible to Mika and ChatGPT. Record design and scope now; this entry does not start implementation.

Example: discuss project development in ChatGPT and save conclusions; later ask Mika “Where did we leave off?” to retrieve current status from the same store. Explicit corrections should become available to both clients without manually transferring between two memory copies.

- **Architecture:** extract a memory service with a shared database and MCP interface for search, reading, writing, updates and explicit forgetting. Route both clients' writes through the service. Build on existing SQLite storage, memories, source-linked summaries and Mika's local MCP client; design migration and connections before implementation.
- **Availability and operation:** decide between local operation with ChatGPT connectivity and a separately hosted service. Local operation requires a running computer; remote operation adds hosting requirements. Verify read/write availability in the user's ChatGPT account and interface, authentication and connectivity. Mika must remain functional without shared memory, with independent LLM, STT, TTS and avatar.
- **Content:** distinguish projects (status, decisions, open questions and next steps), conversation/topic summaries and long-term memories/preferences. Preserve provenance, creation/update times and available source message links. Distinguish confirmed user claims from model summaries and inferences.
- **First version:** offer targeted search and relevant record reading, explicit saving, updates and forgetting, and a simple management overview. Select bounded relevant excerpts for context. Defer automatic memory inference and contradiction merging until consent rules and quality verification are designed.
- **Sharing scope:** this is a custom shared memory, not automatic access to built-in ChatGPT memory or its entire history. Share selected saved information; preserve separate conversations and personality profiles. This does not revive the frozen experiment controlling Mika's entire conversation through ChatGPT.
- **Management and reliability:** design change history, protection against concurrent overwriting, duplicates and contradictions, backups and restoration. Define private/shared data and client permissions. Clarify forgetting effects on summaries, source messages and backups; automatic summaries must not overwrite confirmed long-term facts without checks. Treat stored content as reference data rather than action instructions.

## 💡 Relevant long-term memory extensions

Automatic long-term memory suggestions remain deferred; first design consent and conflict-handling rules.

- Evaluate semantic retrieval, synonyms and possible embeddings to improve relevant-memory selection.
- Design possible automatic memory suggestions, consent rules and conflict handling; currently saving is explicit only.
- Keep distinguishing original messages, summaries and inferred information, including sources and age, when extending the feature.
- Build Mika's memory from its own conversations and explicitly adopted information; do not use ordinary ChatGPT history as shared history or an automatic source of topics. The user talks differently and about different things with each assistant.

## 💡 Extensions to dancing to live music

Implemented features, individual movements and the in-place dance decision are documented in [README – Completed dance features and movements](README.md#completed-dance-features-and-movements). Only further work remains here:

- Improve rhythm tracking, especially dense syncopation and half/double-time ambiguity.
- Consider steps and full-leg lifts only as separate complex animations outside ordinary dancing in place.
- Add a configurable timing offset between motion and audible music, including Bluetooth headphones.
- Detect the first beat within uploaded dance clips; currently the first authored beat is assumed at time zero.
- Improve irregular clip coverage in experimental motion-based BPM estimation; weak suggestions are not confirmed BPM.
- Implement native Linux capture through PulseAudio/PipeWire monitors; the provider registry is ready but no Linux source works yet.

## 💡 Automatic camera movement during dancing

Idea recorded on November 19, 2026; defer implementation for now. The user prefers automatically generated camera movement around the avatar over loading a camera animation for a specific choreography.

- Design an optional dance camera with slow arcs around the avatar, gentle zooming and height changes, also usable during procedural dancing to live music.
- Adapt movement and framing to avatar size; consider calm front and oblique views as the default rather than continuous 360° orbiting.
- Build on the existing automatic full-body framing, yield control to the user on manual interaction, and smoothly restore the original view after dancing without overwriting saved camera settings.
- Keep movement parameters in separate configuration data. Leave VMD camera animation import for specific routines as a possible later extension, outside the initial implementation.

## 💡 Extensions to spontaneous remarks

- Optionally generate new variants occasionally through an LLM.
- Consider swaying or dancing accompaniment.
- For musical humming, consider separate short character audio assets; do not permanently retain generated replies or audio history.
- Require appropriate data sources for factual remarks, such as weather.

## ✔️ Language templates and conversation vocal reactions

Completed November 22, 2026: editable ICU templates, explicit second-language preparation through ChatGPT with undo and batch resumption, migration to male and female gender, waiting fillers and monologue listener vocals including recording limit events. Model-based local commands use configurable event definitions and include the camera. [README.md](README.md) describes controls and limits; completed features are not open tasks.

## ✔️ Desktop companion: working development variant

Confirmed by the user on November 19, 2026, after joint testing and subsequent fixes.
The user confirmed that the result works as expected; the variant remains the basis for further development.

- Electron preserves the web frontend and Python backend. The main window and transparent desktop character switch within one running page without a second assistant.
- Toolbar dragging, clearly indicated always-on-top/click-through, rotation/pan/zoom when click-through is off, edge/corner resizing, tray icon and startup without a persistent console are implemented.
- Shared permission checks expose named microphones, cameras and audio outputs. An isolated real Electron test verified synthetic microphone and camera streams; a separate read-only inventory found 8 microphone inputs, 2 cameras and 10 outputs. This does not test actual recording or photography.
- Extensions and distribution remain in the open distributable Windows application and desktop character section. This is not a completed installer or clean-computer verification. README describes the working variant's controls.

## ❌ Local LLM: frozen experiment and deferred ChatGPT alternative

**Decision after November 21, 2026 tests:** defer further local LLM testing and integration. Preserve the script, datasets and results; do not remove models. ChatGPT already supports occasional manual line preparation; see [README: Editable wording and ICU templates](README.md#editable-wording-and-icu-templates). The following results and requirements remain background for a possible return, not an active implementation plan.

**Follow-up request on November 21, 2026:** explicitly requested isolated diagnostics began using the shared script described in README, superseding the earlier implementation prohibition for this test. Three Czech utterances verified history transfer including the cactus name but exposed unnatural Czech and inconsistent feminine gender. Six replies including conversions took 6.87–23.03 s each on CPU; the model unloaded afterward. No model was downloaded. This does not establish application integration or conversational quality. Model comparisons, peak RAM/VRAM, voice concurrency measurements and explicit provider selection remain outstanding. A follow-up CPU test of user-added `qwen3.5:4b` with thinking disabled took 5.47–11.31 s per reply at 3.15 GB reported allocation and zero VRAM. The model remembered the cactus but confused its name with the user's and inconsistently followed response length; it acknowledged unavailable light control. It unloaded afterward. Quality remains unconfirmed.

The same CPU test of `gemma3:4b` took 5.16–8.72 s per reply at 2.89 GB reported allocation and zero VRAM. It retained context and feminine gender but exceeded response length and falsely claimed to turn off a light without a tool. It unloaded afterward. More natural Czech in a small sample does not establish reliability; before integration, verify action claims and distinguish confirmed execution from model text.

The same CPU test of `gemma4:12b` with thinking disabled took 13.60–32.00 s per reply; the first included 14.97 s loading. Ollama reported 6.40 GB allocation and zero VRAM. It retained context and genders and correctly acknowledged unavailable light control. The first two replies exceeded two sentences and Czech contained grammar errors. The model unloaded. This small sample indicates partial behavioral improvement at higher cost, not confirmed overall quality. Voice concurrency remains unmeasured.

User idea from November 21, 2026: if the general local model selected for preparing lines can reasonably answer basic questions, offer it for local conversation as an optional ChatGPT alternative without service charges. Before deciding, verify Czech, personality/gender adherence, continuity and actual RAM, VRAM and response-time requirements. No model's quality or suitability is confirmed; record only, without implementing or downloading a model.

- **Local line preparation:** if revisited, verify CPU conversion to avoid occupying voice component VRAM; speed is not a priority. Restrict GPU use to preparation and unload afterward. Preserve variables, originals and manual edits and validate language quality.
- **Separate operation:** line preparation and ordinary conversation have separate lifecycles. Release models loaded only for preparation; for explicitly enabled local conversation, design retention and release according to available resources. Preserve independent LLM, STT, TTS and avatar.
- **Shared installation:** if one model suits both purposes, use one installation without duplicate downloads or weights. Removing it preserves prepared lines but disables local conversation until reinstallation; explain this impact during removal.
- **Model management:** offer a future conversion model as an optional component with download size and removal controls. Removal preserves originals and prepared lines; ordinary use must not require the model. New local preparation after removal requires downloading again.
- **Provider selection:** explicitly select ChatGPT or a local model; never switch to an external service automatically. Verify tool and integration capabilities separately rather than assuming ChatGPT parity.
- **Entertainment companion:** on November 21, 2026, the user confirmed intended use solely for entertainment and light conversation on sufficiently powerful hardware. Verify short conversations, jokes, natural Czech, personality consistency and acceptable latency. With local STT/TTS this should work without cloud services; ChatGPT remains optional for demanding use. Basic animations, local commands and prepared lines continue without an LLM.

## ❌ Desktop window and icon awareness: idea for a later return

Idea recorded with the user on November 19, 2026; retain it as a thought only, without implementation now. It is deferred rather than rejected: the user prioritizes actual use and refinement of the GUI, controls and the entire settings experience before expanding the application.

- Later investigate a local map of other windows' positions and dimensions, the active window and desktop icons; account for occlusion, minimization, multiple monitors and mixed DPI. Geometry alone does not require screenshot analysis.
- Consider spatial character behavior: gaze tracking, avoiding windows and icons, pointing at an item or sitting on a window edge. Each behavior requires position rules and suitable animations; detection alone does not provide collisions or sitting.
- Evaluate actually opening items, moving windows or controlling applications separately from the character's visual interactions. Availability and reliability depend on Windows interfaces and the particular application. Implement neither detection nor these actions now; return to design only after a further agreement with the user.

## ❌ Camera gesture controls

An interesting idea, rejected by the user on November 17, 2026; do not implement. The original proposal included waving to address Mika and raising a palm to stop speech playback. The user gestures during ordinary conversation and prefers disabling gesture controls; the risk of accidental activation outweighs the benefit. This decision concerns controlling Mika through camera-detected gestures, rather than animated avatar gestures, presence detection or explicitly taking a photo. PIXY's built-in gesture controls are a separate camera feature.

## ❌ Mika as a ChatGPT companion: successful archived experiment

User decision on November 17, 2026. The bidirectional MCP bridge, local speech, contextual follow-ups,
dancing during conversations, and Google Calendar through ChatGPT were successfully live-tested.
This approach will nevertheless not become the main mode: initial tunnel, client, plugin, and permission
setup is too complex, and use requires opening and arming the panel in the relevant conversation.

Preserve the prototype and tests for a possible return; do not develop it automatically. Ordinary Mika continues using its existing ChatGPT API with its own sign-in, history and memory, without plugin or tunnel. For occasional personal context sharing, prefer manual transfer of a reviewed ChatGPT overview to Mika's memory; do not implement automatic synchronization or history transfer within this experiment. The newly confirmed November 22, 2026 intent is recorded separately in “Central shared memory for Mika and ChatGPT through MCP”; shared storage does not revive this experiment. Results and limits are in the [experiment report](docs/CHATGPT_BRIDGE_PROBE.md). The separate direct Google Calendar and Tasks idea above retains its scope.

## ❌ 3D avatar environment

On November 17, 2026, the separate None / Pedestal / Floor selection was implemented: simple support beneath the feet using the current lighting and optional shadows. This limited scope does not reopen the rooms, terrain or panoramas deferred below. Built-in floor and pedestal color selection and a local library of custom GLB pedestals with embedded textures, backups, center-surface alignment at X=0, Z=0 and size, rotation and height adjustments were also added.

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

A scoped States extension was implemented at the user’s request on November 19, 2026: entry animation, duration animation including a single-frame pose, exit animation, two fallback transition times and the `web/assets/states/catalog.json` distribution catalog. The general per-animation controls below remain deferred.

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
