import { musicTiming } from './music-timing.mjs';
const clamp = (value) => Math.max(0, Math.min(1, value));

// Motion-only continuity. This does not change the analyzer's reported BPM or
// confidence and never identifies songs; a sustained quiet gap clears history.
export class TempoMemory {
  constructor(timing = {}) {
    this.configure(timing);
    this.reset();
  }
  configure(timing = {}) {
    const values = musicTiming(timing);
    this.holdSeconds = values.hold;
    this.fadeSeconds = values.fade;
    // Preserve the original 10 + 20 second lifetime at default settings.
    this.expireSeconds = values.hold + values.fade * (20 / 6);
  }
  reset() {
    this.bpm = null;
    this.confidence = 0;
    this.lastGood = -Infinity;
    this.received = -Infinity;
    this.level = 0;
    this.quietSince = null;
    this.quiet = false;
    this.current = null;
  }
  update(features, now) {
    if (now - this.received > 0.65) this.reset();
    const dt = Number.isFinite(this.received) ? Math.max(0, now - this.received) : 1 / 60;
    this.received = now;
    this.current = features;
    const level = Number.isFinite(features.rms)
      ? Math.max(0, features.rms)
      : Math.max(0, features.energy || 0) / 4;
    const quiet = !!features.silent || (this.level > 0.008 && level < this.level * 0.4);
    if (quiet) this.quietSince ??= now;
    else this.quietSince = null;
    // A single silent capture frame is not a sustained quiet passage.
    this.quiet = quiet && now - this.quietSince >= 0.25;
    if (!quiet) {
      if (this.level === 0) this.level = level;
      else this.level += (level - this.level) * (1 - Math.exp(-dt / (level > this.level ? 2 : 8)));
    }
    if (this.quiet && now - this.quietSince >= 1.5) {
      this.bpm = null;
      this.confidence = 0;
      this.lastGood = -Infinity;
    }
    const valid = Number.isFinite(features.bpm) && features.bpm >= 60 && features.bpm <= 200;
    const confidence =
      valid && Number.isFinite(features.confidence) ? clamp(features.confidence) : 0;
    if (!this.quiet && confidence >= 0.5) {
      const retained =
        this.confidence *
        Math.exp(-Math.max(0, now - this.lastGood - this.holdSeconds) / this.fadeSeconds);
      const changed = this.bpm === null || Math.abs(features.bpm - this.bpm) / this.bpm > 0.08;
      if (changed || confidence >= retained) {
        this.confidence = confidence;
        this.lastGood = now;
      }
      this.bpm = features.bpm;
    }
  }
  read(now) {
    if (now - this.received > 0.65) {
      this.reset();
      return { bpm: null, confidence: 0, phase: null, held: false, quiet: true };
    }
    const current = this.current,
      age = now - this.lastGood;
    if (age > this.expireSeconds) {
      this.bpm = null;
      this.confidence = 0;
    }
    const valid = Number.isFinite(current?.bpm) && current.bpm >= 60 && current.bpm <= 200;
    const live = valid && Number.isFinite(current.confidence) ? clamp(current.confidence) : 0;
    if (this.quiet) return { bpm: this.bpm, confidence: 0, phase: null, held: false, quiet: true };
    const retained =
      this.bpm === null
        ? 0
        : this.confidence * Math.exp(-Math.max(0, age - this.holdSeconds) / this.fadeSeconds);
    if (live >= 0.5)
      return {
        bpm: current.bpm,
        confidence: Math.max(live, retained),
        phase: Number.isFinite(current.phase)
          ? current.phase + ((now - this.received) * current.bpm) / 60
          : null,
        held: retained > live + 0.001,
        quiet: false,
      };
    if (this.bpm !== null)
      return { bpm: this.bpm, confidence: retained, phase: null, held: true, quiet: false };
    return {
      bpm: valid ? current.bpm : null,
      confidence: live,
      phase: null,
      held: false,
      quiet: false,
    };
  }
}
