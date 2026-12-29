// Schedule authored dance clips independently of random idle gestures.
export class MusicAnimations {
  constructor({ items, state, play, stop, random = Math.random, lastPlayed = new Map() }) {
    Object.assign(this, { items, state, play, stop, random, lastPlayed });
    this.nextAt = null;
    this.lastId = null;
    this.pending = false;
    this.generation = 0;
    this.current = null;
    this.lastNow = 0;
    this.timing = '';
    this.rhythm = null;
  }
  static tempoState(dance, now) {
    const tempo = dance.tempoMemory.read(now);
    return {
      bpm: tempo.bpm,
      confidence: tempo.confidence,
      phase: tempo.phase,
      quiet: tempo.quiet || now - dance.received > 0.65,
      rhythm: dance.effectiveRhythm,
    };
  }

  static playback(dance, item, now) {
    let start = now,
      rate = 1;
    const tempo = dance.tempoMemory.read(now),
      phase = ((tempo.phase % 1) + 1) % 1;
    rate = (tempo.bpm / item.rules.danceBpm) * (dance.effectiveRhythm === 'half' ? 0.5 : 1);
    if (Number.isFinite(phase) && phase > 0.04) start += ((1 - phase) * 60) / tempo.bpm;
    return { start, rate };
  }

  selection(definition, item, projected = this.items()) {
    const ids =
      definition.selection === 'sequence'
        ? definition.animations.filter((id) => {
            const candidate = projected.find((item) => item.id === id);
            return candidate && this.matches(candidate, this.state());
          })
        : [item.id];
    return ids;
  }

  matches(item, state) {
    const bpm = item?.rules?.danceBpm;
    const tolerance =
      Number.isInteger(state.tolerance) && state.tolerance >= 0 && state.tolerance <= 50
        ? state.tolerance
        : 10;
    return (
      !item?.system &&
      item?.rules?.danceEnabled === true &&
      Number.isFinite(bpm) &&
      bpm >= 30 &&
      bpm <= 300 &&
      Number.isFinite(state.bpm) &&
      Math.abs(state.bpm / bpm - 1) <= tolerance / 100 + 1e-8
    );
  }
  allowed(state, start = false) {
    return (
      state.enabled &&
      !state.blocked &&
      !state.quiet &&
      Number.isFinite(state.bpm) &&
      state.confidence >= (start ? 0.6 : 0.35) &&
      (!start || Number.isFinite(state.phase))
    );
  }
  gap(state) {
    const a = Math.max(5, Math.min(3600, Number(state.min) || 30)),
      b = Math.max(5, Math.min(3600, Number(state.max) || 90));
    return Math.min(a, b) + this.random() * Math.abs(b - a);
  }
  cancel(stop = true) {
    this.generation++;
    this.pending = false;
    this.nextAt = null;
    this.current = null;
    if (stop) this.stop();
  }
  tick(now) {
    this.lastNow = now;
    const state = this.state(),
      timing = `${state.min}:${state.max}`;
    if (state.rhythm !== this.rhythm) {
      if (this.current || this.pending) this.cancel();
      this.rhythm = state.rhythm;
    }
    if (timing !== this.timing) {
      this.timing = timing;
      this.nextAt = null;
    }
    if (!this.allowed(state) || (this.current && !this.matches(this.current, state))) {
      this.cancel();
      return;
    }
    if (this.pending) return;
    if (state.playing) {
      this.nextAt = null;
      return;
    }
    if (this.current) {
      this.current = null;
      this.nextAt = now + this.gap(state);
    }
    if (!this.allowed(state, true)) {
      this.nextAt = null;
      return;
    }
    if (this.nextAt === null) {
      this.nextAt = now + this.gap(state);
      return;
    }
    if (now < this.nextAt) return;
    const candidates = this.items().filter(
      (item) =>
        this.matches(item, state) &&
        now - (this.lastPlayed.get(item.id) ?? -Infinity) >= Number(item.rules.cooldown ?? 30),
    );
    const alternatives = candidates.filter((item) => item.id !== this.lastId),
      pool = alternatives.length ? alternatives : candidates;
    if (!pool.length) {
      this.nextAt = now + 1;
      return;
    }
    const item = pool[Math.min(pool.length - 1, Math.floor(this.random() * pool.length))],
      token = ++this.generation;
    this.pending = true;
    this.nextAt = null;
    const valid = () => {
      const latest = this.state(),
        current = this.items().find((candidate) => candidate.id === item.id);
      return (
        token === this.generation &&
        this.allowed(latest, true) &&
        !latest.playing &&
        this.matches(current, latest) &&
        latest.rhythm === state.rhythm
      );
    };
    Promise.resolve()
      .then(() => (valid() ? this.play(item, { automatic: true, origin: 'music', valid }) : false))
      .then((ok) => {
        if (token !== this.generation) return;
        this.pending = false;
        if (ok) {
          this.current = item;
          this.lastId = item.id;
          this.lastPlayed.set(
            item.id,
            Math.max(this.lastNow, this.lastPlayed.get(item.id) ?? -Infinity),
          );
        } else this.nextAt = this.lastNow + this.gap(this.state());
      })
      .catch(() => {
        if (token === this.generation) {
          this.pending = false;
          this.nextAt = this.lastNow + this.gap(this.state());
        }
      });
  }
}
