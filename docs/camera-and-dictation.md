# Camera, presence and dictation

[Documentation index](../README.md)

## Camera presence

Run `npm ci` and `npm run setup:camera` once. The second command prepares the pinned
[MediaPipe](https://github.com/google-ai-edge/mediapipe) runtime and the
[EfficientDet-Lite0](https://developers.google.com/edge/mediapipe/solutions/vision/object_detector#models)
and [BlazeFace](https://developers.google.com/edge/mediapipe/solutions/vision/face_detector#models)
models from Google's official storage, verifies
SHA-256 and saves them in ignored `web/vendor/camera/`. Runtime operation makes no internet downloads.
Detection uses the camera's ordinary video input, rather than PIXY's internal tracking or PTZ API.

In **Camera**, enable **Detect people locally**, allow browser camera access
and optionally select a camera. Preview and inference stay local without saving or
uploading frames. A browser worker analyzes frames approximately once per second. Default confirmation delays
are 3 seconds for presence and 10 seconds for absence; both delays and the confidence
threshold are configurable. Detection does
not establish identity, and being out of frame does not prove absence from the computer.

The **Person in front of camera** (`person-present`) and **No person in front of camera**
(`person-absent`) system functions use ordinary reactions with authored animations,
responses and repeat intervals. Default assignments are silent and contain no animations.
An existing authored event list is preserved: add an entry in **Event reactions** and
select the corresponding system function. The first confirmed person triggers presence;
an initially empty image does not trigger departure. Brief detection gaps do not create
transitions. An unavailable, stopped or frozen camera means unknown presence, not departure.
Recovery does not repeat the same confirmed state.

Hiding the page, saving resources or disabling detection releases the camera and worker.
Enabled detection resumes when returning to the page. Enabled arrival and departure
reactions use shared event playback: a new reaction interrupts the previous reaction,
including a dance clip. Normal speech playback rules apply; detection itself does not
interrupt response generation or force an ordinary spoken response to stop.
Animation transitions use the existing smooth crossfade.
After fixing denied permission or a disconnected camera, use **Retry camera**.
Concurrent access by another application depends on the camera driver. On November 18, 2026,
the user confirmed that the EMEET PIXY detected both arrival and departure even under poor
conditions. You can configure a greeting as a reaction to **Person in front of camera**.

## View follows head position

In the **Camera** panel, turn on **View follows head position** and look at the screen from
your usual position. The first reliably detected face sets the center. Lean left or right to
see the 3D avatar slightly from the side. Raise your head for a higher view or lower it for a
view from below. During a brief detection gap, Mika holds the last angle for up to 400 ms.
After a longer gap or when you turn the feature off, the view smoothly returns to the angle
set with the mouse. Head motion leaves the saved angle intact.

For both regular tracking and motor control on a physical PIXY, Mika uses the median of the
last three readings for each axis. She ignores small deviations around a steady gaze to keep
the avatar from bobbing when viewed head-on. Sustained movement usually appears one reading
later. With PIXY, Mika accounts for the camera angle before smoothing the resulting view.

Use **Retry camera** to set the center again. The preview is up to 480 px wide and shows the
last detected face position with a thin green box. When detection drops out, the box disappears
immediately, while the avatar view may still hold its last angle briefly. Below the preview,
X and Y show the face offset from the geometric center as percentages of image width and height.
Positive values mean rightward and upward movement from your perspective. The live PIXY preview
also shows horizontal pan and vertical tilt in degrees reported by the driver, followed by
the difference from the saved zero. On some PIXY cameras using built-in tracking, the driver's
readings remain fixed while the motors visibly move.

**Head tracking rotation strength (%)** scales rotation for the same head movement. The default
of 50% allows up to 7.5° in each direction. At 100% the limit is 15°, at 200% it is 30°, and at 0%
head movement produces no rotation. Changes apply immediately. **Invert avatar X axis** and
**Invert avatar Y axis** reverse the horizontal and vertical viewing directions in both tracking modes.

The feature is off by default. It runs independently or alongside presence detection. Both features
use the same selected camera and process frames locally. When several faces are visible, the view
returns to the center until one face remains. In an existing installation, rerun `npm run setup:camera`
first to install the face detection model.

## EMEET PIXY controls on Windows

When a wired EMEET PIXY (USB `328F:00C0`) is connected, the **Camera** panel shows an
**EMEET PIXY** section. **Camera zoom (%)** ranges from 100% to 150%, with the widest view at
100%. Mika saves and restores the setting while using PIXY video.

Select the physical **EMEET PIXY**, sit in your usual position and click **Find me**. Mika turns off
continuous tracking, takes over the motors through Windows UVC and looks for one face for up to
12 seconds. It moves the camera even when nobody is in the frame, as long as fresh frames keep
arriving. Once it centers the face, it stops and displays **The face is centered.** You can then
click **Save current rotation as zero**. Mika retains the setting across restarts. A search that
ends without centering a face preserves the saved zero.

Enable **Follow head with PIXY motors** for continuous tracking. Both axes target the geometric
center of the frame. Mika combines the driver angle relative to the saved zero with the face position
to calculate the view of the avatar. The view can react during camera rotation when the camera's
movement cannot explain the face shift in the image. If the face disappears or the angle reading
briefly fails, Mika holds the last view. Once the camera settles, Mika uses one fresh frame to
calculate both target angles and sends them together. It skips corrections below 2° on each axis.
When idle, Mika checks the camera mode, position and zoom once a minute. Changes made in
another app can take a minute to appear. With camera controls visible, Mika checks roughly
every two seconds. She reads the position again before moving after a long pause or saving
zero. Each command response provides the current angles.

If live video continues for 300 ms after the face disappears, PIXY briefly searches in the last
known direction. When that direction is unclear, it checks both sides of the last view. If it finds
the face, it resumes tracking. Otherwise, it moves toward the configured center and waits. A frozen
image or multiple faces prevents the search from starting.

With motor tracking, the avatar view ranges up to 45° horizontally and 15° vertically at 100%, and
up to 90° horizontally and 30° vertically at 200%. The offset of the face from the image center
determines which way the motors turn. Select the physical input for direct motor control. With the
EMEET Studio virtual camera, PIXY uses built-in tracking and Mika estimates rotation from the image.
After updating, restart the Mika server and reload the page.

Motor tracking also works with **View follows head position** turned off. Mika releases the video
input when the page is hidden or resource saving is active. USB HID switches the tracking mode.
[emeet-pixyd protocol description](https://emeet-pixyd.lars.software/architecture/hid-protocol/)

## Supplement: shared dictation and camera window

Below the message field, the **Supplement ▾** menu offers **Dictation** and
**Photo camera**. Both open the same work window. Use **Tool** or the appropriate voice command
to switch tools. An in-progress dictation and captured photo are retained while the window stays
open. After closing the window, the next dictation starts empty. Future tools can use the shared
controls and add their own actions.

**Dictation** uses local STT. Recognized speech is appended to an editable text field with no
LLM submission or automatic reading. You can edit and select text normally. **Pause dictation**
pauses transcription while allowing commands to resume it. **New dictation** clears the text.
**Undo last change** restores the text before the last recognized segment, manual edit or clear.
**Read text** uses available TTS. Dictation stops recording text during readback and then restores
its previous state. Dictation and copying work without TTS. Without STT, you can edit text manually
and use buttons. To dictate by voice, turn on listening with the microphone button in the top bar.

**Photo camera** opens a live preview from the camera selected in presence settings. An empty
selection uses the default camera. **Take photo** captures a JPEG and displays the result. The window
stays open and the photo awaits an explicit attachment or send action. **Retake photo** restores the
live preview and retains the previous photo until another is taken or the window is closed. The camera
is released after capture, switching tools or closing unless presence detection is using it.
Photos work with presence detection disabled.

The controls and their default commands use the configured address and conversation language.

| Action | Command | Result |
| --- | --- | --- |
| Copy | “Mika, copy this” | Copies the entire dictation as text or the completed photo as a PNG image. |
| Resume dictation | “Mika, resume dictation” | Resumes appending recognized speech. |
| Commands | “Mika, show tool commands” | Shows the current tool's configured commands. |
| Pause dictation | “Mika, pause dictation” | Stops appending text while keeping controls available. |
| Read text | “Mika, read this to me” | Reads the current dictation aloud. |
| Retake photo | “Mika, retake the photo” | Returns to the live preview. |
| Add to message | “Mika, add this to the message” | Appends dictation to the draft question or adds the photo to attachments. |
| Undo last change | “Mika, undo the last change” | Reverses the last dictation change. |
| Take photo | “Mika, take a photo” | Takes a photo without attaching or sending it. |
| New dictation | “Mika, start a new dictation” | Clears the text and can be undone. |
| Start dictation | “Mika, start dictation” | Opens or switches to dictation. |
| Open camera | “Mika, open camera” | Opens or switches to the photo camera. |
| Close window | “Mika, close the window” | Ends the activity and closes the shared window. |

**Copy** and **Add to message** leave the window open. Review the draft, then send it with the
usual button. Capture a photo before copying it. Attachment limits apply and a completed photo
stays available if attachment fails. When clipboard access fails, text is selected for manual copying
and photo copying displays an error. The web version uses browser clipboard permission. The desktop
version uses Electron's native clipboard, so copying works while another application is active.

Edit the wording and translations of commands under **Event reactions** in the **Dictation**,
**Photo** and **Tools** groups. The `phrases.cs` and `phrases.en` lists are the only source of voice
phrases. An empty list disables voice activation and buttons remain available. Defaults are in
`config.defaults.json` and custom values in `.local/config.json`. Older nonempty libraries gain the new
system commands while preserving edits and explicitly empty lists. An intentionally empty event
library stays empty. The editor rejects collisions between phrases available in the same context.
Different tools can share their own phrases. The **Commands** reference and in-window help reflect
the current values.

In dictation, speak commands as separate utterances with the assistant address. Command words inside
a sentence are transcribed as text. A separate addressed phrase runs the command and is omitted
from the text. Other dictation utterances stay in the text field and bypass chat and model-based local
commands. Switching or closing discards pending audio and prevents a late result from entering
another tool. Addressed typed commands work without STT.

The existing editable **“Mika, cancel photo”** closes the camera and **“Mika, end dictation”** ends
dictation. **Close window** or Escape closes either tool without copying or attaching anything.
The window also closes when the page is hidden, resource saving starts or the conversation changes.
Closing discards the working content and the next opening starts empty. Long-term dictation retention
remains future work. Attached files and text already added to the draft remain in the message.

You can still configure reactions and animations for individual actions under **Events**. Opening,
capturing and canceling are separate actions. Model-based local commands can open the camera,
take a picture or close the window. Taking a picture leaves it in the window until you attach it.
