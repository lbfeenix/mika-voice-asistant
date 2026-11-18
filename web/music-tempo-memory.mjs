import { musicTiming } from './music-timing.mjs';
const clamp = (value) => Math.max(0, Math.min(1, value));

// Motion-only continuity. This does not change the analyzer's reported BPM or
// confidence and never identifies songs; configured expiry clears history.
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
    this.lastConfirmed = -Infinity;
    this.heldConfidence = 0;
    this.received = -Infinity;
    this.quietSince = null;
    this.quiet = false;
    this.current = null;
  }
  decay(age) {
    // Keep the existing lifetime, easing out of the hold and into the final rest.
    const progress = clamp((age - this.holdSeconds) / (this.expireSeconds - this.holdSeconds));
    return 1 - progress * progress * (3 - 2 * progress);
  }
  update(features, now) {
    if (now - this.received > 0.65) this.reset();
    this.received = now;
    this.current = features;
    // Audible level drops use the configured tempo hold/fade, just like beat loss.
    // Silence is reported separately so motion can coast without inventing beats.
    const quiet = !!features.silent;
    if (quiet) this.quietSince ??= now;
    else this.quietSince = null;
    // A single silent capture frame is not a sustained quiet passage.
    this.quiet = quiet && now - this.quietSince >= 0.25;
    const valid = Number.isFinite(features.bpm) && features.bpm >= 60 && features.bpm <= 200;
    const confidence =
      valid && Number.isFinite(features.confidence) ? clamp(features.confidence) : 0;
    if (!quiet && confidence >= 0.5) {
      const retained = this.confidence * this.decay(now - this.lastGood);
      const changed = this.bpm === null || Math.abs(features.bpm - this.bpm) / this.bpm > 0.08;
      if (changed || confidence >= retained) {
        this.confidence = confidence;
        this.lastGood = now;
      }
      // Every reliable frame renews continuity, even below an earlier peak.
      // Peak retention and the start of beat loss are separate clocks.
      this.lastConfirmed = now;
      this.heldConfidence = changed ? confidence : Math.max(confidence, retained);
      this.bpm = features.bpm;
    }
  }
  read(now) {
    if (now - this.received > 0.65) {
      this.reset();
      return { bpm: null, confidence: 0, phase: null, held: false, quiet: true };
    }
    const current = this.current,
      age = now - this.lastConfirmed;
    if (age > this.expireSeconds) {
      this.bpm = null;
      this.confidence = 0;
    }
    const valid = Number.isFinite(current?.bpm) && current.bpm >= 60 && current.bpm <= 200;
    const live = valid && Number.isFinite(current.confidence) ? clamp(current.confidence) : 0;
    const decay = this.decay(age);
    const retained = this.bpm === null ? 0 : this.heldConfidence * decay;
    if (current?.silent)
      return {
        bpm: this.bpm,
        confidence: retained,
        phase: null,
        held: this.bpm !== null,
        quiet: this.quiet,
        decay,
      };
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
      return { bpm: this.bpm, confidence: retained, phase: null, held: true, quiet: false, decay };
    return {
      bpm: valid ? current.bpm : null,
      confidence: live,
      phase: null,
      held: false,
      quiet: false,
    };
  }
}
