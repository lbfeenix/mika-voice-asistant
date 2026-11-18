// Persistent behavior is independent of temporary foreground reactions.
export class CompanionStates {
  constructor({ items, changed = () => {} }) {
    Object.assign(this, { items, changed });
    this.active = null;
  }

  set(item) {
    if (JSON.stringify(this.active) === JSON.stringify(item)) return;
    this.active = item ? structuredClone(item) : null;
    this.changed(this.active);
  }

  event(id) {
    const next = this.items().find((item) => item.startEvents.includes(id));
    if (next) this.set(next);
    else if (this.active?.endEvents.includes(id)) this.set(null);
  }

  refresh() {
    if (this.active) this.set(this.items().find((item) => item.id === this.active.id) || null);
  }
}

// A background animation never owns or cancels foreground playback.
export class StateAnimation {
  constructor({ state, allowed, play, stop }) {
    Object.assign(this, { state, allowed, play, stop });
    this.reset();
  }

  reset() {
    this.generation = (this.generation || 0) + 1;
    this.key = null;
    this.stop();
  }

  tick() {
    const state = this.state();
    const key = state?.animation && this.allowed() ? state.id + ':' + state.animation : null;
    if (this.key === key) return;
    this.reset();
    this.key = key;
    if (!key) return;
    const generation = this.generation;
    const valid = () =>
      generation === this.generation &&
      this.allowed() &&
      this.state()?.id === state.id &&
      this.state()?.animation === state.animation;
    Promise.resolve()
      .then(() => valid() && this.play(state.animation, valid))
      .catch(() => {});
  }
}
