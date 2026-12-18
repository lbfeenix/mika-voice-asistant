import catalog from './dance-motifs.json' with { type: 'json' };
import { MusicDanceMood } from './music-dance-mood.mjs';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const bounded = (value, fallback, min, max) =>
  Number.isFinite(value) ? clamp(value, min, max) : fallback;
const fields = { lateral: 0.07, forward: 0.06, lift: 0.045, heel: 0.3, arms: 0.2, shoulders: 0.1 };

// Choreography data is independent of rig code. Empty catalogs deliberately
// retain the original planted-foot groove rather than restoring defaults.
export class MusicChoreography {
  constructor(data = catalog) {
    this.motifs = (Array.isArray(data?.motifs) ? data.motifs : []).map((item) => ({
      id: String(item?.id ?? ''),
      patterns: Array.isArray(item?.patterns)
        ? item.patterns.map((pattern) =>
            Array.isArray(pattern) ? pattern.map((value) => bounded(value, 0, 0, 1)) : [],
          )
        : [[1]],
      ...Object.fromEntries(
        Object.entries(fields).map(([name, max]) => [
          name,
          Number.isFinite(item?.[name]) ? clamp(item[name], 0, max) : 0,
        ]),
      ),
    }));
    this.pairsPerMotif = Number.isFinite(data?.pairsPerMotif)
      ? clamp(Math.round(data.pairsPerMotif), 2, 32)
      : 4;
    const expression = data?.expression;
    this.mood = new MusicDanceMood(expression?.mood);
    this.expression = {
      armAsymmetry: bounded(expression?.armAsymmetry, 0, 0, 0.35),
      handLook: bounded(expression?.handLook, 0, 0, 0.8),
      forwardLook: bounded(expression?.forwardLook, 0, 0, 1),
      pairsPerSide: bounded(expression?.pairsPerSide, 2, 1, 16),
      torsoCounterTurn: bounded(expression?.torsoCounterTurn, 0, 0, 0.2),
      torsoLag: bounded(expression?.torsoLag, 0, 0, 0.4),
    };
    const passages = data?.passages;
    this.passages = passages
      ? {
          quietRatio: bounded(passages.quietRatio, 0.55, 0.1, 0.8),
          livelyRatio: bounded(passages.livelyRatio, 0.9, 0.81, 1.5),
          referenceAttack: bounded(passages.referenceAttack, 3, 0.5, 10),
          referenceRelease: bounded(passages.referenceRelease, 45, 10, 120),
          response: bounded(passages.response, 1, 0.5, 3),
          quietSteps: bounded(passages.quietSteps, 0.08, 0, 1),
          quietArms: bounded(passages.quietArms, 0.55, 0, 1),
          quietSquat: bounded(passages.quietSquat, 0.4, 0, 1),
        }
      : null;
    const accents = data?.accents;
    this.accents =
      accents && Number.isFinite(accents.pairs) && accents.pairs > 0
        ? {
            pairs: clamp(Math.round(accents.pairs), 2, 32),
            amplitude: Number.isFinite(accents.amplitude) ? clamp(accents.amplitude, 0, 0.08) : 0,
            width: Number.isFinite(accents.width) ? clamp(accents.width, 0.06, 0.12) : 0.12,
            minimumStrength: Number.isFinite(accents.minimumStrength)
              ? Math.max(0, accents.minimumStrength)
              : 0.35,
          }
        : null;
    this.reset();
  }
  reset() {
    this.mood.reset();
    this.pairs = 0;
    this.index = 0;
    this.stepWeight = 0;
    this.supportWeight = 0;
    this.totalPairs = 0;
    this.accentActive = false;
    this.round = 0;
    this.referenceEnergy = 0;
    this.passage = 1;
    this.expressionPhase = 0;
    this.previousPhase = null;
    this.current = Object.fromEntries(Object.keys(fields).map((name) => [name, 0]));
  }
  updatePassage(dt, context) {
    if (!this.passages || !Number.isFinite(context.energy)) return 1;
    const energy = Math.max(0, context.energy);
    const settings = this.passages;
    if (context.active !== false && energy > 0.015) {
      if (!this.referenceEnergy) this.referenceEnergy = energy;
      const response =
        energy > this.referenceEnergy ? settings.referenceAttack : settings.referenceRelease;
      this.referenceEnergy += (energy - this.referenceEnergy) * (1 - Math.exp(-dt / response));
    }
    const ratio = energy / Math.max(0.015, this.referenceEnergy);
    const fraction = clamp(
      (ratio - settings.quietRatio) / (settings.livelyRatio - settings.quietRatio),
      0,
      1,
    );
    const target = context.active === false ? 0 : fraction * fraction * (3 - 2 * fraction);
    this.passage += (target - this.passage) * (1 - Math.exp(-dt / settings.response));
    return this.passage;
  }
  sample(dt, newPair, phase, strength, stepping, context = {}) {
    const passage = this.updatePassage(dt, context);
    if (newPair) {
      this.totalPairs++;
      this.accentActive =
        !!this.accents &&
        this.totalPairs % this.accents.pairs === 0 &&
        strength >= this.accents.minimumStrength &&
        passage >= 0.5 &&
        stepping >= 0.6;
    }
    if (newPair && ++this.pairs >= this.pairsPerMotif) {
      this.pairs = 0;
      this.index = (this.index + 1) % Math.max(1, this.motifs.length);
      if (this.index === 0) this.round++;
    }
    const motif = this.motifs[this.index];
    const patterns = motif?.patterns ?? [];
    const pattern = patterns[this.round % Math.max(1, patterns.length)] ?? [];
    const movement = pattern[this.pairs % Math.max(1, pattern.length)] ?? 0;
    for (const name of Object.keys(fields))
      this.current[name] += ((motif?.[name] ?? 0) - this.current[name]) * (1 - Math.exp(-dt / 0.6));
    const feet = {};
    this.stepWeight += (stepping - this.stepWeight) * (1 - Math.exp(-dt / 0.25));
    const amount = Math.min(1.5, strength) * this.stepWeight;
    const quietSteps = this.passages?.quietSteps ?? 1;
    const stepGain = movement * (quietSteps + (1 - quietSteps) * passage * passage);
    this.supportWeight +=
      (this.stepWeight * stepGain - this.supportWeight) * (1 - Math.exp(-dt / 0.25));
    for (const [side, sign] of [
      ['left', 1],
      ['right', -1],
    ]) {
      // A zero-velocity takeoff/landing leaves the opposite foot planted.
      const swing = Math.max(0, sign * Math.sin(phase)) ** 4;
      feet[side] = {
        lateral: sign * this.current.lateral * swing * amount * stepGain,
        forward: this.current.forward * swing * amount * stepGain,
        lift: this.current.lift * swing * amount * stepGain,
        heel: this.current.heel * swing * amount * stepGain,
      };
    }
    let shoulderAccent = 0;
    if (this.accentActive) {
      const progress = phase / (2 * Math.PI);
      for (const center of [0.125, 0.375]) {
        const distance = Math.abs(progress - center) / this.accents.width;
        if (distance < 1) shoulderAccent += (0.5 + 0.5 * Math.cos(Math.PI * distance)) ** 2;
      }
      shoulderAccent *= this.accents.amplitude * amount * passage;
    }
    const quietArms = this.passages?.quietArms ?? 1;
    const expression = quietArms + (1 - quietArms) * passage;
    // Alternate arm leadership with the music; gaze uses its own slower clock.
    // Unwrap the sampled phase independently of the pair counter: rounding at
    // an exact cycle boundary must not jump the leading arm or gaze target.
    if (this.previousPhase === null) this.expressionPhase = phase;
    else
      this.expressionPhase += Math.atan2(
        Math.sin(phase - this.previousPhase),
        Math.cos(phase - this.previousPhase),
      );
    this.previousPhase = phase;
    const lead = Math.sin(this.expressionPhase / (2 * this.expression.pairsPerSide));
    const mood = this.mood.sample(dt, context.active !== false && strength > 0.05);
    return {
      id: motif?.id ?? 'groove',
      ...this.current,
      arms: this.current.arms * expression,
      shoulders: this.current.shoulders * (0.7 + 0.3 * passage),
      squatGain:
        (this.passages?.quietSquat ?? 1) + (1 - (this.passages?.quietSquat ?? 1)) * passage,
      feet,
      shoulderAccent,
      passage,
      movement,
      supportWeight: this.supportWeight,
      armLead: lead * this.expression.armAsymmetry * expression,
      handLook: mood.hand * this.expression.handLook * expression,
      forwardLook: mood.forward * this.expression.forwardLook,
      face: { smile: mood.smile, eyes: mood.eyes },
      torsoCounterTurn: this.expression.torsoCounterTurn,
      torsoLag: this.expression.torsoLag,
      phrasePhase: this.expressionPhase,
    };
  }
}
