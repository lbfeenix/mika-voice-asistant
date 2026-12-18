# Avatar animations and states

[Documentation index](../README.md)

## Test animations and automatic gestures

**Settings → Avatar - animations → Animation library · VRMA** lists system animations first with the automatic **System - ** prefix,
then uploaded animations with their custom names under a separate heading.
Icons play/download animations; only uploaded ones can be deleted.
Click a name to edit its name, description and playback properties. Assign events and trigger phrases in **Event reactions**.

The catalog includes **Wave with both hands** (2.6 s, smiling wave) and **Explaining with left hand** (4.4 s).
The original explanation is named **Explaining with right hand**; custom renamed titles are retained.
New animations start without event assignments.

Built-in animations use the same scheduler and random selection as uploaded VRMA.
The default right-hand greeting is assigned to addressing, and the left-hand acknowledgement to question completion
and the stop phrase. Thinking/explaining inherit the former **Automatic gestures while waiting and speaking** choice;
other animations start without events. Every assignment can be changed or disabled.
Built-in repeat intervals default to 0 s; uploaded ones to 30 s.
**Restore default animation properties**, beside the idle and gesture-test controls, restores all system animation properties
including intensities and names. Uploaded animations remain unchanged.
System rules are in `.local/config.json` (`systemAnimationRules`), uploaded rules in SQLite; both are backed up.

**Return to rest** cancels a test; blinking and lip movement remain active.
Each system animation has its own 50, 100, 150 or 200% intensity for both playback and export.
The former global value remains for gestures not yet edited; restoring defaults returns 100%.
Uploaded motions have their intensity authored in the file. Different avatar proportions may require adjustments.

Hands use a relaxed default pose in idle, gestures and dancing: slightly curled finger joints, progressively more curl
toward the little finger, and a thumb brought inward toward the palm with softly bent joints. Greeting hands open more while retaining a soft bend.
Missing finger bones are supported. Authored finger tracks in imported VRMA take priority over this baseline;
system-animation exports include the relaxed fingers. `node tests/test_avatar_hands.mjs` checks the real model's finger geometry.

## Blender: VRMA export and import

Each built-in animation has a VRMA download icon at the right of its row.
The play icon starts it and the name opens settings.
Export produces a standalone humanoid rig animated at 30 fps with that animation's intensity,
without the model, textures, idle sway, spring hair, facial expressions or lip sync.
Export does not change the live avatar. An example file name is `mika-bow.vrma`.

First roundtrip in [Blender](https://github.com/blender/blender) with the current [VRM format](https://github.com/saturday06/VRM-Addon-for-Blender) add-on:

1. **File → Import → VRM (.vrm)**: open your avatar (VRM 1.0 for this procedure).
2. Set scene frame rate to **30 fps**.
3. Select the avatar rig and use **File → Import → VRM Animation (.vrma)** to load the export.
4. Play it on the timeline; try an unchanged roundtrip before editing.
5. A 3.6-second bow corresponds to frames **1–109** at 30 fps. Set the range to the actual Action Editor keyframes.
6. **File → Export → VRM Animation (.vrma)**: save a new animation file.
7. In the app, use **Upload animations**, then **Play** beside the uploaded motion.

The library supports uploading, playing, downloading and deleting files.
Animations stay local in `.local/files/`, with metadata in SQLite `avatar_animations`, and are included in normal backups/restores.
Limits are 100 files of up to 10 MiB each. The first clip is played, up to 300 s long, retargeted to the avatar's humanoid rig.
Imported intensity is authored in the file. Automatic gestures pause during playback.
Idle sway remains the baseline for a smooth half-second fade into and out of VRMA; animated bones take priority within the clip.
**Return to rest**, a manual gesture, addressing or changing avatars stops VRMA.

Humanoid bone motion and vertical hip translation are loaded.
Horizontal travel, jaw/eye bone rotation, facial expressions and VRMA Look At are omitted to preserve speech and app expressions.
Stored animations are self-contained binary VRMA 1.0 without external references, models or textures.
Behavior also depends on body proportions. Imported animation can replace a built-in gesture through event assignments below.

The same button accepts binary or ASCII `.fbx` files with a Mixamo rig, up to 32 MiB.
Mika maps the named bones locally and saves the first clip as a binary VRMA file up to 10 MiB.
The conversion includes rotations, including fingers, and vertical hip movement. Mika discards the bundled model
and textures. You can play the clip on another avatar, assign it to an event or download it as `.vrma`.
`node tests/test_avatar_fbx.mjs` verifies the conversion.

Text `.vrma` exports from [VRM Pose Maker](https://marmooo.github.io/vrm-pose-maker/) can be uploaded
with the same button. Before uploading, select the same avatar you used in the editor.
Mika fills in the missing scene and rest skeleton from the loaded avatar and stores a self-contained
binary VRMA, preserving timing and motion data. Later playback and downloads no longer need the original
text export. The same limits and playback restrictions above apply; check the motion by playing it on
the original avatar. Conversion is verified by `node tests/test_avatar_pose_maker.mjs`.

The same file picker also accepts `.vroidpose` from VRoid Studio. A pose becomes a one-second
static clip with humanoid bone rotations and hip position, receives the loaded avatar's rest skeleton,
and is stored as binary `.vrma` for download and further editing. It is not a persistent held state.
When editor metadata reveals the source's neutral hip height, translation is scaled to the loaded
avatar's height while preserving authored offsets such as a crouch.
Natural, Grip, Open, Good, V, Gao and Index hand gestures, including intensity, are approximated;
their editable definitions are in `web/vroid-hand-presets.json`. Editor helper controls are omitted.
An unsupported named hand gesture is rejected with an explanation.
Conversion is verified by `node tests/test_avatar_vroid_pose.mjs`.
Rotations and hip position are converted from VRoid/VRM 0 facing into canonical VRMA/VRM 1 axes;
the player then handles the target avatar's version. Poses uploaded before this axis correction need
to be reimported from the original `.vroidpose` files because the library stores converted binaries.

Verification: `node tests/test_avatar_vrma.mjs`, `node tests/test_avatar_vrma_ui.mjs`,
`python -m unittest tests.test_animation_library`.
Optional real Blender test: after the first JS test, run Blender with `--background --factory-startup --python-exit-code 1
--python scripts/check_blender_vrma.py`, then `node scripts/check_vrma_roundtrip.mjs`.
It uses the bundled sample avatar and files only in ignored `test-output/vrma/`.
It does not save Blender preferences or the user's open project.

During a bow, normal idle sway smoothly drops to 50%.
Imported VRMA also receives a 50% torso/head idle layer around the animated pose, including holds;
start/end transitions blend smoothly with full idle. Disabling idle motion also disables this layer.
VRMA exports still contain only the authored gesture without idle motion.

During import, structural validation fills in a missing `specVersion` as `1.0` and rejects explicitly specified unsupported versions.

## Random and event-driven VRMA animations

Assignments belong exclusively to **Event reactions**. System events include idle activity, waiting for a response, speaking, completion of a voice question and dance animations during music. **Enable scheduled event animations** controls automatic scheduling; explicit commands and previews remain independent. The idle interval range still controls gaps between random animations and dance clips. Configure the individual event repeat interval in its definition.

The scheduler respects active conversations, manual playback, recording, avatar availability and animation loading. Incidental random gestures do not run during spoken reactions. Uploaded dance clips need BPM in their properties and assignment to **Dance animation pool**. BPM tolerance and rhythmic movement remain in Music settings. Editing animation properties does not change event assignments.

## Companion states

**Settings → States** contains an initially empty, editable library. Add, rename or remove any state; no concrete states are built into the application. Each state selects an optional entry animation, a duration animation (a loop or a held single-frame pose), an exit animation, starting and ending events from Event reactions, and two independent flags: disable spontaneous remarks and disable idle movements (both continuous idle motion and scheduled idle events). Event references use stable definition IDs; missing events or animations remain visible so assignments can be repaired or cleared. An event may start only one state and cannot both start and end that same state.

Only one state is active. A starting event replaces the current state; an ending event returns Mika to normal behavior. Starting the same state again does not restart it. Temporary reactions, speech, manual animations and dancing take precedence over its animation, which resumes afterward. Disabling remarks affects automatic remarks, not conversation or event responses. Definitions are stored in `.local/config.json` under `companionStates`, with an empty distribution default in `config.defaults.json`. Active state is temporary and resets on page reload. Changes save automatically; removing or changing the active definition immediately updates its behavior. Previewing an event never changes the active state.

Entry and exit clips play once. Without a selected clip, **Entry transition (seconds)** or **Exit transition (seconds)** applies, from 0–60 seconds with a 1-second default; zero means an immediate change. Times remain saved when a clip is selected, but their fields are disabled. Replacing a state finishes the previous exit before the next entrance. The final frame, including hip height, is held between clips. Foreground interruption cancels an ongoing transition; afterward the duration animation resumes without replaying the entrance. Missing or unreadable entry/exit clips use the fallback transition time. Blending does not solve IK, collisions or ground contact.

Distribution state definitions belong in `web/assets/states/catalog.json` under the `states` array; the catalog is initially empty. They use the same fields as authored states and IDs prefixed with `builtin-`. Their animations belong in `web/assets/animations/catalog.json`, referenced by ID. The state catalog applies only without an explicit authored `values.companionStates` library. The first edit saves the entire library as an authored snapshot; edits and removals, including an empty array, survive distribution catalog updates. Older definitions without the new fields remain valid. Example catalog entry (replace animation IDs with actual ones):

```json
{
  "id": "builtin-sitting",
  "name": "Sitting",
  "entryAnimation": "builtin-sit-down",
  "animation": "builtin-sitting-pose",
  "exitAnimation": "builtin-stand-up",
  "entryDuration": 2,
  "exitDuration": 2,
  "startEvents": [],
  "endEvents": [],
  "disableRemarks": false,
  "disableIdle": true
}
```

## Triggering animations with a double-click

Configure double-clicks on an event in **Event reactions → Double-click areas**, rather than on an animation. Assign animations and optional authored speech to the event. “Anywhere on avatar” excludes the background; head and torso groups include their corresponding subareas. One matching event is selected so reactions cannot run twice.

## Testing double-click hits

A left-button double-click on the avatar updates the overlay bubble at the bottom left with the last hit:
**hair**, **face** (or generic **head**), **chest**, **abdomen**, **back**, **buttocks**, **tail** where available,
**left/right arm**, **left/right leg** or **outside**. Sides refer to the avatar's body, not screen coordinates.
The result stays until the next double-click or model change. The result is visible over the avatar even when Settings is closed.

Hair/face detection uses the hit triangle's material or mesh name, such as VRoid Hair, Face or Eye.
Ambiguous metadata falls back to head; this is not universal semantic recognition across all models.
Back is separated from chest/abdomen using the rear side of the torso. Buttocks are a distinct rear pelvic region.
These use avatar orientation rather than screen direction.
Tail detection uses material, mesh or bone names, such as Tail or 尻尾. It also supports a shared skinned mesh
when identifiable tail bones influence the hit. Ponytail/pigtail/twin-tail hairstyles and coat parts are not
classified as tails by name. Without these hints, a tail cannot universally be distinguished from accessories;
the normal body-region assignment remains.

Picking uses actual triangles deformed by the skeleton. Regions primarily use bone weights at the hit point,
otherwise bone attachment or the nearest skeleton segment. Torso subdivision uses the hit relative to the chest
bone and current torso axis, so it also works during rotation/bowing.
Hair, accessories and loose clothing are approximate; transparent texture holes are not checked pixel by pixel.
Orbit/pan dragging is excluded. A single click currently performs no additional action.

## Camera tracking

**Follow the camera with eyes and head** is available in **Settings → Avatar - animations**, off by default.
The model smoothly looks toward the scene camera during modest view rotations.
Head/neck motion is limited to about 32° horizontally and 14° vertically in total; viewing from behind does not
make the head twist around. Head gestures and imported VRMA take priority over head tracking; eyes can continue following.
Disabling tracking restores a neutral eye direction and smoothly returns the head to its usual pose.

Eyes use native VRM Look At, through bones or expressions depending on the model. Without it, only head rotation works.
The option is saved on the server independently of idle motion, automatic gestures, expressions and lip sync.
The scene camera represents the observer; the feature does not detect a real person's position.

## Animation voice commands

Configure commands on an event in **Event reactions**. Default custom events include bowing, nodding and waving. An event can have multiple animations. Say **Mika bow**, for example, and enter only **bow** as the phrase. Conversation start and end accept either ordering of the address and phrase. Outside an open voice conversation, unaddressed speech cannot activate a custom event. Inside one, exact commands also work without an address. A command mentioned partway through a question cannot activate a custom event. Matching is local without an LLM and ignores case, accents and punctuation. Bounded one-character correction after an explicit address still requires an unambiguous match.

The animation list contains names, descriptions, built-in gesture intensity, uploaded clip BPM, repeat counts and height correction. Manual playback and events share these properties. A repeat count of 1–20 plays complete cycles consecutively. **Height correction (cm)** accepts −100 to +100 cm or a blank field for no correction. It fades out after motion ends and does not change the file or the avatar’s rest position. Stopping an uploaded animation through its button smoothly returns to idle.

## Where to find free animations

User-recommended source, noted November 6, 2026:
[BOOTH – free 3D Motion & Animation](https://booth.pm/en/browse/3D%20Motion%20&%20Animation?max_price=0&q=vrma).
[BOOTH – Yatsuhashi Maron's shop](https://maronvtuber.booth.pm/items).
[Mixamo Animations](https://www.mixamo.com/#/?page=1&type=Motion%2CMotionPack).
[VRM Pose Maker](https://marmooo.github.io/vrm-pose-maker/).
[VRM Pose Maker documentation](https://github.com/marmooo/vrm-pose-maker#file-formats).

Import downloaded VRMA files directly into the app. A missing `specVersion` is automatically filled in as `1.0`
after structural validation; passing through Blender is not needed for this issue.
Direct import of the original TikTok_Dance Motion37 animation was also confirmed by the user.
Other format checks and import limits still apply; this is not a compatibility guarantee for everything
in the category. Check each author's usage terms.
