# Speech recognition and listening

[Documentation index](../README.md)

## Automatic handoff and continuous listening

After updating, restart the server and reload with Ctrl+F5. No additional installation is needed.
Enable each automation separately:

- **Automatically transcribe manual recordings when finished** applies to manually started recordings.
- **Automatically send new transcribed questions** sends new questions to the selected model without a click. With ChatGPT, this uses the subscription limits.
- Automatic reading of new answers from this tab prepares and plays speech.
- **Continuous listening with addressed questions and an open conversation** keeps the microphone open and processes speech segments locally.

For the first test, enable listening but leave automatic sending off. In Czech mode, say
**“Ahoj Miko, kolik je hodin?”**, wait for a pause, and check that only “kolik je hodin?” remains as the question.
Then try a follow-up without the address; it should enter the field. Say **“Konec Miko”** and verify that unaddressed speech is ignored while **“Miko, a co zítra?”** is still accepted.
Enable automatic sending and reading for the complete pipeline. ChatGPT sign-in and model selection are still required.

### Who the speech is addressed to

While listening is on, an addressed question such as **“Miko, jaké bude počasí?”**
is accepted at any time, without a prior greeting. The address is removed before sending.
A single addressed question leaves Mika waiting for the next address.

**“Ahoj Miko”** or **“Miko ahoj”** opens a conversation without an address.
Every subsequent accepted speech segment is treated as intended for Mika, including follow-up questions
such as **“A co zítra?”**. The greeting can include the first question, as in
**“Ahoj Miko, kolik je hodin?”**. Exact local music and animation commands also work without an address
in this mode; approximate command matching still requires an explicit address or greeting.
Speech from other people or a television can therefore also be accepted while the conversation is open.

**“Konec Miko”**, **“Miko konec”** or the configured inactivity timeout ends only the mode without an address.
The microphone remains enabled and addressed questions and commands still work immediately.
Unaddressed speech is then ignored; mentioning the name partway through a sentence is insufficient.
The setting **End conversation without an address after inactivity** retains the previously saved duration.
Each accepted question renews the timeout, which pauses during recording, transcription, response processing
and playback, including the short playback cooldown. Time spent preparing or speaking the answer does not
consume the interval available for the next question. An addressed question outside a conversation does not open one.

Address matching ignores accents, case and punctuation.
Ending a voice conversation does not erase history, start a new chat or turn off the microphone;
existing conversation context continues to support follow-up questions. Manually disabling listening releases
the microphone completely. Rules apply to pause-delimited speech segments, not each grammatical sentence
within one segment.
**Never** disables automatic ending of the mode without an address: an open conversation stays active until explicitly ended. Silent listening in this mode allows spontaneous remarks and idle animations; actual voice activity and response processing still pause them. Otherwise, available inactivity timeouts are 10, 20, 30, 45, 60, 90 or 120 seconds, or 5, 10, 15 or 30 minutes.
English mode uses its own address/phrases, for example **“Hello Mika”**, **“Mika bow”** and **“Goodbye Mika”**.

### Local commands from text chat

Type **Ahoj Miko** / **Miko ahoj**, **Konec Miko** / **Miko konec** or an addressed known command such as **Miko ukloň se** in the question field
and submit normally. These exact commands are handled locally before preparing an LLM request, without sending
them to the model or creating a chat turn. They work without ChatGPT sign-in and during a response.
Selected attachments remain ready to send.

Text start/stop commands control the same voice session when continuous listening is enabled.
A text start does not activate the microphone. A text stop stops speech and clears queued voice questions,
like the spoken stop phrase. Ordinary typed questions need neither an address nor an active voice session
and continue to the LLM. Mentioning a command inside a longer question does not execute it.
Typed commands do not use approximate STT-error matching.

### How speech is captured

Conversation status appears directly in the header beside the assistant's name, for example
**Mika / Listening is on**, **Thinking…** or **Loading speech recognition…**.
Hovering or focusing the link with the keyboard shows a tooltip with details, including
concurrent model loading and error explanations. There is no separate center bubble,
voice-model preparation overlay or long status block above the chat.

The microphone button in the header toggles listening and shows its current state.
It remains available when the chat is hidden. Enabled listening is distinguished from
actual speech capture and temporary pauses during a reply.
When you return to the page, Mika resumes the microphone’s audio context if suspended.
If samples stop arriving, Mika tries to recover with the same microphone and preserves the
voice conversation. If audio fails to resume, she reports a listening error.

| Microphone state | Button appearance | Meaning |
| --- | --- | --- |
| Conversation active | Green microphone fill | Accepting speech without an address. |
| Approaching the limit | Orange pulsing fill and countdown | From 45 seconds, shows seconds remaining before the shared 55-second recording limit. |
| Recording limit reached | Red fill and exclamation mark for 5 seconds | The 55-second limit was reached; the question will not be sent automatically. |
| Error | Red fill and exclamation mark for 5 seconds | A microphone or transcription error occurred; see the tooltip for details. |
| Microphone unavailable | Red highlight and exclamation mark | No microphone is selected or available. The system default counts as a valid selection when an input device exists. |
| Recording | Blue pulsing fill | Capturing the question, including pauses and continued speech. |
| Standby | Green microphone fill | The microphone is on; waiting for an addressed question or greeting. |
| Paused | Orange microphone fill | Capture is paused during the assistant's reply or shortly after playback; listening remains enabled. |
| Transcribing | Blue microphone fill | STT is running while the microphone listens for continuation. |
| Connecting | Orange microphone fill | The microphone is being connected. |
| Off | Gray crossed-out microphone | Voice listening is completely off. |

The button tooltip describes its action, current state and, during recording, the recording duration.
An exclamation mark and strikethrough supplement the colors. Pulsing respects the system's
reduced-motion setting. While thinking or playing a reply, listening status remains readable
on the microphone while the text beside the name describes the assistant's activity.

The speaker button between the microphone and **Stop all** temporarily mutes all Mika playback,
including speech, sound reactions, spontaneous remarks and previews.

| Audio state | Button appearance | Meaning |
| --- | --- | --- |
| Preparing TTS | Orange speaker | The voice model is preparing and the button remains available. |
| Sound on | Green speaker | Mika audio is enabled and nothing is playing. |
| Playing | Blue speaker | Mika is playing speech or another sound. |
| Sound off | Gray crossed-out speaker | Mika playback is muted. Unmuting preserves the volume. |

Playback continues silently while muted, so elapsed audio does not replay.
Mute lasts until sound is restored or the page is reloaded.

After the configured pause (including the 1-second option), STT starts while the microphone continues
buffering the same utterance. Sustained speech resuming before the transcript is committed invalidates
that result. After the next pause, the complete accumulated audio is transcribed again; this can repeat.
Only one STT request runs at a time, and only the latest waiting snapshot is retained. The audio thread
confirms that no continuation has started before any transcript, voice command or gesture is accepted.
There is no additional fixed waiting interval. Brief clicks do not count as sustained continuation.
Once a result is committed, later speech starts a new utterance. The combined recording retains the
55-second limit; reaching it does not automatically send the question. Disabling listening clears the buffer.

An LLM or Home Assistant failure ends that request without blocking new voice questions. A failed
voice command is not restored into the question field, and questions queued before the failure are
discarded rather than retried automatically. The error stays in the status line; user-written drafts
and failed manual questions remain protected in the input field.

Before automatically handing off a transcript, continuous listening checks recognition confidence, estimated
non-speech probability and repetition. Single-word transcripts have stricter thresholds so coughs/noise are
less likely to become questions. Rejected results are not sent to the LLM; the session remains active until
its normal timeout. This heuristic can reject unclear real speech and cannot catch every false transcript.
Manual transcription tests remain unfiltered. API results include raw text, segment metrics and any rejection reason for debugging.

**Transcription strictness** is configurable in **Settings → Microphone**.
Choices are **Relaxed**, **Normal** (original thresholds), **Strict** (new default) and **Very strict**.
The server saves `sttStrictness`; the next captured segment uses it without restarting listening.
Higher strictness rejects more uncertain results but may also reject real short/unclear answers.
It is not a cough detector or a ban on the word “konec”; confidently recognized words can pass in every mode.
The API returns the selected mode as `quality_level`. Manual comparison transcription remains unfiltered.

- No cloud recognizer or separate neural wake-word detector is used. Local Whisper transcribes short segments
  even while Mika waits for her name. Outside an open conversation, Mika sends only questions addressed to her to the model.
- **Pause before starting a question** defaults to 2 s. While Mika waits to be addressed, it
  starts at the end of the last speech, even after transcription. Disable it or choose 0.5 to 5 s.
  Open conversations and dictation skip this requirement.
  With **Use Silero VAD for automatic listening** enabled, Mika processes each 32 ms audio frame
  locally in a browser worker. Only detected speech reaching the volume threshold restarts the
  pause. The header shows **Waiting for quiet**. Typing and chair squeaks count toward quiet
  time when classified as noise. Other voices and some coughs can restart the wait.

  Mika retains the original audio until classification. With Silero disabled she uses volume
  alone. If loading fails or processing falls three seconds behind, Mika shows a warning in
  microphone settings and falls back to volume detection. For missing libraries, run `npm ci`
  from the project root and restart Mika.

  By default Mika needs 160 ms of speech at onset. With Silero, only the beginning needs to
  cross the volume threshold. Mika preserves softer syllables classified as speech and tolerates
  dips totaling up to 80 ms, retaining audio from the start of the wake phrase.
  **Pause that ends a question** remains a separate setting that determines when transcription of a captured segment begins.
  Up to 0.5 s before detected onset is retained. Subsequent transcription uses [Silero VAD](https://github.com/snakers4/silero-vad) from [faster-whisper](https://github.com/SYSTRAN/faster-whisper).
- Lower the threshold (e.g. -48 dBFS) if quiet speech is missed; raise it if noise triggers too often.
  Increase the pause when thinking pauses split questions too early.
  Earlier setup notes used 1.4 s by default and 2.8 s as a longer example; current choices are 0.5, 1, 1.5, 2, 2.5 and 3 s.
- Segments are limited to 55 s. Reaching the limit does not automatically send an incomplete question; try a shorter one.
- In basic mode, new segments are neither captured nor queued during LLM waiting or speech preparation/playback.
  An additional 650 ms is allowed after speech ends. Enable headset mode below for simultaneous listening.
- Conversation timeout does not run during speech or the assistant's answer.
- Ignored speech outside an open conversation is not added to recording comparisons; the latest local transcript may remain temporarily in server memory.
- Manual recording is disabled while continuously listening. Disable listening to run comparison tests.
- Use one voice tab. STT and conversation state are shared by the server.
- Automatic sending does not overwrite a typed draft. Insert/send the transcript manually in that case.
  Repeated transcriptions of the same recording are not resent automatically; network failures are not retried automatically.

Verification without a microphone: `node tests/test_microphone_indicator.cjs`, `node tests/test_voice_routing.cjs`, `node tests/test_segmenter.cjs`,
`node tests/test_listen_frontend.cjs`. These cover addressing, timeouts, sessions, pre-roll, pauses,
ignoring unaddressed segments outside conversations, response gating, cumulative STT continuation, stale-result suppression,
audio-thread finalization, recording limits and microphone release.
Actual headset sensitivity and pause detection require the user's listening tests.

### Simultaneous listening with a headset

Two independently saved options are off by default:

- **Keep listening during responses with a headset** keeps the microphone active during LLM and TTS processing.
- **Interrupt response with a new question** also lets a new accepted voice question or greeting stop the current response.
  It only applies when simultaneous listening is enabled.

Both can change while listening. Previously saved simultaneous listening is preserved;
interruption is never enabled without explicit opt-in.

Transcribing one segment still briefly blocks capture of the next.
Without interruption, accepted voice questions enter a queue when automatic sending is enabled (up to 10 waiting).
The queue is shown below chat status and can be cleared by its button.
Questions are sent one at a time as soon as the previous text generation finishes, without waiting for its audio.
The next LLM answer and speech can be prepared while the previous one plays.
A separate audio queue preserves every sentence and answer's order. A new automatic or manual question alone
does not stop prepared speech. Pausing the player pauses queued playback; preparation can continue up to the buffer limit.
Synthesis runs one segment at a time, prioritizing the currently playing answer. The global buffer holds up to eight
WAV segments including the current one, and no more than two waiting segments per answer; remaining text waits unsynthesized.
This applies to both sentence streaming and full-answer speech.
A manual question draft or selected attachments pauses automatic queue dispatch.
A failed/interrupted previous response does not automatically advance the question queue.
Without automatic sending, the latest transcript remains available through **Use latest transcript**.

The queue exists only in the current page's memory. A new/different chat or account, stopping listening,
the stop phrase, disabling automatic sending or explicit interruption clears waiting questions.
The stop phrase still explicitly stops speech and returns to waiting for an addressed question.
Outside an open conversation, unaddressed room speech is not handed off. During an open conversation, all accepted speech is treated as intended for Mika.

With interruption enabled, a recognized address or question stops the assistant's voice.
If text is still being generated, the app also requests cancellation of that response stream.
The stream closes at the next received event; the incomplete exchange is not included as completed model history.
The new question is sent if automatic sending is on, otherwise it stays in the field.
A slow/disconnected request can take time to stop. After 20 s of waiting, the new question remains for manual sending;
there is no automatic retry. Completed text answers remain in history even when their playback is stopped.

Interruption is not an immediate first-word detector: it waits for a pause and local transcript confirming an accepted question or greeting.
With speakers, AI speech may feed back into the microphone and trigger unwanted reactions; use a headset.
Disabling simultaneous listening restores microphone gating during responses.

Verification: `tests/test_voice_question_queue.cjs` checks FIFO ordering, dispatch after the LLM finishes while TTS
continues, draft protection, duplicate prevention and cancellation. The microphone-controller test covers separate
interruption opt-in and ignoring unaddressed speech outside conversations. `tests/test_speech_queue.cjs` checks preparation of future speech,
playback order, buffer limits and cancellation of all waiting answers.
HTTP conversation tests verify rejecting a late old response and accepting a new question; SSE tests verify stream closure.
Real-headset concurrency requires user verification.
