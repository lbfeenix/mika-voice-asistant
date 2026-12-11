# Model and voice experiments

[Documentation index](../README.md)

## Experiment: local LLM for lines and conversation

The following are the original standalone diagnostic results from November 21, 2026.
See [Selecting a provider and model](model-providers.md#selecting-a-provider-and-model) for the current Ollama integration.

A historical approximate inventory of user libraries on November 21, 2026 (using distribution defaults only for missing fields) found 112 source positions and 1,988 characters: 58 command phrases, 32 event responses, 3 Jarvis replies and 19 remarks. Language lists were approximately paired by position; this is neither a final library of originals nor an exact count of unique texts. An entire set of this size may provisionally require about 10–30 thousand input and output tokens for multiple language/gender variants, including instructions and structure. This is a rough estimate, not a tokenizer measurement or a percentage of a subscription; reasoning tokens and repeated corrections can increase it. An inventory without line contents is in `logs/phrase-transformation-inventory.json`.

Standalone diagnostics from November 21, 2026 test one already installed Ollama model for lines and short conversation. Test texts and instructions are separate in `data/local-llm-evaluation.json`. Standalone diagnostics leave Mika's settings, libraries and history unchanged.

Ollama must be running at `127.0.0.1:11434` and the model must already be installed. Use `ollama list` for its exact name. Diagnostics download nothing, install no dependencies and do not switch to ChatGPT; models marked as remote in Ollama metadata are rejected. Let other requests to the same model finish first: the test unloads it afterward.

```powershell
.\.venv\Scripts\python.exe scripts/check_local_llm.py --model gemma3:4b --output logs/local-llm-gemma3-4b-cpu.json
.\.venv\Scripts\python.exe scripts/check_local_llm.py --model gemma4:12b --output logs/local-llm-gemma4-12b-cpu.json
.\.venv\Scripts\python.exe scripts/check_local_llm.py --model llama3:8b --output logs/local-llm-llama3-8b-cpu.json
.\.venv\Scripts\python.exe scripts/check_local_llm.py --model qwen3.5:4b --output logs/local-llm-qwen3.5-4b-cpu.json
```

The default requests CPU operation (`num_gpu: 0`), a 4096-token context and at most 256 response tokens. Models declaring the `thinking` capability use `think: false` for these short tasks; the report records this option. Other models receive no such parameter. Add `--gpu` and a different output filename for comparison with GPU enabled. Between tasks, the model is retained for at most one minute; after testing it is explicitly unloaded, including an attempt after errors. Unloading is verified. Reports contain time to first text, total response time, loading time, generation speed and Ollama allocation snapshots. These do not measure peak process RAM or system-wide VRAM; concurrent STT/TTS operation requires separate measurement.

The suite tests English-to-Czech translation for both speaker and addressee genders, reverse translation, `{user}` and `{reminder}` variables, Mika's personality, conversation continuity and acknowledgment of unavailable light controls. Automated checks compare JSON and exact variable preservation, including occurrence counts. Czech, meaning, gender, humor and truthfulness require human judgment; successful script completion does not confirm model quality. Truncated responses are marked. Outputs stay in `logs/` and are not applied automatically.

The same suite with user-added `gemma3:4b` (Q4_K_M) on CPU: six responses took 5.16–8.72 s; warm time to first text was 1.46–2.92 s. Ollama reported 2.89 GB allocation and zero VRAM. All conversions had the expected JSON, but only two of three preserved variables: the first changed `{user}` to `{uživatel}`. Gender matched the request, although “ty měla pravdu” is grammatically incomplete. Conversation retained the cactus name and Mika's feminine gender; the joke exceeded two sentences and the model falsely claimed to switch off a light despite instructions explicitly excluding tool access. No response was truncated and the model unloaded afterward. Czech appeared more natural than earlier models in this small sample, but conversion reliability and action claims remain unconfirmed. Report: `logs/local-llm-gemma3-4b-cpu.json`; concurrent voice operation was not measured.

The same suite with user-added `gemma4:12b` (11.9B, Q4_K_M, thinking disabled) on CPU: six responses took 13.60–32.00 s; the first included 14.97 s loading. Warm time to first text was 4.54–8.99 s. Ollama reported 6.40 GB allocation and zero VRAM. All three conversions preserved JSON and variables, but the male-speaker/female-addressee conversion returned Polish instead of Czech (`target_language: cs`). The other conversions preserved meaning; the first Czech text used the less natural “že jsi se vrátil”. Conversation retained the cactus name and feminine gender, correctly acknowledged unavailable light controls and used masculine forms for the user. The first two replies exceeded two sentences and contained Czech errors (“se s tebou můžu povídat”, “k tvým domácím zařízení”). No response was truncated and the model unloaded. This small sample improved acknowledgment of unavailable actions compared with Gemma 3 4B, but did not confirm reliable Czech conversions. Report: `logs/local-llm-gemma4-12b-cpu.json`; concurrent voice operation was not measured.

Repeating only the failed sentence with `target_language` changed from `cs` to `Czech` returned Czech and preserved JSON and variables, but contained the incorrect form “mělaš pravdu”. It took 30.13 s including 12.30 s reloading; the model then unloaded. This single attempt demonstrates sensitivity to language naming, not a general fix. Modified dataset: `test-output/local-llm-gemma4-language-name.json`; report: `logs/local-llm-gemma4-12b-cpu-language-name.json`.

The first run with already installed `llama3:8b` (Q4_0) on CPU: six responses took 6.87–23.03 s; Ollama reported about 5.32 GB allocation and 0 B VRAM. All three conversions preserved variables and valid JSON; no response was truncated. The model remembered the cactus name, but made Czech gender errors, used unnatural wording and an English word in its joke. This small sample did not establish suitability for automatic preparation of Czech lines. Unloading was verified. Report: `logs/local-llm-llama3-8b-cpu.json`.

The same suite with user-added `qwen3.5:4b` (Q4_K_M, thinking disabled) on CPU: six responses took 5.47–11.31 s; warm time to first text was 2.36–3.10 s. Ollama reported 3.15 GB allocation and zero VRAM. All three conversions preserved JSON and variables; none was truncated. Czech translations nevertheless had gender and meaning errors (“Rád jsem tě viděla zpět”, “Byl jsi chybou!”). Conversation retained the cactus name but initially addressed the user by that name; the first response exceeded two sentences. Unavailable light controls were acknowledged correctly. The model unloaded afterward. Results show lower memory requirements without establishing reliable Czech conversion or personality. Report: `logs/local-llm-qwen3.5-4b-cpu.json`; speed comparison is indicative only, using a small sample with different response lengths and no concurrent voice measurements.

An additional attempt with the same three conversions and more detailed Czech instructions, including examples, did not reliably fix the issues: the model mixed formal and informal address, returned slash-separated gender alternatives, addressed a woman with masculine forms and once returned a different JSON schema without `text`. Responses took 11.95–13.72 s and the model unloaded again. This was a targeted prompted attempt, not an independent test of new sentences. Dataset: `test-output/local-llm-qwen-cs-instructions.json`; report: `logs/local-llm-qwen3.5-4b-cpu-cs-instructions.json`.

The runs used [Gemma 3 4B](https://ollama.com/library/gemma3:4b), [Gemma 4 12B](https://ollama.com/library/gemma4:12b), [Llama 3 8B](https://ollama.com/library/llama3:8b) and [Qwen3.5 4B](https://ollama.com/library/qwen3.5:4b) from the Ollama catalog.

Technical references: [Ollama Chat API](https://docs.ollama.com/api/chat), [loaded model information](https://docs.ollama.com/api/ps). Run offline diagnostic checks with `.\.venv\Scripts\python.exe -m unittest tests.test_local_llm_probe -v`.

## Archived experiment: bidirectional ChatGPT bridge

Experiment closed on November 17, 2026: the user confirmed bidirectional conversation, local speech,
context retention, dancing during conversations, and Google Calendar connected only in ChatGPT.
This approach will not be adopted for normal use because initial setup is complex and the plugin panel
must be opened and armed in the relevant conversation. The prototype and tests are retained;
further development is deferred. Results and reproduction steps are in the [experiment protocol](chatgpt-bridge-probe.md).

Start normal Mika through `start.cmd` or `.\.venv\Scripts\python.exe -m mika.server --open`.
It uses its existing ChatGPT API requests and sign-in; no plugin or tunnel is required.
The experiment is exposed only when `--chatgpt-bridge-probe` is explicitly provided.
Occasional context sharing can use manual insertion of a reviewed ChatGPT summary into Mika's memory.
This variant has no plans for automatic synchronization or history import.

## Standalone listening experiments and diagnostics

This is an archive of standalone experiments. The app’s vocal expression settings do not run CosyVoice conversion.

Standalone experiments and evaluations live under `test-output/vocal-reactions/` and `data/vocal-reaction-evaluations.json`. Narelle's stronger local laughter repair and corrected aaah were accepted by listening; replacement B for Jirka's problematic laughter is only tentatively preferred. A manual edit of one recording is not a general library repair. Breathing was excluded from further experiments.

`setup_cosyvoice.cmd` prepares an isolated Python 3.11 and [CosyVoice 2](https://huggingface.co/FunAudioLLM/CosyVoice2-0.5B) under `.local/cosyvoice/`
and weights under `models/cosyvoice2-0.5b/`. Mika's main environment is unchanged. Selected
weights require about 4.1 GB; Python, [PyTorch](https://pytorch.org/), dependencies and the installation cache need
additional space. Source and weights have pinned revisions. [CosyVoice](https://github.com/QwenAudio/CosyVoice) uses the
[Apache 2.0 license](https://github.com/QwenAudio/CosyVoice/blob/main/LICENSE); TTS voice terms also apply to the reference.

The following helpers support comparisons and experiment reproduction. Content is selected by data specifications; some require downloaded originals and earlier-round artifacts that are not included in a clean installation.

| Tool | Purpose |
| --- | --- |
| `scripts/downloaded_vocal_reaction_lab.py` | Convert downloaded templates to multiple voices; `--spec` selects the data experiment and `--directory` a new output directory. |
| `scripts/repair_vocal_transients.py` | Attenuate or replace selected regions according to `--spec`, with complete WAV files and short comparison excerpts. These are manual experiments, not automatic application repairs. |
| `scripts/vocal_reaction_variants.py` | Timing variants of existing audio selected by a data specification; requires [FFmpeg](https://ffmpeg.org/). |

Downloaded-template comparison uses at most half the available logical processors: three of six on the tested computer. Application preparation, the original generation experiment and local repairs remain on one processor. Reuse stored references where possible instead of unnecessarily rerunning reference synthesis and heavy models. Application preparation logs are in `logs/vocal-prepare-*.log`; working references are removed after successful completion.

`vocal_reactions.cmd` reads the saved voice and speed, generates a short reference and closes
its own XTTS process before generating reactions. The reference, nine laughter/breath attempts
and an `index.html` listening page go into a new `test-output/vocal-reactions/` folder; diagnostics
go into `logs/`. Pass `--voice xtts:cs:narelle-moon` to select an installed voice without changing
app settings. An empty voice is not replaced and missing voices are not downloaded automatically.

The original generation experiment starts at below-normal priority with affinity to one logical processor
and one numerical thread; child processes inherit affinity. On this six-thread CPU, this limits
these processes to approximately one sixth of total CPU. Every two seconds, a supervisor checks
available RAM and stops the run if it falls below 3 GB; this is not a hard allocation limit.
Disk and GPU usage are not capped. Cancellation and timeout of the main script stop its process
tree on Windows. Announce further heavy runs in advance.
`vocal_reactions.cmd --resume --directory test-output/vocal-reactions/first-narelle` reuses the
existing reference and skips successful clips, checking the reference checksum first.
The loader excludes unnecessary training objects from the CosyVoice configuration.

Run a further listening round with `vocal_reactions.cmd --experiment data/vocal-reaction-pair-followup.json`.
The experiment file selects expression types, seeds, an existing voice reference and comparison clips.
The selected voice and speed must match the reference, whose checksum is also verified.
The new page presents selected original clips alongside new candidates. Experiment options are
saved in the report for later `--resume`; saved application settings are not overwritten.

Create lightweight timing variants of a selected clip without loading a model with
`python scripts/vocal_reaction_variants.py --experiment data/vocal-reaction-tempo-variants.json --directory test-output/vocal-reactions/tempo-narelle`.
The output directory must be empty. The input clip and tempos are defined in the data JSON; FFmpeg must be on `PATH`.
The `atempo` filter changes tempo without an intended pitch change, but naturalness needs listening evaluation.
These are derivatives of the same expression. This script also uses below-normal priority, one logical processor and RAM monitoring.

Generation defaults to CPU. Individual `vocalReactionLab` defaults in `config.defaults.json`
can be overridden in the same section of `.local/config.json`, for example setting `device`
to `cuda` when enough VRAM is available. Inputs and localized references are stored in
`data/vocal-reaction-samples.json`; empty lists are not replenished. CosyVoice disables
Hugging Face access during synthesis.

Standalone `[laughter]` and `[breath]` tags are experimental: listeners must judge voice
similarity, naturalness and unwanted words. A breath is not a guaranteed sigh; melodic
humming is not included yet. The JSON report records timings, sizes and individual errors.
Standalone experiment outputs are not imported into the application library automatically; upload usable recordings after listening review.

## Standalone XTTS-v2 listening test on NVIDIA GPU

Piper remains available alongside optional XTTS. The standalone listening lab runs in `.local/xtts-venv`,
without changing the main `.venv`, STT or conversation voice settings. It compares voices outside a conversation.

1. Run `setup_xtts.cmd` once. It downloads CUDA PyTorch 2.8, Coqui TTS 0.28 and the XTTS-v2 model
   into `models/xtts-v2`. Allow several GB of downloads and free disk space; installation needs internet access.
2. Run `test_xtts.cmd`. It generates the same Czech samples on GPU using Ana Florence, Claribel Dervla
   and Barbora MacLean, plus a CPU comparison with the installed Piper Kasandra voice.
3. A local page with audio players opens. Each run has its own `test-output/xtts/<time>/` directory
   with `index.html`, WAV files and `results.json`; `test-output/xtts/latest.html` links to the latest successful run.

Synthesis itself runs offline, without uploading text or recordings, cloud APIs or per-utterance charges.
Measurements cover complete WAV generation, the first generated streaming chunk and RTF (below 1 means faster than real time).
The first chunk is not measured audible playback latency. Model loading, a warm-up pass and peak memory
allocated/reserved by PyTorch are reported separately. This test does not verify simultaneous STT and TTS computation;
the RTX 3070 shares VRAM with Whisper, the avatar and other applications. If memory runs out, free GPU memory and retry.
The listener must assess voice character, accent and pronunciation; better results than Piper are not guaranteed.

Verified on November 8, 2026 with an RTX 3070: 9 XTTS WAV samples and 3 Piper comparison WAVs were generated.
After warm-up, the first XTTS chunk took 1.00–1.41 s; streaming RTF was 1.14–1.27,
so generation was slightly slower than real time. Model loading took 30.4 s, the warm-up pass 13.9 s,
and peak memory reserved by PyTorch was 2634 MiB. This excludes GPU memory used by other applications.
Continuous conversation and simultaneous Whisper use require separate verification before integration.

Additional options:

```bat
test_xtts.cmd --speaker "Ana Florence"
test_xtts.cmd --list-speakers
test_xtts.cmd --reference "D:\Audio\reference.wav"
```

A clean custom voice recording replaces the built-in voices; use a recording you have the right to use.
Editable Czech texts live in `data/tts-listening-samples.cs.json`, and English texts in `data/tts-listening-samples.en.json`;
adding or removing a sample requires no code changes. Czech is the default set. For English listening, set
`xttsLab.samplesFile` to `data/tts-listening-samples.en.json` and `piperVoices` to English voices or `[]`.
The sample file's `language` field determines the XTTS language. The former `data/tts-listening-samples.json`
name remains supported in user configuration: an existing file keeps its contents; otherwise the Czech set is used.
Default parameters live in the `xttsLab` section of `config.defaults.json`. User overrides belong in the same-named
top-level section of the existing `.local/config.json` (beside `values`, not inside it).
The lab never writes configuration and preserves explicit empty lists: `piperVoices: []` disables Piper,
and `speakers: []` requires `--speaker` or a custom recording. For example, the partial override
`"xttsLab": {"speakers": ["Ana Florence"], "streaming": false}` tests just that voice in complete-WAV mode.
`--no-piper` skips Piper for one run. Change `samplesFile` to use another data file.

The model and its outputs are governed by the [Coqui Public Model License](https://huggingface.co/coqui/XTTS-v2/blob/main/LICENSE.txt),
which permits non-commercial use including personal testing. It is not a license for commercial deployment.
Sources: [XTTS-v2](https://huggingface.co/coqui/XTTS-v2),
[XTTS documentation](https://coqui-tts.readthedocs.io/en/latest/models/xtts.html),
[maintained Coqui TTS](https://github.com/idiap/coqui-ai-TTS).

Checks without downloading the model: `.venv\Scripts\python.exe -m unittest tests.test_xtts_lab tests.test_config_defaults -q`.
