const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const seconds = (value, fallback, minimum) =>
  Number.isFinite(value) ? clamp(value, minimum, 3600) : fallback;
const NEUTRAL = { arms: 1, shoulders: 1, torso: 1 };

// Style outlives pose resets so silence can select one new profile on resuming.
export class MusicDanceStyle {
  constructor(settings = {}, random = Math.random) {
    this.random = random;
    this.interval = seconds(settings?.intervalSeconds, 180, 1);
    this.pauseSeconds = seconds(settings?.pauseSeconds, 6, 1);
    this.transitionSeconds = seconds(settings?.transitionSeconds, 6, 0.5);
    this.profiles = (Array.isArray(settings?.profiles) ? settings.profiles : []).map((item) => ({
      id: String(item?.id ?? ''),
      ...Object.fromEntries(
        Object.keys(NEUTRAL).map((name) => [
          name,
          Number.isFinite(item?.[name]) ? clamp(item[name], 0, 1.5) : 1,
        ]),
      ),
    }));
    this.reset();
  }
  reset() {
    this.index = 0;
    this.current = { ...NEUTRAL, ...this.profiles[0] };
    this.from = { ...this.current };
    this.elapsed = 0;
    this.transitionTime = this.transitionSeconds;
    this.lastTime = null;
    this.quietSince = null;
    this.hasMusic = false;
  }
  suspend() {
    this.lastTime = null;
    this.quietSince = null;
  }
  update(now, { audible, allowed = true }) {
    const dt = this.lastTime === null ? 0 : clamp(now - this.lastTime, 0, 0.25);
    this.lastTime = now;
    if (!allowed) {
      this.quietSince = null;
      return this.read();
    }
    if (!audible) {
      if (this.hasMusic) this.quietSince ??= now;
      return this.read();
    }
    const afterPause = this.quietSince !== null && now - this.quietSince >= this.pauseSeconds;
    this.quietSince = null;
    this.hasMusic = true;
    this.elapsed += dt;
    if (afterPause && this.elapsed >= this.interval && this.profiles.length > 1) {
      const offset = 1 + Math.floor(this.random() * (this.profiles.length - 1));
      this.index = (this.index + offset) % this.profiles.length;
      this.from = { ...this.current };
      this.transitionTime = 0;
      this.elapsed = 0;
    }
    this.transitionTime = Math.min(this.transitionSeconds, this.transitionTime + dt);
    const progress = this.transitionTime / this.transitionSeconds;
    const blend = progress * progress * (3 - 2 * progress);
    for (const name of Object.keys(NEUTRAL))
      this.current[name] =
        this.from[name] + ((this.profiles[this.index]?.[name] ?? 1) - this.from[name]) * blend;
    return this.read();
  }
  read() {
    return { ...this.current, id: this.profiles[this.index]?.id ?? 'balanced' };
  }
}
