const TAU = Math.PI * 2;

// Correlate complete multi-band attack envelopes, independently of peak picking.
export class MusicPeriodicity {
  constructor({ seconds = 8, minimum = 2.5 } = {}) {
    this.seconds = seconds;
    this.minimum = minimum;
    this.frames = [];
    this.cache = null;
    this.built = -Infinity;
  }
  add(time, values) {
    this.frames.push({ time, values });
    this.frames = this.frames.filter((frame) => time - frame.time <= this.seconds).slice(-800);
  }
  prepare(time) {
    if (time - this.built < 0.12) return;
    this.built = time;
    this.cache = null;
    if (this.frames.length < 30 || time - this.frames[0].time < this.minimum) return;
    const recent = this.frames.slice(-32),
      intervals = recent
        .slice(1)
        .map((frame, i) => frame.time - recent[i].time)
        .sort((a, b) => a - b);
    const step = Math.max(0.01, Math.min(0.05, intervals[Math.floor(intervals.length / 2)]));
    const start = this.frames[0].time,
      n = Math.floor((this.frames.at(-1).time - start) / step) + 1;
    const signals = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
    let index = 0;
    for (let i = 0; i < n; i++) {
      const t = start + i * step;
      while (index + 1 < this.frames.length && this.frames[index + 1].time < t) index++;
      const a = this.frames[index],
        b = this.frames[Math.min(index + 1, this.frames.length - 1)];
      const mix = b.time === a.time ? 0 : (t - a.time) / (b.time - a.time);
      for (let band = 0; band < 3; band++)
        signals[band][i] = a.values[band] + (b.values[band] - a.values[band]) * mix;
    }
    const weights = [0.25, 0.6, 0.15],
      active = [];
    for (let band = 0; band < 3; band++) {
      const signal = signals[band],
        mean = signal.reduce((a, b) => a + b, 0) / n;
      let power = 0;
      for (let i = 0; i < n; i++) {
        signal[i] -= mean;
        power += signal[i] ** 2;
      }
      if (power / n > 1e-10)
        active.push({ signal, weight: weights[band], rms: Math.sqrt(power / n) });
    }
    if (!active.length) return;
    const correlations = new Float64Array(Math.ceil(1.05 / step) + 2),
      total = active.reduce((sum, band) => sum + band.weight, 0);
    for (let lag = 1; lag < correlations.length; lag++) {
      let score = 0;
      for (const { signal, weight } of active) {
        let dot = 0,
          left = 0,
          right = 0;
        for (let i = lag; i < n; i++) {
          dot += signal[i] * signal[i - lag];
          left += signal[i] ** 2;
          right += signal[i - lag] ** 2;
        }
        score += weight * Math.max(0, dot / Math.max(1e-12, Math.sqrt(left * right)));
      }
      correlations[lag] = score / total;
    }
    this.cache = { step, start, n, active, correlations };
  }
  score(period) {
    if (!this.cache) return null;
    const { step, correlations } = this.cache,
      index = period / step,
      lo = Math.floor(index),
      mix = index - lo;
    return (correlations[lo] || 0) * (1 - mix) + (correlations[lo + 1] || 0) * mix;
  }
  phase(period) {
    if (!this.cache) return null;
    const { step, start, n, active } = this.cache;
    let x = 0,
      y = 0;
    for (let i = 0; i < n; i++) {
      const strength = active.reduce(
        (sum, band) => sum + (band.weight * Math.max(0, band.signal[i])) / band.rms,
        0,
      );
      const angle = (TAU * (start + i * step)) / period;
      x += Math.cos(angle) * strength;
      y += Math.sin(angle) * strength;
    }
    return Math.atan2(y, x) / TAU;
  }
  candidates() {
    if (!this.cache) return [];
    const { step, correlations } = this.cache,
      result = [];
    for (let i = 1; i < correlations.length - 1; i++)
      if (correlations[i] > correlations[i - 1] && correlations[i] >= correlations[i + 1]) {
        const a = correlations[i - 1],
          b = correlations[i],
          c = correlations[i + 1],
          denominator = a - 2 * b + c;
        const shift = denominator
          ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denominator))
          : 0;
        const period = (i + shift) * step;
        if (period >= 0.3 - step * 0.5 && period <= 1 + step * 0.5)
          result.push(Math.max(0.3, Math.min(1, period)));
      }
    return result;
  }
}
