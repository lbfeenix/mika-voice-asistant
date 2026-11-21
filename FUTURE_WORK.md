# Future work

**English** | [Čeština](FUTURE_WORK.cs.md)

Remaining implementation, validation, confirmed outcomes and deferred ideas; updated November 21, 2026.
Completed features and their controls are documented in [README.md](README.md). Vocal experiment listening history is retained in `data/vocal-reaction-evaluations.json`.
Sections marked 💡 contain open tasks; ✔️ sections contain confirmed outcomes; ❌ sections contain deferred or rejected options. Recording a task does not authorize starting its implementation automatically.

## 💡 Language foundation for commands and responses

User clarification on November 21, 2026: English is the default language. Czech remains important and must be fully usable for controls and configuration because the user is less fluent in English. The intent is to author one source version of a line and prepare the others according to language and the assistant's and user's gender. No specific local model has been selected; record the proposal only, without changing settings or starting implementation.

- **Mismatch indication:** changing language or the assistant's or user's gender must not automatically start conversion or downloads. Highlight the relevant controls and explain clearly that prepared lines do not match current settings. If a matching saved variant exists, conversion is unnecessary.
- **Local conversion:** preserve local operation without paid services as much as possible. Speed is not a priority; the user accepts waiting. Investigate CPU conversion to avoid taking VRAM from voice components. Limit any GPU use to preparation and release the model afterward.
- **Manual regeneration:** offer a button to regenerate lines with a loading animation and preparation status. Work from the preserved original, distinguish speaker and addressee gender, preserve variables and manual edits, and convert only missing or outdated variants as needed.
- **Model management:** make the conversion model an optional downloadable component, show its size before download and allow subsequent removal from disk. Removal must preserve originals and prepared lines; ordinary use must not depend on the conversion model being installed. Further conversion after removal requires downloading it again. Minimize additional disk space and downloads.

## 💡 Local LLM as an optional free alternative to ChatGPT

User idea from November 21, 2026: if the general local model selected for preparing lines can reasonably answer at least basic questions, offer the same model for local conversation as an optional alternative to ChatGPT without service charges. Before deciding, verify Czech, personality and character gender adherence, conversation continuity, and actual RAM, VRAM and response-time requirements. No specific model's quality or suitability is confirmed; record only, without implementing or downloading a model.

- **Separate operation:** line preparation and ordinary conversation have separate lifecycles. Release a model loaded only for preparation afterward; for explicitly enabled local conversation, explore memory retention and release according to available resources. Preserve independence of the LLM, STT, TTS and avatar.
- **Shared installation:** if one model suits both purposes, use one installation without duplicate downloads or weights. Removing the model preserves prepared lines, but local conversation with it remains unavailable until reinstallation; explain this impact clearly during removal.
- **Provider selection:** allow explicit selection of ChatGPT or a local model; do not switch automatically to an external service. Verify tool and integration capabilities separately instead of assuming parity with ChatGPT.
- **Entertainment companion:** on November 21, 2026, the user confirmed Mika's intended use solely for entertainment and light conversation on sufficiently powerful hardware. Verify short conversations, joking, natural Czech, personality consistency and acceptable latency. With local STT and TTS, this mode should work without a cloud service; ChatGPT remains optional for more demanding use. Basic animations, local commands and prepared lines continue working without an LLM.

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

The first part is implemented: optional local MediaPipe/EfficientDet detection in a browser worker, camera selection, preview, configurable delays and confidence threshold, and `person-present` and `person-absent` system events in the reaction editor. Unavailable video means unknown presence; hiding the page and saving resources release the camera. Default assignments are silent and existing authored lists remain unchanged. On November 18, 2026, the user practically verified departure and arrival detection with PIXY and confirmed that it works even in poor conditions. Concurrent application access remains unverified; the user can assign automatic greetings to the presence event.

- Further evaluate configured arrival/departure delays and assigned reactions during brief absences, repeated returns and concurrent camera use. Detection and event-triggered greetings/animations are implemented; presence alone does not establish identity.
- Later use presence to time ordinary reminders and Mika's conversation initiative appropriately. Handle time-critical reminders separately; allow the user to configure whether Mika may initiate speech.
- Photos are implemented: a button or local voice command opens a live preview; another button or command captures a JPEG and closes the preview. The image is attached to the draft with a thumbnail and is sent only with the question; capture can be cancelled. The camera is shared with presence detection and is released after photography when detection is off. Practical PIXY verification of object and text readability remains, with short video as a possible enhancement. Before designing video capture, verify the selected service/model's support, limits and possible frame extraction; do not promise direct video analysis without verification.
- PIXY's ordinary video input is verified through presence detection; simultaneous use with other applications remains to be verified. Separately investigate interfaces for PTZ, tracking status and person position; do not assume access to internal detections or two independent video inputs based on the Dual-Camera name.
- Process basic presence locally without video storage; separate this from explicit media capture and submission for analysis. Distinguish “person visible”, “no one visible” and “camera unavailable/off”; missing video is not evidence of departure, and being out of frame does not prove absence from the computer.
- On November 17, 2026, the user approved photo capture with a preview controlled by buttons and voice; this part is implemented. Gesture controls are rejected; see the separate ❌ section. Any avatar eye/head tracking must account for PTZ movement: a person centered in the tracked image does not reveal their direction in the room without the camera's orientation.
- Store settings in `.local/config.json` with defaults in `config.defaults.json`; keep editable greetings and translations separate from code. Preserve custom and explicitly empty values.

## 💡 Distributable Windows application and desktop companion

On November 19, 2026, the user approved starting the desktop prototype and, after joint testing and fixes, confirmed the result as a working variant matching expectations. The outcome is also recorded in the ✔️ section below; this open section continues tracking refinement and distribution. The implemented Electron wrapper uses the existing frontend and Python backend, one window with two modes without reload, a tray icon, an available port and controlled shutdown. Start the prototype through `start-desktop.cmd`; README describes controls and limitations. Distribution to other users remains the long-term goal rather than only a personal installation; an installer and automatic updates are not implemented yet.

- Build on the user-confirmed working variant and refine controls through everyday use. Specifically validate switching during long voice tasks and recovery edge cases; retain the shared backend, data and single page without a second assistant instance. Animated wallpaper remains outside this direction.
- The prototype preserves the web frontend and Python backend in an Electron wrapper. Pywebview was not selected: its current documentation does not list transparent-window support on Windows. Further validate wrapper resource use and backend packaging including an owned Python runtime. End users should not need to manually install development tools or start a server and browser.
- Complete validation of dragging, transparency, click-through and always-on-top behavior; specifically test multiple monitors, mixed DPI, long voice tasks and retained drafts. Click-through currently uses model geometry rather than texture transparency. Edge and corner resizing is implemented with custom handles preserving transparency; disabling Clicks unlocks avatar orbit, pan and zoom. Practically validate all resize directions and their interaction with the camera and Clicks, especially with mixed DPI. Optional toolbar hiding remains to be designed.
- Distinguish one application or installer from literally one EXE file. Evaluate installed and portable distributions and optional startup at sign-in. Backend and voice process startup/shutdown, the tray icon and returning to the main window are implemented in the prototype; validate their reliability in the packaged application.
- Build on the implemented small core and optional voice component management; their remaining validation is tracked in the next section. For the distribution package, complete download, full-installation and runtime measurements including the Python runtime and desktop wrapper; validate updates and preservation of downloaded models. Designing basic management and environment uninstallation is no longer open implementation work.
- Define supported Windows versions and hardware profiles; validate operation without an NVIDIA GPU, a CPU option and possible alternative GPU backends rather than assuming universal compatibility. Measure RAM/VRAM, disk space, latency and quality, detect available resources and offer suitable models or clear feature limitations. Evaluate other operating systems separately; Windows packaging does not itself provide that support.
- Before distribution, prepare and validate a default set of avatars, vocal reactions, events including their assignments, backgrounds and frames. Do not implement this set now: vocal reactions must currently consist exclusively of user-uploaded recordings and their conversions, without system laughter, breathing, sighs or automatically created groups. Catalogs in `web/assets/backgrounds/`, `web/assets/animations/`, `web/assets/sounds/` and `web/assets/grounds/` are connected to their libraries and asset routes. They remain empty; preparing and licensing the distribution content is still required. Keep the future distribution set in separate data catalogs, apart from personal content; installation and updates must not overwrite user changes or restore explicitly removed items. Resolve each asset's licensing, redistribution, modification and attribution requirements before inclusion, following the inventory below.
- Before public distribution, inventory licenses for application code, bundled libraries and runtime components, STT/TTS weights, voice references and preset characters, animations, sounds, textures and other assets. Record each item's origin, author, specific license, redistribution and modification permissions, any commercial restrictions and required attribution; resolve missing or unclear permissions through replacement or exclusion from the distribution package. Private use or availability for download does not establish permission to bundle an asset.
- Prepare a clean installation for another user: separate application files from writable settings, models and history, preserve custom content and explicit empty values during updates, and exclude personal data and credentials. Validate installation, updating, uninstallation and first launch on a clean machine; also review distribution terms for the authentication method and external services before release.

## 💡 Small application core and optional voice components

Remaining work after the November 17, 2026 implementation. The completed base with Kasandra medium and Amy medium, isolated STT and in-app STT/XTTS/CosyVoice management are described in [README.md](README.md#optional-voice-component-management). Managed-environment uninstallation retaining models and sounds is implemented and is not listed again as future implementation. A clean base environment passed server import and synthesis with both voices; exact measurements and limitations are in the [measurement evidence](docs/base-install-measurement.json).

- **Complete optional-installation validation.** Install STT, XTTS and CosyVoice from scratch through the application, individually and in combination. Verify model weights, offline operation after downloading, retry after errors and interruption or restart, updates without unnecessary downloads of unchanged models, and reinstallation after uninstallation. Automated tests and inspection of existing environments do not establish these clean installations.
- **Usability and visual validation of component management.** In a browser, verify actual progress during long installations, errors, state restoration after reopening Settings and restarting, and controls in a smaller window. Practically confirm preservation of settings, uploaded originals and completed sounds during uninstallation; current automated tests cover this protection, but listening and manual operation remain pending.
- **Exact optional-component requirements.** Use clean installations to refine download, installed-size and temporary-space estimates in `data/components.json`, including auxiliary environments, sources and caches. Distinguish file size, disk allocation and hard links shared across different folders. Do not treat old indicative XTTS/CosyVoice totals as verified sizes of the current installation packages. Evaluate CPU/GPU variants, compatible dependency sharing and environment reduction separately; optional downloading alone does not shrink an installation with every feature enabled.
- **Scope of any additional cleanup.** Current controls remove only the managed environment and deliberately retain models, sources and shared caches. If further cleanup should remove these data too, first design a separate choice and check whether other features use them; preserve user sounds and settings. Continue excluding custom paths and shared environments from automatic removal.
- **CosyVoice for ordinary TTS.** Separate uploaded sound-template conversion from the full TTS extension and evaluate the already downloaded CosyVoice2-0.5B. Laboratory text generation exists, but integration with normal speech output is still missing. Czech is not a declared supported language; validate pronunciation, reliability, quality and latency before offering it. Installing both engines does not by itself guarantee the best quality for every voice or language.
- **Standalone distribution and a clean computer.** Complete packaging with its own Python runtime and desktop wrapper, verify its actual size and first installation, updating and uninstallation on a clean computer. The measured 313.07 MiB of base files / 319.83 MiB allocated and 458.17 MiB of files including the host Python used are not the size of a finished installer. Exclude working backups, test data and personal assets. Address licensing and distribution terms under the related “Distributable Windows application and desktop companion” task.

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

Implemented features, individual movements and the in-place dance decision are documented in [README – Completed dance features and movements](README.md#completed-dance-features-and-movements). Only further work remains here:

- Continue visually refining knee dips, symmetry, tempo continuity, support-foot and toe contact, and transitions, especially on additional characters and proportions; automated rig tests do not replace visual assessment.
- Evaluate more real music and improve beat-tracking reliability, especially dense syncopation and half/double-tempo ambiguity.
- Obtain user assessment of the newly implemented short opposite-side dance responses and occasional one-beat arm/torso holds with continuing leg motion; refine strength, frequency and duration based on the result.
- Obtain user assessment of the new gradual dance slowdown toward 40 BPM after the hold during rhythm loss, alongside amplitude reduction, and smooth recovery when the rhythm returns.
- Consider steps and whole-leg lifts only as separate, more complex animations outside the default in-place dance.
- Evaluate the benefit of continuous tempo estimation on actual music without prominent drums and with competing rhythmic layers; existing synthetic tests alone do not establish reliability on real music.
- Add an adjustable synchronization offset between movement and audible music, including Bluetooth headphones.
- Add first-beat detection within uploaded dance clips; the first authored beat is still assumed to be at time zero.
- Validate experimental motion-based BPM estimation against known original music tempos on more choreographies and improve coverage of irregular clips; tentative suggestions are not confirmed BPM values.
- Implement native Linux capture through PulseAudio/PipeWire monitors; the provider registry is ready, but no working Linux source exists yet.
- Extend shared-audio verification to more browser/device combinations. Existing user verification and Firefox limitations are documented in README.

## 💡 Automatic camera movement during dancing

Idea recorded on November 19, 2026; defer implementation for now. The user prefers automatically generated camera movement around the avatar over loading a camera animation for a specific choreography.

- Design an optional dance camera with slow arcs around the avatar, gentle zooming and height changes, also usable during procedural dancing to live music.
- Adapt movement and framing to avatar size; consider calm front and oblique views as the default rather than continuous 360° orbiting.
- Build on the existing automatic full-body framing, yield control to the user on manual interaction, and smoothly restore the original view after dancing without overwriting saved camera settings.
- Keep movement parameters in separate configuration data. Leave VMD camera animation import for specific routines as a possible later extension, outside the initial implementation.

## 💡 Extensions and refinement of spontaneous remarks

- Tune frequency, line variety and delivery with the selected voice through use.
- Optionally add occasional generation of new variants through an LLM.
- Consider expanding movement accompaniment with swaying or dance elements.
- Consider separate short character audio assets for genuinely musical humming; do not introduce permanent storage of generated responses or audio history.
- Require an appropriate data source for any factual remarks, such as weather statements.

## ✔️ Desktop companion: working development variant

Confirmed by the user on November 19, 2026, after joint testing and subsequent fixes.
The user confirmed that the result works as expected; the variant remains the basis for further development.

- Electron preserves the existing web frontend and Python backend. The main window and transparent companion switch within one running page without a second assistant.
- Implemented features include toolbar dragging, Top/Clicks with explicit state indicators, orbit/pan/zoom with Clicks disabled, edge and corner resizing, a tray icon and startup without a persistent console.
- Corrected shared permission checks expose named microphones, cameras and audio outputs. An isolated check in actual Electron verified synthetic microphone and camera streams; separate read-only enumeration of actual devices found 8 microphone inputs, 2 cameras and 10 audio outputs. This diagnostic does not test actual recording or photo capture.
- Further control refinement, multiple monitors/DPI, prolonged operation and distribution remain in the open “Distributable Windows application and desktop companion” section. This is not a completed installer or clean-machine validation. README describes the working variant controls.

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

Retain the prototype and tests for possible future reference; do not develop it further automatically.
Normal Mika continues through its existing ChatGPT API, sign-in, history, and memory without a plugin or tunnel.
For occasional personal-context sharing, prefer manually transferring a reviewed ChatGPT summary into
Mika's memory; do not implement automatic synchronization or history import now.
Results and limitations are recorded in the [experiment protocol](docs/CHATGPT_BRIDGE_PROBE.md).
The separate proposal for direct Google Calendar and Tasks integration remains listed above with unchanged scope.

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
