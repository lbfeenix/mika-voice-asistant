import { MusicPeriodicity } from './music-periodicity.mjs';
import { ContinuousTempo } from './music-continuous-tempo.mjs';

const TAU = 2 * Math.PI;
const phase = (value) => ((value % 1) + 1) % 1;
const distance = (value) => Math.abs(value - Math.round(value));

// Weighted phase-grid evidence tolerates missing beats and unrelated onsets.
// This is still a local heuristic, not a music classifier or song identifier.
export class BeatTempo {
  constructor() {
    this.reset();
  }
  reset() {
    this.events = [];
    this.period = null;
    this.offset = 0;
    this.confidence = 0;
    this.support = -Infinity;
    this.candidate = null;
    this.votes = 0;
    this.basis = 'broadband';
    this.envelope = new MusicPeriodicity();
    this.continuous = new ContinuousTempo();
  }
  frame(time, values, levels = null) {
    this.envelope.add(time, values);
    if (levels) this.continuous.add(time, levels);
  }
  fit(period, time) {
    let x = 0,
      y = 0,
      total = 0,
      direct = 0,
      pairs = 0,
      aligned = 0,
      bx = 0,
      by = 0,
      bassTotal = 0,
      bassCount = 0;
    const maxWeight = Math.max(...this.events.map((event) => event.weight)),
      maxBass = Math.max(
        0,
        ...this.events.filter((event) => event.channel === 'bass').map((event) => event.weight),
      );
    for (let i = 0; i < this.events.length; i++) {
      const event = this.events[i],
        weight = event.weight * Math.exp(-(time - event.time) / 3);
      const angle = (TAU * event.time) / period;
      x += Math.cos(angle) * weight;
      y += Math.sin(angle) * weight;
      total += weight;
      if (event.channel === 'bass') {
        bx += Math.cos(angle) * weight;
        by += Math.sin(angle) * weight;
        bassTotal += weight;
        if (event.weight >= maxBass * 0.2) bassCount++;
      }
      if (i) {
        const pair = Math.min(
          weight,
          this.events[i - 1].weight * Math.exp(-(time - this.events[i - 1].time) / 3),
        );
        pairs += pair;
        if (Math.abs((event.time - this.events[i - 1].time) / period - 1) < 0.16) direct += pair;
      }
    }
    const bassReady = bassCount >= 4 && bassTotal > total * 0.2;
    const allCoherence = total ? Math.hypot(x, y) / total : 0,
      bassCoherence = bassTotal ? Math.hypot(bx, by) / bassTotal : 0;
    const coherence = bassReady ? 0.65 * bassCoherence + 0.35 * allCoherence : allCoherence;
    const offset =
      Math.atan2(
        bassReady ? (0.65 * by) / bassTotal + (0.35 * y) / total : y,
        bassReady ? (0.65 * bx) / bassTotal + (0.35 * x) / total : x,
      ) / TAU;
    for (const event of this.events)
      if (event.weight >= maxWeight * 0.2 && distance(event.time / period - offset) < 0.16)
        aligned++;
    const span = this.events.length ? time - this.events[0].time : 0;
    const grid = coherence * (0.8 + (0.2 * direct) / Math.max(1e-8, pairs)),
      periodicity = this.envelope.score(period);
    const prior = Math.exp(-0.5 * (Math.log2(60 / period / 120) / 0.8) ** 2);
    const score = periodicity === null ? grid : (0.6 * periodicity + 0.4 * grid) * prior;
    const confidence =
      (periodicity === null ? coherence : 0.8 * Math.min(1, periodicity * 1.5) + 0.2 * coherence) *
      Math.min(1, Math.max(0, this.events.length - 1) / 5) *
      Math.min(1, span / (period * 2.5));
    return {
      period,
      offset,
      score,
      confidence,
      aligned,
      basis: periodicity === null ? (bassReady ? 'bass' : 'broadband') : 'multiband',
      periodicity,
    };
  }
  observe(time, weight = 1, channel = 'broadband') {
    if (!this.envelope.frames.length && this.events.length && time - this.events.at(-1).time > 2)
      this.reset();
    const event = { time, weight: Math.max(0.02, Math.min(1, weight)), channel },
      last = this.events.at(-1);
    if (last && time - last.time < 0.045) {
      if (event.weight > last.weight) this.events[this.events.length - 1] = event;
    } else this.events.push(event);
    this.events = this.events.filter((event) => time - event.time <= 8).slice(-64);
    if (this.events.length < 4) return;
    this.envelope.prepare(time);
    // A spectral stream needs enough envelope history before issuing a BPM.
    // Event-only callers can still acquire from four consistent onsets.
    if (this.envelope.frames.length && !this.envelope.cache) return;
    const candidates = new Map();
    if (this.period) candidates.set(Math.round(this.period / 0.005), this.period);
    for (const period of this.envelope.candidates())
      candidates.set(Math.round(period / 0.005), period);
    for (let i = 0; i < this.events.length; i++)
      for (let j = i + 1; j < this.events.length; j++) {
        const interval = this.events[j].time - this.events[i].time;
        if (interval > 2) break;
        for (let beats = 1; beats <= 6; beats++) {
          const period = interval / beats;
          if (period >= 0.3 && period <= 1) candidates.set(Math.round(period / 0.005), period);
        }
      }
    let best = null;
    for (const period of candidates.values()) {
      const fit = this.fit(period, time);
      const continuity = this.period && Math.abs(period / this.period - 1) < 0.05 ? 0.035 : 0;
      if (!best || fit.score + continuity > best.rank)
        best = { ...fit, rank: fit.score + continuity };
    }
    if (
      !best ||
      (best.periodicity === null
        ? best.score < 0.6 || best.aligned < 4
        : best.score < 0.22 || best.periodicity < 0.2)
    )
      return;
    this.basis = best.basis;
    const changed = this.period && Math.abs(best.period / this.period - 1) > 0.08;
    if (changed) {
      this.votes =
        this.candidate && Math.abs(best.period / this.candidate - 1) < 0.04 ? this.votes + 1 : 1;
      this.candidate = best.period;
      if (this.votes < 3) best = this.fit(this.period, time);
    } else {
      this.candidate = null;
      this.votes = 0;
    }
    if (best.periodicity !== null) best.offset = this.envelope.phase(best.period);
    if (this.period === null || (changed && this.votes >= 3)) {
      this.period = best.period;
      this.offset = best.offset;
      this.confidence = best.confidence;
    } else {
      const oldPhase = phase(time / this.period - this.offset);
      this.period += (best.period - this.period) * 0.2;
      const fit = this.fit(this.period, time),
        offset = fit.periodicity === null ? fit.offset : this.envelope.phase(this.period),
        target = phase(time / this.period - offset);
      const error =
        Math.atan2(Math.sin(TAU * (target - oldPhase)), Math.cos(TAU * (target - oldPhase))) / TAU;
      this.offset = time / this.period - oldPhase - error * 0.3;
      this.confidence += (fit.confidence - this.confidence) * 0.4;
    }
    if (distance(time / this.period - this.offset) < 0.16) this.support = time;
  }
  read(time) {
    const continuous = this.continuous.read(time);
    const age = time - this.support;
    // A missing kick must not let a slower energy pattern replace a recently
    // supported beat grid. Permit a different level-derived tempo only after
    // the old grid expires; matching estimates may bridge its short gaps.
    const matching =
      this.period && continuous && Math.abs((continuous.bpm * this.period) / 60 - 1) < 0.08;
    if (
      continuous &&
      (this.period === null || age > 2 || (matching && age > Math.max(0.8, this.period * 1.5)))
    )
      return continuous;
    if (this.period === null || age > 2) {
      if (age > 2) {
        this.period = null;
        this.confidence = 0;
      }
      return { bpm: null, confidence: 0, phase: null, phaseConfidence: 0, tempoState: 'searching' };
    }
    const confidence = this.confidence * Math.exp(-Math.max(0, age - this.period * 1.3) / 1.5);
    return {
      bpm: confidence >= 0.12 ? 60 / this.period : null,
      confidence,
      phaseConfidence: confidence,
      phase: confidence >= 0.12 ? phase(time / this.period - this.offset) : null,
      tempoState: age > this.period * 1.3 ? 'coasting' : 'tracking',
      tempoBasis: this.basis || 'broadband',
    };
  }
}
