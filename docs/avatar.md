# Avatar, appearance and Jarvis

[Documentation index](../README.md)

## Mika on Meta Quest 3S

Mika runs on your PC. You can listen to PC audio and use the headset microphone in Quest Browser
even before entering mixed reality (MR). In MR, the selected VRM avatar appears in your room.
If the PC uses the system avatar, Quest uses the last VRM model.

### First connection

1. Connect the PC and Quest to the same trusted home network. Start Mika on the PC and keep
   her window open. Building the page requires Node.js and the project dependencies (`npm ci`).
2. In **Settings → VR headset** below Microphone, select your network adapter’s address.
   Click **Enable local pairing**. If Windows Firewall prompts you, allow the connection on
   the private network. Settings shows the HTTPS address, certificate fingerprint and eight-digit code.
3. Open that address in Quest Browser. Mika uses a self-signed certificate. When prompted,
   check the address and SHA-256 fingerprint against the PC settings. The browser may ask
   you to confirm the exception again.
4. Enter the code to pair the headset. Mika and Quest Browser save the pairing. Next time,
   open the same address. You can reserve the PC’s IP address on your router. If you change
   headsets or addresses, clear browser data or get locked out after five incorrect attempts,
   select **Forget headset and disable connection** and pair again.
5. For MR, choose a VRM on the PC and enter mixed reality on Quest. Allow spatial access if
   the browser asks. Audio continues to work if the model fails to load.

### Audio and microphone

Both options default to off. You can switch each one independently while connected.

- **Speakers** stream the default Windows output, including Mika’s voice, music and notifications.
  Playback continues on the PC. Protected content and apps using a separate output may be missing.
  A paired Quest receives audio directly from Mika over HTTPS on your home network. Stereo at
  48 kHz uses about 3.1 Mb/s. If the headset browser lacks direct audio processing support,
  Mika uses WebRTC through the PC page. Tap the Quest page if the browser suspends playback.
- **Audio stability** — Adjust the direct PCM stream during playback in **Settings → VR headset**
  on the PC. **PCM audio reserve** (50–1000 ms, default 200 ms) sets how much audio Quest buffers
  at startup and after a dropout. A smaller reserve reduces latency and increases dropout risk.
  Set **PCM queue limit** (60–1200 ms, default 250 ms) at least 10 ms above the reserve.
  When the queue exceeds the limit, Quest skips older audio to restore the reserve and briefly
  crossfades the two segments. A longer interruption may cause a pause and a short skip.
  Network and headset output latency add to queue time. The WebRTC fallback keeps a reserve
  of 160–450 ms on the PC.
  In **Settings → VR headset**, **PCM** indicates direct playback and **WebRTC** the fallback.
  The panel shows playback dropouts, how many involved buffer overflow, the longest gap between
  deliveries and the current reserve. Smooth playback averages about 1,000 ms of audio received
  per second. Silence in the source audio does not count as a dropout.
- **PCM dropout diagnostics** — Direct connections automatically log timing data on the PC in
  `logs/quest-audio.jsonl`, with a 16 MB limit and two older copies. Only timing and diagnostic
  data are saved. Use the connection number (`stream`) and block sequence to match the two devices.
  Each `pc` row lists the sequence number, samples per channel, capture time since measurement
  began in µs, PortAudio status, wait time before writing and write duration in µs.
  A separate Mika process serves HTTPS and sends direct audio. The initial connection record
  identifies it by `senderPid`. If the connection ends during a write, `failedWrite` identifies
  the unfinished block, with `waitUs` and `writeUs` giving wait and write times in µs.
  With `isolated: true`, Windows capture runs in another process. The seventh value in `pc`
  measures the time in µs from capture to server receipt, included in the wait time.
  `dropped` counts blocks discarded from the PC queue. Each entry in `arrivals` gives the block
  sequence, browser arrival time in µs and audio clock position in samples at player handoff.
  Compare intervals between blocks because each device uses its own clock.
  In `quest`, check the minimum reserve in samples per channel (`minimum`, −1 while waiting),
  the last time the buffer ran dry (`underrunFrame`) and speed correction (`speedPpm`,
  where 10,000 means 1% faster). Gaps in `report` numbers may indicate missing diagnostics.
  Measurements end at the browser player. `skippedFrames` counts all samples skipped per channel
  since playback started.
- **Microphone** requires permission in Quest Browser. With speech recognition enabled, Mika
  listens through the headset using the commands configured on the PC. Disconnecting restores
  the previous mode. Manual recording uses the new source the next time the microphone connects.
  For questions with your left hand or controller, enable the language model and speech synthesis
  on the PC and select a voice and model.
  For each question, Mika reads the current model and web search settings from the PC. She builds
  the query as on the PC, including its local time and time zone. Unless you specify another
  location, she uses the default town or address from your profile. Browser location is unused
  in this mode.
  Home Assistant, calendar, memory and reminders use the same PC settings as web chat.
  For voice commands, Quest reads the current confirmation even when the command is omitted
  from history. Drafting a development task requires the editor on the PC.
- The connection uses a private network address, HTTPS and direct WebRTC between devices.
  Your router must allow TCP on port 8766 and direct UDP traffic between the devices.
  Check client isolation on Wi-Fi extenders. The page tries to reconnect after an interruption.
- Closing the Quest page ends streaming. Leaving MR returns you to the audio page.
  Mika stores connection settings, the certificate and credentials in `.local/quest/`.

### Mixed reality controls

- **Place Mika** — Enable hand tracking on Quest and allow it in the browser. Point your right
  hand at the floor and pinch your thumb and index finger over the green ring. Mika turns to face
  you. A blue ring appears when you point at her feet or the floor within 39 cm of its center.
  Point elsewhere to hide the ring. Away from Mika and the ring, the ray disappears and pinching
  has no effect.
- **Move** — Aim inside the blue ring with your right hand and hold a pinch. Mika follows the ray
  along the floor. The grab point stays under the ray even when you pass over her body. Release
  to place her. If you release off the floor or Quest loses hand tracking, Mika returns to her
  original position. Height and orientation stay fixed.
- **Rotate** — Grab the blue rim with your right hand and move sideways. Moving 20 cm turns Mika
  a quarter turn. A yellow dot indicates her heading. Her height stays fixed.
- **Click Mika** — Point your right hand at her and briefly pinch. A dot shows the approximate
  hit position. The pinch selects the same body area as a PC double-click. The ring takes
  precedence at her feet. Up close, the ray disappears and you can touch Mika directly.
- **Controllers** — Use the right trigger to place or click Mika. Hold it inside the ring to drag
  or on the rim to rotate by moving the controller sideways. The left trigger records speech.
- **Stroke the head** — Move your palm or fingers about 7 cm across the top of Mika’s head.
  The distance scales with the model. Mika smiles. Move your hand away before the next stroke.
- **High five** — Raise an open hand near Mika with your fingers pointing up. When her hands
  are free, she briefly offers the opposite palm. Give her a high five with an open palm and
  she nods. Contact points depend on the selected model’s skeleton and proportions.
- **Custom reactions** — In **Settings → Event reactions**, select a double-click area,
  **Quest · Stroke the head** or **Quest · High five** for an enabled reaction. Assign a line
  or animation. The option for clicking anywhere on the avatar works with hands and controllers.
  The headset detects gestures locally and sends only the gesture type or hit area to the PC.
  Your reaction plays in the headset. Touch pauses while recording a question or speaking a reply.
- **Gaze and avatar** — Mika tracks headset position according to the gaze settings. Quest checks
  the PC for VRM changes every five seconds and loads the replacement at the same position.
  Even with Jarvis active on the PC, you can select, add or delete a Quest model under
  **Settings → Avatar**. Adjust gaze, expressions and idle motion under **Avatar - animations**.
  Switching the PC to Avatar mode shows the same model as Quest.
- **Voice** — With the microphone on, you can speak continuously. Once you place Mika,
  hold the left trigger or pinch and hold with your left hand away from the avatar to ask a
  single question. A red dot indicates recording. Release to submit. Continuous command audio to the PC pauses during recording. Mika plays her answer
  directly in the headset.
- **Dancing** — Enable music analysis and dancing on the PC. For music from another application,
  select **Computer audio through Windows (WASAPI)** and the default system output. During direct
  streaming to Quest, speakers and analysis share one Windows input. Toggle either independently
  in any order. For music in the room, select the microphone. If connected, the Quest microphone
  also supplies the analysis. Quest receives beat and energy data from all analysis sources.
  Dancing works with speakers off. Keep Mika’s page open in the background when switching PC apps.
  On return, Mika resumes the current dance. In Quest, dancing continues with the menu open
  while the avatar stays visible. Mika uses the last tempo to bridge gaps of up to 1.5 seconds.
- **Reactions and reminders** — The PC handles timing, camera input and remark selection. Once
  you place the avatar with speakers enabled, the headset plays reactions. Camera images stay
  on the PC. Lip movements follow the recorded voice. A remark’s own gesture takes precedence
  over the regular speaking animation. When Mika speaks on the PC, Quest receives lip and facial
  expression data even in Jarvis mode. Lip sync works with both direct PCM and WebRTC audio.
  Remarks wait during dancing. Events return to the PC when you leave MR.
- **Animations** — Quest uses idle motion settings, gestures, expressions, thinking and speaking
  movements and animations assigned to event reactions. Changes on the PC take effect within
  a few seconds.

## Avatar

VRM/VRMA remains Mika's foundation; dancing alone is not a reason to change formats. The VRM skeleton is already driven procedurally with IK, so VRMA clips are not the only motion source. Music analysis is separate from avatar control. Remaining dance extensions are in [FUTURE_WORK.md](../FUTURE_WORK.md).

The **Ground** appearance select offers **None / Pedestal / Floor / Custom pedestal**. **Ground color**, on the right of the select, is shared by the built-in pedestal and floor. Color changes apply immediately and are saved as `avatarGroundColor`; the control is disabled for custom models to preserve their original materials and textures.

Under **Custom pedestal**, bundled models from `web/assets/grounds/catalog.json` appear alongside user uploads and cannot be deleted through the application. The distribution catalog is initially empty; add self-contained GLB files and catalog entries to extend the selection without code changes. Upload multiple GLB files with embedded textures (up to 50 MiB each and 50 models in the library), select them or delete them with confirmation. External files and URLs in models are unsupported. Models automatically scale with avatar height; at size 1, their largest horizontal dimension matches the built-in pedestal diameter. Standing height is determined by a downward ray at X=0, Z=0, rather than the highest point of the entire model, so raised edges do not affect alignment. A model without a surface at its center is not displayed and produces an error. **Pedestal size**, **Pedestal rotation (degrees)** and **Pedestal height offset** allow adjustments; height offset is a multiple of avatar height. Model selection and adjustments are shared across custom pedestals and saved as `avatarGroundModel`, `avatarGroundScale`, `avatarGroundRotation` and `avatarGroundOffset`. Uploaded models stay local and are included in backups and restoration.

The built-in low circular pedestal and wider floor with a soft edge scale with avatar height and stay under the soles without moving the character. All variants use the current lighting and receive character shadows when cast shadows are enabled; they do not provide collisions or fix sliding feet in animations. The selection is saved as `avatarGround` (`none` / `pedestal` / `floor` / `custom`), defaulting to `none`. Override the base appearance through `values.avatarGroundAppearance` in `.local/config.json`; distribution values live in `config.defaults.json`. The object contains `color` (`#RRGGBB`, used when no explicit `avatarGroundColor` is saved), `pedestalRadius`, `pedestalHeight` and `floorRadius` (dimensions as multiples of avatar height). An empty override preserves the default appearance.

Lighting and shadows were completed and accepted by the user on November 10, 2026. Further lighting expansion, separate floor-shadow controls and per-avatar settings are not currently planned; environments are a separate deferred idea in FUTURE_WORK.

### Custom avatars and selection

**Settings → Avatar - animations → Keep at most 30 FPS** reduces CPU usage by limiting avatar updates to 30 frames per second. It is enabled by default. Turning it off uses the display refresh rate. Changes apply immediately and are saved as `avatarLimitFps` in `.local/config.json`; hidden avatars remain paused in either mode.

When the window is minimized, another tab is selected or the avatar leaves the visible page area, the render loop stops completely without polling. Render buffers and shadow maps are released; the model and its textures remain ready for a quick return. This does not disable STT, TTS or audio playback. Returning restores the image without catching up on hidden time. An unfocused window keeps animating, allowing Mika to run on a second monitor. Full coverage by another application suspends rendering only if the browser reports the page as hidden; this cannot be relied on in every Firefox environment.

This applies to the PC display. When you return during a dance, Mika resumes at the current
point in the movement. [Quest](#mika-on-meta-quest-3s) renders its own view.

The **Settings → Avatar** section contains the avatar library:

1. Use **Add VRM avatars** to select one or more `.vrm` files.
2. Choose a model under **Selected avatar**. The list shows each model’s embedded VRM thumbnail or a silhouette if none is available. Other thumbnails load when you expand the list. Use the arrow keys to navigate and Enter to confirm. The server saves a successful selection.
3. Try **Wave**, **Nod** or **Test gestures and expressions**. The roughly seven-second test runs a smiling right-hand
   wave, a neutral left-hand wave and a nod. Play a voice sample to test lip movement.
4. **Delete selected avatar** removes a custom model and selects the fallback. Bundled models cannot be deleted.

During import and loading, the library automatically recovers missing bindings for named mouth, blink and eye shapes. If a model has no eye bones but has all four gaze directions, it enables expression eye tracking and corrects its ranges. Missing shapes can be transferred from another model in the local library only when geometry, vertex order, topology, UVs and skin weights match exactly; this lets the original Zankou use shapes from experimental expressions. Keep the repaired variant in the library as the source. Original files and backups are preserved; derived files are stored in `.local/avatar-cache/` and regenerated after changes to the library or `data/avatar-expression-aliases.json`. Model information indicates automatic repairs. Completely missing shapes on unknown geometry are not invented, and remaining limitations stay visible in the warning.

All modes support the left mouse button for rotation, right button for pan and middle button or wheel for zoom. Shift + left button is disabled.
**Rotation, zoom and pan use one shared camera state for all avatars. Rotation is shared across all four framing modes.**

Portrait framing uses one shared anatomical algorithm, with no model-name rules or individual tuning.
It anchors the eyes at 54% of screen height from the bottom, including at saved oblique camera angles.
The default portrait distance includes three standard wheel steps of extra zoom-out (about 17% farther),
while retaining that eye line. This also applies to the height-based portrait fallback and Automatic portraits.
Eye bones provide the eye line when available; neutral vertices affected by blink expressions locate the
facial surface and eyelid region even when skin and hair share a mesh. Stray extremes are trimmed from this
region. Facial scale is the smaller of eye-to-neck height and 90% of eyelid-region width. The frame height
is at least 4.2 times that scale or 1.25 times shoulder width; its width is at least 115% of shoulder width
or 165% of eyelid-region width. Shoulder width comes from the upper-arm roots. Perspective fitting accounts
for panel aspect ratio, saved rotation and anatomical depth around the face and shoulders. Total body height,
the full hairstyle bounds and the previous extra padding for large hairstyles do not set the portrait.
Oversized hairstyles or accessories may extend outside this face-focused view. Eye bones alone, then head
and neck proportions, provide fallbacks when blink geometry is unavailable. Without usable head geometry
or shoulder bones, the previous height-based fallback remains. Automatic mode uses the same portrait.
Reload the page to apply changes to existing models; no reimport is needed.

| Framing | Zoom and pan | Animation and conversation behavior |
|---|---|---|
| **Portrait** | Temporary | The next long animation or conversation utterance restores the default portrait. |
| **Full body** | Temporary | The same actions restore the default full-body view. |
| **Free** | Saved and restored when returning to the mode or restarting. | Animations and conversation do not change framing. |
| **Automatic** | Temporary | Framing follows the situation: long animation or music uses the full body, conversation and rest use a portrait. |

A further long animation or utterance restores framing even if its type stays the same.
Rotation is retained; temporary zoom and pan hold until the next action. Switching modes discards temporary framing edits.
Switching avatars retains rotation and the shared Free position and zoom. In the other modes, temporary zoom
and pan transfer relative to the new model's preset framing, preserving the automatic head-and-shoulder fit.
Situation-driven transitions wait for an active mouse drag to end. Gestures accompanying conversation or spontaneous remarks do not count as long standalone animations.

Avatar settings provide **Minimum animation length for restoring framing** (0–3600 seconds, default 4 seconds).
This threshold also determines which long animations restore temporary framing in Portrait and Full body.
Repeats count; zero permits every actual animation, but idle alone does not trigger a reset.
The value is saved in `.local/config.json` as `avatarAutoMinDuration`.
In Automatic mode, enabled music analysis and music movement keep the full body even during silence, independently of dance intensity.
An active voice conversation, response preparation, answer playback and manual recording take priority and choose a portrait;
standby listening before an address and captured music alone do not count as conversation. A spontaneous remark does not interrupt music framing.
Smooth transitions take **2 seconds**, with a **2-second** return delay after motion ends in Automatic mode.
Full-body framing leaves room above the head and below the feet; a specific clip can still move outside the character's normal space.
**Portrait** remains the default.

**Reset position** resets the shared camera, including the front-facing angle, and clears the saved rotation and Free view for all avatars.
It keeps the selected mode: Portrait restores a portrait, Full body and Free restore the full body, and Automatic chooses framing for the current situation (full body during dancing, portrait during conversation or rest).
Resetting Automatic during a dance therefore does not jump to a portrait. **Return to rest** continues to control animations only.

`avatarCamera` in `.local/config.json` stores one shared camera `direction` and a separate `free` view (distance and target), never temporary framing.
Deleting an avatar preserves the shared camera. Only the current `direction` and `free` format is stored.
Window resizing preserves Free and temporarily edited views, while adapting default preset framing to the new dimensions.

Supported files are self-contained binary VRM 0.x and 1.0, up to 100 MiB each and 50 custom models.
`.vroid`, FBX and ordinary GLB without a VRM rig are unsupported. Textures and buffers must be embedded;
external paths or URLs are rejected. Expressions, motion quality and rendering cost depend on the model.
A failed switch keeps the previous avatar. At startup, an unreadable saved avatar triggers a fallback attempt.
Use models whose terms permit your intended use. Author and license metadata appear beside the selection.

When loading a model, Mika automatically accounts for the different axes of VRM 0.x and VRM 1.0. Built-in
gestures, the resting pose, palm orientation and procedural movements adapt to the model version, preventing
arm-lowering rotations from raising the arms on VRM 0.x. Built-in gesture exports use consistent VRMA axes
regardless of the source avatar version; imported VRMA is converted separately for the target model without
applying the correction twice.

Automatic placement centers the body horizontally and in depth using the skeleton's hips rather than the
center of the full geometry bounds. Asymmetric hair, clothing or accessories therefore do not shift the body
away from the center of default framing. Before measuring, the full hierarchy's world transforms are refreshed
after axis correction so stale bone transforms cannot inflate the bounds. Height and floor level use actual mesh vertices, including active
morphs, instead of cached bounds that may include unused morph ranges. When head and foot bones are available,
detached meshes entirely above the head plus 30% of the foot-to-head distance, or below the feet minus 20%,
are excluded from framing. This prevents misplaced eyes or stray geometry from shrinking or lowering the
visible body; excluded mesh names appear in the browser console. The meshes remain visible and their geometry
is not repaired. Without a usable head-to-foot range, all meshes contribute to framing.
Saved Free views and manual camera panning follow the framing rules above; use **Reset position** to clear them.
Both corrections run on every load, leave the original file unchanged and require no reimport; reload the page
after updating the app. They do not repair incorrect bone assignments or other defects in individual models.

Models stay local in `.local/files/`, with metadata in `avatar_models` and selection in `config.json` as `avatarModel`.
They are not sent to the LLM. Daily backups and restoration include them like attachments, without duplicating
identical content. Deleting a model does not remove older retained backups containing it.
The page loads the saved selection when opened; another already-open tab adopts it after reloading.

Verification: `python -m unittest tests.test_avatar_library`; `node tests/test_avatar_library_ui.mjs`.

Rendering is local using [Three.js](https://threejs.org/) and [three-vrm](https://github.com/pixiv/three-vrm). The bundled VRM is about 11 MB; normal use needs neither npm
nor an external 3D service. It supports portrait/full-body framing, blinking, idle motion, nodding and waving.
Disabling the avatar pauses rendering. A confirmed start phrase triggers a smiling right-hand wave.
An accepted voice question triggers a neutral left-hand wave, as does the stop phrase.
When the greeting and question arrive together, gestures play sequentially. Unaddressed speech outside an open conversation does not trigger them.
Gestures wait for local Whisper confirmation after a pause, rather than detecting a name partway through recording.
Acknowledgement gestures are independent of idle motion and emoji expression settings.
Lip movement follows the amplitude envelope of the assistant's WAV, including pauses, seeking and the sentence queue.
By default, each voice WAV starts with a configurable 125 ms of silence to let the player and audio device start, reducing clipped first words
between sentences. Original samples are not trimmed; WAV duration and lip animation include that silence.
Check the result on the actual headset. This is not phoneme-level lip sync; microphone input does not move the mouth.

Emoji and common text emoticons (`:)`, `:-(`, `;-)`, etc.) are not spoken, but remain in the chat text.
Recognized emoticons trigger smiles, sadness, anger, surprise, calm expressions or winks during playback.
Unmapped emoji are simply omitted from speech. Timing is estimated from position within the segment, not aligned to words.
An emoji-only response becomes a 1.6-second silent expression segment. Pausing or stopping clears expressions.
**Facial expressions from response emoji** is enabled by default in **Settings → Avatar - animations** and saved with the other options.

Edit mappings in **Settings → Avatar - animations → Response emoji mappings**: add space-separated emoji, choose a face and a built-in or uploaded VRMA animation, disable an entry or delete it after confirmation. Changes are saved automatically. Use the play button beside an animation to preview it directly. Defaults map 👋 to waving and 🤷 to shrugging, including skin-tone and gender variants. Gestures use approximate speech timing, run once per cue and are skipped while the avatar is occupied. Pausing stops the gesture. The user `emojiMappings` list in `.local/config.json` replaces distribution defaults in `config.defaults.json`, including an explicitly empty list.

Model `VRM1_Constraint_Twist_Sample` v1.0.1: © 2022 pixiv Inc.,
[source](https://github.com/pixiv/three-vrm/blob/dev/packages/three-vrm/examples/models/VRM1_Constraint_Twist_Sample.vrm),
[VRM 1.0 license](https://vrm.dev/licenses/1.0/). License metadata is embedded in `web/assets/avatars/avatar.vrm`.
Bundled avatars are stored in `web/assets/avatars/` and listed in `catalog.json`. Add self-contained VRM files and catalog entries to extend the selection without changing application code. The `builtin` entry remains the fallback; additional entries use stable `builtin-…` IDs. User uploads remain in the user library. Catalog license metadata is not confirmation that redistribution permissions have been reviewed.
Future default backgrounds, VRMA animations and vocal reaction recordings have reserved directories `web/assets/backgrounds/`, `web/assets/animations/` and `web/assets/sounds/`, each with an empty `catalog.json` and documentation. The catalogs are connected to runtime libraries and asset routes. Catalog-listed entries appear alongside uploads as read-only assets. Preparing and licensing the actual default content remains in `FUTURE_WORK.md`.
Library licenses are in `web/vendor/avatar.bundle.js.LEGAL.txt`.
After changing avatar sources, run `npm ci` once and `npm run build:avatar`; the app uses the prepared local bundle.

Settings/layout verification without a real browser: `node tests/test_settings_view.cjs`.
Resting arms and wave verification on the bundled rig: `node tests/test_avatar_pose.mjs`.

## Where to find avatars

User tip, November 6, 2026:
[VRoid Hub – models filtered for use by other users](https://hub.vroid.com/en/models?is_other_users_available=1&is_downloadable=1&characterization_allowed_user=everyone).
[Free VTuber Models](https://vtubeme.com/free-vrm-avatars).

[Sketchfab – models in formats other than VRM](https://sketchfab.com/3d-models/categories/characters-creatures?features=downloadable+animated&sort_by=-likeCount&cursor=cD0xMTY4).

A possible source of free avatars to try. Check each model's VRM download availability and author terms;
the filter alone does not mean every model is downloadable or unrestricted.
Add a downloaded VRM to the app's avatar library.

Applications for managing and editing avatars include:
[VTuber Maker](https://store.steampowered.com/app/1368950/VTuber_Maker/).
[VRoidStudio](https://vroid.com/en/studio).

**Settings → Application settings → Background and border** offers these background styles: **Transparent** shows a transparent background without a border, **Application default** restores the original gradient with its thin border, **Full screen** expands the conversation below the header to the full window width with a transparent avatar background, and **Image** offers a background from the local PNG/JPG/WebP library and a picture frame selector. Changes apply immediately and persist on the server; images are included in backups. The Picture frame selector offers No frame and frame 01. The decorative frame extends beyond the avatar view by the `main` element padding: 24 px above and below and 32 px on either side on desktop (+48 px in height and +64 px in width). Narrow screens use the current page padding. The picture frame does not change avatar camera framing or content layout. Images fill the view while preserving their aspect ratio and may be cropped.

## Jarvis display mode

The browser tab icon updates immediately when you switch between Avatar and Jarvis.

In **Settings → Application settings → Visualization**, choose **Avatar** or **Jarvis**. Returning to Avatar mode loads the last selected VRM model. Selecting Jarvis displays the motion command replies in the same section. Switching the conversation language opens the other saved version. Text supports the same ICU templates as event reactions. Each nonempty line is a randomly selected alternative; an empty language field means silence without fallback. For Jarvis, these texts replace the original text and vocal audio of custom events with at least one assigned animation. Skeletal animations are skipped. System events and custom events without animations use their normal reactions. Settings are saved in `.local/config.json`; distribution defaults are empty. Recognition and response selection are local, without an LLM.

When you activate Jarvis, a point lights up in the center. Over two seconds, concentric rings
with scale markings appear from the outside in. The center shows the uppercase letters of
`assistantName` separated by dots, for example M.I.K.A or J.A.R.V.I.S. Leave the name empty
to keep the center clear. The layers turn slowly in different directions. With reduced motion,
the entire design appears immediately and stays still.

Mika’s voice creates a glow and thin expanding circles. When her voice trails off, they hold
their brightness briefly and fade over about a second. The voice spectrum extends upward
and responds immediately. The microphone spectrum extends downward from the same axis,
one sixth of the way up the display. The analyzer spans about a third of the ring diameter.
Both spectra can appear together. Jarvis uses the existing microphone and voice output, including
streamed playback. It follows the app palette, reduced motion, frame rate limit and resource saving mode.

The design draws on [concentric rings in the first three seconds](https://www.youtube.com/watch?v=mSBn5UU6Y38)
and the [frequency spectrum at 0:08–0:10](https://www.youtube.com/watch?v=ABKOTtNqwUs&t=8s).

## Interactive visual workspace

Open **Knowledge map**, **World map** or **Astronomy** from the main toolbar. Mika or Jarvis
shrinks into a corner over the active view. Drag the handle to move the miniature. Mika saves
its relative position. Move a portrait at least five pixels above the bottom edge to see the
full figure temporarily. Closing the view restores the usual framing.

Opening a view replaces the previous one. Controls appear at the top left. Use the close
icon at the top right or click the highlighted toolbar button again to return to Mika or Jarvis.
The knowledge map and Astronomy have a reset icon beside the close button. The **Settings**
gear in Astronomy opens a floating window. The world map uses God's Eye View controls inside the map.

The workspace uses the avatar area and background. Side panels retain their layout in app,
picture, full-screen and transparent modes. In full screen, the view extends behind the panels
and header. Its controls remain accessible in the center below the header.

Mika stays where you placed her when switching views, initially at the bottom left. Conversation
and speech continue. The view stays open when Mika finishes speaking or the topic changes.
In [desktop companion mode](desktop.md), the same window expands and returns to its previous
position when you close the view.

### Controls during a conversation

Speak or type map commands. To interrupt with a voice command while Mika speaks, enable
simultaneous listening. Edit phrases, replies, animations and sounds in
[Event reactions](voice-reactions.md#event-reactions). For flexible requests about specific
items or places, enable local tools and choose a model with tool support.

- **“Mika, show knowledge map.”** Explore topics, memories and projects in 3D. Say “Show the
  Avatar motion topic” to focus a saved topic. See [Knowledge map, memory and projects](conversation.md#knowledge-map-memory-and-projects).
- **“Mika, show me that on the map.”** If Mika is describing Iceland, the map focuses on the
  place in the passage she is reading. Choose from a list for ambiguous names. The map toolbar
  shows any sources cited in the reply. Try this after [Last30days research](model-providers.md#last30days-recent-public-discussions).
- **“Show the next place.”** Mika finds the next location in the explanation. Moving the map
  manually pauses tracking. Ask to see a place from the narration to resume. Stopping the reply
  ends tracking and leaves the map open for exploration.
- **“Mika, close map.”** The regular view returns and Mika continues her answer.

### Optional God's Eye View world map

Run this from Mika’s project directory to install the map locally.

```powershell
.\.venv\Scripts\python.exe scripts/install_visual_tools.py world
```

The installer downloads a specific revision of [God's Eye View](https://github.com/bilawalsidhu/gods-eye-view)
and a separate Node.js 24 runtime into `.local/`. Enable online services to access the map
from the toolbar. The installer applies the security updates in `data/world_map_dependencies.patch`
and omits three dependencies used only by the upstream tests. Running it again rebuilds the map
with the same versions. Run `npm audit --prefix .local/gods-eye-view` to audit the dependencies.
The December 23, 2026 audit reported no known vulnerabilities after the fixes.

The map server starts automatically on local port 4173. Mika controls it through the documented MCP
interface over stdio and an embedded panel. The map uses public geographic data. See the map
application for data availability, age, licenses and optional keys. Closing the view detaches the panel. The map server shuts down with Mika. Switching apps or tabs preserves the view and layers.
Resource saving mode detaches the panel. The embedded map uses Mika’s voice controls and chat.
God's Eye View skips its own assistant and AI chat initialization. Manual search remains available.

#### How Mika finds places and ranks matches

**Mika searches worldwide by default.** If the map shows England and you ask for Washington,
Mika searches globally unless you explicitly ask for places nearby. The map’s own search field
uses the rules of God's Eye View.

| What you say | How Mika searches |
| --- | --- |
| “Show me the capital of the USA.” | The model supplies the capital’s name and country. The capital takes priority over other towns with the same name. |
| “Show me New York” or “Show me New York State.” | The city normally comes first. Asking for an administrative area favors a state or region. |
| “Show me Paris in Texas.” | Mika narrows the results by country and region. |
| “Show me the pyramids of Giza.” | The model supplies the landmark, town and country. The landmark takes priority over businesses with the same name. |
| “Show me Wenceslas Square 68 in Prague.” | Mika checks the street, city and house number, including slash variants. She also tries English labels when city names differ by language. |
| “Show me Washington near the center of this map.” | Mika sends Photon the center of the view and favors nearby matches. If the center is unknown, she searches globally. |

The model extracts a name and place type from a flexible command or the current passage.
Mika uses coordinates directly. A local country list includes Czech and English names,
three-letter codes and coordinates from Natural Earth and tzdata.

For other places, Mika compares Photon/OpenStreetMap and GeoNames/Open-Meteo. For common names,
she also applies the God's Eye View name and region filter to Photon results. Ranking takes
account of place type, prominence and available population figures. When sources use different
administrative suffixes, Mika also compares coordinates. The order can change if a source is down.
The menu above the map shows the current match. Selecting another immediately moves the map.

For large sites, the labels assigned to individual points matter. In a December 25, 2026 test,
the Czech query “pyramidy v Gíze” led inside the complex. “Pyramids of Giza, Giza, Egypt” selected
a viewpoint. For a particular structure, try “Show me the Great Pyramid of Giza.”

**Where to edit the rules**

- [Model instructions](../data/local_tools.json) describe the map tool, place type (`placeType`)
  and nearby search (`nearView`). [Narration instructions](../data/visual_workspace.json) determine
  how Mika selects a place from a reply.
- [Mika’s search](../mika/world_map.py) prepares queries, checks addresses, ranks results and removes
  duplicates. The [God's Eye View integration](../scripts/world-map-search.mjs) reuses the Photon response.
  The [country list](../data/world_map_countries.json) holds names, codes and country centers.
- [Map controls](../web/world-map.mjs) pass the view center for nearby searches and display alternatives.
  [Search tests](../tests/test_visual_workspace.py) cover ranking and addresses.

#### Map controls and Mika’s reactions

By default, Mika says “Here's the map” when the map confirms a place requested through the model. Edit the line
and animation under **Event reactions → Visualization - world map**. Opening the world map
without a place name uses the same reaction.

When you ask during narration, Mika processes the current passage separately and focuses on the
place if the context is clear. Zoom with the wheel or voice commands. The built-in panels include
**Data Layers** for layers and filters, **Visual** for appearance and map sources, and
**Provider Settings** (POWER UP) for keys. Mika enables an available layer automatically when
showing a place associated with a specific object or phenomenon.

Mika stores provider keys in a local file protected by Windows DPAPI. Saving restarts the server
and restores the last view. The browser uses Google Maps, Cesium ion and Mapillary keys directly
as designed by the providers. Layers that require a missing key stay unavailable. Layers with
public alternatives remain usable. Data origin, age and availability vary by provider.

Mika’s MIT license permits commercial use of its code. The optional God's Eye View installation
is intended for local, personal, noncommercial use in its current form. Mika downloads it directly
from its author. Mika’s public distribution includes the integration and dependency patch.
The map code uses the MIT license. See `LICENSE`, `DATA_SOURCES.md` and `THIRD_PARTY_NOTICES.md`
in the installation for asset and data terms. npm installs dependencies from the pinned lockfile.
Bundling the installation would require preserving their licenses, including MPL 2.0 and LGPL 3.0
where applicable. Keep attribution visible. TeleGeography submarine cables and Bhote Koshi
event imagery have noncommercial licenses. For commercial use, obtain the relevant permissions
or exclude restricted sources and services. Users supply their own API keys. Providers may
require registration, impose quotas or charge for use. Photon is a public geocoder with no
availability guarantee. The free Open-Meteo API is for noncommercial use. Mika caches repeated
geocoding results in memory and limits new queries per instance to one per second per service.
See [Photon](https://github.com/komoot/photon), [Open-Meteo](https://open-meteo.com/en/terms) and
[God's Eye View data sources](https://github.com/bilawalsidhu/gods-eye-view/blob/d2e5075e7addbf9214132bcb3e42492659576121/DATA_SOURCES.md).

### Astronomy views

Open **Astronomy** and choose **Earth** or **Sun** in Settings. From Earth, toggle the magnetic
field, satellites and solar system independently. The Sun view shows the whole solar system
and has no further options. Earth retains its layers when you switch tabs. Mika saves the tab
and its layers across sessions. Open and control Astronomy manually for now.
Future uses are listed in [Future work](../FUTURE_WORK.md#-extensions-to-the-interactive-visual-workspace).

Both Avatar and Jarvis use the existing WebGL renderer or the low-power Canvas 2D fallback.
Earth’s orientation follows the computer clock and updates every second using Greenwich sidereal
time. Coastlines ship in `web/assets/jarvis/earth-coastlines.json`. WebGL adds detail as you zoom in.
At 2× zoom, borders, country names and capital markers appear. Click a country for details.
The red **I am here** marker shows the location allowed in your profile.

Left-drag to rotate, right-drag to pan, **Shift + drag** to rotate in the screen plane and
scroll to zoom. Focus the scene to use the arrows, **+/-** and **Home**. **Reset position**
restores the initial view. The perspective Earth view and orthographic Sun view remember
zoom, rotation and pan separately until you close the app.

The magnetosphere has 48 field lines based on IGRF-14 for epoch 2026.0. They fade as you zoom in.
Satellite positions in GEO, LEO and MEO use active CelesTrak orbital data, with previously
downloaded data as a temporary fallback. Planet positions follow the computer clock and update
once a minute against a star catalog. See [sources and calculations](../web/assets/jarvis/README.md).

The renderer pauses animations when hidden or saving resources. Closing Astronomy releases
geometry, shaders and the satellite worker. Run `node scripts/check_visual_workspace.cjs` for
a graphical check. Add `--world` to include the actual world map.

## Avatar shadows and color adjustments

Avatar shadows default to a 4096 × 4096 map (limited by GPU capabilities), tighter coverage of the character and filtered edges. Adjust `avatarShadowQuality` in `.local/config.json`; distribution defaults live in `config.defaults.json`. Higher resolution increases graphics memory and rendering costs.

Next to lighting brightness in Avatar settings, color contrast and saturation can be adjusted from 0 to 200%. The 100% value preserves the original appearance; 0% saturation renders the avatar in grayscale. Changes apply immediately, persist on the server and leave the background and controls unchanged.
