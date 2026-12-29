export class AnimationAutomation {
  constructor({ items, state, play, stop, fallback = () => {}, random = Math.random }) {
    Object.assign(this, { items, state, play, stop, fallback, random });
    this.lastPlayed = new Map();
    this.lastId = null;
    this.nextAt = null;
    this.generation = 0;
    this.pending = false;
    this.origin = null;
    this.seen = { thinking: false, speaking: false };
  }
  cancel() {
    this.generation++;
    this.pending = false;
    this.origin = null;
    this.nextAt = null;
  }
  suspend() {
    const automatic = !!this.origin;
    this.cancel();
    this.seen = { thinking: false, speaking: false };
    if (automatic) this.stop();
  }
  activity({ interrupt = true } = {}) {
    this.nextAt = null;
    if (this.origin === 'idle') {
      if (!interrupt) {
        if (this.pending) this.cancel();
        return;
      }
      this.cancel();
      this.stop();
    }
  }
  eligible(event, now) {
    const candidates = this.items(event).filter((item) => {
      const rule = item.rules || {};
      return (
        (event === 'idle' ? rule.idleEnabled : rule.events?.includes(event)) &&
        now - (this.lastPlayed.get(item.id) ?? -Infinity) >= Number(rule.cooldown ?? 30)
      );
    });
    const alternatives = candidates.filter((item) => item.id !== this.lastId);
    const list = alternatives.length ? alternatives : candidates;
    return list.length
      ? list[Math.min(list.length - 1, Math.floor(this.random() * list.length))]
      : null;
  }
  notePlayed(item, now) {
    this.lastPlayed.set(item.id, now);
    this.lastId = item.id;
    this.nextAt = null;
  }
  allowed(event) {
    const state = this.state();
    if (state.reaction && ['idle', 'thinking', 'speaking'].includes(event)) return false;
    if (!state.enabled || !state.active || state.editing || state.manual || state.uiBusy)
      return false;
    if (event === 'idle')
      return (
        !state.disableIdle &&
        !state.dancing &&
        !state.musicAnalyzing &&
        !state.occupied &&
        !state.thinking &&
        !state.speaking &&
        !state.speechBusy &&
        !state.microphone &&
        !state.uiBusy
      );
    if (event === 'thinking')
      return state.thinking && !state.speaking && !state.occupied && !state.microphone;
    if (event === 'speaking') return state.speaking && !state.occupied && !state.microphone;
    return true;
  }
  static selection(definition, item) {
    return definition.selection === 'sequence' ? definition.animations : [item.id];
  }
  trigger(event, now) {
    this.nextAt = null;
    if (this.pending || !this.allowed(event)) return false;
    const item = this.eligible(event, now);
    if (!item) return false;
    const token = ++this.generation;
    this.pending = true;
    this.origin = event;
    const valid = () => token === this.generation && this.allowed(event);
    Promise.resolve()
      .then(() => (valid() ? this.play(item, { automatic: true, valid, origin: event }) : false))
      .then((ok) => {
        if (token !== this.generation) return;
        this.pending = false;
        if (ok) this.notePlayed(item, now);
        else {
          this.origin = null;
          if (['wake', 'stop', 'question-input-completed'].includes(event) && this.allowed(event))
            this.fallback(event);
        }
      })
      .catch(() => {
        if (token === this.generation) {
          this.pending = false;
          this.origin = null;
        }
      });
    return true;
  }
  tick(now) {
    const state = this.state();
    if (state.reaction) {
      this.nextAt = null;
      return;
    }
    if (!state.enabled) {
      this.suspend();
      return;
    }
    if (!state.thinking) this.seen.thinking = false;
    if (!state.speaking) this.seen.speaking = false;
    if (!state.active) {
      this.activity();
      return;
    }
    if (this.pending) {
      this.nextAt = null;
      return;
    }
    for (const event of ['speaking', 'thinking']) {
      if (state[event] && !this.seen[event] && this.allowed(event)) {
        this.seen[event] = true;
        if (this.trigger(event, now)) return;
      }
    }
    if (!this.allowed('idle') || this.pending) {
      this.nextAt = null;
      return;
    }
    if (this.nextAt === null) {
      const a = Math.max(5, Number(state.min) || 30),
        b = Math.max(5, Number(state.max) || 90);
      this.nextAt = now + Math.min(a, b) + this.random() * Math.abs(b - a);
      return;
    }
    if (now >= this.nextAt) {
      this.nextAt = null;
      this.trigger('idle', now);
    }
  }
}
