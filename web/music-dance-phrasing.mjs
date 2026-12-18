import catalog from './dance-motifs.json' with { type: 'json' };

const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const bounded = (value, fallback, low, high) =>
  Number.isFinite(value) ? clamp(value, low, high) : fallback;
const smoothstep = (value) => {
  const x = clamp(value);
  return x * x * (3 - 2 * x);
};
const heldBone = (name) =>
  name === 'spine' || name === 'chest' || /Shoulder|UpperArm|LowerArm|Hand$/.test(name);

// Short upper-body phrases share the musical clock, leaving head, gaze and
// leg timing independent. Optional catalog sections preserve explicit opt-out.
export class MusicDancePhrasing {
  constructor(settings = catalog.phrasing) {
    const response = settings?.response;
    const hold = settings?.hold;
    const schedule = (item, minimum) => ({
      everyPairs: bounded(item?.everyPairs, 0, 0, 64),
      afterPairs: bounded(item?.afterPairs, minimum, minimum, 64),
    });
    this.response = {
      ...schedule(response, 2),
      amplitude: bounded(response?.amplitude, 0, 0, 0.12),
      answerGain: bounded(response?.answerGain, 1, 0.5, 1.5),
    };
    this.hold = {
      ...schedule(hold, 2),
      beats: bounded(hold?.beats, 1, 0.5, 2),
    };
    this.reset();
  }
  reset() {
    this.held = null;
    this.holdId = null;
    this.engagement = 0;
    this.offsets = {};
  }
  window(settings, pairs) {
    if (!settings.everyPairs || pairs < settings.afterPairs) return null;
    const elapsed = pairs - settings.afterPairs;
    const cycle = Math.floor(elapsed / settings.everyPairs);
    return { cycle, position: elapsed - cycle * settings.everyPairs };
  }
  apply(rotations, { phase, amount, active, beatsPerPair, dt, transitionGain = 1 }) {
    const base = Object.fromEntries(
      Object.entries(rotations)
        .filter(([name]) => heldBone(name))
        .map(([name, rotation]) => [name, [...rotation]]),
    );
    this.engagement += ((active ? 1 : 0) - this.engagement) * (1 - Math.exp(-dt / 0.15));
    const pairs = phase / (Math.PI * 2);
    const response = this.window(this.response, pairs);
    let responseSide = null;
    let responsePulse = 0;
    if (response && response.position < 2) {
      const answer = response.position >= 1;
      const progress = response.position % 1;
      // Two matching accents on one side are answered by the opposite side.
      const pulse = Math.sin(progress * Math.PI * 2) ** 4;
      responseSide = (response.cycle + Number(answer)) % 2 === 0 ? 'right' : 'left';
      responsePulse =
        pulse *
        this.response.amplitude *
        (answer ? this.response.answerGain : 1) *
        amount *
        this.engagement;
      rotations[responseSide + 'Shoulder'][0] += responsePulse;
      rotations[responseSide + 'UpperArm'][0] += responsePulse * 0.7;
    }

    const hold = this.window(this.hold, pairs);
    const progress = hold ? (hold.position * beatsPerPair) / this.hold.beats : 1;
    let holdWeight = 0;
    if (hold && progress < 1) {
      if (this.holdId !== hold.cycle) {
        this.holdId = hold.cycle;
        this.held =
          active && amount > 0.001
            ? {
                amount,
                rotations: Object.fromEntries(
                  Object.entries(rotations)
                    .filter(([name]) => heldBone(name))
                    .map(([name, rotation]) => [name, [...rotation]]),
                ),
              }
            : null;
      }
      if (this.held) {
        holdWeight =
          smoothstep(progress / 0.2) * smoothstep((1 - progress) / 0.2) * this.engagement;
        const strength = Math.min(1, amount / this.held.amount);
        for (const [name, held] of Object.entries(this.held.rotations))
          for (let axis = 0; axis < 3; axis++)
            rotations[name][axis] += (held[axis] * strength - rotations[name][axis]) * holdWeight;
      }
    } else {
      this.held = null;
      this.holdId = null;
    }
    // Limit the added motion rather than the base rhythm. A one-beat hold can
    // end away from its captured pose; releasing it must never snap the arms.
    for (const [name, original] of Object.entries(base)) {
      const offset = (this.offsets[name] ??= [0, 0, 0]);
      for (let axis = 0; axis < 3; axis++) {
        const target = rotations[name][axis] - original[axis];
        offset[axis] += clamp(target - offset[axis], -dt * transitionGain, dt * transitionGain);
        rotations[name][axis] = original[axis] + offset[axis];
      }
    }
    return { responseSide, responsePulse, holdWeight };
  }
}
