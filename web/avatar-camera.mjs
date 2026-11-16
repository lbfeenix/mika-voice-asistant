// OrbitControls treats Shift + left drag as pan internally. Disable that alias
// without changing its standard left/middle/right mouse controls.
export function blockShiftLeftDrag(element) {
  const block = (event) => {
    if (event.button === 0 && event.shiftKey) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  element.addEventListener('pointerdown', block, true);
  return () => element.removeEventListener('pointerdown', block, true);
}

// All models share rotation and Free framing. Fixed modes keep temporary pan/zoom.
const clone = (value) => JSON.parse(JSON.stringify(value));
const defaults = () => ({ direction: [0, 0, 1], free: null });
export class AvatarCamera {
  constructor({
    camera,
    controls,
    view,
    frame,
    persist,
    notify = () => {},
    schedule = (...args) => globalThis.setTimeout(...args),
    cancel = (...args) => globalThis.clearTimeout(...args),
  }) {
    Object.assign(this, { camera, controls, view, frame, persist, notify, schedule, cancel });
    this.id = null;
    this.mode = view();
    this.state = defaults();
    this.latestRecord = null;
    this.chain = Promise.resolve();
    this.switchPrepared = false;
    this.switchPose = null;
    this.timer = null;
    this.dirty = false;
    this.interacting = false;
    this.tracking = false;
    this.programmatic = false;
    this.transition = null;
    this.temporary = false;
    this.pending = false;
    this.lastObserved = null;
    this.lastView = 'portrait';
    this.activity = {};
    this.previous = {};
    this.bodyUntil = -Infinity;
    this.lastTime = null;
    controls.addEventListener('start', () => {
      this.interacting = !!this.id;
    });
    controls.addEventListener('change', () => {
      if (this.programmatic || !this.id || (!this.interacting && !this.tracking)) return;
      const pose = this.capture();
      if (this.samePose(pose, this.lastObserved)) return;
      const old = this.lastObserved;
      const moved =
        !old ||
        pose.target.some((value, i) => Math.abs(value - old.target[i]) > 1e-6) ||
        Math.abs(this.distance(pose) - this.distance(old)) > 1e-6;
      this.tracking = true;
      this.remember();
      if (this.mode !== 'free') {
        if (moved) {
          this.temporary = true;
          this.transition = null;
        } else if (this.transition) {
          // Continue a pending zoom from the newly selected angle after release.
          this.transition = null;
          this.pending = true;
        }
      }
      this.lastObserved = this.capture();
    });
    controls.addEventListener('end', () => {
      this.interacting = false;
      if (this.dirty) this.defer();
    });
  }
  samePose(a, b) {
    return (
      !!a &&
      !!b &&
      ['position', 'target'].every((key) =>
        a[key].every((value, i) => Math.abs(value - b[key][i]) <= 1e-6),
      )
    );
  }
  distance(pose) {
    return Math.hypot(...pose.position.map((value, i) => value - pose.target[i]));
  }
  capture() {
    return {
      view: this.lastView,
      position: this.camera.position.toArray(),
      target: this.controls.target.toArray(),
    };
  }
  direction() {
    return this.camera.position.clone().sub(this.controls.target).normalize().toArray();
  }
  remember(schedule = true) {
    const next = {
      direction: this.direction(),
      free:
        this.mode === 'free'
          ? {
              distance: this.camera.position.distanceTo(this.controls.target),
              target: this.controls.target.toArray(),
            }
          : this.state.free,
    };
    if (next.direction.every((value, i) => Math.abs(value - this.state.direction[i]) <= 1e-10))
      next.direction = this.state.direction;
    if (
      next.free &&
      this.state.free &&
      Math.abs(next.free.distance - this.state.free.distance) <= 1e-6 &&
      next.free.target.every((value, i) => Math.abs(value - this.state.free.target[i]) <= 1e-6)
    )
      next.free = this.state.free;
    const changed = JSON.stringify(next) !== JSON.stringify(this.state);
    if (changed) {
      this.state = next;
      this.dirty = true;
      if (schedule) this.defer();
    }
  }
  defer() {
    this.cancel(this.timer);
    this.timer = this.schedule(() => this.flush(), 750);
  }
  write(record) {
    this.latestRecord = record;
    const request = this.chain.then(() => this.persist(record));
    this.chain = request.then(
      () => this.notify(record ? 'Avatar view saved.' : 'Avatar view reset.'),
      (error) => {
        if (this.latestRecord === record) this.dirty = true;
        this.notify('Could not save avatar view: ' + error.message, true);
      },
    );
    return this.chain;
  }
  flush() {
    if (this.tracking) this.remember(false);
    this.cancel(this.timer);
    this.timer = null;
    if (!this.dirty || !this.id) return this.chain;
    this.dirty = false;
    const record = clone(this.state);
    return this.write(record);
  }
  controlled(change) {
    const previous = this.programmatic;
    this.programmatic = true;
    try {
      return change();
    } finally {
      this.programmatic = previous;
    }
  }
  settle(change) {
    this.controlled(() => {
      const damping = this.controls.enableDamping;
      this.controls.enableDamping = false;
      try {
        this.controls.update();
        if (this.tracking) this.remember();
        this.tracking = false;
        change();
        this.controls.update();
      } finally {
        this.controls.enableDamping = damping;
      }
    });
    this.lastObserved = this.capture();
  }
  restore(record) {
    return record ? clone(record) : defaults();
  }
  preset(view) {
    let result;
    this.controlled(() => {
      const position = this.camera.position.clone(),
        target = this.controls.target.clone();
      const oldMin = this.controls.minDistance,
        oldMax = this.controls.maxDistance;
      const damping = this.controls.enableDamping;
      this.controls.enableDamping = false;
      try {
        this.frame(view, this.state.direction);
        const distance = this.camera.position.distanceTo(this.controls.target);
        result = {
          view,
          target: this.controls.target.toArray(),
          position: this.controls.target
            .clone()
            .add(
              this.camera.position
                .clone()
                .fromArray(this.state.direction)
                .normalize()
                .multiplyScalar(distance),
            )
            .toArray(),
        };
        this.controls.minDistance = Math.min(oldMin, this.controls.minDistance);
        this.controls.maxDistance = Math.max(oldMax, this.controls.maxDistance);
        this.camera.position.copy(position);
        this.controls.target.copy(target);
        this.controls.update();
      } finally {
        this.controls.enableDamping = damping;
      }
    });
    return result;
  }
  freePose() {
    if (!this.state.free) return this.preset('body');
    const { target, distance } = this.state.free;
    this.controls.minDistance = Math.min(this.controls.minDistance ?? distance, distance);
    this.controls.maxDistance = Math.max(this.controls.maxDistance ?? distance, distance);
    return {
      view: 'body',
      target: [...target],
      position: this.camera.position
        .clone()
        .fromArray(target)
        .add(
          this.camera.position
            .clone()
            .fromArray(this.state.direction)
            .normalize()
            .multiplyScalar(distance),
        )
        .toArray(),
    };
  }
  desiredView() {
    if (this.mode === 'free') return 'body';
    if (this.mode !== 'auto') return this.mode;
    return !this.activity.conversation && (this.activity.full || this.activity.now < this.bodyUntil)
      ? 'body'
      : 'portrait';
  }
  apply(pose) {
    this.controlled(() => {
      this.camera.position.fromArray(pose.position);
      this.controls.target.fromArray(pose.target);
      this.controls.update();
    });
    this.lastObserved = this.capture();
  }
  reframe(smooth = false) {
    this.settle(() => {});
    this.flush();
    const view = this.desiredView(),
      from = this.capture(),
      to = this.mode === 'free' ? this.freePose() : this.preset(view);
    this.lastView = view;
    this.temporary = false;
    this.pending = false;
    this.transition = smooth && !this.samePose(from, to) ? { from, to, elapsed: 0 } : null;
    if (!this.transition) this.apply(to);
  }
  prepareSwitch() {
    if (!this.id) return;
    this.settle(() => {});
    this.flush();
    this.switchPrepared = true;
    this.switchPose = null;
    if (this.mode === 'free' || !this.temporary || this.transition) return;
    const pose = this.capture(),
      base = this.preset(this.lastView),
      distance = this.distance(base);
    this.switchPose = {
      view: this.lastView,
      zoom: this.distance(pose) / distance,
      pan: pose.target.map((value, index) => (value - base.target[index]) / distance),
    };
  }
  activate(id, saved) {
    if (this.id) {
      if (!this.switchPrepared) this.prepareSwitch();
    } else this.state = this.restore(saved);
    const transfer = this.switchPose;
    this.switchPrepared = false;
    this.switchPose = null;
    this.cancel(this.timer);
    this.timer = null;
    this.id = id;
    this.tracking = false;
    this.interacting = false;
    this.mode = this.view();
    this.transition = null;
    this.pending = false;
    this.lastTime = null;
    this.reframe();
    if (transfer && this.mode !== 'free' && this.lastView === transfer.view) {
      const base = this.capture(),
        distance = this.distance(base);
      const target = this.controls.target
        .clone()
        .add(this.camera.position.clone().fromArray(transfer.pan).multiplyScalar(distance));
      const position = target.clone().add(
        this.camera.position
          .clone()
          .fromArray(this.state.direction)
          .normalize()
          .multiplyScalar(distance * transfer.zoom),
      );
      this.apply({ view: this.lastView, target: target.toArray(), position: position.toArray() });
      this.temporary = true;
    }
  }
  changeView() {
    if (!this.id) return this.chain;
    // Capture a pending Free edit before switching to the new mode.
    this.settle(() => {});
    this.flush();
    this.mode = this.view();
    this.transition = null;
    this.reframe();
    return this.chain;
  }
  requestReframe() {
    this.pending = true;
  }
  updateAutomatic(
    now,
    {
      dancing = false,
      animationDuration = 0,
      minAnimationSeconds = 4,
      conversation = false,
      answerActive = false,
      animationKey = null,
    } = {},
  ) {
    const dt = this.lastTime === null ? 0 : Math.max(0, Math.min(0.05, now - this.lastTime));
    this.lastTime = now;
    const long = animationDuration > 0 && animationDuration >= minAnimationSeconds;
    const key = long ? (animationKey ?? true) : null;
    const action =
      (conversation && !this.previous.conversation) ||
      (answerActive && !this.previous.answerActive) ||
      (dancing && !this.previous.dancing) ||
      (long && (!this.previous.long || key !== this.previous.key));
    this.previous = { conversation, answerActive, dancing, long, key };
    const full = !conversation && (dancing || long);
    if (conversation) this.bodyUntil = -Infinity;
    else if (full) this.bodyUntil = now + 2;
    this.activity = { now, conversation, full };
    if (action) this.pending = true;
    if (!this.id || this.interacting) return;
    if (this.mode !== this.view()) this.changeView();
    if (this.mode === 'free') {
      this.pending = false;
      return;
    }
    if (this.pending || this.desiredView() !== this.lastView) this.reframe(true);
    if (!this.transition) return;
    const { from, to } = this.transition;
    this.transition.elapsed += dt;
    const progress = Math.min(1, this.transition.elapsed / 2),
      weight = progress * progress * (3 - 2 * progress);
    const pose = {
      position: from.position.map((value, i) => value + (to.position[i] - value) * weight),
      target: from.target.map((value, i) => value + (to.target[i] - value) * weight),
    };
    this.apply(pose);
    if (progress === 1) this.transition = null;
  }
  resize() {
    if (!this.id || this.interacting || this.temporary || this.mode === 'free') return;
    this.reframe();
  }
  reset() {
    if (!this.id) return this.chain;
    this.cancel(this.timer);
    this.timer = null;
    this.controlled(() => {
      const damping = this.controls.enableDamping;
      this.controls.enableDamping = false;
      this.controls.update();
      this.controls.enableDamping = damping;
    });
    if (this.mode === 'auto') this.bodyUntil = -Infinity;
    this.state = defaults();
    this.dirty = false;
    this.tracking = false;
    this.interacting = false;
    this.transition = null;
    this.switchPrepared = false;
    this.switchPose = null;
    this.reframe();
    return this.write(null);
  }
}
