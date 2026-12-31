# Music and avatar dance

[Documentation index](../README.md)

## Dancing on the phone

Enable rhythm sharing under **Android phone** and start music analysis on the PC. The phone
receives tempo, phase and energy per frequency band. Control the analysis on the PC.
Choose [other sources or solo dance](mobile.md#on-the-go) directly on the phone.

## Local MP3 player

Enter the full path to your music root folder in **Settings → Music playback**. Mika builds a
local SQLite index in the background and checks it about every half hour while the server is
running. **Refresh music index** starts a check immediately. Mika reads metadata from new and
changed MP3s and removes deleted files from the index. Settings shows the refresh progress or
the time of the last successful refresh. The previous index remains available during a refresh.

Open **Music player** with the music note icon in the conversation top bar. In the **Music folder**
tree, use the arrows to expand subfolders and click a name to select it. The root folder is selected
by default. Special characters, including underscores, sort before digits, and digits sort before
letters at every position in a name.
**Filter by folder or file name** searches the index, including collapsed subfolders, and ignores
diacritics. It expands branches leading to a matching folder or to a folder containing a matching
file. Results may be incomplete while the first indexing pass runs. The tree is empty when there
are no matches. Clear the query to restore the full tree.
The queue contains the MP3s directly inside the selected folder. File names appear immediately.
ID3 details for the track, artist, album and year come from the index.
Switch between **Local player** and **Media sessions** using the tabs in the header.
Folders and effects are on the left, while the track queue is on the right. Playback controls are
above them. In narrow windows, the two sections stack vertically.

- Use the play icon in a track row to play it. Click its name to expand the details. Pausing keeps
  the current position. **Stop playback** returns it to the start. Controls include previous and
  next track, seeking, separate volume and mute. Closing the window keeps playback running.
  **Stop all** ends it.
- When playback starts, a row under the clock in the left panel shows mute, volume, previous track,
  play and pause, stop, next track and a seek slider. The current file name appears above it. Hover
  over the name for the same track details shown in the player, or the file path if there is no
  metadata. The row stays available when the window is closed and while playback is paused. It
  disappears after playback stops or the local queue finishes.
- Sort the queue by album, artist, file name, track title or year. The icons beside the sort
  selector toggle sort direction and shuffle. Searching by title or artist filters the displayed
  queue. Tracks can be moved or removed, and you can repeat a track or the full queue.
  **Reload**, beside the sort controls, refreshes the folder tree and rebuilds the queue from the
  current files in the selected folder, including tracks previously removed from the queue.
- **Ambient** mixes in rain or soft noise. **Bilateral** alternates attenuation of the left and
  right channels at the selected intensity and speed. **Focus** dampens highs and part of the midrange
  and softens loud peaks. Its effect on vocals depends on the track mix. Effects run in real time
  and leave the original files intact.
- The default English commands include **Mika, play music**, **Mika, pause music**,
  **Mika, resume music**, **Mika, next track**, **Mika, previous track** and
  **Mika, stop playback**. Edit spoken and typed variants under **Event reactions** in the entries
  that begin with **Playback**. If the browser requires a first interaction before allowing audio,
  start a track in the player window.
- **Mika, play me something by Mike Oldfield** searches the local library. A folder name match picks
  the folder and plays its usual queue from the start. If tracks are only in subfolders, Mika opens
  the first subfolder containing tracks in folder-name order. If a match is found only in a file
  name or an MP3 artist tag, Mika plays the matching track. For ambiguous matches, Mika offers names
  so you can repeat the command with a more specific name. Edit command prefixes in
  **Playback - play by artist** and add the artist’s name after the chosen prefix.
- To dance to local tracks, select **Settings → Music analysis → Music source → Local MP3 player**
  and turn on dancing. Analysis reads audio before effects and volume changes. Playback and dancing
  can be turned on or off independently.

The root folder is stored in shared settings. The browser remembers whether the player was open,
its tab, the selected folder, expanded entries, volume, effects, search and queue settings, including
moved and removed tracks. Reloading the page also restores the last selected track and its position.
Local playback starts when you use a command or press a button. For an existing installation, run
`.\.venv\Scripts\python.exe -m pip install -r requirements.txt` to install new dependencies and restart
the server.

## Players through Windows media sessions

Start a track in Spotify, SoundCloud or YouTube Music. In **Music player**, open **Media sessions**
and select a player from the list. The **Open** menu beside the player selector opens the services’
web versions. For browser sessions, the track title or artist helps tell players apart. Mika shows
the sessions that players expose to Windows and enables buttons according to each selected session’s
capabilities. Spotify control uses Windows media sessions exclusively. The left panel controls also
work with the selected session. Use the external player
to seek, and the external player or Windows to adjust volume and mute.

Play, pause, stop and track navigation commands work with either the local player or the selected
Windows session. Artist search uses the local library. The source selection determines where Mika
sends the basic commands. Reloading the page restores the selected Windows session if it still exists.
Playback in the external app runs independently. When the external session ends, select it again
after restarting it. To dance to music from another app, set the analysis source to
**Computer audio through Windows (WASAPI)**.

## Avatar dancing to live music

Implemented in the conversation: local music analysis from four sources (microphone, local MP3 player, shared audio and Windows WASAPI),
procedural dancing with leg IK and uploaded dance clips selected by BPM. Four intensity levels,
three movement rhythms, configurable response timing and shared BPM tolerance are available, with persistent preferences.
Analysis requires no STT, LLM, cloud audio uploads or permanent audio storage. Capture always starts explicitly.

**Settings → Music analysis** provides audio-source and output settings, optional avatar movement, intensity and rhythm controls, and collapsible live **Music diagnostics**.
The **Enable music analysis** checkbox in settings starts and stops capture; unchecking it also cancels a pending source selection.
The header button has been removed. **Stop all** releases music capture as well as stopping the conversation. It also finishes a manual recording and releases a connected test microphone.
Editable start and stop phrases beside the analysis and movement checkboxes save automatically on the server.
Start and stop phrases, music analysis commands and dance commands accept one alternative per line (up to 10 phrases of 80 characters each). The assistant address remains a single value. Empty lines are ignored; clearing a music or dance command disables it. Existing single phrases continue to work.

The default local voice/text commands are **Miko, poslouchej hudbu**, **Miko, neposlouchej hudbu**,
**Miko, tanči podle hudby** and **Miko, přestaň tančit** (use your configured assistant address).
The dance command enables both movement and analysis; stopping dance leaves analysis running. Repeated start commands do not restart capture.
An empty phrase disables that command. Phrases match in full, ignoring case, accents and punctuation.
Voice commands require listening to be enabled; text commands work without listening or ChatGPT.
Audio access may require browser permission; Windows capture or an already permitted microphone is suitable for voice activation.
Startup errors appear on the conversation page even with Settings closed. Meters, BPM, energy, bands and counters are available under **Settings → Music analysis → Music diagnostics**.
After updating, reload the page and open **Settings → Music analysis**.
Choose **Microphone selected above** for music in the room (select the device under **Microphone and recording**),
or **Shared tab or computer audio** for headphone listening. Click **Start music analysis** and allow access;
for shared audio, choose a playing source and enable audio sharing in the browser picker.
Firefox currently provides screen capture without the audio track required by this test
([Mozilla tracking issue](https://bugzilla.mozilla.org/show_bug.cgi?id=1541425)).
Open the page in Chrome or Edge for shared audio. To capture a tab, play music in that same browser;
for other Windows applications, select an entire screen and enable system audio sharing if offered.
The application requests system audio as a hint; the browser still decides which sources are available
([MDN](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia)).
The panel explains when a selected source returns only video and releases that unused capture.
Hiding the tab, minimizing the window or losing focus keeps music capture active,
including during source selection. The browser may pause background rendering;
returning resumes analysis and dancing without another start or shared audio selection.
Watch processed frames, analyzed duration, input dBFS, energy and relative frequency-band meters.
Tempo and confidence appear after several regular onsets; a dash means no usable tempo estimate yet.
Silence still produces processed frames, so an increasing counter confirms that analysis is running.
**Stop music analysis**, ending browser sharing or leaving the page releases the capture and clears the readings.
Music analysis does not start voice recognition; detailed diagnostics are in **Settings → Music analysis → Music diagnostics**.
To try motion, enable **Let the avatar move to the music** and watch the conversation avatar after closing Settings.
Choose **Gentle**, **Normal**, **Lively** or **Very lively** intensity (0.5×, 1×, 1.5×, 2×).
Under **Dance rhythm**, choose **Every other beat (slower)** for the existing style or **Every beat** for double movement speed.
**Automatic** uses every beat in energetic passages with a clear beat. It considers every other beat
when the music calms down or the beat becomes unclear, using it more often and for longer in the latter
case. It compares energy with earlier input, so lower recording volume alone does not slow the dance.
It considers changes every eight beats on the movement grid. When a beat is detected, slower stretches
last at most eight beats. A sustained calm passage without clear beats can stay slow indefinitely to
avoid repeatedly switching speeds. Without returning beats, a switch requires smoothed energy to rise
by at least 50% from the start of the slower stretch and stay there for at least 1.5 seconds. Brief
peaks and small fluctuations are ignored. At least sixteen regular beats, or eight without a clear beat,
must pass before another slowdown. Clear beats immediately restore full speed while preserving movement
phase. Automatic changes wait for fresh input and for any higher-priority action to finish.
**Every beat** is the default; an explicitly saved slower choice is preserved. Switching rhythm preserves the current movement phase and keeps audio capture running;
it does not change the detected BPM. Rhythm and intensity can be changed independently during the test.
Movement permission, intensity and rhythm are saved with the server settings. Music source and native audio output
are saved in this browser, alongside other device preferences. All music selections are restored after reload;
a missing output falls back to the system default while its saved selection is retained for reconnection.
Restoring preferences never starts audio capture: check **Enable music analysis**, use a local command, or press **Start music analysis** in Settings. Disabling **Let the avatar move to the music** saves movement as disabled.
Analysis alone leaves the avatar unchanged; the movement checkbox alone does not start capture, while the dance command enables both.
Disable **Let the avatar move to the music** to stop only movement, or stop analysis to end both. **Stop all** also ends music capture but preserves the movement preference.

### Completed dance features and movements

The default dance is generated continuously from live audio, without a prerecorded choreography. The user positively assessed its current form, including alternating heels, double shoulder accents, sequences and calm/energetic adaptation. Visual refinement on additional characters and evaluation with more music continue.

Mika combines these movements during the default dance:

- **Torso:** lateral spine/chest sway, gentle chest turns and small rhythmic forward bends.
- **Head:** gentle rhythmic nods, tilts and turns linked to body motion.
- **Shoulders:** alternating shoulder motion and occasional double pulses with both shoulders when the music is sufficiently strong.
- **Arms and elbows:** alternating arm movements, small opposing forward/backward shoulder swings and forearms turning forward to slightly inward. The forearms also pitch slightly downward.
- **Wrists and fingers:** smoothly rotating palms and fingers/thumbs curling slightly into a loose fist; returning to a relaxed pose when movement stops.
- **Pelvis and knees:** weight transfer, gentle hip sway and turns, and soft rhythmic knee dips with a rounded turnaround at the bottom.
- **Stance and feet:** smoothly widening the stance slightly and alternating heel raises with planted toes; the opposite sole stays flat on the floor. Pairs with both feet fully planted separate the raises.

The dance includes gentle arm asymmetry: one arm emphasizes the motion while the other accompanies it, switching after several pairs. The gaze independently chooses between the actual hand positions, the user (the preview camera) and straight ahead, with longer random holds. This layer adds no sideways head tilt; it only changes gaze direction and head yaw/pitch. It respects the camera-tracking toggle and gesture or uploaded-clip priority. The chest gently turns against the pelvis with a small phase lag; leg motion and support remain unchanged. On November 18, 2026, the user confirmed that the glances, arm asymmetry and chest counter-motion are satisfactory; no further range or timing adjustments are currently requested.

The `expression` section in `web/dance-motifs.json` sets `armAsymmetry` (default 0.22), `handLook` (0.7), `pairsPerSide` (2), `torsoCounterTurn` (0.14 radians per unit of body strength) and `torsoLag` (0.2 radians of movement phase). Each leading side lasts two complete left/right pairs. Gaze timing is independent of arm leadership and musical phase. Zero disables the corresponding addition; an empty or missing section disables all three. Catalog values are loaded when building the avatar bundle (`npm run build:avatar`); reload the page after changes.

Movement control and composition are also implemented:

- Four data-defined motifs (groove, arms, shoulders, heels) alternate after four left/right pairs, with short sequence variants and smooth transitions.
- Range responds to energy, frequency bands, intensity and tempo confidence. Calmer passages mainly reduce heel raises and knee dips, while energetic passages restore them; this does not identify verses or choruses.
- Three rhythm modes and four intensities can change during playback. Tempo memory bridges uncertainty and silent musical breaks using the configured hold and fade; stopping capture or losing fresh input releases the dance. Continuous energy modulation can provide BPM without detected attacks, but does not establish beat phase by itself.
- Two-bone leg IK preserves bone lengths and floor contact; characters without usable toe bones do not raise their heels.
- Uploaded dance clips are selected by BPM, scheduled on an estimated beat, adjusted to the tempo and blended directly with the default dance. Custom clips offer experimental local motion-based BPM estimation with explicit application of the result.
- Microphone, shared-audio and Windows output capture, local voice/text commands, diagnostics and persistent dance preferences are implemented; conditions and controls are described above and below.

The default dance deliberately stays in place: the user rejected lateral steps, forward taps and whole-foot lifts for this style, and the default catalog disables them. Heel raises with planted toes remain part of the dance.

The gaze also occasionally settles straight ahead of Mika, level with the pelvis heading and independent of camera placement. These moments blend smoothly with hand and viewer glances. The `expression.forwardLook` parameter controls this addition's strength (default 1; zero or a missing value disables it). Like the other dance glances, it respects camera tracking and other animation priorities, and adds no sideways head tilt.

Dance gaze now uses `expression.mood.gaze`: `targets` defines signed hand and forward weights, `holdSeconds: [4, 12]` holds forward and viewer glances for 4–12 seconds; each sideways/downward hand target overrides this with `holdSeconds: [2, 6]` for 2–6 seconds, and `transitionSeconds: [1.4, 2.6]` blends between directions. The same target is not selected twice consecutively. `expression.mood.face` adds an occasional gentle smile and partially closed eyes: neutral intervals of 9–22 seconds, accents lasting 4–12 seconds, smile strength 0.18–0.38 and eye closure 0.12–0.3. `expression.mood.closedEyes` independently adds occasional full eye closure after neutral intervals of 18–38 seconds, holding the eyes fully closed for 2–6 seconds with 0.8–1.2-second closing and opening transitions. Full closure blends with partial closure using the stronger value. These clocks are independent of BPM. Facial accents respect the emotion toggle, speech, gestures and imported/state animation priority; ordinary blinking remains active. Missing or empty mood sections disable their additions. On November 18, 2026, the user confirmed that the appearance and timing of occasional smiles and partial/full eye closure are satisfactory.

The `styles` section in `web/dance-motifs.json` adds persistent upper-body variations: balanced, arm-led, shoulder-led and relaxed. Playback starts balanced. A profile stays active for at least 180 seconds of audible dancing. Only a subsequent pause of at least six seconds without audible input allows a different profile when music resumes. Continuous music never changes the profile merely because three minutes have passed. Earlier long pauses are not queued for later; short pauses preserve the profile and its accumulated timer. Selection never immediately repeats the same profile, and gains blend over six seconds. Profiles vary arm, shoulder and chest counter-turn emphasis while preserving BPM, head motion, foot contact, knee dips, rhythm mode and the selected intensity. Speech, priority actions and hidden-avatar pauses freeze the timer; explicit disabling resets the session. `intervalSeconds`, `pauseSeconds`, `transitionSeconds` and `profiles` are editable data; an empty or missing profile list disables style variation. These variations do not extract movements from uploaded clips. On November 18, 2026, the user confirmed that these profiles and their changes after sufficient dancing and a subsequent pause are satisfactory.

### Short dance responses and holds

Mika now occasionally performs two short shoulder/arm accents on one side and repeats them slightly more strongly on the opposite side during the next left/right pair. The next such sequence starts on the other side. Ordinary dancing continues between these sequences; this does not respond to a user gesture or identify a musical phrase.

Separately, she occasionally holds the current arm and torso pose for approximately one beat. Entry and release blend smoothly, head and gaze remain independent, and legs, pelvis and knee dips keep moving with the rhythm. A captured pose fades with dance strength, and priority actions release it. Weak movement, uncertain rhythm or calm passages do not start new holds. Both additions still await user assessment of their appearance.

In `web/dance-motifs.json`, `phrasing.response` controls repetition: `everyPairs: 8`, first start `afterPairs: 4`, strength `amplitude: 0.07` and answer emphasis `answerGain: 1.15`. The `phrasing.hold` section uses `everyPairs: 16`, first start `afterPairs: 10` and duration `beats: 1`. Pairs follow the selected dance rhythm, while hold duration counts beats at the current movement tempo. Zero `everyPairs` disables the corresponding addition; an empty or missing section also disables it. Rebuild the avatar bundle and reload the page after editing the catalog.

### How movements combine and respond to music

The procedural layer sways the spine/chest, adds head accents and alternates arm movements.
The upper arms also make small opposing forward/backward rotations at the shoulders, carrying the elbows with the rhythm. The added swing is capped at 5° in either direction and softens with dance strength.
Four motifs in `web/dance-motifs.json` alternate the groove, stronger arm motion, shoulder motion and alternating heel raises. The default dance stays in place: it does not lift whole feet or take lateral or forward steps.
Heel raises rotate the foot around its calibrated toe contact; counter-rotation keeps the toe segment flat and planted while the opposite sole remains flat on the floor.
Characters without usable toe bones retain a flat sole instead of guessing an unknown contact point.
Once every four complete movement pairs, sufficient strength and rhythm confidence can produce a gentle double accent with both shoulders.
Two short smooth pulses do not speed up head nods or squats; weak music does not trigger them. Frequency and strength live in the catalog's `accents` section; an empty section or `pairs: 0` disables accents.
The motif changes after four complete left/right pairs; arm, shoulder and step parameters blend smoothly.
Each motif's `patterns` define short sequences of complete pairs; the default dance alternates heel raises with fully planted feet.
The next trip through the catalog uses the next pattern variant. A zero keeps both feet planted for that pair while the upper body keeps dancing; empty `patterns` disable that motif's steps.
The `passages` section compares smoothed energy with a slowly changing reference from preceding music, rather than only a fixed recording volume.
When music calms down, heel raises and knee dips shrink substantially while shoulders and arms continue more gently; returning energy smoothly restores the range.
The default response time constant is one second, with three seconds for reference increases and 45 seconds for decreases, so individual beats do not switch styles.
This responds to energy changes rather than identifying verses, choruses or genres. `passages: null` retains the original energy scaling without this additional adaptation.
The pelvis transfers weight between planted feet; during a heel raise the toe stays on the floor.
Energy controls the range, bass and treble affect shoulders and arms; uncertain tempo or silence gradually suppresses heel raises.
The catalog separates content from code: edit motifs and the pair count without changing the algorithm; an empty list retains the planted-foot groove.
The underlying upper-body multiplier is 1.5, with smoothed onset accents and confidence-based attenuation.
Hips sway and turn gently, the pelvis lowers into beat-driven knee bends, and the feet ease into a slightly wider stance.
In the slower style, each squat spans two beats and the complete left/right pair spans four beats.
Every-beat mode performs the same pattern twice as fast: one beat per squat and two beats per pair.
Both retain a broad, softly rounded bottom and a damped response scaled to the selected movement speed.
In the base groove, lateral sway and twist share the same phase; heel raises adapt lateral sway to the supporting foot.
The underlying mirrored arm rhythm and a shared energy/band sample for each pair keep both halves balanced outside motif transitions; the new asymmetry deliberately alternates the leading arm over multiple pairs.
Unrelated idle body movement fades out while dancing. Quiet passages bypass the shared-pair hold.
Detected onset accents affect the upper body rather than abruptly driving the pelvis down.
Choose **Full body** under **Framing** to see the leg movement.
Energy controls amplitude, frequency bands affect accents and arm motion, and confident BPM gradually aligns movement timing.
Forearms turn forward and slightly toward each other at the elbows with increasing dance strength (energy, intensity and tempo confidence), capped at 110° from the initial outward direction on both sides.
Palms also rotate around the forearm axis according to dance strength. Approximately 10° is subtracted from the original upward roll: the right thumb points farther right and the left thumb farther left. The correction fades in with elbow rotation; the total cap is 45°.
The elbow gain is 3.0 and wrist gain is 1.35 times dance amount, with separate smoothing (0.12 seconds for elbows, 0.16 for wrists).
Elbow rotation changes are limited to 2 radians per second so the wider range avoids abrupt movements during startup or attenuation.
At ordinary dance strength the forearms point approximately forward to slightly inward; the total wrist rotation cap is 45°.
During dancing the fingers also close slightly into a loose fist, including a gentle thumb curl. The grip fades in with the elbows and returns to the relaxed default pose when dancing stops.
The forearms also pitch approximately 10° downward at the elbows while preserving their horizontal heading; the pitch fades in with elbow rotation and fades out as movement subsides.
Smoothed tempo confidence scales motion parameters quadratically from 8% at no confidence to 100% at full confidence,
including upper-body amplitude, hip movement, knee-dip depth and stance width.
A reliable estimate (confidence at least 50%) is remembered for ten seconds by default when confidence drops, including partial drops.
After that its strength follows an S-shaped fade: slow reduction at first, faster in the middle, then slow again at the end. Unconfirmed tempo still expires after thirty seconds at the defaults.
The oscillator keeps the remembered BPM during the hold and free-runs through uncertain phases. After the hold, dance speed gradually decreases toward 40 BPM alongside movement amplitude, using the same S-shaped fade. For example, from 120 BPM at the defaults, after the ten-second hold its target speed reaches approximately 103 BPM in another six seconds, 80 BPM in ten seconds and 42 BPM in eighteen seconds. Movement smoothing adds a small delay. Once memory expires, slow residual swaying remains; a weak unconfirmed estimate does not speed it up again. A newly reliable rhythm smoothly restores speed and realigns phase without a pose jump. This only affects procedural movement speed: measured diagnostic BPM and uploaded-clip timing are not rewritten. Silence and lost input still fade movement to a stop.
Very quiet and silent musical breaks also use the configured tempo hold and fade while capture continues.
The dance retains its last audible energy during a silent break; measured energy and BPM remain unchanged.
Silence cannot start a dance without a previously confirmed tempo. Tempo history expires according to the configured hold and fade.
Lost/stale input or stopping capture also clears the memory. A newly confirmed tempo change replaces the stored estimate.
A fresh reliable estimate (at least 60%) uses a faster, still blended startup.
Startup is smoothed according to the configured attack time. Uncertain/remembered estimates retain the gentler startup.
The following shared **Music analysis** values save automatically and apply without restarting capture:

**Random dance turning** slowly turns the whole avatar, including its feet and uploaded dance clips,
up to 30° either side of its starting direction. It alternates sides with random endpoints of 5–30°,
takes 10–18 seconds per turn at full strength and holds for 1–5 seconds at each endpoint. It eases in
and out. Turning slows with the strength and tempo of the actual dance movement. During very slight
movement or slow passages, it holds the current angle and resumes smoothly when movement increases.
Disabling the option, ending the dance or starting a higher-priority action smoothly restores the
forward direction. Hiding or replacing the avatar resets it. The checkbox is off by default and saves
automatically.

Animation source changes crossfade from the last visible pose over 1 second, including lost BPM, silence and interruptions. Imported clips fade in and out over up to 1 second (less for short or faster clips); manual stop takes 1 second. Repeated clips share one fade envelope across the entire series: each ramp is one quarter of the series duration, bounded to 0.5–1 second and at most half the series duration. A 0.77-second clip repeated twice therefore uses 0.5-second ramps. Music dance clips use this envelope to crossfade directly with the continuously running procedural dance, including legs and hips, without passing through idle or restarting the dance attack after the clip ends. Built-in gestures use 0.5 or 1 second envelopes. Camera transitions remain 2 seconds. Saved dance timing overrides are preserved.

| Timing | Default | Range |
|---|---|---|
| Remember tempo after rhythm loss | 10 s | 0–60 s |
| Fade after tempo hold | 6 s | 0.1–30 s |
| Dance start time | 0.5 s | 0.1–5 s |
| Dance stop time | 1 s | 0.1–60 s |

Hold/fade apply to uncertain tempo and quiet or silent musical breaks. Stale input and stopping capture clear history.
Every reliable tempo frame renews the hold, even when its confidence is below an earlier peak. The hold starts at the last reliable frame, not the strongest estimate.
Dance stop time controls release after disabling dance or analysis, or losing fresh capture frames. It does not replace tempo hold/fade during musical breaks. Timing edits save while typing; invalid values show a validation message when leaving the field.
Fade scales the duration of the S-shaped transition rather than specifying a clip duration. The transition lasts (20/6) × fade, with zero slope at both ends; final memory expiry remains hold + (20/6) × fade. A fade value of 6 seconds therefore gives a 20-second transition after the hold. Saved timing values remain unchanged.
Start/stop times are approximate procedural response times; joint damping and pose blending remain active.
Stopping music-owned uploaded clips uses the selected stop duration. Confirmed priority actions can interrupt them immediately.
Without a reliable recent estimate, only small residual movement remains, even at **Very lively**.
The analysis panel still shows measured BPM/confidence; **Moving to the remembered tempo.** beside the avatar indicates extrapolation.
Silence or stale audio frames fade movement out.
`web/avatar-music-legs.mjs` solves both legs with two-bone IK after the normal pose blend.
It preserves bone lengths and the calibrated foot height/orientation during swaying and squatting.
Each foot moves outward by at most 4.5% of leg length as the stance opens, typically a few centimeters;
the stance narrows again as motion fades. Movement scales to the measured leg lengths.
Models without complete leg chains retain upper-body movement without pelvis displacement.
The default catalog has zero lateral/forward offsets and whole-foot lift. Heel raises change ankle orientation and position around the fixed toe; the other foot stays planted.
Whole-leg lifts and steps are reserved for possible separate, more complex choreography rather than this in-place dance.
Longer choreography and visual refinement on more characters remain future work.
The layer is independent of **Idle body movement** and has its own explicit opt-in.
Manual/VRMA/test animations, explicit manual recording, speech preparation/playback and response generation take priority;
music motion resumes smoothly afterwards if enabled and fresh audible input is present.
Random idle animations are suspended while music movement is enabled. Listening standby and unconfirmed microphone sound
do not block music movement: background music may itself trigger speech capture or local transcription before an address is recognized.
Confirmed animation commands and response processing still take priority, and dancing resumes afterwards.
The status beside the avatar explains pauses and waiting for audio. Offscreen/disabled avatars do not animate;
scrolling to the avatar resumes the layer without replaying old beats. Hiding the page may pause rendering, but music capture remains active.
The motion layer is `web/avatar-music.mjs`, connected through local `hlas:music-state` and `hlas:music-features` events.

Random idle animations do not start while music analysis is running, including silence or when music movement is disabled.
Starting analysis also interrupts an idle animation already playing; stopping analysis starts a fresh idle interval.
Manual playback, voice commands and communication event animations retain priority.

**Uploaded dance animations:** expand a non-system animation in the Avatar library, enable **Dance animation**,
enter **Animation BPM** (30–300, decimals allowed). Changes save automatically; disabling dance keeps its BPM for later use.
Custom uploaded clips offer **Estimate BPM from motion**. Experimental local analysis follows foot, pelvis and hand speeds and positions in the original clip (at most its first 60 seconds). Alongside regular loops, it searches overlapping six-second segments, removes slow drift and compares recurring support from multiple joints; the full choreography need not repeat. A chance match in a single segment is insufficient. Local suggestions remain tentative; real dance clips now have regression coverage, not verified original music tempo labels. It suggests BPM and half/double-tempo alternatives; the field changes and autosaves only after clicking **Use … BPM**. Analysis alone never overwrites manual or empty BPM values. Periodicity strength is not the probability of recovering the original music tempo. Short or irregular clips may produce no estimate; check tentative suggestions against the preview and flashing BPM indicator. Analysis needs neither music nor network access, does not pose the live avatar, and does not yet locate the first beat within the clip.
There is one dance checkbox; **Use when idle** and **Enable automatic animations** are not required for music playback.
Music analysis and **Let the avatar move to the music** must be running, with audible input and a confident live tempo.
The scheduler chooses uniformly from matching uploaded clips, avoiding the last clip when alternatives exist.
**Music analysis → Dance animation BPM tolerance (± %)** sets the shared tolerance for every uploaded dance clip:
0–50%, default 10%, saved automatically on the server and available in Settings. The difference is measured against
the animation's BPM: 120 BPM at 10% accepts music from 108 to 132 BPM. Zero requires an exact tempo match.
Changing the tolerance takes effect immediately, including validation of loading/playing music-owned clips.
It reuses the existing minimum/maximum idle interval as a random pause before the first clip and after each completed clip.
Each clip's existing **Minimum repeat interval** also applies, sharing history with manual and other automatic playback.
There is no additional probability or frequency setting. Between clips, or when no eligible clip matches, procedural dancing continues.
Playback speed is set from the detected BPM when a clip starts; **Every other beat** halves that speed. A style change returns to procedural movement
before scheduling another clip. Loaded clips start on the next detected beat; their authored first beat should be at time zero.
Repeat count and height correction still apply. BPM alone cannot repair a mismatched loop boundary or detect the first beat inside a clip.
Quiet/stale audio, stopped dancing/capture, major tempo changes, hidden avatars and higher-priority actions release music-owned clips.
Manual playback remains at its authored speed and is not cancelled by stopping music.

**Computer audio through Windows (WASAPI)** works even when both Mika and music are in Firefox.
Choose this source, select the headphones/speakers that actually play the music (or the system default), then start analysis.
No screen sharing is needed. **Refresh audio outputs** reloads the device list after connecting headphones or changing devices.
The default output is resolved when capture starts; an active capture stays on that output until stopped.
It includes all sound on the selected output, including notifications and Mika's speech.
Existing installations need `.\.venv\Scripts\python.exe -m pip install -r requirements.txt`, followed by a server restart.
`setup.cmd` also installs the Windows-only `PyAudioWPatch==0.2.12.9` dependency.

`music_capture.py` captures Windows audio in memory and sends only RMS, sample rate, session time and a bounded spectrum
to the browser. `web/music-native.mjs` feeds these into the same local feature analysis as browser inputs.
One native capture is allowed at a time; another tab cannot read or stop its owner's session.
Native music features arrive over one persistent HTTP NDJSON stream instead of repeated frame requests, without WebSockets. Frames retain their capture order and timing. Stop/navigation aborts the stream and sends a release request; a disconnected or stalled stream releases capture, with a five-second lease as a fallback.
The Windows adapter uses [WASAPI loopback](https://learn.microsoft.com/en-us/windows/win32/coreaudio/loopback-recording).
The provider registry in `MusicCapture` and router in `web/music-sources.mjs` allow additional native sources without
changing the analysis or panel. A future Linux provider can use a PulseAudio monitor source or PipeWire sink capture
([PulseAudio](https://wiki.freedesktop.org/www/Software/PulseAudio/FAQ/), [PipeWire example](https://github.com/PipeWire/pipewire/blob/master/src/examples/audio-capture.c));
Linux capture is not implemented yet and no working Linux option is advertised.

The analysis layer is in `web/music-analysis.mjs`, browser capture in `web/music-input.mjs`, and the panel in `web/music-ui.mjs`.
No capture starts automatically. `MusicInput.start('microphone', {deviceId})` or `start('shared')`
must be invoked from an explicit user action; `stop()` releases the tracks and audio context.
Shared capture requires the browser's source picker and an audio track; a source without shared audio is rejected.
The shared video track is kept alive for the capture session but its frames are not read.
Existing user verification confirmed microphone and Windows WASAPI capture. In Chrome, capture worked with an application
or entire screen, but not the selected YouTube window; Firefox screen sharing returned no usable audio track.
These are the existing results of specific trials; additional browser/device combinations still need verification.

`sample()` returns local features or `null` when inactive, suspended or already sampled at the same audio timestamp.
Features contain time in seconds (browser audio context or native session), RMS, smoothed energy (0–1), silence,
relative bass/mid/treble power, onset candidates, provisional BPM, confidence (0–1) and beat phase (0–1 or `null`).
Tempo estimation in `web/music-tempo.mjs` combines weighted beat grids with autocorrelation of continuous attack envelopes
in `web/music-periodicity.mjs` (bass, 100–250 Hz and broadband). Independent band detectors prevent bright hits
from suppressing a following bass attack. Normalized periodicity and a broad, soft preference around 120 BPM help
resolve competing subdivisions; this is not a fixed tempo or a hard limit. Initial acquisition requires at least
2.5 seconds of spectral history and four onset candidates. Missing beats and extra hits preserve interval history.
An independent branch in `web/music-continuous-tempo.mjs` also regularly searches for smooth absolute-level modulation
in bass, mids and RMS, even without detected attacks. It compares up to eight seconds of history with the latest three seconds;
the first proposal requires at least four seconds and repeated confirmation. Held tones, simple swells and random noise
do not provide sufficient rhythmic evidence in synthetic regressions. Equally supported multiples favor the shortest repetition;
this does not resolve general musical half/double-tempo ambiguity.
This branch returns BPM and confidence but leaves phase `null` (`phaseConfidence: 0`): energy maxima do not reliably establish beats.
The dance follows speed without forced alignment; uploaded clips still require known phase to start.
WASAPI keeps up to 96 derived spectral frames in memory and transfers all unread frames in order using a sequence cursor,
so HTTP streaming does not discard intervening attacks. Backlog overflow is counted in `droppedFrames`; no PCM is queued.
Continuity favors the current grid, and a different tempo needs repeated supporting evidence before replacing it.
Brief uncertainty retains a provisional BPM with falling confidence; the attack branch expires after two seconds without support.
Missing attacks do not erase continuous level analysis. That branch expires within one second without fresh confirmation,
and needs up to another 1.25 seconds after modulation ends to reject the previous rhythm; capture interruptions reset analysis.
**Music diagnostics** reports whether tempo is tracking, being confirmed after an irregular/missing beat, or still being searched for.
Sampling interruptions up to 0.75 seconds preserve history; a long-gap frame cannot manufacture an onset.
This remains a heuristic rather than a music/speech classifier; dense syncopation, half/double-tempo ambiguity
and other recordings still need evaluation. A regression from Alok's *Love Again* around 0:55 now measures approximately
128 BPM instead of the reproduced 192 BPM. The fixture stores only derived attack envelopes and timestamps, without audio.
Synthetic tests also cover competing 120/192 BPM layers and genuine pulses across 60–200 BPM.
The graph is muted to prevent feedback and uses neither STT nor cloud requests or persistent audio storage.

The user positively assessed the in-place dance, heel raises, double shoulder accents, sequences and energy adaptation.
Further visual refinement on additional characters and assessment of short dance responses and holds remain open; automated tests do not replace this assessment. Glances, arm asymmetry, chest counter-motion, facial expressions and persistent upper-body profiles have been verified by the user.
The remaining work is listed in [Extensions to dancing to live music](../FUTURE_WORK.md#-extensions-to-dancing-to-live-music).
The motion adapter consumes derived features separately from audio capture; future choreography can build on that boundary.
Verification: `python -m unittest tests.test_music_capture tests.test_backend`, `node tests/test_music_native.mjs`,
`node tests/test_music_analysis.mjs`, `node tests/test_music_input.mjs`, `node tests/test_music_ui.mjs`,
`node tests/test_avatar_music.mjs` (including foot contact/orientation, knee direction, arm bounds and changed leg proportions at three scales), `npm run test:js`.
`node tests/test_music_motion_quality.mjs` checks confidence attenuation, smooth squat bottoms at 30/60/120 FPS and the fourth intensity level.
`node tests/test_music_tempo_memory.mjs` checks tempo hold/fade, slower movement after the hold, reset after stopping capture and mirrored base body/arm/squat pairs.
`node tests/test_music_tempo_slowdown.mjs` checks speed during the hold, slowdown toward 40 BPM using the configured fade, simultaneous amplitude reduction, memory expiry without renewed acceleration, smooth rhythm recovery and silence stopping at 30/60/120 FPS in both rhythm modes.
`node tests/test_music_tempo.mjs` checks continuous BPM through missing/extra onsets, timing jitter, brief sampling gaps and real tempo changes.
`node tests/test_music_dance_rhythm.mjs` checks double cadence, unchanged source BPM, smooth live style switching and symmetry at 30/60/120 FPS.
`node tests/test_music_choreography.mjs` checks motif sequencing, supporting feet, balance and smooth steps at 30/60/120 FPS.
`node tests/test_music_dance_details.mjs` checks occasional double accents on the rig, weak-music gating, fixed toe contact during alternating heel raises, VRM 0/1 and missing-toe fallback at 30/60/120 FPS.
`node tests/test_music_dance_phrases.mjs` checks calm/energetic transitions at different volumes, tempo continuity, smaller knee dips, step/in-place sequences and explicitly empty patterns at 30/60/120 FPS.
`node tests/test_music_dance_phrasing.mjs` checks opposite-side responses with varied emphasis, one-beat upper-body holds, continuing leg motion and independent gaze, smooth release, priority interruption and data-driven opt-out at 30/60/120 FPS in both rhythm modes.
`node tests/test_music_continuous_tempo.mjs` checks onset-free 60–200 BPM, separate phase confidence, tempo changes and rejection of held tones, noise and swells.

## Bluetooth headsets: music quality while the microphone is active

Classic Bluetooth headsets use A2DP for high-quality stereo music and HFP/HSP for simultaneous microphone input and playback. Opening the headset microphone can switch playback to a lower-quality, usually mono call mode, affecting both music and Mika's voice. Continuous listening keeps the microphone open even while waiting for an address. This is a Bluetooth profile limitation, not a speech-recognition or music-analysis setting in Mika. Sony WH-CH700N and WH-CH720N are examples of headsets without LE Audio support.

- **Temporary workaround:** turn listening off with the top listening button while enjoying music or watching Mika dance, then turn it back on when needed. This releases the listening microphone; the system normally restores music mode automatically, possibly after a short delay. Voice commands are unavailable while listening is off. The headset microphone must also be released by any test recording, microphone-based music analysis, other browser tab or application. Merely muting input or ending a voice conversation does not necessarily release it. Use shared audio or Windows WASAPI for music analysis to keep dancing without the headset microphone.
- **Keep voice commands available:** leave the headset selected as the Windows output for music and Mika's voice, but select a webcam, laptop or USB microphone explicitly under **Settings → Microphone**. Stop and restart listening after changing the input; release any connected test microphone as well. Webcam video does not need to be enabled to use its microphone. No other application should keep the headset microphone open.
- **LE Audio headsets:** Bluetooth transport and codecs are handled by Windows, drivers and the headset; Mika needs no special code changes, only selection of the desired microphone. Stereo playback with the microphone active requires compatible LE Audio hardware on both sides, suitable drivers and an updated Windows 11 24H2 or newer. Bluetooth 5.x alone does not guarantee support, nor does LE Audio guarantee exactly the same quality as playback with the microphone off. See Microsoft's [LE Audio support check](https://support.microsoft.com/en-gb/windows/hardware/bluetooth/check-if-a-windows-11-device-supports-bluetooth-low-energy-audio) and [quality settings and requirements](https://support.microsoft.com/en-gb/windows/hardware/bluetooth/configuring-bluetooth-le-audio-quality-settings-on-windows-11).
