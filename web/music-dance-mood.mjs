const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const smooth = (value) => {
  const x = clamp(value, 0, 1);
  return x * x * (3 - 2 * x);
};
const range = (values, random, low, high) => {
  if (!Array.isArray(values) || values.length !== 2 || !values.every(Number.isFinite)) return 0;
  const start = clamp(values[0], low, high);
  return start + (clamp(values[1], start, high) - start) * random();
};

// Independent clocks keep gaze and facial accents away from a repeating beat pattern.
export class MusicDanceMood {
  constructor(settings = {}, random = Math.random) {
    this.settings = settings ?? {};
    this.random = random;
    this.reset();
  }
  reset() {
    this.gaze = { hand: 0, forward: 0 };
    this.from = { ...this.gaze };
    this.target = { ...this.gaze };
    this.targetId = null;
    this.gazeTime = 0;
    this.gazeDuration = 0;
    this.transition = 0;
    this.faceTime = 0;
    this.faceDelay = null;
    this.faceDuration = 0;
    this.faceStrength = 0;
    this.eyeStrength = 0;
    this.closedEyeTime = 0;
    this.closedEyeDelay = null;
    this.closedEyeHold = 0;
    this.closedEyeTransition = 0;
  }
  sample(dt, active = true) {
    const settings = this.settings;
    const choices = (Array.isArray(settings.gaze?.targets) ? settings.gaze.targets : []).filter(
      (item) => Number.isFinite(item?.hand) && Number.isFinite(item?.forward),
    );
    if (active && choices.length) {
      this.gazeTime += dt;
      if (this.gazeTime >= this.gazeDuration) {
        const candidates = choices.filter((item) => item !== this.targetId);
        const pool = candidates.length ? candidates : choices;
        const target = pool[Math.floor(this.random() * pool.length)];
        this.targetId = target;
        this.from = { ...this.gaze };
        this.target = {
          hand: clamp(target.hand, -1, 1),
          forward: clamp(target.forward, 0, 1),
        };
        this.gazeTime = 0;
        this.transition = range(settings.gaze.transitionSeconds, this.random, 0.2, 10);
        this.gazeDuration =
          this.transition +
          range(target.holdSeconds ?? settings.gaze.holdSeconds, this.random, 1, 60);
      }
      const blend = smooth(this.gazeTime / Math.max(0.2, this.transition));
      for (const key of ['hand', 'forward'])
        this.gaze[key] = this.from[key] + (this.target[key] - this.from[key]) * blend;
    }

    let smile = 0;
    let eyes = 0;
    const face = settings.face;
    if (active && face) {
      if (this.faceDelay === null || this.faceTime >= this.faceDelay + this.faceDuration) {
        this.faceTime = 0;
        this.faceDelay = range(face.intervalSeconds, this.random, 1, 120);
        this.faceDuration = range(face.durationSeconds, this.random, 0, 15);
        this.faceStrength = range(face.smile, this.random, 0, 0.6);
        this.eyeStrength = range(face.eyes, this.random, 0, 0.6);
      }
      this.faceTime += dt;
      if (this.faceDuration > 0 && this.faceTime >= this.faceDelay) {
        const progress = (this.faceTime - this.faceDelay) / this.faceDuration;
        const envelope = smooth(progress / 0.3) * smooth((1 - progress) / 0.35);
        smile = this.faceStrength * envelope;
        eyes = this.eyeStrength * envelope;
      }
    }
    const closedEyes = settings.closedEyes;
    if (active && closedEyes) {
      if (
        this.closedEyeDelay === null ||
        this.closedEyeTime >=
          this.closedEyeDelay + this.closedEyeHold + 2 * this.closedEyeTransition
      ) {
        this.closedEyeTime = 0;
        this.closedEyeDelay = range(closedEyes.intervalSeconds, this.random, 1, 120);
        this.closedEyeHold = range(closedEyes.holdSeconds, this.random, 0, 15);
        this.closedEyeTransition = range(closedEyes.transitionSeconds, this.random, 0.5, 5);
      }
      this.closedEyeTime += dt;
      if (this.closedEyeHold > 0 && this.closedEyeTime >= this.closedEyeDelay) {
        const elapsed = this.closedEyeTime - this.closedEyeDelay;
        const transition = Math.max(0.5, this.closedEyeTransition);
        const closing = smooth(elapsed / transition);
        const opening = smooth((2 * transition + this.closedEyeHold - elapsed) / transition);
        eyes = Math.max(eyes, closing * opening);
      }
    }
    return { ...this.gaze, smile, eyes };
  }
}
