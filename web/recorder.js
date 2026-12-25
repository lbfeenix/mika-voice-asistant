class Recorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.recording = false;
    this.blocks = [];
    this.port.onmessage = ({ data }) => {
      if (data === 'start') {
        this.blocks = [];
        this.recording = true;
      }
      if (data === 'stop') {
        this.recording = false;
        this.port.postMessage({ blocks: this.blocks });
        this.blocks = [];
      }
    };
  }
  process(inputs) {
    const channels = inputs[0];
    if (this.recording && channels?.length) {
      const mono = new Float32Array(channels[0].length);
      for (const channel of channels)
        for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / channels.length;
      this.blocks.push(mono);
    }
    return true;
  }
}
registerProcessor('voice-recorder', Recorder);

// Silero v5 accepts 512 samples at 16 kHz. Keep original-rate blocks for transcription.
const vadFrameMs = 32;

class Segmenter extends AudioWorkletProcessor {
  constructor() {
    super();
    this.enabled = false;
    this.threshold = -42;
    this.silenceMs = 2000;
    this.startSilenceMs = 0;
    this.preRollMs = 500;
    this.startMs = 160;
    this.continuationMs = 120;
    this.levelFrames = 0;
    this.serial = 0;
    this.detector = null;
    this.frameSize = Math.round((sampleRate * vadFrameMs) / 1000);
    this.pending = [];
    this.frame = new Float32Array(this.frameSize);
    this.offset = 0;
    this.inFlight = false;
    this.newStream = true;
    this.reset();
    this.port.onmessage = ({ data }) => {
      if (data.type === 'vad') {
        this.detector = data.port;
        this.speechThreshold = data.threshold;
        this.detector.onmessage = ({ data: probability }) => {
          this.inFlight = false;
          // A gate change discards pending audio, including any late result.
          if (!this.newStream && this.detector && this.pending.length) {
            const audio = this.pending.shift();
            this.classify(audio, probability >= this.speechThreshold);
          }
          this.analyzeNext();
        };
      }
      if (data.type === 'vad-unavailable') this.useSoundLevels();
      if (data.type === 'configure') {
        this.threshold = data.threshold;
        this.silenceMs = data.silenceMs;
        for (const key of ['preRollMs', 'startMs', 'continuationMs'])
          if (Number.isFinite(data[key])) this[key] = data[key];
      }
      if (data.type === 'enable') {
        this.enabled = !!data.value;
        this.pending = [];
        this.offset = 0;
        this.newStream = true;
        this.reset();
      }
      if (data.type === 'start-silence' && Number.isFinite(data.value)) {
        this.startSilenceMs = data.value;
      }
      if (data.type === 'finalize') {
        this.finalizing = data.id;
        this.remaining = this.pending.length;
        this.finalize();
      }
    };
  }
  analyzeNext() {
    if (this.inFlight || !this.pending.length || this.frozen) return;
    // Keep the original PCM until its decision arrives. Only a copy goes to the worker.
    this.detector.postMessage({ audio: this.pending[0], reset: this.newStream });
    this.newStream = false;
    this.inFlight = true;
  }
  classify(audio, speech) {
    // Apply the volume threshold to the onset. Once confirmed, keep soft syllables
    // that the model still recognizes as speech, including dips inside the address.
    const audible =
      speech && (this.previousSpeech || !!this.possibleOnset || this.aboveThreshold(audio));
    // Confirm an isolated positive frame before it can erase a long pause.
    // Replay both frames in order so the first syllable keeps its original timing.
    if (this.possibleOnset) {
      this.segment(this.possibleOnset, audible);
      this.possibleOnset = null;
    } else if (audible && !this.active && !this.candidate && !this.previousSpeech) {
      this.possibleOnset = audio;
      return;
    }
    this.previousSpeech = audible;
    this.segment(audio, audible);
  }
  useSoundLevels() {
    this.detector?.close();
    this.detector = null;
    if (this.possibleOnset) {
      this.segment(this.possibleOnset, this.aboveThreshold(this.possibleOnset));
      this.possibleOnset = null;
    }
    while (this.pending.length && !this.frozen) {
      const audio = this.pending.shift();
      this.segment(audio, this.aboveThreshold(audio));
    }
    if (this.offset && !this.frozen) {
      const tail = this.frame.slice(0, this.offset);
      this.segment(tail, this.aboveThreshold(tail));
    }
    this.offset = 0;
  }
  buffer(mono) {
    let position = 0;
    while (position < mono.length) {
      const count = Math.min(this.frameSize - this.offset, mono.length - position);
      this.frame.set(mono.subarray(position, position + count), this.offset);
      position += count;
      this.offset += count;
      if (this.offset < this.frameSize) continue;
      this.pending.push(this.frame);
      this.frame = new Float32Array(this.frameSize);
      this.offset = 0;
      if (this.pending.length * this.frameSize >= sampleRate * 3) {
        this.port.postMessage({ type: 'vad-timeout' });
        this.useSoundLevels();
        if (position < mono.length) {
          const tail = mono.subarray(position);
          this.segment(tail, this.aboveThreshold(tail));
        }
        return;
      }
      this.analyzeNext();
    }
  }
  aboveThreshold(audio) {
    const power = audio.reduce((sum, value) => sum + value * value, 0) / audio.length;
    return power >= 10 ** (this.threshold / 10);
  }
  reset(quiet = 0) {
    this.possibleOnset = null;
    this.previousSpeech = false;
    this.pre = [];
    this.preFrames = 0;
    this.blocks = [];
    this.active = false;
    this.voiced = 0;
    this.quiet = quiet;
    this.total = 0;
    this.candidate = 0;
    this.onsetGap = 0;
    this.snapshot = null;
    this.continued = false;
    this.frozen = false;
    this.finalizing = null;
    this.remaining = 0;
  }
  finalize() {
    if (this.finalizing === null) return;
    const id = this.finalizing;
    const valid = this.snapshot === id && !this.continued;
    // Resolve a possible onset on the audio thread before accepting the text.
    // A short click may pass; sustained speech invalidates the old snapshot.
    if (valid && (this.candidate > 0 || this.remaining > 0) && !this.frozen) return;
    this.finalizing = null;
    if (valid) this.reset(this.quiet);
    this.port.postMessage({ type: 'finalized', id, valid });
  }
  process(inputs) {
    const channels = inputs[0];
    if (!channels?.length) return true;
    const mono = new Float32Array(channels[0].length);
    for (const c of channels)
      for (let i = 0; i < mono.length; i++) mono[i] += c[i] / channels.length;
    const rms = Math.sqrt(mono.reduce((sum, v) => sum + v * v, 0) / mono.length);
    const db = 20 * Math.log10(Math.max(rms, 1e-7));
    this.levelFrames += mono.length;
    if (this.levelFrames >= sampleRate / 10) {
      this.levelFrames = 0;
      this.port.postMessage({
        type: 'level',
        db,
        waitingForSilence:
          !this.active &&
          this.candidate === 0 &&
          this.quiet < (sampleRate * this.startSilenceMs) / 1000,
        recordingSeconds: this.active ? this.total / sampleRate : 0,
      });
    }
    if (!this.enabled || this.frozen) return true;
    if (this.detector) this.buffer(mono);
    else this.segment(mono, db >= this.threshold);
    return true;
  }
  segment(mono, audible) {
    if (this.remaining > 0) this.remaining--;
    if (!this.active) {
      this.pre.push(mono);
      this.preFrames += mono.length;
      const startFrames = this.detector
        ? Math.ceil(this.startMs / vadFrameMs) * this.frameSize
        : (sampleRate * this.startMs) / 1000;
      if (audible) {
        if (this.candidate > 0 || this.quiet >= (sampleRate * this.startSilenceMs) / 1000)
          this.candidate += mono.length;
        this.quiet = 0;
      } else {
        this.quiet += mono.length;
        // Keep the initial pause valid across brief dips between syllables.
        // Bound the total gap so repeated clicks cannot build up voiced time.
        if (this.candidate > 0) {
          this.onsetGap += mono.length;
          if (this.onsetGap > startFrames / 2) {
            this.candidate = 0;
            this.onsetGap = 0;
          }
        }
      }
      const keepFrames = Math.max(
        (sampleRate * this.preRollMs) / 1000,
        this.candidate + this.onsetGap,
      );
      while (this.preFrames > keepFrames && this.pre.length > 1)
        this.preFrames -= this.pre.shift().length;
      if (this.candidate >= startFrames) {
        this.active = true;
        this.blocks = this.pre;
        this.pre = [];
        this.total = this.preFrames;
        this.preFrames = 0;
        this.voiced = this.candidate;
        this.candidate = 0;
        this.quiet = 0;
        this.port.postMessage({ type: 'speech-start' });
      }
    } else {
      this.blocks.push(mono);
      this.total += mono.length;
      this.quiet += mono.length;
      if (audible) {
        this.voiced += mono.length;
        this.candidate += mono.length;
        // A click or short bump must not restart the entire end-of-utterance pause.
        // Require a sustained continuation, as we already do for speech onset.
        if (this.candidate >= (sampleRate * this.continuationMs) / 1000) {
          this.quiet = 0;
          if (this.snapshot !== null && !this.continued) {
            this.continued = true;
            this.port.postMessage({ type: 'speech-start', continuation: true });
          }
        }
      } else this.candidate = 0;
      const limit = this.total >= sampleRate * 55;
      if (
        limit ||
        ((this.snapshot === null || this.continued) &&
          this.quiet >= (sampleRate * this.silenceMs) / 1000 &&
          this.candidate === 0)
      ) {
        this.snapshot = ++this.serial;
        this.continued = false;
        this.frozen = limit;
        // Keep the original PCM while STT runs. Structured cloning creates an
        // independent snapshot; transferring buffers would detach our history.
        this.port.postMessage({
          type: 'segment',
          id: this.snapshot,
          blocks: this.blocks,
          voicedMs: (this.voiced / sampleRate) * 1000,
          limit,
        });
      }
      this.finalize();
    }
  }
}
registerProcessor('voice-segmenter', Segmenter);
