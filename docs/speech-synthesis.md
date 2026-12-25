# Speech synthesis and voice library

[Documentation index](../README.md)

## Response voice

Mika reads with the selected voice and speed. When matching audio is available, she plays
it immediately. [Replaying replies](#replaying-replies) also works for multi-part answers.

**Conversation volume** in Response voice (TTS) controls answers, repeated reading and voice samples (default 100%).
**Remark volume** in Spontaneous remarks applies automatically to remarks and their previews (default 50%).
**Vocal reaction volume** in Vocal expressions applies to both audio and text event reactions (default 65%).
All three values are saved on the server, work during playback and range from 0–100%; zero mutes audio. They do not change system volume.

**Response voice** is below the conversation. In Settings, choose a **Speech synthesis** engine and then one of its voices.
[Piper](https://github.com/OHF-Voice/piper1-gpl) uses the CPU, optional [XTTS-v2](https://huggingface.co/coqui/XTTS-v2) uses an NVIDIA GPU, and optional [ElevenLabs](https://elevenlabs.io/) and [Gemini TTS](https://ai.google.dev/gemini-api/docs/speech-generation) require an internet connection.
Mika remembers the selected engine and each engine’s last voice for each conversation language.

### ElevenLabs for transcription and speech synthesis

- Save an API key in **Settings → Integrations → ElevenLabs**. Mika encrypts it with Windows DPAPI.
  The server can also read `ELEVENLABS_API_KEY` from its environment. Enable Speech to Text for
  transcription, Text to Speech for synthesis, Voices → Read for voice lists and User → Read for credit status.
- In **Speech to text (STT)**, select **ElevenLabs - online**. Scribe v3 transcribes individual WAV segments
  from manual recording and automatic listening, including segments captured before Mika detects her name.
  Pause-based segmentation and command routing remain local. Silero VAD, transcription strictness,
  reference recordings and decoder settings apply to local Whisper.
- In **Response voice (TTS)**, select **ElevenLabs - online** and choose a voice from the API.
  Select the synthesis model independently of the voice. The default Flash v2.5 is a fast option at
  0.5 API credits per character. The menu shows each model’s base rate. Flash v2.5 and Multilingual v2 support
  adjustable speech speed. Default voices appear as long as ElevenLabs provides them. Add Infinity voices
  to **My Voices** in ElevenLabs, then select **Reload ElevenLabs voices** in Mika. These voices require
  a paid plan for API synthesis. The menu excludes voices with custom rates or live moderation.
  Voice Library voices you added appear as unavailable on the Free plan. Mika hides copies explicitly
  marked as unsaved in My Voices and voices past their service retirement date. After moving to a paid
  plan, open ElevenLabs under Integrations to refresh the plan and the voice menu. Automatic preparation
  of saved vocal reactions uses a local voice.
- Opening ElevenLabs in Integrations loads the credit balance and checks key permissions. Mika also
  checks permissions after saving the key. These checks send no text or recording for processing.
  The next reset date and time follow the monthly cycle reported by the service.
- **Monitor ElevenLabs credits** is off by default. When enabled, Mika checks the balance about once a
  minute and warns below 20%, below 10%, and at 0%. It records each threshold once per cycle, including
  across restarts. Warnings are saved in notification history and read through the standard event reaction
  while the interface is open. If an online voice is selected, this warning uses local Piper so it can play
  after credits run out. Edit the wording in the ElevenLabs settings or the event editor.
  If service is unavailable or credits run out, switch to Piper, XTTS or Whisper in Settings.

### Gemini TTS

Gemini is temporarily disabled for legal reasons. The engine remains visible but cannot be selected; existing saved keys and voices are preserved. If Gemini was previously selected, choose another engine. The following description preserves the instructions for possible later reactivation.

- In **Settings → Integrations → Gemini**, save an API key from [Google AI Studio](https://aistudio.google.com/apikey)
  for a project with billing disabled and confirm free mode. In **Settings → Response voice (TTS)**, select
  **Gemini TTS - online**. Mika encrypts the key using Windows DPAPI. The project's billing status cannot be
  verified from the key, so the user must keep billing disabled.
- In **Response voice (TTS)**, independently select the Gemini 2.5 Flash TTS (Preview), 3.1 Flash TTS (Preview),
  3.8 Flash TTS (expressive), or 3.8 Flash-Lite TTS (speed) model. 2.5 Pro TTS requires a paid plan and cannot be selected.
  Google plans to shut down both 2.5 TTS models on December 18, 2026. The model is saved with the TTS settings,
  and the menu offers 30 built-in speakers for both Czech and English.
  Switching models preserves the selected speaker, and the language profile remembers the voice selection. Samples,
  responses and remarks use shared WAV playback. Speech speed is an instruction to the model, so actual tempo may vary.
  Separate audio streaming is not implemented yet.
- The free quota depends on the project and can be checked in [Google AI Studio](https://aistudio.google.com/rate-limit).
  An error appears when the quota is exceeded. A local voice can be selected manually. Text is sent to Google,
  which may use free API data to improve its products. For users in the EEA, Switzerland and the United Kingdom, paid-service data processing rules also apply to free quotas. The user supplies their own key and must comply with [Gemini API terms](https://ai.google.dev/gemini-api/terms), including age, use-purpose and regional restrictions. Rules for making the API client available to other users and data processing rules are separate. Custom voices designed in Google AI Studio cannot yet be selected in Mika.

### Playback and reading aloud

Piper and XTTS run locally without cloud credits. Piper uses no VRAM.
The standard installation downloads female **Kasandra** (Czech, medium) and **Amy** (English, medium) voices into `models/piper`. They are the defaults for their respective languages; saved custom selections are preserved.

1. Restart the server after updating and reload with Ctrl+F5.
2. Select a voice and click **Play sample**. Compare the voices and adjust speed if desired (0.5×, 0.7×, 0.85×, 1×, 1.15×, 1.3× or 1.5×).
3. After the model answers, click **Read latest response**.
4. Optionally enable automatic reading of new answers sent from this tab.
   With sentence streaming enabled by default, speech starts after the first complete sentence and its audio are ready.
   Otherwise, it waits for the full answer, which is still divided into text segments.
   **Wait for the complete response without splitting text** (off by default) takes precedence over both splitting
   switches and disables them without changing their saved values. Automatic and manual reading of a complete response
   then uses a single TTS request. This saves Gemini's daily quota in particular. The selected engine's length limit still applies.
   Reloading history does not automatically play it.
5. **Stop speech** stops playback or cancels waiting for generated audio.
   Speech also stops before a new recording, another question or a new conversation.
6. Replay using the player or save the audio manually as WAV.

If the browser blocks autoplay, click ▶ in the player.
The selected voice is preloaded silently when the page opens and when the voice changes, so model loading can
overlap with recording or waiting for the LLM. Only one model stays in memory. If reading starts before preloading
finishes, it waits for the same speech lock; preloading failure falls back to normal loading during synthesis.
Model loading is measured separately from synthesis. It can still delay speech immediately after startup or a voice change.
Cancelling a wait does not stop CPU work already running, but its result will not play.
Trying another voice too quickly reports that the previous one is still being prepared.
Mika reads single-line code blocks. It skips multiline blocks during streaming and says
“The code sample is in the text” when synthesizing the full text in one pass. Reading leaves the history text intact.
Mika reads the hostname of any visible web address, for example `www.auto.cz` from
`https://www.auto.cz/nakup?test=1`. This applies to HTTP(S) addresses, `www.` addresses and bare domains.
For links, Mika reads the visible label and shortens any address in the label the same way. It skips link targets,
image addresses and the source list below the answer. Streaming keeps an address in one segment. Dots in the hostname
are spoken as “tečka” or “dot” according to the language.
Surrounding sentence punctuation remains available for segmentation. Bare-domain recognition is heuristic;
standalone common filenames such as `README.md` and `config.defaults.json` remain readable.
A single reading is limited to 16,000 characters. Audio is generated in memory and written to disk only by the save button.
Judge rhythm and naturalness by listening. Sentence streaming generates separate clips; small gaps and less continuous
intonation than a full recording are possible.

### Selecting XTTS-v2 voices directly in the application

**Settings → Response voice → XTTS** lists **Ana Florence**, **Barbora MacLean** and the other built-in voices.
The same 58 speakers are available for Czech and English.
Select a voice and click **Play sample**. The choice is saved just like Piper, including its language profile.
The same voice is used for answers, replaying history and remarks. Speed, stopping playback and lip movement
continue to use the shared speech queue.

XTTS preloads silently after the saved voice selection is restored, and when selected manually.
Preparation loads the model and runs a short silent warm-up through the same inference path as speech,
once per worker. Warm-up audio is discarded and never played or saved. The first preparation can take about
a minute; progress and errors appear below the player. “XTTS is ready” appears only after preparation completes.
Starting playback earlier can still wait for that preparation. One separate local process holds the model on GPU
and changes speakers without reloading or repeating a successful warm-up.
Playback shares an ongoing preparation request and shows that it is waiting for preparation rather than synthesis.
Stopping cancels that playback wait; background preparation may finish normally. If real speech starts without
preloading, it initializes the model directly without inserting a separate silent warm-up before the requested text.
Switching back to Piper terminates the XTTS process and releases GPU memory. Active synthesis finishes first;
stopping playback discards its result and the remaining queue. With complete-WAV synthesis, the current computation
finishes normally. With XTTS audio streaming, disconnecting the stream stops its worker once the disconnect is detected;
the next request may need to reload the model. The browser controls the shared text-segment playback queue in both modes.

**Settings → Response voice** includes two independent switches:

- **Split sentences into smaller clauses** (`splitSpeechClauses`, on by default) enables comma, quote,
  parenthesis and similar boundaries for both Piper and XTTS, including saved answers. When off, sentences and
  the configured long-segment word limit still apply; the minimum-clause-length setting has no effect.
- **Stream XTTS audio while it is generated** (`xttsAudioStreaming`, off by default) starts playback
  once at least three seconds of audio arrive or a shorter segment completes. Piper leaves the saved
  choice in place and disables the control.

XTTS streaming uses local `inference_stream`, flushed PCM/WAV packets over HTTP, and Web Audio scheduling through
the existing player. It preserves volume, pause/resume, stopping, answer order and lip sync. Lead-in silence is added
once per text segment, not per technical audio block. Seeking and WAV replay/download become available once the
complete segment arrives. Autoplay restrictions may require clicking ▶. A segment is limited to 64 MiB of PCM;
incomplete or invalid streams report an error. The total/per-answer clip-buffer limits still apply to text segments.
The initial audio buffer smooths out variations in synthesis speed. When synthesis stays slower than
playback, it can still pause for more audio. Piper keeps the complete-WAV path.
For both Piper and XTTS, Web Audio keeps one output stream attached throughout an answer and plays 125 ms of
silence after each text segment before advancing or closing the output. This playback-only tail is not added
between technical streaming blocks or included in downloaded WAV files. The existing lead-in defaults to 125 ms.
GPU/HTTP check: `.venv\Scripts\python.exe scripts/check_xtts_stream.py`; it uses temporary settings, plays no audio,
and writes only to `test-output/xtts-stream-check/`. On November 9, 2026, RTX 3070: first audio after 1.675 s,
7 packets, total generation 10.583 s for 6.511 s of audio, after separate model loading and warm-up.

**Signed numbers:** the TTS input expands `-10`, `−10` and `+5` to spoken signs in the voice language
(Czech “mínus”/“plus”, English “minus”/“plus”). This applies at the start of text, after whitespace or
an opening parenthesis/bracket, with the sign immediately followed by a digit. Piper and both XTTS modes
share this preparation; displayed and stored answers are unchanged. Ranges such as `10-15`, dates and
Markdown list markers are not treated as signs. Translations live in `data/tts-symbols.json`.

**Abbreviation pronunciation:** Piper and both XTTS modes use `data/tts-abbreviations.json` with separate Czech and English pronunciations. The default dictionary contains 34 common, mostly technical abbreviations, such as Czech `GPU` → “dží pí jú”, `CPU` → “sí pí jú” and `USB` → “ú es bé”. Only complete known abbreviations with exact letter case are replaced; unknown abbreviations, lowercase `gpu`, and abbreviations inside longer words or identifiers remain unchanged. Text domain is not inferred. Displayed and saved answers remain unchanged. Edit the dictionary without changing code; data changes load at the next speech generation. An empty language dictionary disables conversion. Phonetic spellings assist synthesis; verify pronunciation with the selected voice.

**Units, ranges and equations:** before synthesis, both engines expand known unit symbols, including SI prefixes,
products, quotients and powers (`km/h`, `mg/mol`, `µg/m³`, `m/s²`). Czech unit forms distinguish one, two to four,
other integers and decimals; English distinguishes singular and plural. Prefix symbols are case sensitive:
`mg` is a milligram and `Mg` a megagram. The prefix catalog follows the [BIPM table](https://www.bipm.org/en/measurement-units/si-prefixes/).
Symbols, inflected names, aliases, prefix names, operator wording and context hints live in `data/tts-notation.json`.
This catalog can be extended without editing application code; unknown units remain unchanged.
Data units include bytes (`B`) and bits (`b`, `bit`) with SI prefixes: Czech `24 GB` is spoken as “24 gigabajtů”, `24 Gb` as “24 gigabitů” and `100 Mbit/s` as “100 megabitů za sekundu”.

- `10-20 km/h` becomes “10 to 20 kilometres per hour”; written-out known units also identify ranges.
- A typographic dash also identifies a range without a known unit. An ambiguous bare `5-10` stays unchanged.
- Numeric arithmetic supports `+`, `-`, `−`, `*`, `×`, `/`, `÷` and equality/inequality signs.
  `5-5=0` becomes “5 minus 5 equals 0”; explicit calculation context takes precedence over range detection.
  Verbal result cues such as “is”/“equals” also identify subtraction. Results are read, never calculated or corrected.
- `≥10`/`>=10` becomes “greater than or equal to 10”; `≤`, `<=`, `<`, `>`, `≠`, `!=`, `≈` and `±` are also read.

These are conservative notation rules, not a general algebra parser. Numeric dates and identifiers are preserved;
arbitrary units, grouped unit expressions and ambiguous natural-language context may need catalog/rule additions.
The browser preserves numeric operators and avoids splitting numeric ranges at their dash before sending text to TTS.
In Czech XTTS, periods after spoken equation results/range endpoints remain sentence punctuation, not ordinal suffixes.
Czech ordinal ranges also use their context: `10.–11. hodiny` becomes “desáté až jedenácté hodiny” and
`**21.–22. listopadu**` becomes “dvacátého prvního až dvacátého druhého listopadu”. Both engines share this
preparation. Hour forms, date forms, following nouns and range separators live in `data/tts-numbers.cs.json`;
the browser keeps ordinal ranges together while receiving text incrementally.

**XTTS trailing-period hack:** a sentence-final period can trigger an unpleasant extra sound,
such as a syllable resembling Czech “čé” or “ké”. This depends on the sentence and is especially disruptive in short remarks;
listening checks found that removing the final period suppressed the sound while keeping the voice natural.
XTTS therefore removes trailing periods (including ellipses before closing quotes or brackets) immediately before tokenization,
after sentence splitting in both the application and XTTS. This works around a model defect rather than fixing its cause.
Do not remove periods earlier: they are needed to split the text into segments correctly.
The same preparation applies to complete WAVs, audio streaming and the standalone listening lab;
displayed/stored text, internal punctuation, question/exclamation marks and Piper input are unchanged.

Czech XTTS input normalizes numeric dates, date ranges and ordinal numbers before Coqui's tokenizer,
whose bundled Czech num2words implementation cannot expand ordinals. Editable month names and ordinal forms
live in `data/tts-numbers.cs.json`; known dates use genitive day forms, other known ordinals use basic forms,
and larger ordinals fall back to cardinal numbers. This is speech preparation, not a complete Czech grammar engine;
stored chat text and Piper input are unchanged. Empty dependency errors now include an error class or a fallback message.

The `tts-numbers.cs.json` file is a Czech-specific workaround. English input skips this step
and Coqui handles number expansion directly, so no `tts-numbers.en.json` file is used.

The model, built-in voices and synthesis are local. Initial installation requires internet downloads. Model hub access and telemetry are disabled
during synthesis. The `.local/xtts-venv` environment does not change the `.venv` used by STT and Piper.
Whisper and XTTS do share VRAM; if memory runs out, the application reports an error rather than silently
changing the voice or moving computation to the cloud. All 58 XTTS voices share one model;
its download and cleanup use the shared voice cache described below.

Speaker definitions live in `data/xtts-voices.json`. Runtime defaults live in the `xtts` section of `config.defaults.json`;
partial user overrides belong in the top-level `xtts` section of `.local/config.json`.
`enabled: false` hides XTTS from available voices, `pythonPath` and `modelDirectory` specify the local installation,
and `requestTimeoutSeconds` bounds each request (300 s by default, range 10–900 s).
`warmupOnPrepare` defaults to `true`; explicit `false` skips warm-up and leaves first-inference initialization
to the first spoken clip. Editable warm-up phrases live in `data/xtts-warmup.json`.
Preparation reports `load_seconds` and `warmup_seconds` separately. Normal WAV metrics still show voice-loading
and synthesis time; preloading moves the initialization cost earlier rather than eliminating it.
GPU/HTTP verification on November 9, 2026 (RTX 3070): loading 30.83 s, silent warm-up 3.66 s;
switching speakers reused the worker with no repeated warm-up. Report: `test-output/xtts-app-check/20261109-132514/results.json`.
Explicit values are preserved; changing paths starts a new process on the next request.
With custom paths, keep `xtts.modelDirectory` consistent with the download location in `xttsLab.modelDirectory`.
The model and its output remain under the [noncommercial CPML](experiments.md#standalone-xtts-v2-listening-test-on-nvidia-gpu).

Checks: `.venv\Scripts\python.exe -m unittest tests.test_xtts_backend tests.test_xtts_worker tests.test_xtts_text tests.test_speech tests.test_config_defaults -q`,
`node tests/test_speech_queue.cjs` and `node tests/test_i18n.mjs`.
Real GPU and HTTP check: `.venv\Scripts\python.exe scripts/check_xtts_app.py`.
It verifies available voices, two Czech syntheses, process reuse across speaker changes and termination when switching back to Piper;
WAV files and results are saved only under `test-output/xtts-app-check/`. User settings are not changed.
Verified on November 8, 2026 with an RTX 3070: first load 30.5 s, speaker changes without reloading the model.

### One voice selector, automatic downloads and caching

Choose a voice in **Settings → Response voice**. The single menu includes ready and undownloaded voices
for the conversation language, marked **Ready to speak** or **Download model · size**. There is no second
model selector, **Use voice**, manual download action or catalog refresh control in the interface.
The bundled catalog includes 38 English and 3 Czech Piper variants and 58 XTTS speakers for both languages.
A link below the selector provides information about the selected model and its usage terms.
An explicitly empty saved choice remains empty. If no specific voice is selected and no cached fallback is ready,
the menu shows **Choose a voice…** and opening the selector alone does not download anything.

Selecting a missing voice starts a background download. Progress appears below the menu; once complete,
**Play sample** becomes available and the model preloads silently. Leaving the page, stopping playback or choosing
another voice does not cancel the server download. Downloaded models stay on disk, so switching back works offline.
Concurrent requests share the same transfer, including different XTTS voices. Pending speech can be stopped
without its audio playing later. Errors preserve the selected voice and expose **Retry voice preparation**.

The first XTTS selection also prepares the separate `.local/xtts-venv` environment if necessary; the main
STT/Piper environment is unchanged. The XTTS model is approximately 1.87 GB; its first environment installation
also downloads several GB of CUDA/PyTorch libraries. All 58 voices share the model, so changing speakers downloads
nothing else. `setup_xtts.cmd` remains an optional preinstallation method. Synthesis runs fully locally after installation.

**Remove unused voice models**, directly in voice settings, explicitly frees disk space.
Cleanup preserves the current choice, the loaded voice and voices saved in language profiles. If any protected voice uses XTTS,
the entire shared model is kept. Cleanup does not run during downloads or synthesis, remove the voice environment,
user recordings or unrelated files, or change saved choices. Ordinary voice changes never automatically delete models.
Automatic XTTS cleanup is restricted to model directories inside the project's `models/` folder.

Piper verifies sizes and MD5 checksums against its catalog; XTTS verifies sizes and SHA-256 values from
`data/xtts-model.json`. Partial transfers never become ready models and failed transfers can be retried.
Models live in `models/piper/` and `models/xtts-v2/`, outside Git and chat backups. Browsing the catalog
and using a ready voice require no internet. No subscription, API credit use or permanent audio history is added.
Piper multispeaker models still use their default speaker. Catalog source:
[Piper voices](https://huggingface.co/rhasspy/piper-voices/blob/main/voices.json).

Verification: `.venv\Scripts\python.exe -m unittest tests.test_voice_cache tests.test_voice_library tests.test_xtts_backend -q`,
`node tests/test_voice_library.cjs`, `node tests/test_voice_selection.cjs`, `node tests/test_speech_queue.cjs`.

### Reading while text is generated

Enable automatic reading and leave **Start reading sentence by sentence before the response is complete** checked.
The first finished speech segment goes to the selected local speech engine without waiting for the complete LLM response.
More segments are prepared during playback, up to two completed clips ahead.
Only one TTS synthesis runs at a time; clips play sequentially without overlap.
An unfinished final sentence without punctuation is read after the response completes.
With **Split sentences into smaller clauses** enabled, segments also split at commas, colons, semicolons and dashes.
Sentence endings and ellipses (`..`, `...`, `…`) remain boundaries with either setting.
Quoted and parenthesized passages are separated from surrounding text, including nested passages;
apostrophes within words, decimals, times, numeric ranges and word-internal hyphens do not create boundaries.
`speechClauseMinChars` (24 by default) avoids tiny clips at commas, colons, semicolons and dashes;
set it to 0 in **Settings → Conversation, storage and performance** to split even short clauses. Quotes, parentheses and sentence endings
are independent of that limit. Each clip retains its punctuation and the configured `speechLeadInMs` silence
(125 ms by default), which also provides a pause between segments. This can shorten the wait for the first words,
especially with XTTS; more short synthesis requests can increase total generation time.
Very long segments still split at word boundaries according to `speechChunkChars`. Splitting handles common
Czech and English abbreviations and Markdown code/links, but is not a complete language parser.
Manual reading of saved answers and **Read latest response** use the same segment boundaries and playback queue,
even when automatic reading or reading during text generation is disabled. Older messages do not need conversion;
their text is split whenever playback is started. Voice samples remain one text segment and can also use XTTS audio streaming.

Stopping speech, a new interrupting question or voice interruption discards the remaining queue and late results
from the old synthesis. The completed answer is not read again in full. LLM failure/cancellation stops the remaining
voice queue; already spoken sentences may have belonged to an answer that never finished.
The headset option also applies during queued playback.

If autoplay is blocked, click ▶ once; subsequent clips continue in order.
**Save this segment as WAV** saves the selected clip, including during manual reading of saved answers;
it does not combine the entire answer into one recording.
Verification: `node tests/test_speech_chunks.cjs` and `node tests/test_speech_queue.cjs`.

Voices and licenses:

- Kasandra: [ondrazarici / Cassandra-Kasandra-piper-cz](https://huggingface.co/ondrazarici/Cassandra-Kasandra-piper-cz),
  author Ondřej Šimek, CC BY 4.0 according to the model card.
- Jirka: [OHF-Voice voice datasets](https://github.com/OHF-Voice/voice-datasets), CC0 according to the model card.
- Model cards are in `models/piper/*.MODEL_CARD`.
- Piper runtime: [OHF-Voice/piper1-gpl](https://github.com/OHF-Voice/piper1-gpl), GPL-3.0.

### Additional Piper voices

Additional voices, including `en_US-lessac-medium`, can be downloaded through the voice library from the official
[Piper voices repository](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/lessac/medium).
Terms for the source voice data are linked from the
[Lessac model card](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/lessac/medium/MODEL_CARD).
Mika stores audio separately from conversation history.

## Replaying replies

Use a voice command or the message button to replay the last spoken reply from page memory,
including replies with several sentences. If text and speech settings match, Mika reuses
completed segments and generates only missing ones. Remarks and command reactions preserve
the recording. Reading another reply replaces it. Reloading the page releases it.

Mika also saves replies of **up to five words** in the shared local
[audio cache](voice-reactions.md) for reuse after restarting. The limit covers the entire reply
across all sentences. During streaming Mika writes the first segments to disk only after confirming
the complete length. The cache index includes the readable text of short replies.
