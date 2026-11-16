// Cap expensive model updates independently of the monitor refresh rate.
export class AvatarRenderLoop {
  constructor({
    active,
    frame,
    limited = () => true,
    requestFrame = (callback) => globalThis.requestAnimationFrame(callback),
    cancelFrame = (id) => globalThis.cancelAnimationFrame(id),
    delay = (callback, ms) => globalThis.setTimeout(callback, ms),
    cancelDelay = (id) => globalThis.clearTimeout(id),
  }) {
    Object.assign(this, { active, frame, limited, requestFrame, cancelFrame, delay, cancelDelay });
    this.running = false;
    this.pending = null;
    this.timer = null;
    this.last = null;
    this.next = 0;
    this.tick = this.tick.bind(this);
  }
  start() {
    if (this.running) return;
    this.running = true;
    this.wake();
  }
  wake() {
    if (!this.running) return;
    if (this.pending !== null) this.cancelFrame(this.pending);
    if (this.timer !== null) this.cancelDelay(this.timer);
    this.timer = null;
    this.last = null;
    this.next = 0;
    this.pending = this.requestFrame(this.tick);
  }
  tick(now) {
    this.pending = null;
    if (!this.running) return;
    if (!this.active()) {
      this.last = null;
      this.next = 0;
      this.frame(now, 0);
      this.timer = this.delay(() => {
        this.timer = null;
        this.pending = this.requestFrame(this.tick);
      }, 250);
      return;
    }
    const limited = this.limited();
    if (!limited || now + 0.01 >= this.next) {
      const first = this.last === null;
      const dt = this.last === null ? 0 : Math.min(0.05, Math.max(0, (now - this.last) / 1000));
      this.last = now;
      const interval = 1000 / 30;
      this.next = limited
        ? first
          ? now + interval
          : now + interval - ((now - this.next) % interval)
        : now;
      this.frame(now, dt);
    }
    this.pending = this.requestFrame(this.tick);
  }
  stop() {
    this.running = false;
    if (this.pending !== null) this.cancelFrame(this.pending);
    if (this.timer !== null) this.cancelDelay(this.timer);
    this.pending = null;
    this.timer = null;
  }
}
