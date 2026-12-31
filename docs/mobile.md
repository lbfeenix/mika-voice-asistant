# Mika on Android

[Documentation index](../README.md)

The phone keeps the latest overview from your PC, accepts notes and reminders and renders Mika
locally. For new chat replies, Mika must be running on the PC with the selected model available.
The development build supports Android 10 and later.

ChatGPT conversations on your phone follow **Allow web search for current information** in
**Settings → AI model and chat (LLM)** on your PC. With search enabled, the model can check
the weather forecast online, for example.

## Location and time in chat

When you send a question, Mika may request approximate location permission. If you grant it,
the phone includes approximate coordinates and estimated accuracy. If location is off or you deny
permission, Mika uses the default location set on the PC if available. If permission is granted
but the phone cannot get a fix less than two minutes old within 3.5 seconds, it sends the question
without a location. A place named in the question takes priority. Change the permission in
Android settings under **Mika → Permissions → Location**.

The phone sends the time, time zone and current UTC offset even with location turned off.
Mika uses these to interpret expressions such as “tomorrow” and “this week”. **Today** still
uses the PC settings.

## Chat tools

The phone uses the Home Assistant connection, calendars, web search and other tools available
to the selected model on the PC. Enter commands that require an open editor in the PC web interface
on the computer. The phone tracks the individual question while waiting. If the connection drops
after you send a command, check the chat result or device state before repeating it.

## Installation and connection

1. On the PC, update Mika’s dependencies from `requirements.txt` and start Mika. Expand
   **Android phone** in settings and select the PC’s local IPv4 address. If both devices use
   Tailscale, you can also select the PC’s VPN address.
2. Open `app-debug.apk` on your phone and confirm installation. On first launch, allow notifications
   if you want the phone to deliver reminders.
3. Click **Pair a phone** on the PC. The two devices need network connectivity during pairing.
   Tap **Scan QR code** on the phone and point the camera at the code in Mika’s settings.
   Generate a new code if it expires. Refresh the device list on the PC after pairing.
   The phone appears under its model name.
4. Under **Settings → Connection** on the phone, you can edit the local and remote addresses.
   Both use `https://address:port`. Mika tries the local address first, then the second address.
   She checks both against the certificate identified by the QR code. During an outage, you can
   still view the last synchronized data.

The PC uses a separate HTTPS port shown next to the QR code (TCP 8767 by default). Allow incoming
connections only from the chosen home network or VPN in your firewall. The regular web interface
stays on the local address. **Revoke access** invalidates a single phone’s token. After disconnecting
on the phone, you can erase its data and pair it again. Check the number of pending items first.
All paired phones share conversations, projects, reminders, notes and watch summaries.
You can revoke access for each phone separately.

## Appearance

**Settings → Appearance → Use PC appearance** is enabled by default. After synchronization,
the phone uses Mika’s web theme and color. It remembers the last selection offline and uses
dark green before the first transfer.

Tap a light or dark theme or a color swatch to customize the phone. All seven web colors are
available. Changes take effect immediately and are saved only on the phone. Enable **Use PC appearance**
to restore the last synchronized settings.

## Avatar and voice commands

After updating, restart Mika on the PC and refresh the page to start sending the new music data.
While Mika is open, the phone checks the avatar selection, reactions and animation settings on the PC
every five seconds. It applies changes even during a dance. The initial transfer downloads the selected
VRM and custom animations assigned to commands, touches or idle events. The phone caches them for
offline use. If you select Jarvis on the PC, the latest VRM selection supplies the character for motion.
Before pairing, you can use the default avatar included in the APK.

Control the camera directly on the avatar in chat and dance mode.

- Tap a body part to trigger its reaction. Assign it on the PC under **Event reactions → Double-click
  areas**. One tap is enough on the phone. Mika plays the assigned animation, shows any response
  over the scene and reads it aloud if speech synthesis is enabled.
- Drag one finger sideways to rotate Mika or vertically to view her from below or above.
- Spread two fingers to zoom in or pinch to zoom out. Move both fingers together to pan.
  You can pan and zoom at the same time.

Start dragging outside the avatar to scroll the conversation.

In chat, try saying **wave your left hand**. When the input is empty, Mika executes the recognized
command immediately. Submit a typed command with the send button. The phone plays the gesture
and displays the response from **Event reactions**. Edit commands and animations there on the PC.
The phone uses the PC avatar’s idle and random animation settings. For random animations, enable
playback on the PC and assign animations to the idle event.

## Speech recognition and synthesis

Choose speech recognition (STT) and speech synthesis (TTS) independently in **Settings** or
**Speech** in chat. Choose recognition before dictating for the first time. Android’s system voice
reads replies by default. The app remembers your choices after closing.

| Mode | Speech recognition | Speech synthesis |
| --- | --- | --- |
| Android – system (automatic) | The system service may use the internet. | The system voice may use the internet. |
| Android – offline only | Android 13 or later must confirm a downloaded model for the selected language. | Mika uses an installed voice for the language that works offline. |
| MIKA PC | The phone streams microphone audio to the PC. Tap **Finish recording** for the PC to transcribe the whole recording. The limit is 65 seconds. | The phone sends text to the PC and plays the incoming audio using the PC’s voice, speed and volume. |
| Off | Type your question. | Read the answer as text. |

The speech language follows the communication settings on the PC. You can choose a different
recognition language there. For offline-only recognition, select a specific language. Automatic
detection prevents the phone from checking model availability in advance. Install missing languages
or voices in Android settings, then reopen the mode selector.

**MIKA PC** shows whether the chosen service runs on the PC or in the cloud. Mika uses the service
configured when transcription or synthesis starts. Transcription requires Mika running on the PC
and a connection to the paired phone. If the connection drops or the language is unavailable,
the feature pauses and keeps the selected mode. You can switch modes manually.

Voice output applies to replies, gestures and touch reactions. Mika skips Markdown formatting
and reads link labels aloud. Sending a question transfers its text to the PC even with local
transcription.

## On the go

- **Chat.** Select a conversation by title or choose a project and a related conversation. Edit
  dictation before sending, replay the last reply or stop playback.
- **Inbox.** Share a link, text, JPEG, PNG, WebP or PDF from Android. Tap **Photo** to take a picture
  in Mika. The phone limits attachments to 5 MiB. Add instructions and choose a conversation.
  **Save note** holds the item for later. **Send now** requires the PC to be reachable. Long-press
  Mika’s icon for the quick note shortcut. On the PC, open the phone settings to insert a note
  into the chat input. You can open pending attachments offline. After delivery, the file stays on
  the PC. Opening the note on the phone downloads the attachment again and requires a connection.
- **Today.** You can listen to the overview. It uses connected calendars, task sources and the weather
  location set on the PC. Create reminders offline, snooze for ten minutes or mark them done. Android
  may delay delivery to save battery. The system schedules background sync. Tap **Synchronize**
  to refresh immediately.
  Reply to a reminder, notification or scheduled task result in chat. You can mark notifications as read.
- **Watches.** Allow the manufacturer’s app to write to Health Connect. In Mika, select metrics
  for local reading, grant system permissions and separately choose summaries for the PC.
  Available data depends on what the manufacturer writes. Sharing with the PC is off by default.
  The phone shows the source and update time for available measurements, wake time and progress
  toward your step goal. The weekly view compares steps, sleep and workouts with the same days last week.
  During sync, Mika checks the last fourteen days for changes. Before sending queued metrics,
  she checks the current read and sharing permissions for each metric again.
  Expand **Today → Watch** below the clock on the PC. It shows the latest
  available day and expands to show steps, distance, sleep duration and workout count for today and
  the previous six days. Missing values are omitted. New measurements correct earlier daily values.
- **Watch data in chat.** In **Android phone** settings on the PC, you can enable **Include watch
  summaries from the last 7 days in chat**. It is off by default. Once enabled, Mika adds available
  daily totals to every question for the selected model. This applies to local and online models and
  chats from both the PC and phone. Turning it off stops future sharing. Existing replies stay in
  the conversation.
- **Dance.** Start your player, open Mika and choose **Dance**. Try playback capture with the system
  confirmation dialog or Visualizer. Some apps restrict access to the signal. Enable the microphone
  only for ambient sound. **MP3** opens a local file.
  For PC music, enable rhythm sharing in the phone settings on the PC and start music analysis.
  Mika automatically follows the shared rhythm in chat, portrait and dance mode. Tap **PC** to
  resume sharing after using another source. The phone receives analysis results including tempo,
  phase and energy per frequency band. Reception resumes after a brief outage and pauses when the
  app is hidden. Adjust rhythm, motion intensity, rotation, responsiveness and dance clips on the PC.
  If the player restricts analysis, say **Mika, dance for me** or choose **Solo dance** for a dance
  independent of the music. Edit the command in the dance start event reactions on the PC.
  The phone downloads wake words and commands during sync. If you already customized commands,
  add your own dance variant to the list.

## Building the debug APK on Windows

Use JDK 17, Android SDK platform 36 with build tools 35.0.0, Node.js and the project Python environment.
Set `JAVA_HOME` and `ANDROID_HOME` to the corresponding tool locations. Run these commands in
PowerShell from the project root. Skip the first step if the Node packages are already installed.

```powershell
npm ci
.\.venv\Scripts\python.exe scripts/package_mobile_avatar.py
.\mobile\gradlew.bat -p mobile :app:assembleDebug :app:testDebugUnitTest
```

The script packages the local VRM and web animation scene into the APK. The result is
`mobile/app/build/outputs/apk/debug/app-debug.apk`. Gradle uses the development computer’s debug
signing key. To update an existing installation, sign with the same key. Uninstalling removes the
local profile, unsent notes and reminders stored only on the phone.
