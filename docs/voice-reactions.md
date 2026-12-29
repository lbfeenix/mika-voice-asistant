# Event reactions and spontaneous remarks

[Documentation index](../README.md)

## Event reactions

The system event **Conversation - start new** opens an empty saved conversation, just like
**New conversation**. The previous chat remains in the library. The default command is
**new conversation** in English and **nový rozhovor** in Czech. Configure phrases, lines,
animations and double-click triggers in **Settings → Event reactions**. The reaction plays
after the new conversation opens. If another event already uses the default phrase, the
new event leaves that language’s phrase list empty.

**Question - voice input completed** (`question-input-completed`) indicates that a recognized voice question is complete before its transcript is passed to chat. It is not a command to stop recording. The former `question-end` event is migrated automatically when saved settings load, including state references; assigned animations and custom changes are preserved.

The **Answer - stop speaking** system event (default English command **stop speaking**, Czech **nemluv**) stops current reading and suppresses further automatic speech segments of the same reply. Text generation continues in chat; listening, music and dance mode remain enabled. The next reply is read according to settings again, and the silenced reply can be played or repeated manually. Configure the event like other system entries; enable it and set its phrases in an existing custom list. Its default reaction is silent.

The **Answer - repeat** system event rereads the entire latest reply in the current chat, including expressions, lip movement and emoji reactions just as during ordinary reading. Default English commands are **repeat** and **repeat that** (Czech **zopakuj** and **zopakuj to**). Configure phrases, double-clicks and accompanying lines and animations like other system events. Any accompanying line finishes before the reply repeats. The event does not generate a new model reply. In an existing custom event list, the new system entry appears disabled; enable it and set its phrases as needed.

**Settings → Event reactions** is a unified list with expandable details. System events have fixed functions and translated names. Custom events have editable names and execute no system operation. Depending on the event type, you can configure enablement, Czech and English trigger phrases and authored lines, animation assignments, random selection of one or sequential playback of all, timing, a repeat interval and optional double-click areas. Arrows reorder selected animations. A system function can have only one definition and a phrase cannot belong to two events available in the same context.

For **Daily briefing**, set whether the command is enabled and edit its trigger phrases. Configure its content and automatic playback in [Integrations](calendar-and-weather.md#daily-briefing).

In **Help → Commands**, click a name in the **Action** column. Settings opens the **Event reactions**
tab, expands the corresponding event and scrolls it into view. Commands to save and delete memory
open the shared **Knowledge - changed** reaction.

If a Czech spoken command fails the usual match, Mika tries dropping the standalone words `si`
and `mi` from commands of up to five words, excluding the assistant address. Mika compares the
result with full saved phrases and triggers a reaction only when exactly one available event
matches. For example, saving “zopakuj to” also accepts “zopakuj mi to”. A saved phrase containing
`si` or `mi` still requires them in this comparison. The speech transcript and text sent to chat
retain their original wording.

The editor shows phrases and replies only for the current conversation language; switching languages opens the other saved version. Triggers and replies use only the conversation language without falling back when a list is empty. Phrases contain commands without the shared address: at most 20 phrases per language; evaluated phrases are at most 80 characters, ICU templates at most 1000. At most 40 replies per language are read through the selected TTS voice at vocal reaction volume without an LLM. Empty phrases disable voice activation; empty texts leave events silent; empty animations retain only speech or the system operation. For explicit commands, cooldown limits speech rather than execution. A greeting combined with a question does not insert a separate greeting reply.

A command first dispatches its reaction while the system operation may start concurrently. Even “I am listening to the music” may be spoken before source opening finishes. Failure is queued after the entire original line and animation: **Error** indicates technical failure, while **Rejection** indicates a declined or unavailable request. Each has authored speech and animations. Their own failure cannot dispatch further error events. A new question, request, interruption or **Stop all** cancels pending reactions and follow-up corrections; it does not undo operations already performed.

On Quest, aim and press the right trigger or briefly pinch your right thumb and index finger
to select the same area as a double-click on the PC. The left trigger records a question.
Stroking the head and giving a high five have separate entries in the same list.
[Mixed reality controls](avatar.md#mixed-reality-controls).

**Try reaction** plays current speech and motion without executing a system operation or changing real event repeat intervals. Changes save automatically; text edits save after a short typing pause. Animation choices and double-click areas appear side by side. Custom entries can be added and deleted; system entries can be disabled or rebound, but their names are not editable. Animation definitions no longer own phrases or triggers. One activation dispatches one event.

The `eventReactions` list uses distribution values in `config.defaults.json` and user overrides in `.local/config.json`. An empty list `[]` explicitly disables assignments instead of restoring defaults. Phrases, animation pools, double-clicks and repeat intervals are configured exclusively on events. Animation metadata contains only movement properties and descriptions; language profiles contain the address and voice. Historical animation trigger keys are no longer supported; camera commands were migrated once. Authored text, empty values and language variants are preserved.

## Vocal expressions from text

In **Settings → Vocal expressions**, create a named expression and select an ElevenLabs voice.
If the response model does not support audio tags, Mika uses Eleven v4 for expression generation.
Write one variant per line, such as `[thoughtful] Hmm…` or `[laughs]`. Mika automatically adds a
short sentence to a standalone tag. To supply a sentence for trimming, append it after ` | ` on
the same line. When a sentence is present, Mika uses Scribe timestamps and a quiet gap to isolate
the expression. The key needs synthesis access and, for trimming, transcription access.
[ElevenLabs audio tag examples](https://elevenlabs.io/blog/elevenlabs-audio-tags-list#human-like-reaction-audio-tags-list).

**Generate vocal reaction** replaces all existing variants after successful generation. Play each
variant individually or let Mika choose one at random when an event fires. **Play vocal reaction**
uses the shared speech queue, vocal reaction volume and selected audio output. Mika marks saved
audio when its selected voice or model changes. The last saved clip remains playable when switching
to Piper or XTTS, when the API key or credits are unavailable, or when synthesis or trimming fails.

Event reactions and conversation reaction settings still select the same library item. Playback
works offline and never triggers generation. The catalog and WAV files default to
`.local/vocal-reaction-library/`.

### Waiting vocals and recording limits

In **Settings → Vocal reactions → Conversation vocal reactions**, enable **Fill response waiting**, set **Waiting delay (seconds)** and check one or more **Waiting sound groups**. Default delay is 2.5 s; range is 0.5–3600 s. This is disabled by default and requires automatic reply reading and a selected voice. Manage groups and recordings in the same saved vocals section. Group names use the interface language; system groups precede user groups, both sorted alphabetically. No checked groups means silence; an empty selection survives library loading.

During the initial wait for reply audio, each vocal first randomly selects a checked group, then an existing recording within it. Groups have equal probability regardless of recording count; the delay restarts after each completed vocal. Recordings may repeat within a pause and across replies. Playback uses the existing voice player, current voice and prepared conversions, reaction volume and current audio output. Missing audio is skipped; fillers never generate audio or request an LLM. Short neutral sounds such as “hmm…” suit waiting; users choose recordings.

Fillers stop when the first reply audio is ready, rather than at the first incomplete token. Reply audio takes priority even during a vocal, for streamed and whole-response reading. A new question, user speech or manual recording, stopping speech, cancellation or request errors cancel fillers. Vocals are not saved to chat or history. `waitingVocalDelay`, `waitingVocalEnabled` and `waitingVocalGroup` are saved in `.local/config.json` with defaults in `config.defaults.json`. Custom assignments and explicit empty values are preserved. `waitingVocalGroup` and `monologueVocalGroup` are lists of group identifiers. A legacy single group loads as a one-item list and an empty string as an empty list. Each mode has an independent selection; unavailable assigned groups remain checked and can be unchecked.

**Recording - approaching limit** and **Recording - time limit reached** have separate assignments in the reaction editor. The first occurs once at 45 s when microphone warning begins; the second once at the actual 55 s limit. Continuing the same utterance does not repeat the warning; short recordings and manual stopping do not trigger the limit event. Reaching the limit does not automatically submit an incomplete question. New events preserve custom assignments and explicitly empty event libraries. Assign animations, text or saved vocals. **Sound during recording**, described below, controls voice playback during ongoing listening; animations work in both modes.

For simultaneous playback and ongoing recording, configure **Sound during recording** in the same section. Choose according to actual output wiring; it is not inferred from device names. The same output can feed headphones or speakers, so names and enabled browser echo cancellation do not establish transcript protection.

- **Speakers / unknown output — skip recording sounds**. default. Listener sounds and spoken warnings are skipped during recording to prevent Mika's voice entering STT. Recording is not interrupted. Event animations remain available; waiting fillers still work after submitting a question.
- **Headphones — no sound leakage into the microphone**. This mode permits listener sounds and spoken limit events during ongoing recording. Choose only when actually using headphones without microphone leakage, and switch back before returning to speakers. This is the user's declaration of wiring, not an automatic echo measurement. Changing the mode stops a currently playing recording reaction.

For listener reactions, enable **Listener reactions during monologues**, set **Listener reaction delay (seconds)** (default 15 s, range 0.5–3600 s) and check one or more **Listener sound groups**. This is independent of automatic reply reading and waiting fillers and disabled by default. After the configured recording duration, a checked group is randomly selected, then one of its recordings. The delay restarts after playback; repeated recordings are allowed. Reactions do not interrupt recording, clear PCM, reset its limit or submit a question. No vocal starts during a pause, transcription or other speech; continuing the utterance does not start a new recording. Completion or stopping cancels pending vocal loads. Stopping speech suppresses further listener vocals until the current recording ends.

The 45 s warning interrupts and takes priority over ordinary listener vocals; no ordinary listener reactions continue in the last 10 seconds. Spoken warnings, including any TTS text, respect the same output mode as saved sounds. Recording stays continuous even when general listening during replies is disabled; that general setting for other speech is unchanged. Actually reaching 55 s triggers a second independent event.

`monologueVocalDelay`, `monologueVocalEnabled`, `monologueVocalGroup` and `recordingPlaybackMode` are saved in `.local/config.json` with defaults in `config.defaults.json`. Group contents stay in the existing vocal library; monologue listener reactions never call an LLM or generate new audio.

Automated tests cover loading and translating groups, repeated random selection during waiting and monologues, reply and warning priority, timer and late-load cancellation, recorder state and duration preservation, switching to speakers, limit events and HTTP availability of startup scripts. They do not confirm acoustic isolation of specific headphones or listening quality.

## Short spontaneous remarks

The only enable switch, **Play remarks automatically while idle**, controls automatic playback and is off
by default. It is saved in `.local/config.json` as `remarksAutomatic`; the default lives in
`config.defaults.json`. Disabling cancels the currently prepared or playing automatic remark.
Manual previews require no enable checkbox and work with automatic playback off.

**Settings → Spontaneous remarks** contains a manual preview library of 18 Czech/English character lines:
cheerful, playful, thoughtful and small vocal expressions. Filter by mood, choose a line or use
**Choose another remark**, then **Preview remark**. The text follows the conversation language independently
of the interface language. Playback uses the current response voice and speed, facial cues and optional gestures;
the gesture preference is saved on the server. An installed voice is required. TTS humming is experimental,
not a prepared musical recording.

Preview is available while idle: finish an active voice conversation first. Answer generation, microphone
recording/transcription, current speech, music analysis/dancing and avatar animation take priority.
**Stop remark**, **Stop all**, a new conversation/activity or changing the conversation language cancels a preview,
including pending synthesis. Speech recognition is paused even with simultaneous listening enabled and resumes
after a short speaker-tail guard. The remark does not activate a conversation or require an answer.

Mika makes no LLM call and leaves remarks out of chat history. Remarks and text lines for events,
including manual previews, share the local synthesized audio cache with
[replies of up to five words](speech-synthesis.md#replaying-replies). The readable index
`.local/speech-audio-cache.json` records the text, language, engine, model, voice and settings.
Each entry key matches its WAV filename in `.local/speech-audio-cache/`. A cache hit skips synthesis
and any ElevenLabs credit charge. The cache keeps up to 512 files or 128 MiB and evicts the
least recently used recordings. Each clip can be at most 4 MiB. Mika regenerates missing or corrupt audio.

**Automatic remarks** use the **Play remarks automatically while idle** switch described above, off by default. The default randomized interval is
8–15 minutes of suitable idle time (configurable from 1–86400 seconds), with at least 120 minutes before
repeating a line (configurable from 1–604800 seconds). When another eligible line exists, the last one is avoided.
Manual previews also count as use; browser local storage retains only IDs and timestamps, never audio.
Automatic selection uses the complete library; the mood filter only limits the manual list.

Automatic playback requires an enabled avatar, without an active voice conversation, transcription,
response or music. Manual animations take priority; ordinary random idle animations can yield to a remark.
Switching apps or tabs, clicking, typing, drafts and open dialogs do not reset the interval or stop playback.
Background playback does not require a visible avatar. After browser timer throttling or system sleep,
at most one due remark plays; missed remarks are not queued. Eligibility is checked again before playing
prepared audio. The browser may require a manual preview before allowing the first automatic playback.

**Quiet hours** default to 22:00–08:00 in browser local time and work across midnight; equal start and end mean all day. They limit automation while manual previews remain available. Disable **Play remarks automatically while idle** to stop automatic remarks. **Stop all** cancels the remark being prepared or played and starts a new ordinary interval; it does not introduce a timed pause. Separate do-not-disturb, timed suspension and pause/resume commands are intentionally not part of remarks. Legacy values for those options and the old master switch are removed on configuration load. Contextual conversation initiation, inventing new remarks through an LLM and actual humming recordings are not implemented.

The library is configuration data, not application code. The 18 defaults are in `config.defaults.json` under `settings.remarkLibrary`. A custom list belongs in `.local/config.json` under `values.remarkLibrary`; absent values use defaults. A custom list replaces the whole default list without merging IDs. `[]` means an intentionally empty library. New distribution entries do not overwrite custom libraries. Expand **Add or edit remark** in Settings, enter text in the current conversation language, mood, expression and optional gesture, then press **Add remark**. The other language may remain empty; prepare it with the Languages button. New entries are saved and selected for preview. Select an entry and use **Remove selected remark** to delete it. Saving is immediate; errors preserve the list and drafts. Use **Edit selected remark**, change fields and press **Save remark changes** to retain its ID. **Cancel edits** returns to adding mode. Library editing works with automation disabled; adding and editing never start speech. The first change saves the entire custom list, including retained defaults; the last remark can also be removed.

Stop the server before manual editing so that a later settings save cannot overwrite file changes.
Copy the default list into the existing `values` object in `.local/config.json`, then add, edit or delete
entries there. Preserve other values and configuration metadata. The following example shows only
content for the `values` object, not the complete file:

```json
{
  "remarkLibrary": [
    {
      "id": "my-remark",
      "mood": "Playful",
      "emotion": "happy",
      "gesture": "amused",
      "text": {
        "cs": "Dnes mám rozpustilou náladu.",
        "en": "I am feeling mischievous today."
      }
    }
  ]
}
```

Each item defines a unique `id` (1–80 lowercase English letters, digits, hyphens or underscores;
starting with a letter or digit), `mood` (`Cheerful`, `Playful`, `Thoughtful`, `Vocal expressions`),
`emotion` (for example `happy`, `relaxed`, `wink`, or `null`), `gesture` (for example `nod`, `amused`,
`curious`, `think`, or `null`), and `text` with nonempty `cs` and `en` values (at most 1000 characters each).
A library can contain at most 500 entries. Keep valid JSON; configuration is validated when loaded and saved.
Then restart the server and reload the page. Text follows the conversation language (default `cs`),
independently of the interface language; there is no automatic translation.

Verification: `node tests/test_remarks_scheduler.cjs`, `node tests/test_remarks_automatic.cjs`, `node tests/test_remarks_editor.cjs`, `node tests/test_remarks.cjs`, `node tests/test_listen_frontend.cjs` and `node tests/test_speech_queue.cjs`.
