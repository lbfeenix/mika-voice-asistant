# Future work

**English** | [Čeština](FUTURE_WORK.cs.md)

Open tasks and deferred ideas. Updated December 29, 2026.
Completed features and controls are documented in [README.md](README.md).
Sections marked 💡 contain open tasks, ✔️ completed plans, and ❌ deferred or rejected options. Recording a task does not authorize starting implementation automatically.

## 💡 Automatic organization of continuous communication

Remaining parts of the November 12, 2026 proposal, clarified November 15. The following list contains only remaining implementation; [Topics and bulk message management](docs/conversation.md#topics-and-bulk-message-management) describes completed features and controls. Do not start further work automatically without choosing a task with the user.

- **Boundaries for automatically started conversations.** Evaluate farewells and addressing Mika again as additional signals alongside the configurable pause. Design a way to correct or merge conversations split at the wrong point.
- **Temporary mode.** Design a separate option for a temporary conversation without long-term memory. The current switch disables memory use globally.
- **Additional topic operations.** Specify voice commands for unlinking or merging topics separately if needed. Keep individual message selection and bulk assignment in the manual controls.
- **More precise topic status and provenance.** The current model is instructed to distinguish user claims, assistant proposals, accepted decisions and uncertain estimates, but stores one topic summary text. Design structured decisions, open questions, claim sources, validity, corrections and contradiction handling separately. Long-term memory should still require an explicit request or approval for personal information. Newer explicit corrections take precedence. Mentioning a task alone must not create a reminder.
- **Context selection and source retrieval.** Determine when current local full-text search, recent topics and bounded source excerpts suffice and when longer source passages are needed. Semantic search and synonym recognition are not implemented. Extensions should not automatically add another local LLM when using ChatGPT; similarity alone must not decide continuity. When uncertain, avoid permanent classification and ask only when ambiguity changes the reply.
- **Usage and limits.** Measure actual ChatGPT usage for classification and summaries and adjust default batches and limits accordingly.

## 💡 Automatic camera movement during dancing

Idea recorded on November 19, 2026; defer implementation for now. The user prefers automatically generated camera movement around the avatar over loading a camera animation for a specific choreography.

- Design an optional dance camera with slow arcs around the avatar, gentle zooming and height changes, also usable during procedural dancing to live music.
- Adapt movement and framing to avatar size; consider calm front and oblique views as the default rather than continuous 360° orbiting.
- Build on the existing automatic full-body framing, yield control to the user on manual interaction, and smoothly restore the original view after dancing without overwriting saved camera settings.
- Keep movement parameters in separate configuration data. Leave VMD camera animation import for specific routines as a possible later extension, outside the initial implementation.

## 💡 Central shared memory for Mika and ChatGPT through MCP

**Confirmed intent on November 22, 2026:** create a shared long-term context store accessible to Mika and ChatGPT.

Knowledge already supports manual management of projects and memory in [SQLite](https://sqlite.org/).
Design a shared read/write interface, a connection to the ChatGPT account in use, and long-term
operation. [Knowledge map, memory and projects](docs/conversation.md#knowledge-map-memory-and-projects).

Example: discuss project development in ChatGPT and save conclusions; later ask Mika “Where did we leave off?” to retrieve current status from the same store. Explicit corrections should become available to both clients without manually transferring between two memory copies.

- **Architecture:** extract a memory service with a shared database and MCP interface for search, reading, writing, updates and explicit forgetting. Route both clients' writes through the service. Build on existing SQLite storage, memory, source-linked summaries and Mika's local MCP client; design migration and connections before implementation.
- **Availability and operation:** decide between local operation with ChatGPT connectivity and a separately hosted service. Local operation requires a running computer; remote operation adds hosting requirements. Verify read/write availability in the user's ChatGPT account and interface, authentication and connectivity. Mika must remain functional without shared memory, with independent LLM, STT, TTS and avatar.
- **Content:** distinguish projects (status, decisions, open questions and next steps), conversation/topic summaries and long-term saved information and preferences. Preserve provenance, creation/update times and available source message links. Distinguish confirmed user claims from model summaries and inferences.
- **First version:** enable targeted search and reading for selected Knowledge content. Add explicit saving, updates and forgetting through MCP. Select bounded relevant excerpts for context. Defer automatic memory inference and contradiction merging until consent rules and quality verification are designed.
- **Sharing scope:** this is a custom shared memory, not automatic access to built-in ChatGPT memory or its entire history. Share selected saved information; preserve separate conversations and personality profiles. This does not revive the frozen experiment controlling Mika's entire conversation through ChatGPT.
- **Management and reliability:** design change history, protection against concurrent overwriting, duplicates and contradictions, backups and restoration. Define private/shared data and client permissions. Clarify forgetting effects on summaries, source messages and backups; automatic summaries must not overwrite confirmed long-term facts without checks. Treat stored content as reference data rather than action instructions.

## 💡 Further vocal reaction development

- Design possible automatic insertion of vocals into ordinary replies, including frequency, timing and interruption. Do not permanently retain generated replies or audio history.
- Evaluate additional input formats and compression of saved variants; compare disk use, quality and playback support while preserving originals and voice links.

## 💡 Distributable Windows application and desktop companion

The goal is to prepare an installer and updates for other users.

- Evaluate [Electron](https://www.electronjs.org/) requirements and package the backend with its own [Python](https://www.python.org/) runtime so users do not have to install development tools or start the server and browser manually.
- Design optional hiding of the desktop character toolbar.
- Distinguish a single application or installer from literally one EXE file. Consider installed and portable distribution and optional startup after login. Verify the backend and voice-process lifecycle, tray icon and return to the main window in the packaged application.
- Complete download, full installation and runtime measurements for distribution, including Python and the desktop wrapper; verify updates preserve downloaded models.
- Define supported Windows versions and hardware profiles. Verify operation without an NVIDIA GPU, CPU variants and possible other GPU backends. Measure RAM/VRAM, disk, latency and quality. Detect available resources and offer suitable models or clear feature limits. Assess support for other operating systems separately from Windows packaging.
- Before distribution, prepare and verify a default set of avatars, vocal reactions, events and assignments, backgrounds and frames. Defer that set for now. Current vocal reactions use only files the user uploads or generates, without built-in laughter, breathing, sighs or automatically created groups. Store future distribution content in separate data catalogs, apart from personal content. Installation and updates must preserve customizations and explicit removals. Resolve licensing, redistribution, modifications and attribution for each asset under the following inventory.
- Before public distribution, inventory licenses for code, bundled libraries and runtimes, STT/TTS weights, voice references, preset characters, animations, sounds, textures and other assets. Record origin, author, specific license, redistribution/modification permission, commercial restrictions and attribution; replace or exclude items with missing or unclear rights. Private use or download availability does not establish redistribution rights.
- Prepare clean installation for another user: separate application files from writable settings, models and history, preserve custom content and explicit empty values during updates, and exclude personal data and credentials. Verify installation, update, removal and first launch on a clean computer; review applicable sign-in and external service distribution terms before release.
- Gemini TTS is temporarily disabled through the distribution preference `features.geminiTts` in `config.defaults.json`; its implementation and user data are preserved. [Gemini API terms](https://ai.google.dev/gemini-api/terms) restrict use to professional or business purposes and require paid services when making a client available to users in the EEA, Switzerland and the United Kingdom. The current integration is designed for free-tier use with a user's own key (BYOK). [Discussion about a local client with its own key](https://discuss.ai.google.dev/t/gemini-api-terms-eea-users-and-consumers-bringing-their-own-api-key-to-a-third-party-app/203827) does not confirm an exception for this model. Verify the terms applicable to a local open-source client before reactivating it.

## 💡 False recognition of the wake word

On December 17, 2026, an unaddressed conversation was automatically submitted during continuous listening.
When retranscribing locally, Whisper Turbo with voice command hints (`hotwords`) inserted the wake word
“Miko” twice, whereas transcription of the same recording without hints did not contain it.
Adjust recognition so that hints alone cannot cause unaddressed speech to be accepted.
Verify that genuine wake words and voice commands remain reliably recognized.

## 💡 Google Calendar and Tasks: spoken reminders

Idea confirmed by the user on November 15, 2026.

- Leave voice creation and editing of events or tasks as a separately agreed enhancement.
- In the distributable package, keep the backend running and synchronizing sources while the window
  is minimized or hidden in the notification area. Build on existing voice playback and
  [automatic Windows delivery](docs/calendar-and-weather.md#reminders). Reminders while the computer
  is powered off are outside this proposal.

## 💡 Voice control of Mika settings

Proposal from December 9, 2026. Allow common settings changes through natural spoken and typed
requests. Build on [flexible local commands](docs/conversation.md#flexible-local-commands-through-the-model).
The model selects the intended action and its parameters. Mika validates, saves and confirms the
change after it succeeds.

- **Settings catalog.** Share the definition between the form and local tools. For each setting,
  describe its purpose, type, permitted values or how to fetch current choices, and allowed
  operations. Expose all explicitly allowed settings through one tool for discovery and one for
  changes. Give the model only the relevant part of the catalog. Keep sensitive values, internal
  options and direct access to the configuration file outside the interface.
- **Switching conversation models.** Choose from currently available models and ask when more than
  one matches. Apply the provider and model change from the next question in the same conversation.
  Preserve the existing confirmation before sending context to a cloud provider. Add an exact
  local switching command that also works with a model that lacks tool support.
  [Selecting a provider and model](docs/model-providers.md#selecting-a-provider-and-model)
- **MCP interface.** Build the first version on Mika's local tools. If external assistants need
  to make changes, consider MCP as another interface over the same catalog and rules.
- **Shared settings changes.** Use the same validation, save and interface refresh path for manual
  and voice changes. Validate and save related values together to prevent a partial change if one
  value fails.
- **Start with appearance.** Begin with theme and color, for example “Mika, make it turquoise.”
  Apply the saved change immediately in the open window. Then use the same path for LLM switching.
  [Application appearance](docs/settings.md#appearance)

## 💡 Music: saved links to tracks and playlists

In the music player’s **Open** menu, support saving and opening links to specific YouTube Music
playlists, followed by SoundCloud tracks and playlists. Open the links in the signed-in browser
and use the available Windows media session for playback controls.

## 💡 Camera: presence, greetings and visual analysis

Ideas confirmed by the user on November 13, 2026. The user has an EMEET PIXY Dual-Camera PTZ 4K Webcam.

- Later use presence to time ordinary reminders and Mika's initiative. Handle time-critical reminders separately and let users set whether Mika can initiate contact.
- Consider adding short video. Before designing it, verify support in the selected service or model, limits and possible frame selection.
- Check separately whether PIXY exposes the tracked person's position or a second video input.
- Obtain actual PIXY motor angles during built-in tracking, including in front of a white wall.
  DirectShow and Windows Kernel Streaming returned fixed values even while the camera visibly moved.
  The vendor command `CMD_GET_MOTOR_POS` with header `09 63 01 02` returned a two-byte response
  without an angle for each axis on the wired PIXY in tracking mode. EMEET STUDIO expects data for
  two angles. Check model and firmware support for built-in tracking. Mika can already control both
  axes on the physical wired PIXY through UVC based on face position.
  [EMEET HID command table](https://raw.githubusercontent.com/LarsArtmann/emeet-pixyd/master/tools/emhid/cmdtable.json)
- Account for the PTZ camera's orientation if the avatar later follows the user with its eyes and head.

## 💡 Interacting with the avatar on Quest

Quest already detects head strokes, high fives and body areas selected by pointing.
Build on [mixed reality controls](docs/avatar.md#mixed-reality-controls). Let users assign
multiple **gesture and body area** pairs to a single event reaction. For example, stroking
the head and poking a shoulder could trigger different animations and lines. Distinguish
a slow stroke along a surface, a fingertip briefly approaching and an open-palm slap.
Keep the option to offer a hand before a high five. For guiding limbs and adjusting poses
later, consider inverse kinematics with joint limits.

## 💡 Local OpenEuroLLM model for Czech

Idea from December 9, 2026. The goal is short response times for Czech conversation on the
current computer with 16 GB of RAM. Larger tested models were too slow, and smaller ones made
Czech errors. OpenEuroLLM includes Czech in pretraining and in some instruction-tuned variants.
If the project publishes a smaller conversation model, check whether its Czech remains usable
with lower memory requirements and faster responses.
[Prelude model card](https://huggingface.co/openeurollm/prelude-base)

When a suitable quantized conversation model becomes available for Ollama, compare it with
previous models at the same 4,096-token context length. Try instruction-tuned Prelude 9B in
`Q4_K_M` as a reference if a working chat template is available. Measure time to first response
and peak RAM and VRAM while transcription and speech synthesis run. Check how much RAM remains
for programs Mika launches. Evaluate naturalness, grammatical gender and variable preservation
in Czech lines.
[Local model diagnostics](docs/experiments.md#experiment-local-llm-for-lines-and-conversation) ·
[Instruction-tuned variants](https://huggingface.co/openeurollm/Prelude-9B-EU-Synthetic-SFT)

## 💡 Mobile app

Mika on Windows will remain the main place for conversations, projects, AI models and task
scheduling. An Android companion app will let users continue work away from the computer,
share selected data from watches and other apps with Mika and see a dancing 3D Mika offline.

Offer installation from an APK. Adapt the existing web interface for touch and use Android
features for sharing, notifications, background work, music and Health Connect. The choice
of development environment remains open. Follow the [project’s platform priorities](README.md)
of Windows and Android. Consider Linux later. Avoid deliberately blocking Apple devices.
Development and preparation for Apple support remain outside the plan unless circumstances
change significantly.

### First prototypes

1. **Dancing to YouTube Music.** On a Google Pixel 7a, check whether beat data is available
   during background playback through the speaker and Bluetooth headphones. Use the results
   to choose a beat analysis method.
2. **Watch data transfer.** With a Google Pixel 7a and Amazfit Active, trace one sleep record
   through Zepp and Health Connect into Mika’s daily briefing. Try turning on the PC only in
   the afternoon. Check step and workout availability too.
3. **Connecting to the PC.** Pair the phone at home, resume the same conversation over cellular
   data and Tailscale, and deliver a queued note exactly once after a connection outage.

Pixel and Amazfit are the initial test devices. Determine support from available APIs, permissions
and actual data. Isolate device-specific adjustments from shared logic so people can use the app
with other phones and watches.

### First release

- **Home screen.** Show connection status, the next reminder and the latest conversation.
  Provide a prominent microphone button and a quick way to save a note from the phone’s home screen.
- **Conversations and projects.** Continue the same conversation on PC and phone. Support typing,
  voice questions and reading answers through headphones. Let users switch output between PC
  and phone, stop playback and repeat the last reply.
- **Share to Mika.** Accept links, selected text, images and PDFs from the Android share menu.
  Allow an instruction, a target conversation or project, or saving the item to an inbox for later.
  Handle voice notes and photos captured directly in Mika the same way.
- **Today.** Combine calendar, tasks and weather for a selected location with reminders, scheduled
  AI task results and authorized watch summaries. Offer to read the overview aloud.
- **Notifications.** Snooze, complete or reply to a reminder. Sync read and completion status
  with the PC. Let users open the related conversation from an AI task result.
- **Watch and avatar.** Include steps, sleep and workouts where available. During conversation,
  show Mika’s portrait with expressions and gestures. Start a full-screen dance to phone music
  with one tap. Define player support based on the prototype.

### Connectivity, pairing and offline use

- **At home and away.** Connect directly to the PC on the home network. Start with Tailscale for
  remote access. Allow local and remote addresses for the same PC. Use the same HTTPS interface
  on both networks. Users may choose another VPN or secure tunnel that makes the PC reachable.
  Retain pairing after verifying PC identity when changing providers. Test switching from home
  Wi-Fi to cellular data during a conversation.
- **Pairing.** Build on [Quest pairing](docs/avatar.md#mika-on-meta-quest-3s). Display a short-lived,
  single-use QR code on the PC. Bind the phone to a specific user and isolate each person’s data
  and permissions. Let the PC revoke an old phone’s access and pair a new one with the same user.
- **Connection loss.** Show the last sync time and pending items. Queue notes, attachments and
  authorized watch summaries in encrypted local storage. After reconnecting, deliver only items
  still awaiting acknowledgment, even after a phone restart. Resending an item must never create
  a duplicate. For immediate commands such as switching off a light, report that the PC is
  unavailable right away and prevent delayed execution.
- **Offline reminders.** Deliver new reminders created on the phone and previously synced reminders
  locally. Sync snoozes and completions when connected. Verify that reconnecting repeatedly cannot
  trigger a completed reminder again. Live conversations with a PC model, remote control and
  scheduled AI tasks require Mika to be running and reachable on the PC.

### 3D Mika and phone music

The primary scenario uses **YouTube Music Premium** on the phone. The user starts a playlist,
switches to Mika and taps **Dance**. The original app continues playback. The phone analyzes
rhythm and energy locally and renders the full avatar. Dancing should work with headphones
and the PC off. SoundCloud and Spotify have lower priority. Offer PC music and local MP3s as
optional sources. The PC remains the main music source for Quest.

1. Try [Visualizer](https://developer.android.com/reference/android/media/audiofx/Visualizer)
   and [AudioPlaybackCapture](https://developer.android.com/media/platform/av-capture).
   Premium background playback alone does not guarantee a signal for analysis. For each app,
   check signal quality, behavior on pause and track changes and how closely Mika’s steps match
   the audible beat. Measure Bluetooth latency. Show the reason for a missing signal when known.
   Offer the microphone for music in the room only when explicitly enabled. Keep automatic
   microphone switching off when listening through headphones.
2. Build on [shared animations](web/avatar-performance.mjs) and [Quest dancing](web/quest-dance.mjs).
   Reuse the VRM model, facial expressions, lip sync, gestures and dance moves. For optional PC
   input, transmit rhythm and energy data and render the avatar on the phone.
3. At rest, hold a pose with occasional brief movements. Stop rendering and dance analysis when
   the avatar is hidden while reading chat, the user switches apps or the phone locks.

### Ideas for later releases

- **Remote control.** Pause music on the PC and control authorized home devices through Mika’s
  existing Home Assistant integration.
- **Watches.** Start with **Snooze**, **Done** and **Play on phone** notification actions.
  Depending on watch OS capabilities, consider recording a short voice note on the wrist.
- **Calendars and location.** Extend the Google integration with selected phone-only calendars
  and the ability to create a reminder from an event. Turn a location shared from a map into
  an arrival reminder that the phone can deliver offline.
- **Event reactions.** Let users configure reactions to arriving home, connecting headphones
  or receiving a sleep record. Route notifications to the phone based on Home Assistant presence
  and offer a summary on return. Keep voice commands editable in event reactions.

### Possible later optimization

Defer battery and performance measurements until a possible optimization phase after the first
release. With identical brightness, music and audio output, compare three half-hour runs using
a static avatar and dancing at 20 and 30 frames per second. Compare extra energy use against
the static avatar, heat buildup and smoothness near the end of each run. Try 20 frames per second
for the speaking portrait. If performance falls, consider reducing 3D resolution first, then
the frame rate.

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

## 💡 Extensions to the interactive visual workspace

- Let the avatar look at an object and point to it. Adjust the gesture to the object’s location,
  Mika’s position in the corner and the camera framing.
- Offer an option to open a visualization automatically based on the conversation topic.
- Add views for documents, charts, music, images and weather reports as needed.
- Decide how to use the manual astronomy scene, for example for a narrated tour of the solar
  system or an explanation of Earth's magnetic field.
- Consider using individual Jarvis rings to show CPU, GPU and memory usage.
  See the [ring layout at 0:21](https://www.youtube.com/watch?v=mSBn5UU6Y38&t=21s).

## 💡 Relevant long-term memory extensions

- Evaluate semantic retrieval, synonyms and possible embeddings to improve relevant-memory selection.
- Defer automatic memory suggestions until consent and conflict-handling rules are in place. Saving is currently explicit only.
- Keep distinguishing original messages, summaries and inferred information, including sources and age, when extending the feature.
- Build Mika's memory from its own conversations and explicitly adopted information; do not use ordinary ChatGPT history as shared history or an automatic source of topics. The user talks differently and about different things with each assistant.

## 💡 Extensions to spontaneous remarks

- Optionally generate new variants occasionally through an LLM.
- Consider swaying or dancing accompaniment.
- For musical humming, consider separate short character audio assets; do not permanently retain generated replies or audio history.
- Require an appropriate data source for factual remarks. For weather remarks, use the data shown in the Today panel when it is available for the location in use.

## 💡 Extensions to dancing to live music

Implemented features, individual movements and the in-place dance decision are documented in [Completed dance features and movements](docs/music-and-dance.md#completed-dance-features-and-movements). Only further work remains here:

- Improve rhythm tracking, especially dense syncopation and half/double-time ambiguity.
- Consider steps and full-leg lifts only as separate complex animations outside ordinary dancing in place.
- Add a configurable timing offset between motion and audible music, including Bluetooth headphones.
- Detect the first beat within uploaded dance clips; currently the first authored beat is assumed at time zero.
- Improve irregular clip coverage in experimental motion-based BPM estimation; weak suggestions are not confirmed BPM.
- Implement native Linux capture through [PulseAudio](https://wiki.freedesktop.org/Software/PulseAudio/) or [PipeWire](https://pipewire.org/) monitors; the provider registry is ready but no Linux source works yet.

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

## 💡 Watch data synchronization

**Watch → manufacturer’s app → Health Connect → mobile Mika → Mika on PC.** Integrate the transfer
into the [mobile app](#-mobile-app). For Amazfit watches, verify which data Zepp writes to
Health Connect and how long it takes to appear after the watch syncs.

- **Daily briefing.** In the morning, show sleep duration, wake time and a comparison with a typical
  week. During the day, show steps, distance and progress toward a personal goal. For workouts,
  summarize type, count and duration by day and compare weeks. Add heart rate later according
  to availability and usefulness.
- **Data availability.** Show the source and last update time for each value. Distinguish missing
  records from zero values. Use Health Connect aggregates with source priorities for steps and
  sleep to avoid counting overlapping phone and watch measurements twice.
- **Synchronization.** Read changes in the background where Android permits and catch up when
  the app opens. Handle delays, corrections and device replacements. Assign late sleep records
  to the correct day and refresh the briefing. For missing data, consider direct integration
  with the manufacturer, such as Zepp OS for Amazfit.
- **Privacy.** Let each user choose which data the phone may read and which summaries it may send
  to the PC. Process summaries locally by default. Require separate consent to send data to an
  online model. Revoking permission must also stop queued transfers.

## 💡 Retain dictation between work window sessions

This extends the original November 20, 2026 proposal.

- Design a retention period and explicit deletion for saved text.
- Preserve the last dictation after the work window closes and offer to resume it or start a new one.

## 💡 Development tasks with VS Code editor context

- Use the VS Code extension API to include the active file, code selection or error.
  Account for unsaved edits and select the correct window.
  [VS Code API](https://code.visualstudio.com/api/references/vscode-api)
- Explore opening the session in the VS Code extension panel, opening diffs for a specific
  task and prefilling the prompt in the selected agent’s panel.
  [Claude Code in VS Code](https://code.claude.com/docs/en/vs-code)

## 💡 Knowledge: overviews and links in chat

- **Notes in chat.** Link from a reply to the specific entry found in on-demand Memory.
- **Overviews in chat.** Use the question to search help (the README, topics in `docs/` and the
  Future plans tab) and saved memories where applicable. Show the overview as a regular model reply
  in Markdown with links to the sources actually used. Design buttons once the useful actions are clear.

## ✔️ Mika’s interactive visual workspace

Approved on December 22, 2026. All eight stages are complete. See
[Extensions to the interactive visual workspace](#-extensions-to-the-interactive-visual-workspace)
for further ideas. The [interactive visual workspace](docs/avatar.md#interactive-visual-workspace)
guide covers controls, examples and optional map installation.
[Last30days](docs/model-providers.md#last30days-recent-public-discussions) covers standalone research and its sources.

## ❌ 3D avatar environment

Idea recorded November 10, 2026. Defer implementation until the design has been worked out.

Expanded following discussion with the user on November 10, 2026. Two types of 3D environment are under consideration; the specific appearance, scope and implementation order remain deferred.

- **Outdoor environment:** a skybox (six cube textures) or 360° panorama combined with a real, large floor or terrain that receives the character's shadow. A panorama alone is not a spatial surface and provides no nearby-object parallax when the camera moves; it is not preferred as the sole environment.
- Hide the terrain-to-panorama transition using sufficiently large terrain, matched colors and horizon, fog, or distant hills and vegetation. Constrain the camera so terrain edges, views underneath it and other distracting transitions remain hidden.
- **Indoor environment:** a real, larger room, such as a box with inward-visible walls, a floor, ceiling and objects inside. Individual surfaces can have separate geometry and materials. Reserve enough clear space around Mika for arms, bows, dancing and other animations so she does not pass through furniture.
- Room geometry alone does not provide collisions. Automatically preventing the character from passing through objects would be a separate enhancement; initially plan safe furniture placement based on animation reach and camera constraints against passing through walls and floors.
- Build environments directly in [Three.js](https://threejs.org/) or prepare them in [Blender](https://github.com/blender/blender) and export as glTF/GLB; load the scene separately from the VRM avatar. Verify supported materials, baking procedural materials into textures, and limitations of light and World environment export; do not assume the appearance will match a Blender render.
- Separate the visible background from lighting and reflections. Design appropriate camera behavior, lights and animation space for each environment; consider fixed room lighting instead of the current camera-following light direction, and verify consistency with the character's MToon materials.
- Retain the current simple presentation, optionally with solid-color or gradient backgrounds. Assess chat readability, portrait and full-body framing, the shadow under the feet, asset sizes and performance impact.
- Store environment selection and editable parameters in `.local/config.json` with distribution defaults in `config.defaults.json`; preserve user changes and explicit empty values. Keep images, textures, models and the environment catalog separate from application code so content changes do not require code changes.

## ❌ Additional local LLM providers

In **Settings → AI model and chat (LLM)**, offer more options for running models locally
alongside [Ollama](https://github.com/ollama/ollama).

- **llama.cpp** through its local HTTP server, `llama-server`.
  [Server documentation](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md).
- **LM Studio** through its local API server.
  [Server documentation](https://lmstudio.ai/docs/developer/core/server).

Evaluate a common OpenAI-compatible interface for model listing and streaming chat. Verify that
replies can be canceled and expose tools such as web search and local commands according to each
model's capabilities. Default to a local address and operation without another subscription.

## ❌ Additional online LLM providers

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

## ❌ Additional bones and custom expressions in VRMA animations

Deferred by agreement on November 6, 2026; do not implement now.

- List actually animated bones/expressions in a clip and compare them with the selected avatar.
- Distinguish supported, missing and not-yet-played tracks; a bone being present in a file does not mean it is animated.
- Investigate cat-ear or tail motion, which may use custom bones/expressions rather than the standard humanoid rig.
- Consider simple per-model custom bone/expression mapping; automatic accessory recognition is not a prerequisite.
- Safely skip missing target bones/expressions and play the rest; clearly report when no usable motion remains.
- Consider expression-only VRMA, currently rejected by the importer without humanoid rotation tracks.
- Preserve the priority of lip sync, blinking and the app's own expressions if file expressions are added.

## ❌ Small application core and optional voice components

Further work was deferred by agreement on December 14, 2026. The Piper base and separate management
of Whisper and XTTS are available. Mika currently uses ElevenLabs for everyday speech.

- Measure downloads, installed size and temporary disk usage when disk space becomes an
  issue or when preparing a release. Account for caches and hard links shared across folders.

The [distributable Windows application and desktop companion](#-distributable-windows-application-and-desktop-companion)
task covers the standalone installer and clean-machine verification.

## ❌ Configurable transitions between animations and poses

Idea noted November 6, 2026; deferred by agreement, do not implement now.

- Consider separate fade-in/fade-out durations per animation, plus hold duration for static poses.
- Distinguish blending inside the clip timeline from a separate transition into its starting pose before playing
  the full clip, and a return transition afterwards.
- Preserve current individual built-in gesture transitions and automatic interruption smoothing until shared controls are designed.
- Longer in-clip fades can suppress movement at the start/end; handle short clips and explain effects on overall duration.
- Interpolation alone does not prevent limb collisions or foot-floor problems; prepare complex transitions/intermediate poses in Blender.

## ❌ Camera gesture controls

An interesting idea, rejected by the user on November 17, 2026; do not implement. The original proposal included waving to address Mika and raising a palm to stop speech playback. The user gestures during ordinary conversation and prefers disabling gesture controls; the risk of accidental activation outweighs the benefit. This decision concerns controlling Mika through camera-detected gestures, rather than animated avatar gestures, presence detection or explicitly taking a photo. PIXY's built-in gesture controls are a separate camera feature. Hand controls in [mixed reality on Quest](docs/avatar.md#mixed-reality-controls) use the headset’s hand tracking.

## ❌ MMD support alongside VRM

Support for [MikuMikuDance (MMD)](https://sites.google.com/view/vpvp/) formats is not currently planned or required for further development; assess any integration separately.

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

## ❌ SearXNG as an additional web search provider

Add [SearXNG](https://github.com/searxng/searxng) to the existing selection under **Settings → AI model and chat (LLM) →
Web search**. When selected, show an address field for a self-hosted instance with the JSON API
enabled. It can run on the same computer or home network without exposing a port to the internet.

Send queries to `/search` with `format=json` and reuse the current `web_search` tool, source display
and error reporting. Users can select one search provider for their local model.
[SearXNG JSON API documentation](https://docs.searxng.org/dev/search_api.html).

## ❌ Third local speech model alongside Piper and XTTS

Choosing another general-purpose model alongside [Piper](https://github.com/OHF-Voice/piper1-gpl)
and [XTTS-v2](https://huggingface.co/coqui/XTTS-v2) remains deferred.

The November 9, 2026 idea remains deferred. As of December 9, the preferred candidate for later
testing is [OmniVoice GGUF in VoiceStudio](https://github.com/debpalash/VoiceStudio/blob/main/docs/engines/omnivoice-gguf.md).
The goal is multilingual local TTS with usable Czech voices, low VRAM use and short conversation
latency. Run synthesis on an RTX 3070 with 8 GB of VRAM through Vulkan. Mika currently uses
[ElevenLabs](https://elevenlabs.io/) for this purpose.

Candidate sources include [OmniVoice](https://github.com/k2-fsa/OmniVoice),
[OmniVoice GGUF weights](https://huggingface.co/Serveurperso/OmniVoice-GGUF) and the
[VoiceStudio repository](https://github.com/debpalash/VoiceStudio).

- Try `Q4_K_M` first. If voice quality or pronunciation is inadequate, compare `Q8_0` using the
  same Czech and other-language samples.
- Measure peak VRAM, time to first audio after loading and on repeat replies, and overall speed
  alongside Whisper and the avatar. Compare loading the model per request with keeping it resident.
- Use listening and measurements to decide whether to connect VoiceStudio as an optional local
  TTS service for Mika.

Among previous candidates, [Chatterbox](https://github.com/resemble-ai/chatterbox) requires checking
the specific Czech variant and its multilingual support.
[Pocket TTS Czech](https://huggingface.co/vvolhejn/pocket-tts-czech) covers Czech only.
[Supertonic 3](https://github.com/supertone-oss-archive/supertonic) runs on the CPU in VoiceStudio
and its original project is archived.

## ❌ Desktop window and icon awareness: idea for a later return

Idea recorded with the user on November 19, 2026; retain it as a thought only, without implementation now. It is deferred rather than rejected: the user prioritizes actual use and refinement of the GUI, controls and the entire settings experience before expanding the application.

- Later investigate a local map of other windows' positions and dimensions, the active window and desktop icons; account for occlusion, minimization, multiple monitors and mixed DPI. Geometry alone does not require screenshot analysis.
- Consider spatial character behavior: gaze tracking, avoiding windows and icons, pointing at an item or sitting on a window edge. Each behavior requires position rules and suitable animations; detection alone does not provide collisions or sitting.
- Keep opening items and moving windows as part of the desktop character's interactions deferred
  along with position detection. Voice commands for working with programs are covered in
  [Controlling browsers and Windows applications](#-controlling-browsers-and-windows-applications).

## ❌ Living picture: composition, camera and video

Deferred by agreement on December 14, 2026, with no scheduled date.

- Add a living-picture mode with a camera lock that prevents orbiting, zooming, panning and
  automatic reframing. Allow editing the saved view later and configuring it for each background.
  Keep speech, expressions, gestures and optional double-click interactions available while locked.
- Allow users to upload background videos alongside existing images. The idea was recorded on
  November 15, 2026. For the first version, consider short videos in supported formats such as
  MP4 or WebM, playing automatically in a muted loop, with Mika in front and an optional static
  frame. Extend the library, upload validation, storage and backups. Design size limits and serve
  video in chunks without loading the whole file into memory. Handle unsupported videos, playback
  errors and pausing when the view is hidden. Check the effect on performance and backup size.
  Evaluate automatic conversion and compression of arbitrary formats separately. This idea applies
  to the living picture in the app.
