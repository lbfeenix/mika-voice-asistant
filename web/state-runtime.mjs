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
  constructor({
    state,
    allowed,
    play,
    stop,
    transition = () => 0,
    now = () => performance.now() / 1000,
  }) {
    Object.assign(this, { state, allowed, play, stop, transition, now });
    this.current = null;
    this.key = null;
    this.queue = [];
    this.reset();
  }

  reset() {
    this.generation = (this.generation || 0) + 1;
    this.pending = false;
    this.until = null;
    this.queue = this.current ? [this.hold(this.current)] : [];
    this.stop();
  }

  hold(state, fadeIn = state.entryDuration ?? 1) {
    return { id: state.animation, phase: 'hold', fadeIn, state };
  }

  signature(state) {
    return state
      ? JSON.stringify([
          state.id,
          state.animation,
          state.entryAnimation || '',
          state.exitAnimation || '',
          state.entryDuration ?? 1,
          state.exitDuration ?? 1,
        ])
      : null;
  }

  tick() {
    const state = this.state() || null;
    const key = this.signature(state);
    if (key !== this.key) {
      const previous = this.current;
      this.generation++;
      this.pending = false;
      this.until = null;
      this.queue = [];
      if (previous && !this.suspended)
        this.queue.push({
          id: previous.exitAnimation || '',
          phase: 'exit',
          fadeIn: 0.15,
          duration: previous.exitDuration ?? 1,
          state: previous,
        });
      if (state) {
        if (state.entryAnimation)
          this.queue.push({ id: state.entryAnimation, phase: 'entry', fadeIn: 0.15, state });
        this.queue.push(this.hold(state, state.entryAnimation ? 0.15 : (state.entryDuration ?? 1)));
      }
      this.key = key;
      this.current = state ? structuredClone(state) : null;
    }
    if (!this.allowed()) {
      if (!this.suspended) {
        // Foreground playback cancels an in-progress transition. Resume the held state
        // afterward, without replaying its entrance or a stale departure.
        if (this.pending || this.until !== null || !this.queue.length) this.reset();
        else this.stop();
        this.suspended = true;
      }
      return;
    }
    this.suspended = false;
    if (this.pending || (this.until !== null && this.now() < this.until)) return;
    if (this.until !== null) {
      this.until = null;
      if (!this.queue.length) this.stop();
    }
    const next = this.queue.shift();
    if (!next) return;
    const generation = this.generation;
    const valid = () =>
      generation === this.generation && this.allowed() && this.signature(this.state()) === this.key;
    this.pending = true;
    Promise.resolve()
      .then(async () => {
        if (!valid()) return;
        let duration = 0;
        if (next.id) {
          const result = await this.play(next.id, valid, next);
          if (!valid()) return;
          if (result === false && next.phase === 'exit') duration = this.transition(next.duration);
          else if (result === false && next.phase === 'entry') {
            const hold = this.queue.find((item) => item.phase === 'hold');
            if (hold) hold.fadeIn = next.state.entryDuration ?? 1;
          } else if (result === false && next.phase === 'hold') this.stop();
          else if (result !== false) duration = result?.duration ?? 0;
        } else if (next.phase === 'exit') duration = this.transition(next.duration);
        else this.stop();
        if (!valid()) return;
        this.pending = false;
        this.until = next.phase === 'hold' ? null : this.now() + duration;
      })
      .catch(() => {
        if (valid()) {
          this.pending = false;
          this.until = this.now();
        }
      });
  }
}
