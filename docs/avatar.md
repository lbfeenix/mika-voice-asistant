# Avatar, appearance and Jarvis

[Documentation index](../README.md)

## Avatar

VRM/VRMA remains Mika's foundation; dancing alone is not a reason to change formats. The VRM skeleton is already driven procedurally with IK, so VRMA clips are not the only motion source. Music analysis is separate from avatar control. Remaining dance extensions are in [FUTURE_WORK.md](../FUTURE_WORK.md).

The **Ground** appearance select offers **None / Pedestal / Floor / Custom pedestal**. **Ground color**, on the right of the select, is shared by the built-in pedestal and floor. Color changes apply immediately and are saved as `avatarGroundColor`; the control is disabled for custom models to preserve their original materials and textures.

Under **Custom pedestal**, bundled models from `web/assets/grounds/catalog.json` appear alongside user uploads and cannot be deleted through the application. The distribution catalog is initially empty; add self-contained GLB files and catalog entries to extend the selection without code changes. Upload multiple GLB files with embedded textures (up to 50 MiB each and 50 models in the library), select them or delete them with confirmation. External files and URLs in models are unsupported. Models automatically scale with avatar height; at size 1, their largest horizontal dimension matches the built-in pedestal diameter. Standing height is determined by a downward ray at X=0, Z=0, rather than the highest point of the entire model, so raised edges do not affect alignment. A model without a surface at its center is not displayed and produces an error. **Pedestal size**, **Pedestal rotation (degrees)** and **Pedestal height offset** allow adjustments; height offset is a multiple of avatar height. Model selection and adjustments are shared across custom pedestals and saved as `avatarGroundModel`, `avatarGroundScale`, `avatarGroundRotation` and `avatarGroundOffset`. Uploaded models stay local and are included in backups and restoration.

The built-in low circular pedestal and wider floor with a soft edge scale with avatar height and stay under the soles without moving the character. All variants use the current lighting and receive character shadows when cast shadows are enabled; they do not provide collisions or fix sliding feet in animations. The selection is saved as `avatarGround` (`none` / `pedestal` / `floor` / `custom`), defaulting to `none`. Override the base appearance through `values.avatarGroundAppearance` in `.local/config.json`; distribution values live in `config.defaults.json`. The object contains `color` (`#RRGGBB`, used when no explicit `avatarGroundColor` is saved), `pedestalRadius`, `pedestalHeight` and `floorRadius` (dimensions as multiples of avatar height). An empty override preserves the default appearance.

Lighting and shadows were completed and accepted by the user on November 10, 2026. Further lighting expansion, separate floor-shadow controls and per-avatar settings are not currently planned; environments are a separate deferred idea in FUTURE_WORK.

### Custom avatars and selection

**Settings → Avatar - animations → Keep at most 30 FPS** reduces CPU usage by limiting avatar updates to 30 frames per second. It is enabled by default. Turning it off uses the display refresh rate. Changes apply immediately and are saved as `avatarLimitFps` in `.local/config.json`; hidden avatars remain paused in either mode.

When the window is minimized, another tab is selected or the avatar leaves the visible page area, the render loop stops completely without polling. Render buffers and shadow maps are released; the model and its textures remain ready for a quick return. This does not disable STT, TTS or audio playback. Returning restores the image without catching up on hidden time. An unfocused window keeps animating, allowing Mika to run on a second monitor. Full coverage by another application suspends rendering only if the browser reports the page as hidden; this cannot be relied on in every Firefox environment.

The **Settings → Avatar** section contains the avatar library:

1. Use **Add VRM avatars** to select one or more `.vrm` files.
2. Choose a model under **Selected avatar**. It loads into the preview and a successful selection is saved on the server.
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

Rendering is local using Three.js and three-vrm. The bundled VRM is about 11 MB; normal use needs neither npm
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

In **Settings → Application settings → Visualization**, choose **Avatar** or **Jarvis**. Returning to Avatar mode loads the last selected VRM model. Selecting Jarvis displays the motion command replies in the same section. Switching the conversation language opens the other saved version. Text supports the same ICU templates as event reactions. Each nonempty line is a randomly selected alternative; an empty language field means silence without fallback. For Jarvis, these texts replace the original text and vocal audio of custom events with at least one assigned animation. Skeletal animations are skipped. System events and custom events without animations use their normal reactions. Settings are saved in `.local/config.json`; distribution defaults are empty. Recognition and response selection are local, without an LLM.

**Jarvis** displays a hologram outside the VRM model library. The hologram consists of Earth, spatial sound waves, a cube ring and light points distributed through a volume; it uses no VRM or skeleton. Each voice ring consists of three open, undulating bands with a fine mesh and depth even from the side. Speech produces short irregular ripples and local mesh tearing. Four thin technical circles, 2,600 light points concentrated near the voice rings and a subdued glow complete the scene; the glow slowly varies at rest and strengthens during speech. The whole scene shares spatial rotation and perspective projection. Cubes have shaded faces and glowing edges; the planet occludes distant parts of the hologram. Rendering prefers WebGL 2: particle motion, ring deformation, lighting and projection run in GPU shaders. Geometry uploads once, without textures or additional image buffers; at rest the CPU only passes animation parameters. If WebGL 2 is unavailable, the original Canvas 2D renderer is used. Selecting Jarvis does not load a human character. Outer waves react to an attached microphone (manual recording or continuous listening), inner waves to Mika's speech including streamed TTS. It does not activate the microphone itself. The planet rotates on all three axes, with bright front and subdued rear continent outlines over a fine wireframe. Bundled map data in `web/assets/jarvis/earth-coastlines.json` requires no internet.

Zooming in or enlarging the window makes WebGL automatically switch to more detailed coastlines in `web/assets/jarvis/earth-coastlines-detail.json` (5,128 points instead of 2,797). Both geometries are prepared once; resizing only selects the GPU buffer. Switching accounts for display pixel density and uses separate thresholds for enabling and disabling detail to prevent flicker during small size changes. Canvas 2D retains the lightweight map.

Drag to rotate the entire hologram, **Shift + drag** to roll it in the screen plane, and scroll to zoom. Automatic planet rotation pauses during interaction and smoothly resumes after a short delay. When focused, use arrows, **+/-** and **Home**. **Reset position** under **Visualization** restores the view. Adjustments last for the page session and survive switching modes. **Automatic planet rotation** is saved separately, and **Show visualization** controls visibility in both modes. The hologram works in desktop companion mode; disable click-through to unlock mouse controls. Basic double-click reactions support Whole avatar and Outside avatar regions. Skeletal animations and body, lighting or ground settings do not apply to Jarvis; vocal reactions continue. Background and border are shared by both modes.

Jarvis respects reduced motion and pauses rendering while hidden or saving resources. Hiding the display or switching to Avatar mode releases GPU geometry and shaders and shrinks the drawing buffer. Resource saving also deliberately releases the WebGL context where supported; the scene is restored on return. Base geometry including both coastline detail levels occupies approximately 2.17 MiB; the drawing buffer and driver consume additional memory according to window size and pixel density. Legacy Jarvis background settings migrate on load to Jarvis mode with display enabled and a transparent background. The Jarvis application palette remains separate.

Jarvis provides a working foundation for further hologram development. Its appearance, audio reactions and interactions will evolve through use and agreement with the user; specific enhancements and priorities remain undefined. Further development is tracked in [FUTURE_WORK.md](../FUTURE_WORK.md). `web/jarvis-webgl.js` contains the GPU renderer and shaders, `web/jarvis-scene.js` the reference Canvas renderer and picking geometry, and `web/jarvis.js` audio inputs, controls and animation lifecycle. `node scripts/check_jarvis_webgl.cjs` checks actual shader compilation, comparison screenshots and context recovery, saving results to `test-output/jarvis-webgl/`. This Electron test does not replace total CPU measurements in Firefox.

The sound rings, technical circles, and cube ring tilt around Earth on different planes.
Particles follow the planes of the sound rings.

### Project bubbles in Jarvis and Avatar

In **Knowledge**, you can pin a specific conversation, topic, memory list, or project as its own
bubble. **Show pinned bubbles** controls their visibility in both scenes.
See the [Knowledge map, memory and projects](conversation.md#knowledge-map-memory-and-projects).

The following controls apply to existing topic-based project records. For topics that already have
them, select **Legacy project records** in Knowledge details to open the editor.

Save a short status, confirmed decisions, and open steps. Search for messages in the editor and
select which messages or attachments to link as sources.

Bubbles appear around the hologram or Avatar. Click one to open its project editor. Smaller
bubbles focus on decisions, open steps, or sources when those sections contain records. In Avatar
mode, bubble size follows the default portrait. As the view zooms out to show the full body,
the bubbles shrink along with the character.
Additional bubbles occupy the largest open gaps in the default view and sit at slightly different
distances from the center. As you rotate the scene, farther bubbles fade to 25% opacity.
Drag with the left button to rotate, drag with the right button to pan, and scroll to zoom.
In Jarvis, you can also pan with **Alt + arrow keys** when the scene has focus.
You can still use the controls in the clear areas of the scene.
In desktop companion mode, bubbles and their editor remain accessible with click-through enabled.
**Use in conversation** switches to the linked topic and shows the active project above the input.
Browsing leaves the active context as it is. **Show project bubbles** under **Visualization**
controls visibility in the scene. The topic editor, search, and active context remain available.

See [Project records](conversation.md#project-records) for storage, backups, and sharing.

## Avatar shadows and color adjustments

Avatar shadows default to a 4096 × 4096 map (limited by GPU capabilities), tighter coverage of the character and filtered edges. Adjust `avatarShadowQuality` in `.local/config.json`; distribution defaults live in `config.defaults.json`. Higher resolution increases graphics memory and rendering costs.

Next to lighting brightness in Avatar settings, color contrast and saturation can be adjusted from 0 to 200%. The 100% value preserves the original appearance; 0% saturation renders the avatar in grayscale. Changes apply immediately, persist on the server and leave the background and controls unchanged.
