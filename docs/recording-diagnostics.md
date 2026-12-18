# Recording diagnostics and response latency

[Documentation index](../README.md)

## Recording tests and diagnostics

- **Settings → Microphone → Test recording:** manual recording up to 60 seconds, microphone level and clipping indication, sample/reference sentence, playback and WAV download. Stop continuous listening before recording.
- **Settings → Speech to text (STT) → Transcription test and comparison:** transcribe the same recording with different models, CPU/GPU and VAD settings; compare transcripts, model loading and transcription times, RTF and approximate word error rate against an expected transcript; export results as JSON. The most recent accepted voice recording is also available for playback, WAV download and comparison after listening is stopped.
- **Settings → Music analysis → Music diagnostics:** input level, BPM, tempo confidence/status, onset and frame counters, analyzed duration, energy and frequency bands. Start/stop analysis controls remain available in the same section.
- **Bubble over the avatar at the bottom left:** current avatar state and the most recent body part hit by double-click. Double-click animation triggers continue to work.

Turning off **Enable speech recognition** stops listening and manual transcription, terminates the
Whisper process and releases the model from memory. Turning it back on reloads the selected model
from disk if it has already been downloaded. Turning on **Enable voice playback** prepares the
selected voice. Turning it off stops playback and synthesis for replies, events and notifications
and releases the Piper or XTTS model from memory. **Automatically read response text aloud**
controls automatic reading of replies.

Avatar diagnostics appears directly in the preview; other diagnostics remain in Settings. Close Settings to watch the avatar; music analysis continues while the page stays visible.

Closing Settings defers live diagnostic painting for music, microphone levels, avatar music status, resource status and voice preparation until the window opens again. Only the latest pending values are retained. Hidden memory and conversation summary views do not refresh from chat events. The idle manual microphone meter stops sampling until Settings opens; recording still collects audio-quality statistics. Music analysis, dance, continuous listening, downloads and voice preparation continue independently of these displays.

## Response latency

Connecting the microphone under **Settings → Microphone → Test recording** or enabling continuous listening starts optional background loading of the
selected recognition model on the selected device. Only already downloaded weights are used; missing models
are downloaded by the normal transcription request. Loading overlaps with microphone setup and speaking.
An early transcription waits for the same model lock; active inference cannot be replaced by preloading.
Preloading does not create a transcription job or overwrite its result. The model remains cached until the server
stops or another model/device is selected; a page reload alone does not unload it.

Transcription completion is checked every 100 ms in both modes, and incoming LLM text every 150 ms while answering
(plus local request/render time). This removes polling delay without changing recognition accuracy or the selected LLM.
The end-of-question pause remains configurable at 1–3 seconds. Shortening it can split a question at a natural pause.
Browser location can wait up to 8 seconds before submission; web search and Home Assistant tool calls can add further
network/model work. LLM first-text and total timings are shown separately from recognition loading/transcription timings.

Verification: `python -m unittest tests.test_recognition_prepare tests.test_backend tests.test_stt_quality tests.test_languages`,
`node tests/test_recognition_prepare.cjs`, `node tests/test_listen_frontend.cjs`.

## First test (about 10 minutes plus the initial download)

1. Click **Record sentence**, read the sample naturally, then **Stop recording**.
2. Listen to the entire recording: neither end should be missing, and speech should be clear and loud enough.
3. Use the sample as the expected transcript. If you misspoke, edit it to match what you actually said.
4. Select **turbo**, **NVIDIA GPU**, leave **VAD off**, and transcribe.
5. Transcribe the same recording again to measure performance with the model already loaded.
6. Switch to **large-v3** and repeat. Each model downloads its weights on first use.
7. Save results as JSON. Optionally save the WAV for a later Parakeet comparison.
8. Record 20–30 seconds of spontaneous speech, including a short pause, and compare both models again.

A new recording clears the displayed results for the previous one; export them first.
RTF = transcription time / audio duration. Loading and initial download are reported separately.
WER is an approximate word error rate: it ignores case and punctuation but treats digits and written numbers as different tokens.

## Initial-version verification

- WAV validation, truncated recordings, HTTP errors and concurrent-request checks passed (`python -m unittest tests.test_backend -v`).
- PCM encoding and Czech text comparison checks passed (`node tests/test_frontend.cjs`).
- Real turbo computation passed on RTX 3070 using CUDA / int8_float16, including HTTP requests with VAD.
- VAD removed test silence; without it, the model hallucinated text on silence.
- The user confirmed accurate spontaneous Czech transcription: about 18 seconds of speech transcribed in 0.67 s without VAD and 0.74 s with VAD.
- Connection tests cover PKCE/state/nonce, ID-token signature/audience/expiry, DPAPI, token rotation, streaming errors and HTTP history.
- `python -m unittest tests.test_backend tests.test_chatgpt -v` uses synthetic identities/responses without contacting the user's account.
- `node tests/test_chat_frontend.cjs` verifies transcript handoff, model selection, explicit sending and response display in a simulated DOM.
- The user verified real account sign-in and actual ChatGPT responses.
- Both Czech voices produced valid WAVs; Whisper retranscription matched the sample input. Voice tone/naturalness requires user judgement.
- `python -m unittest tests.test_speech -v` covers text normalization, request validation, concurrency and local HTTP audio delivery.
- Automated browser control was unavailable during initial verification; real-browser playback and controls required manual checking.
