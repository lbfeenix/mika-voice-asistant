import { MusicPeriodicity } from './music-periodicity.mjs';

// Level modulation can reveal a pulse without any individually detected attack.
// Its energy maxima are not assumed to be the musical beat, so phase stays null.
export class ContinuousTempo {
  constructor() {
    this.long = new MusicPeriodicity({ seconds: 8, minimum: 4 });
    this.short = new MusicPeriodicity({ seconds: 3, minimum: 2.5 });
    this.lastEvaluation = -Infinity;
    this.lastFrame = -Infinity;
    this.candidate = null;
    this.votes = 0;
    this.bpm = null;
    this.confidence = 0;
    this.support = -Infinity;
  }
  add(time, levels) {
    this.long.add(time, levels);
    this.short.add(time, levels);
    this.lastFrame = time;
  }
  read(time) {
    if (time - this.lastEvaluation >= 0.2 && time - this.lastFrame <= 0.25) {
      this.lastEvaluation = time;
      this.long.prepare(time);
      this.short.prepare(time);
      // Reject a held note even while earlier rhythmic frames remain in history.
      const recent = this.short.frames.filter((frame) => time - frame.time <= 1.25);
      const modulation = [0, 1, 2].some((band) => {
        if (recent.length < 15) return false;
        const values = recent.map((frame) => frame.values[band]);
        const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
        const power = values.reduce((sum, value) => sum + (value - mean) ** 2, 0);
        return mean > 0.001 && Math.sqrt(power / values.length) > Math.max(0.001, mean * 0.04);
      });
      let best = null;
      if (modulation)
        for (const period of this.long.candidates()) {
          const long = this.long.score(period),
            short = this.short.score(period);
          if (long === null || short === null || long < 0.72 || short < 0.62) continue;
          // Prefer the shortest supported repetition over its equally correlated
          // multiples; a 120 BPM preference would halve clean fast modulation.
          const score = 0.65 * long + 0.35 * short - 0.04 * period;
          const continuity = this.bpm && Math.abs(60 / period / this.bpm - 1) < 0.04 ? 0.025 : 0;
          if (!best || score + continuity > best.rank)
            best = {
              bpm: 60 / period,
              confidence: Math.min(long, short) * 0.85,
              rank: score + continuity,
            };
        }
      if (best) {
        this.votes =
          this.candidate && Math.abs(best.bpm / this.candidate - 1) < 0.04 ? this.votes + 1 : 1;
        this.candidate = best.bpm;
        if (this.votes >= 3) {
          this.bpm =
            this.bpm && Math.abs(best.bpm / this.bpm - 1) < 0.08
              ? this.bpm + (best.bpm - this.bpm) * 0.2
              : best.bpm;
          this.confidence = best.confidence;
          this.support = time;
        }
      } else {
        this.votes = 0;
        this.candidate = null;
      }
    }
    const age = time - this.support;
    if (age > 1 || time - this.lastFrame > 0.65) return null;
    return {
      bpm: this.bpm,
      confidence: this.confidence * Math.exp(-Math.max(0, age - 0.25) / 0.5),
      phase: null,
      phaseConfidence: 0,
      tempoState: age > 0.3 ? 'coasting' : 'tracking',
      tempoBasis: 'multiband',
    };
  }
}
