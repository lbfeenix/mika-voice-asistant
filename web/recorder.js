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
    this.reset();
    this.port.onmessage = ({ data }) => {
      if (data.type === 'configure') {
        this.threshold = data.threshold;
        this.silenceMs = data.silenceMs;
        for (const key of ['preRollMs', 'startMs', 'continuationMs'])
          if (Number.isFinite(data[key])) this[key] = data[key];
      }
      if (data.type === 'enable') {
        this.enabled = !!data.value;
        this.reset();
      }
      if (data.type === 'start-silence' && Number.isFinite(data.value)) {
        this.startSilenceMs = data.value;
      }
      if (data.type === 'finalize') {
        this.finalizing = data.id;
        this.finalize();
      }
    };
  }
  reset(quiet = 0) {
    this.pre = [];
    this.preFrames = 0;
    this.blocks = [];
    this.active = false;
    this.voiced = 0;
    this.quiet = quiet;
    this.total = 0;
    this.candidate = 0;
    this.snapshot = null;
    this.continued = false;
    this.frozen = false;
    this.finalizing = null;
  }
  finalize() {
    if (this.finalizing === null) return;
    const id = this.finalizing;
    const valid = this.snapshot === id && !this.continued;
    // Resolve a possible onset on the audio thread before accepting the text.
    // A short click may pass; sustained speech invalidates the old snapshot.
    if (valid && this.candidate > 0 && !this.frozen) return;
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
        recordingSeconds: this.active ? this.total / sampleRate : 0,
      });
    }
    if (!this.enabled || this.frozen) return true;
    const audible = db >= this.threshold;
    if (!this.active) {
      this.pre.push(mono);
      this.preFrames += mono.length;
      while (this.preFrames > (sampleRate * this.preRollMs) / 1000 && this.pre.length > 1)
        this.preFrames -= this.pre.shift().length;
      if (audible) {
        if (this.candidate > 0 || this.quiet >= (sampleRate * this.startSilenceMs) / 1000)
          this.candidate += mono.length;
        this.quiet = 0;
      } else {
        this.candidate = 0;
        this.quiet += mono.length;
      }
      if (this.candidate >= (sampleRate * this.startMs) / 1000) {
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
    return true;
  }
}
registerProcessor('voice-segmenter', Segmenter);
