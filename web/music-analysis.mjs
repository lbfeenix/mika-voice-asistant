import { BeatTempo } from './music-tempo.mjs';
const clamp = (value) => Math.max(0, Math.min(1, value));

// Pure, renderer-independent features. Times and intervals are in seconds.
// Onsets are candidates, not a claim that the input is music or a tracked beat.
export class MusicAnalysis {
  constructor() {
    this.reset();
  }
  reset() {
    this.previous = null;
    this.lastTime = null;
    this.fluxMean = 0;
    this.energy = 0;
    this.lastOnset = null;
    this.quietSince = null;
    this.tempo = new BeatTempo();
    this.lastBassOnset = null;
    this.lastMidOnset = null;
    this.lastFullOnset = null;
    this.bassLevel = 0;
    this.midLevel = 0;
    this.kickLevel = 0;
    this.bassMean = 0;
    this.midMean = 0;
    this.bassPeak = 0;
    this.midPeak = 0;
    this.fullPeak = 0;
    this.lastTempo = null;
    this.resumeTempo = null;
    this.resumeUntil = -Infinity;
  }
  update(samples, spectrum, sampleRate, time) {
    if (!samples?.length) throw Error('Invalid music analysis frame.');
    let power = 0;
    for (const value of samples) power += Number.isFinite(value) ? value * value : 0;
    return this.updateFeatures(Math.sqrt(power / samples.length), spectrum, sampleRate, time);
  }
  updateFeatures(rms, spectrum, sampleRate, time) {
    if (
      !Number.isFinite(rms) ||
      rms < 0 ||
      !spectrum?.length ||
      !Number.isFinite(sampleRate) ||
      sampleRate <= 0 ||
      !Number.isFinite(time)
    )
      throw Error('Invalid music analysis frame.');
    if (this.lastTime !== null && time <= this.lastTime)
      throw Error('Music analysis time must increase.');
    if (this.lastTime !== null && time - this.lastTime > 0.75) {
      // A throttled tab has no evidence of silence or a tempo change. Keep its
      // cadence briefly while rebuilding fresh spectral and beat evidence.
      const retained = this.lastTempo || this.resumeTempo;
      this.reset();
      this.resumeTempo = retained;
      this.resumeUntil = time + 5;
    }
    const dt = this.lastTime === null ? 1 / 60 : time - this.lastTime;
    this.lastTime = time;
    const silent = rms < 0.008;
    this.energy += (clamp(rms * 4) - this.energy) * (1 - Math.exp(-dt / (silent ? 0.25 : 0.08)));
    const bands = { bass: 0, mid: 0, treble: 0 };
    let flux = 0,
      total = 0,
      bassCount = 0,
      midCount = 0,
      kickPower = 0,
      kickCount = 0;
    const previous = this.previous;
    this.previous = new Float32Array(spectrum.length);
    for (let i = 0; i < spectrum.length; i++) {
      const hz = (i * sampleRate) / (2 * spectrum.length);
      const magnitude = Number.isFinite(spectrum[i]) ? 10 ** (Math.min(0, spectrum[i]) / 20) : 0;
      this.previous[i] = magnitude;
      if (hz < 40 || hz >= 16000) continue;
      const p = magnitude * magnitude;
      bands[hz < 250 ? 'bass' : hz < 2000 ? 'mid' : 'treble'] += p;
      total += p;
      if (hz < 250) bassCount++;
      else if (hz < 2000) midCount++;
      if (hz >= 100 && hz < 250) {
        kickPower += p;
        kickCount++;
      }
      if (previous?.length === spectrum.length) {
        const rise = Math.max(0, magnitude - previous[i]) ** 2;
        flux += rise;
      }
    }
    flux = Math.sqrt(flux / spectrum.length);
    const bassLevel = Math.sqrt(bands.bass / Math.max(1, bassCount)),
      midLevel = Math.sqrt(bands.mid / Math.max(1, midCount));
    const kickLevel = Math.sqrt(kickPower / Math.max(1, kickCount)),
      kickRise = previous ? Math.max(0, kickLevel - (this.kickLevel || 0)) : 0;
    this.kickLevel = kickLevel;
    const bassRise = previous ? Math.max(0, bassLevel - this.bassLevel) : 0,
      midRise = previous ? Math.max(0, midLevel - this.midLevel) : 0;
    const canDetect = dt <= 0.2 && !silent && !!previous;
    // Independent band refractory periods prevent a bright hit just before a
    // kick from suppressing that kick. Band energy rises ignore pitch-bin motion.
    const bassOnset =
      canDetect &&
      bassRise > Math.max(0.003, this.bassMean * 1.8, this.bassLevel * 0.12) &&
      (this.lastBassOnset === null || time - this.lastBassOnset >= 0.2);
    const midOnset =
      canDetect &&
      midRise > Math.max(0.003, this.midMean * 1.8, this.midLevel * 0.15) &&
      (this.lastMidOnset === null || time - this.lastMidOnset >= 0.18);
    for (const name of Object.keys(bands)) bands[name] = total > 1e-12 ? bands[name] / total : 0;
    const threshold = Math.max(0.002, this.fluxMean * 1.8);
    const fullOnset =
      canDetect &&
      flux > threshold &&
      (this.lastFullOnset === null || time - this.lastFullOnset >= 0.18);
    const onset = bassOnset || midOnset || fullOnset;
    const decay = Math.exp(-dt / 4);
    this.bassPeak = Math.max(bassRise, this.bassPeak * decay);
    this.midPeak = Math.max(midRise, this.midPeak * decay);
    this.fullPeak = Math.max(flux, this.fullPeak * decay);
    this.bassMean += (bassRise - this.bassMean) * (1 - Math.exp(-dt / 0.6));
    this.midMean += (midRise - this.midMean) * (1 - Math.exp(-dt / 0.6));
    this.bassLevel = bassLevel;
    this.midLevel = midLevel;
    this.fluxMean += (flux - this.fluxMean) * (1 - Math.exp(-dt / 0.6));
    this.tempo.frame(
      time,
      canDetect ? [bassRise, kickRise, flux] : [0, 0, 0],
      !silent && dt <= 0.2 ? [bassLevel, midLevel, rms] : [0, 0, 0],
    );
    if (silent) {
      this.quietSince ??= time;
      if (time - this.quietSince > 1.5) {
        this.lastOnset = null;
        this.tempo.reset();
        this.resumeTempo = null;
        this.lastTempo = null;
      }
    } else this.quietSince = null;
    if (bassOnset) this.lastBassOnset = time;
    if (midOnset) this.lastMidOnset = time;
    if (fullOnset) this.lastFullOnset = time;
    if (onset) {
      const channel = bassOnset ? 'bass' : midOnset ? 'mid' : 'broadband';
      const strength = bassOnset
        ? bassRise / Math.max(1e-8, this.bassPeak)
        : midOnset
          ? midRise / Math.max(1e-8, this.midPeak)
          : flux / Math.max(1e-8, this.fullPeak);
      this.tempo.observe(
        time,
        Math.max(0.02, strength ** 2 * (bassOnset ? 1 : midOnset ? 0.45 : 0.12)),
        channel,
      );
      this.lastOnset = time;
    }
    // Each estimator expires its own evidence. Missing discrete attacks must
    // not erase a supported continuous level-modulation rhythm.
    let tempo = this.tempo.read(time);
    if (Number.isFinite(tempo.bpm) && tempo.confidence >= 0.5) {
      this.lastTempo = tempo;
      this.resumeTempo = null;
    } else {
      if (!Number.isFinite(tempo.bpm)) this.lastTempo = null;
      if (this.resumeTempo && time <= this.resumeUntil)
        tempo = {
          ...this.resumeTempo,
          phase: null,
          phaseConfidence: 0,
          tempoState: 'coasting',
        };
      else this.resumeTempo = null;
    }
    return {
      time,
      rms,
      energy: this.energy,
      silent,
      bands,
      onset,
      bassOnset,
      midOnset,
      onsetStrength: onset ? clamp(flux / threshold - 1) : 0,
      ...tempo,
    };
  }
}
