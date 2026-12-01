# Future work

**English** | [Čeština](FUTURE_WORK.cs.md)

Open tasks and deferred ideas. Updated December 1, 2026.
Completed features and controls are documented in [README.md](README.md). Vocal experiment listening history is retained in `data/vocal-reaction-evaluations.json`.
Sections marked 💡 contain open tasks. Sections marked ❌ contain deferred or rejected options. Recording a task does not authorize starting implementation automatically.

## 💡 Automatic organization of continuous communication

Remaining parts of the November 12, 2026 proposal, clarified November 15. The following list contains only remaining implementation; [README.md](README.md#topics-and-bulk-message-management) describes completed features and controls. Do not start further work automatically without choosing a task with the user.

- **Automatic sessions and boundaries.** Group activity by inactivity, farewells and renewed address; allow correcting or merging incorrectly split sessions. Explicit continuity takes precedence over elapsed time. Boundaries must not mean forgetting a topic; normal use should gradually stop requiring manual creation and switching of discussions. Current saved conversations are not these automatic sessions.
- **Unified views.** Complete Now, History, Conversations, Topics and Memory views over one message stream. Browsing old content must not change the destination of new messages; never copy messages between views.
- **Replying to a specific message and temporary mode.** Add explicit continuation from an older message and design a separate temporary conversation option without long-term memory; globally disabling memories does not replace it.
- **Voice and text commands for topic management.** Extend validated tools in the ordinary model request with explicit topic assignment, removal and merging at the same priority as manual controls. Resolve target messages and topics unambiguously and ask when unclear.
- **More precise topic status and provenance.** The current model is instructed to distinguish user claims, assistant proposals, accepted decisions and uncertain estimates, but stores one topic summary text. Design structured decisions and open questions, claim sources, validity, corrections and contradiction handling separately. Permanent personal memories must still be explicit or approved; newer explicit corrections take precedence. Mentioning a task alone must not create a reminder.
- **Context selection and source retrieval.** Determine when current local full-text search, recent topics and bounded source excerpts suffice and when longer source passages are needed. Semantic search and synonym recognition are not implemented. Extensions should not automatically add another local LLM when using ChatGPT; similarity alone must not decide continuity. When uncertain, avoid permanent classification and ask only when ambiguity changes the reply.
- **Usage and limits.** Measure actual ChatGPT usage for classification and summaries and adjust default batches and limits accordingly.

## 💡 Automatic camera movement during dancing

Idea recorded on November 19, 2026; defer implementation for now. The user prefers automatically generated camera movement around the avatar over loading a camera animation for a specific choreography.

- Design an optional dance camera with slow arcs around the avatar, gentle zooming and height changes, also usable during procedural dancing to live music.
- Adapt movement and framing to avatar size; consider calm front and oblique views as the default rather than continuous 360° orbiting.
- Build on the existing automatic full-body framing, yield control to the user on manual interaction, and smoothly restore the original view after dancing without overwriting saved camera settings.
- Keep movement parameters in separate configuration data. Leave VMD camera animation import for specific routines as a possible later extension, outside the initial implementation.

## 💡 Central shared memory for Mika and ChatGPT through MCP

**Confirmed intent on November 22, 2026:** the user wants this extension implemented. Create a shared long-term context store accessible to Mika and ChatGPT. Record design and scope now; this entry does not start implementation.

Example: discuss project development in ChatGPT and save conclusions; later ask Mika “Where did we leave off?” to retrieve current status from the same store. Explicit corrections should become available to both clients without manually transferring between two memory copies.

- **Architecture:** extract a memory service with a shared database and MCP interface for search, reading, writing, updates and explicit forgetting. Route both clients' writes through the service. Build on existing SQLite storage, memories, source-linked summaries and Mika's local MCP client; design migration and connections before implementation.
- **Availability and operation:** decide between local operation with ChatGPT connectivity and a separately hosted service. Local operation requires a running computer; remote operation adds hosting requirements. Verify read/write availability in the user's ChatGPT account and interface, authentication and connectivity. Mika must remain functional without shared memory, with independent LLM, STT, TTS and avatar.
- **Content:** distinguish projects (status, decisions, open questions and next steps), conversation/topic summaries and long-term memories/preferences. Preserve provenance, creation/update times and available source message links. Distinguish confirmed user claims from model summaries and inferences.
- **First version:** offer targeted search and relevant record reading, explicit saving, updates and forgetting, and a simple management overview. Select bounded relevant excerpts for context. Defer automatic memory inference and contradiction merging until consent rules and quality verification are designed.
- **Sharing scope:** this is a custom shared memory, not automatic access to built-in ChatGPT memory or its entire history. Share selected saved information; preserve separate conversations and personality profiles. This does not revive the frozen experiment controlling Mika's entire conversation through ChatGPT.
- **Management and reliability:** design change history, protection against concurrent overwriting, duplicates and contradictions, backups and restoration. Define private/shared data and client permissions. Clarify forgetting effects on summaries, source messages and backups; automatic summaries must not overwrite confirmed long-term facts without checks. Treat stored content as reference data rather than action instructions.

## 💡 Additional local LLM providers

In **Settings → AI model and chat (LLM)**, offer more options for running models locally
alongside Ollama.

- **llama.cpp** through its local HTTP server, `llama-server`.
  [Server documentation](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md).
- **LM Studio** through its local API server.
  [Server documentation](https://lmstudio.ai/docs/developer/core/server).

Evaluate a common OpenAI-compatible interface for model listing and streaming chat. Verify that
replies can be canceled and expose tools such as web search and local commands according to each
model's capabilities. Default to a local address and operation without another subscription.

## 💡 Additional online LLM providers

Alongside ChatGPT, first evaluate direct integrations with two providers in
**Settings → AI model and chat (LLM)**.

- **Gemini** as an alternative for Czech conversation. Compare the quality of Czech replies and
  try built-in Google Search, including sources in the answer.
  [Gemini API documentation](https://aistudio.google.com/docs/google-search).
- **Groq** for fast cloud inference, trying larger models and calling tools. Evaluate built-in
  web search with models that support it. [Groq tool documentation](https://console.groq.com/docs/tool-use/overview).
- **OpenRouter** later as a single gateway to more models from different providers.
  [OpenRouter documentation](https://openrouter.ai/docs/quickstart).

Before integrating, check that the selected models and search features are available on free
tiers or through accounts and subscriptions already in use.

## 💡 Further vocal reaction development

- Consider diagnostics for newly introduced impulses or crackling when comparing originals and conversions. Flag suspicious passages for listening; a strong peak alone does not prove an error and must not cause automatic cutting or muting.
- Add a male sigh reference, possibly longer sighs and useful laughter types. Breathing is excluded by user decision. Consider melodic humming as a separate experiment.
- Design possible automatic insertion of vocals into ordinary replies, including frequency, timing and interruption. Do not permanently retain generated replies or audio history.
- Evaluate additional input formats and compression of saved variants; compare disk use, quality and playback support while preserving originals and voice links.
- If defects persist, consider other maintained converters on the same references and target voices. Decide through listening and measured requirements, prioritizing fidelity to the selected voice.

## 💡 Distributable Windows application and desktop companion

The goal is to prepare an installer and updates for other users.

- Evaluate Electron's requirements and package the backend with its own Python runtime so users do not have to install development tools or start the server and browser manually.
- Design optional hiding of the desktop character toolbar.
- Distinguish a single application or installer from literally one EXE file. Consider installed and portable distribution and optional startup after login. Verify the backend and voice-process lifecycle, tray icon and return to the main window in the packaged application.
- Complete download, full installation and runtime measurements for distribution, including Python and the desktop wrapper; verify updates preserve downloaded models.
- Define supported Windows versions and hardware profiles. Verify operation without an NVIDIA GPU, CPU variants and possible other GPU backends. Measure RAM/VRAM, disk, latency and quality. Detect available resources and offer suitable models or clear feature limits. Assess support for other operating systems separately from Windows packaging.
- Before distribution, prepare and verify a default set of avatars, vocal reactions, events and assignments, backgrounds and frames. Do not implement this set now: vocal reactions must exclusively use user-uploaded files and conversions, without system laughter, breathing, sighs or automatically created groups. Store future distribution content in separate data catalogs, apart from personal content; installation and updates must not overwrite customizations or restore explicitly removed items. Resolve licensing, redistribution, modifications and attribution for each asset under the following inventory.
- Before public distribution, inventory licenses for code, bundled libraries and runtimes, STT/TTS weights, voice references, preset characters, animations, sounds, textures and other assets. Record origin, author, specific license, redistribution/modification permission, commercial restrictions and attribution; replace or exclude items with missing or unclear rights. Private use or download availability does not establish redistribution rights.
- Prepare clean installation for another user: separate application files from writable settings, models and history, preserve custom content and explicit empty values during updates, and exclude personal data and credentials. Verify installation, update, removal and first launch on a clean computer; review applicable sign-in and external service distribution terms before release.

## 💡 Retrieving older history

- Refine targeted retrieval of longer original passages outside current context. Determine when summaries, local search and bounded excerpts are insufficient; coordinate continuity with topic organization.

## 💡 Google Calendar and Tasks: spoken reminders

Idea confirmed by the user on November 15, 2026.

- Offer an optional daily agenda and task overview, including all-day events.
- Remind the user about incomplete tasks due today or overdue. The [Google Tasks API](https://developers.google.com/workspace/tasks/reference/rest/v1/tasks) provides the date without a time. Offer a custom reminder time in Mika. Leave voice creation and editing of events or tasks as a separately agreed enhancement.
- In the distributable Windows app, synchronize and deliver reminders while the window is minimized
  or hidden. Account for speech playback, the tray icon and Windows notifications. Reminders
  while the computer is powered off are outside this proposal.

## 💡 Voice input for development tasks in VS Code projects

The priority is to give Codex tasks by voice or text in Mika and review the results in VS Code.
A typical command is “Mika, fix this function and run the tests.” A local backend will serve both
the web and desktop versions of Mika. The choice of coding agent is independent of the model used
for ordinary conversation.

- **Claude Code as an additional agent.** After the first version with Codex, evaluate the local CLI
  (`claude -p` with structured output) or the Claude Agent SDK for progress reporting, session
  resumption and interactive approvals. Reuse Mika's project picker and results view. Verify
  sign-in, billing, permissions and process cancellation on Windows for the selected integration.
  [Programmatic use of Claude Code](https://code.claude.com/docs/en/headless) ·
  [Agent SDK permissions](https://code.claude.com/docs/en/agent-sdk/permissions)
- **Codex as the first implementation.** Use `codex app-server` in a dedicated session for the
  selected project folder. The agent reads and edits files, runs relevant tests and can continue
  based on their results. Show progress, approval requests, a stop control, changed files and actual
  test results. Preserve the user's project changes and respect the agent's permissions. Build on
  experience with Mika's existing usage-limit monitor.
  [Codex App Server](https://learn.chatgpt.com/docs/app-server)
- **VS Code.** In the first version, open the project or a changed file and let the user review diffs.
  For commands referring to the active file, selected code or an editor error, provide context through
  the extension API. Account for unsaved edits and select the correct window. For Claude Code, check
  whether its existing integration can access selected text and open diffs for a session launched
  by Mika. Also consider prefilling the prompt in the Claude Code panel for manual submission.
  [VS Code API](https://code.visualstudio.com/api/references/vscode-api) ·
  [Claude Code in VS Code](https://code.claude.com/docs/en/vs-code)

## 💡 Jarvis: further hologram development

Intent confirmed by the user on November 20, 2026.

Continue gradually extending and refining it through everyday experience and agreement with the user, especially its visual appearance, audio reactions and interactions. Determine specific features, scope and priorities as development proceeds; this entry establishes no fixed enhancement list. Preserve clarity and switching between Jarvis and Avatar display modes, and verify performance during ordinary voice operation.

User idea from November 20, 2026: eventually add cities, places of interest or elevations on Earth as additional data layers. The downloaded map currently contains only coastlines, so these require separate sources. Design presentation and scope later with clarity and performance in mind. Record as future work only, without implementation.

User idea from November 20, 2026: when commanding Jarvis to dance to music, enable music visualization through its waves. Drive them using the actual amplitude and frequency spectrum of captured music; volume affects wave size and frequency components their shape. Reuse the application's music input so visualization also works with system audio capture, not only a microphone. Record as future work only, without implementation. Other ideas from that discussion, such as a custom hologram bow, are outside the scope of this task.

Additional Jarvis ideas are in the local notes at `.local/jarvis-inspirace.md`.

## 💡 Camera: presence, greetings and visual analysis

Ideas confirmed by the user on November 13, 2026. The user has an EMEET PIXY Dual-Camera PTZ 4K Webcam.

- Later use presence to time ordinary reminders and Mika's initiative. Handle time-critical reminders separately and let users set whether Mika can initiate contact.
- Consider adding short video. Before designing it, verify support in the selected service or model, limits and possible frame selection.
- Investigate interfaces for PTZ, tracking status and person position. The Dual-Camera label alone does not imply access to internal detections or two separate video inputs.
- Account for the PTZ camera's orientation if the avatar later follows the user with its eyes and head.

## 💡 Small application core and optional voice components

- **Exact optional component requirements.** Use clean installations to refine download, installed size and temporary free-space estimates in `data/components.json`, including auxiliary environments, sources and caches. Distinguish file size, occupied space and hard links shared across directories. Old approximate XTTS/CosyVoice totals do not establish current package sizes. Verify CPU/GPU variants, compatible dependency sharing and environment reduction separately; optional downloads do not reduce an installation with every feature enabled.
- **Scope of further cleanup.** For possible removal of models, sources and shared caches, design a separate option and check whether other features use them. Preserve user sounds and settings. Continue avoiding automatic removal of custom paths and shared environments.
- **CosyVoice for ordinary TTS.** Separate uploaded vocal template conversion from full TTS and investigate already downloaded CosyVoice2-0.5B. Czech is not a declared supported language; verify pronunciation, reliability, quality and latency before offering it. Installing both engines does not guarantee the best quality for every voice or language.
- **Standalone distribution and clean computer.** Finish packaging with its own Python runtime and desktop wrapper and measure actual size, first installation, update and removal on a clean machine. Exclude work backups, test data and personal assets. Follow the related distributable Windows application task for licensing and distribution terms.

## 💡 Controlling browsers and Windows applications

A local backend can offer the same actions to the web and desktop versions of Mika. Start with
a limited set of actions in a selected tab, application or document. Ask for confirmation before
submitting a form, publishing, making a purchase or overwriting an existing file.

- **Adobe Photoshop CS6.** Evaluate integration through Windows COM or ExtendScript with the
  specific installation. Start by reading the active document, toggling layer visibility and
  exporting a copy as PNG.
  [Photoshop CS6 reference](https://help.adobe.com/archive/en/photoshop/cs6/photoshop_reference.pdf)
- **Chrome and Edge.** The extension should read elements in a user-authorized tab and operate links,
  buttons and forms. For a separate browser controlled by Mika, consider Playwright with its own profile.
  [Active-tab permissions](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) ·
  [Playwright](https://playwright.dev/docs/browsers)
- **LibreOffice Writer.** Use UNO to work with an open document, for example to read and edit selected
  text, apply styles or export to PDF.
  [Writer interface](https://api.libreoffice.org/docs/idl/ref/servicecom_1_1sun_1_1star_1_1text_1_1TextDocument.html)
- **Other Windows applications.** Add support for launching selected programs. Use Windows UI
  Automation for window controls where the application exposes them. For controls accessible only
  visually, consider capturing the window and using the mouse or keyboard after verifying the target.
  [Windows UI Automation](https://learn.microsoft.com/en-us/windows/win32/winauto/entry-uiauto-win32)

## 💡 Switchable assistant profiles: an idea to explore

User idea from November 20, 2026; record for later exploration only, without implementation now. Allow switching between separate personalities: for example, Jarvis as a male technical expert remembering technical matters, and Mika as a female entertaining assistant for lighthearted conversations.

- **Identity and behavior:** each profile has its own name, gender, personality, role and communication style.
- **Settings:** switching profiles also switches LLM settings including instructions and parameters, voice, avatar settings and other related preferences. A profile is broader than avatar selection alone.
- **Memory and history:** design separation of context, history and long-term memory so Jarvis follows technical topics and Mika her conversations. Shared information and rules for transferring it remain to be explored.
- **Switching and persistence:** explore simple controls, behavior when switching during a conversation and the scope of shared versus profile-specific settings. Keep editable profile data outside application code; build on `.local/config.json` and `config.defaults.json` while preserving user edits and explicitly empty values.
- **Line sets:** agreement from November 21, 2026: a profile references a separately stored set of originals and prepared language and gender variants. Different personalities may use different wording and tone. Allow a shared foundation with individual differences; editing one profile must not accidentally change another. Switching profiles only selects a matching saved variant, without automatic conversion or downloads; mark missing variants as a mismatch. Offer manual preparation for all existing profiles during one model load. The scope of shared versus profile-specific language and user details remains to be explored.

## 💡 Relevant long-term memory extensions

Automatic long-term memory suggestions remain deferred; first design consent and conflict-handling rules.

- Evaluate semantic retrieval, synonyms and possible embeddings to improve relevant-memory selection.
- Design possible automatic memory suggestions, consent rules and conflict handling; currently saving is explicit only.
- Keep distinguishing original messages, summaries and inferred information, including sources and age, when extending the feature.
- Build Mika's memory from its own conversations and explicitly adopted information; do not use ordinary ChatGPT history as shared history or an automatic source of topics. The user talks differently and about different things with each assistant.

## 💡 Extensions to spontaneous remarks

- Optionally generate new variants occasionally through an LLM.
- Consider swaying or dancing accompaniment.
- For musical humming, consider separate short character audio assets; do not permanently retain generated replies or audio history.
- Require an appropriate data source for factual remarks. For weather remarks, use the data shown in the Today panel when it is available for the location in use.

## 💡 Extensions to dancing to live music

Implemented features, individual movements and the in-place dance decision are documented in [README – Completed dance features and movements](README.md#completed-dance-features-and-movements). Only further work remains here:

- Improve rhythm tracking, especially dense syncopation and half/double-time ambiguity.
- Consider steps and full-leg lifts only as separate complex animations outside ordinary dancing in place.
- Add a configurable timing offset between motion and audible music, including Bluetooth headphones.
- Detect the first beat within uploaded dance clips; currently the first authored beat is assumed at time zero.
- Improve irregular clip coverage in experimental motion-based BPM estimation; weak suggestions are not confirmed BPM.
- Implement native Linux capture through PulseAudio/PipeWire monitors; the provider registry is ready but no Linux source works yet.

## 💡 Context-based conversation initiation

Confirmed plan agreed with the user on November 7, 2026; implement in the future, not as part of recording this note.

- Allow Mika to occasionally initiate an ordinary conversation, beyond task reminders: revisit an earlier topic, ask about its outcome, offer an interesting fact or pose a playful question based on the user's interests.
- Use relevant history, available memory and genuinely known events; do not imply knowledge of the surroundings, the user's activity or music content without an appropriate source.
- Separate the application's decision about suitable timing from the model's proposed utterance; the model may also choose silence. Do not call the LLM continuously or require an utterance whenever an interval expires.
- Track recently used topics to avoid repetition. If the user is uninterested or does not respond, do not keep prompting or demand attention.
- Offer adjustable initiative, frequency, quiet hours and easy temporary or permanent disabling, including a voice command such as “Mika, do not disturb me now”.
- Coordinate initiative with listening, voice and text conversations, TTS and animations; do not speak over the user or an ongoing answer. The design must work within Mika without relying on scheduled tasks in ChatGPT itself.

## 💡 Screen sharing for questions about what is on screen

- **Desktop.** Evaluate window or monitor selection through Electron's `desktopCapturer`.
  [Electron documentation](https://www.electronjs.org/docs/latest/api/desktop-capturer)
- **Screenshot with a question.** Provide a preview and a stop-sharing control. In the first version,
  attach one current screenshot to the question through existing support for image attachments.
  Show whether a local vision model or an online provider will process the screenshot.
- **Web.** Use `getDisplayMedia()` to let the user select and confirm a tab, window or monitor each
  time they start sharing. [Screen Capture specification](https://www.w3.org/TR/screen-capture/)

## 💡 SearXNG as an additional web search provider

Add **SearXNG** to the existing selection under **Settings → AI model and chat (LLM) →
Web search**. When selected, show an address field for a self-hosted instance with the JSON API
enabled. It can run on the same computer or home network without exposing a port to the internet.

Send queries to `/search` with `format=json` and reuse the current `web_search` tool, source display
and error reporting. Users can select one search provider for their local model.
[SearXNG JSON API documentation](https://docs.searxng.org/dev/search_api.html).

## 💡 Retain dictation between work window sessions

This extends the original November 20, 2026 proposal.

- Design a retention period and explicit deletion for saved text.
- Preserve the last dictation after the work window closes and offer to resume it or start a new one.

## 💡 Living picture: composition, camera and video

- Add a living-picture mode with a locked camera: prevent orbiting, zooming, panning and automatic reframing while preserving speech, expressions, gestures and optional double-click interactions.
- In living-picture mode, preserve a shared aspect ratio and composition for the background, character and frame when resizing the window. Choose framing based on animation reach; any hands being cropped by the frame should be a deliberate decision.
- As another optional improvement, allow uploading background videos alongside the current images; idea noted November 15, 2026, with implementation deferred. For the first version, consider short videos in supported formats (such as MP4/WebM), playing automatically in a muted loop, with animated Mika in front and an optional static frame. Retain image background selection and a shared composition when resizing the window. Extend the library, upload validation, storage and backups; define size limits and serve video in portions without loading the entire file into memory. Handle unsupported videos, playback errors and pausing when the view is not visible; verify the impact on performance and backup size. Assess automatic conversion and compression of arbitrary formats separately. This is an option for the living picture within the application, not a change to the preferred desktop-character direction.

## ❌ 3D avatar environment

Idea recorded November 10, 2026. Defer implementation until the design has been worked out.

Expanded following discussion with the user on November 10, 2026. Two types of 3D environment are under consideration; the specific appearance, scope and implementation order remain deferred.

- **Outdoor environment:** a skybox (six cube textures) or 360° panorama combined with a real, large floor or terrain that receives the character's shadow. A panorama alone is not a spatial surface and provides no nearby-object parallax when the camera moves; it is not preferred as the sole environment.
- Hide the terrain-to-panorama transition using sufficiently large terrain, matched colors and horizon, fog, or distant hills and vegetation. Constrain the camera so terrain edges, views underneath it and other distracting transitions remain hidden.
- **Indoor environment:** a real, larger room, such as a box with inward-visible walls, a floor, ceiling and objects inside. Individual surfaces can have separate geometry and materials. Reserve enough clear space around Mika for arms, bows, dancing and other animations so she does not pass through furniture.
- Room geometry alone does not provide collisions. Automatically preventing the character from passing through objects would be a separate enhancement; initially plan safe furniture placement based on animation reach and camera constraints against passing through walls and floors.
- Build environments directly in Three.js or prepare them in Blender and export as glTF/GLB; load the scene separately from the VRM avatar. Verify supported materials, baking procedural materials into textures, and limitations of light and World environment export; do not assume the appearance will match a Blender render.
- Separate the visible background from lighting and reflections. Design appropriate camera behavior, lights and animation space for each environment; consider fixed room lighting instead of the current camera-following light direction, and verify consistency with the character's MToon materials.
- Retain the current simple presentation, optionally with solid-color or gradient backgrounds. Assess chat readability, portrait and full-body framing, the shadow under the feet, asset sizes and performance impact.
- Store environment selection and editable parameters in `.local/config.json` with distribution defaults in `config.defaults.json`; preserve user changes and explicit empty values. Keep images, textures, models and the environment catalog separate from application code so content changes do not require code changes.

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

## ❌ Camera gesture controls

An interesting idea, rejected by the user on November 17, 2026; do not implement. The original proposal included waving to address Mika and raising a palm to stop speech playback. The user gestures during ordinary conversation and prefers disabling gesture controls; the risk of accidental activation outweighs the benefit. This decision concerns controlling Mika through camera-detected gestures, rather than animated avatar gestures, presence detection or explicitly taking a photo. PIXY's built-in gesture controls are a separate camera feature.

## ❌ Other LLM providers

Support for providers beyond the local and online options above remains deferred.

- Integrate another provider within the agreed scope. Determine which of its models support streaming,
  cancellation, context and tools, and explain where text is sent.
- Preserve the user's budget preference: no additional subscription, preferably free and local;
  any spending should stay within about USD 15 once unless the user approves a different budget.

## ❌ MMD support alongside VRM

MMD support is not currently planned or required for further development; assess any integration separately.

- Before adding MMD models and animations, evaluate a suitable runtime and integration with the current Three.js player.
- Design and verify skeleton, IK, proportion, expression and physics transfer; do not assume direct interchangeability with VRM/VRMA or compatibility with every model.
- Separately assess benefits and implementation cost; MMD support should not be treated as a solution for generating dance to arbitrary live music.

## ❌ Independent speech output language: a subtitled-film experience

Idea noted November 6, 2026; deferred by agreement, do not implement now.

- Allow the user to speak Czech and receive Czech LLM text responses while listening to their English translation; the goal is an experience like watching a foreign-language film with Czech subtitles.
- Add a separate speech output language, defaulting to the conversation language, and filter voices and the voice library accordingly; preserve independent STT language selection.
- Translate the response into the selected speech output language before TTS. Selecting a foreign-language voice alone does not translate text; keep the Czech original in the chat and history.
- Handle translation during incremental reading, segment ordering, cancellation and replay; assess added latency and preservation of meaning when translating sentence by sentence.
- Design any timing or highlighting of Czech text alongside foreign-language audio later; translation can change sentence lengths and boundaries.
- Preserve the decision not to persist audio; replay should respect the currently selected language and voice.

## ❌ Third local speech model alongside Piper and XTTS

The general choice of another model remains deferred. The specific evaluation of the already installed CosyVoice and its optional distribution are now tracked under “Small application core and optional voice components”; this does not confirm its suitability for Czech TTS.

Idea noted November 9, 2026; deferred by agreement with the user, do not implement now.

- Evaluate multilingual TTS with Czech support: aim for a more natural voice than Piper and shorter waits than XTTS; the Czech-only Pocket TTS Czech model does not meet the multilingual requirement.
- Compare Supertonic 3, OmniVoice and Chatterbox using the same Czech and other-language samples: naturalness, pronunciation, time to first audio, overall speed and CPU/GPU and memory requirements on the user's computer.
- For Supertonic 3, account for discontinued official support and check for a successor or maintained community version before selection; for Chatterbox, verify the specific Czech variant and its multilingual capabilities rather than assuming the speed of English Turbo/Nano variants applies to Czech.
- Chatterbox was the previously discussed project, but the user has no preference for it. Recommend a specific model only after listening and measurement; currently record the idea without installation or integration.

## ❌ Desktop window and icon awareness: idea for a later return

Idea recorded with the user on November 19, 2026; retain it as a thought only, without implementation now. It is deferred rather than rejected: the user prioritizes actual use and refinement of the GUI, controls and the entire settings experience before expanding the application.

- Later investigate a local map of other windows' positions and dimensions, the active window and desktop icons; account for occlusion, minimization, multiple monitors and mixed DPI. Geometry alone does not require screenshot analysis.
- Consider spatial character behavior: gaze tracking, avoiding windows and icons, pointing at an item or sitting on a window edge. Each behavior requires position rules and suitable animations; detection alone does not provide collisions or sitting.
- Keep opening items and moving windows as part of the desktop character's interactions deferred
  along with position detection. Voice commands for working with programs are covered in
  [Controlling browsers and Windows applications](#-controlling-browsers-and-windows-applications).
