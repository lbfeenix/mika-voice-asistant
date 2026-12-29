import { CAMERA_HEAD_HOLD_MS, PIXY_IMAGE_PLANE_WIDTH } from './camera-state.mjs';

const PIXY_SOURCE_FADE_MS = 200;
const PIXY_MATCH_FADE_MS = 400;

const DEGREE = Math.PI / 180;
const median = (a, b, c) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));

function outsideCenter(value, deadZone) {
  return Math.sign(value) * Math.max(0, Math.abs(value) - deadZone);
}

// Filter complete viewing angles in radians once per detection, not per rendered frame.
class ViewStabilizer {
  samples = [];
  yaw = 0;
  pitch = 0;

  reset() {
    this.samples.length = 0;
    this.yaw = 0;
    this.pitch = 0;
  }

  sample(yaw, pitch) {
    this.samples.push({ yaw, pitch });
    if (this.samples.length > 3) this.samples.shift();
    const [first, second, third] = this.samples;
    const stable = (key) => {
      const value = third ? median(first[key], second[key], third[key]) : (second ?? first)[key];
      if (value && Math.abs(value - this[key]) < DEGREE) return this[key];
      return value;
    };
    this.yaw = stable('yaw');
    this.pitch = stable('pitch');
  }
}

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

export class AvatarHeadView {
  angle = 0;
  pitch = 0;
  offset = null;
  turn = new ViewStabilizer();
  receivedAt = -Infinity;
  pixy = null;
  pixyAt = -Infinity;
  imageMotion = null;
  imageMotionAt = -Infinity;
  imageRotation = null;
  imageRotationAt = -Infinity;
  view = null;

  sample(offset, now) {
    this.offset = offset;
    if (!this.pixy?.motorControlled) {
      if (!offset || now - this.receivedAt >= CAMERA_HEAD_HOLD_MS) this.turn.reset();
      if (offset) {
        // Both axes are measured as fractions of the image width.
        this.turn.sample(
          outsideCenter(offset.x, 0.012) * 2.2,
          outsideCenter(offset.y, 0.018) * 2.2,
        );
      }
    }
    this.receivedAt = now;
  }

  samplePixy(position, now) {
    const controlled = position?.motorControlled === true;
    if (controlled !== (this.pixy?.motorControlled === true)) this.turn.reset();
    if (controlled && Number.isFinite(position.tilt)) {
      if (now - this.pixyAt >= CAMERA_HEAD_HOLD_MS) this.turn.reset();
      // Camera travel and face motion can cancel each other within the same frame.
      const yaw = position.pan * DEGREE + (position.faceYaw ?? 0);
      const pitch = position.tilt * DEGREE + (position.facePitch ?? 0);
      this.turn.sample(outsideCenter(yaw, DEGREE), Math.abs(pitch) < 0.5 * DEGREE ? 0 : pitch);
    }
    this.pixy = position;
    this.pixyAt = now;
  }

  sampleImageMotion(motion, now) {
    this.imageMotion = motion;
    this.imageMotionAt = now;
    if (!motion) {
      this.imageRotation = null;
    } else if (Number.isFinite(motion.yaw) && Number.isFinite(motion.pitch)) {
      this.imageRotation = motion;
      this.imageRotationAt = now;
    }
  }

  update(camera, target, now, dt, strength, invertX = false, invertY = false) {
    const motorControlled = this.pixy?.motorControlled === true;
    // Managed tracking retains its last view estimate until the controller releases the view.
    const face =
      !motorControlled && now - this.receivedAt < CAMERA_HEAD_HOLD_MS ? this.offset : null;
    const pixy = motorControlled || now - this.pixyAt < CAMERA_HEAD_HOLD_MS ? this.pixy : null;
    const motionAge = now - this.imageMotionAt;
    const motionEnd = CAMERA_HEAD_HOLD_MS + PIXY_SOURCE_FADE_MS;
    const motion = !motorControlled && motionAge < motionEnd ? this.imageMotion : null;
    const motorized = !!(pixy || motion);
    const limit = (angle, max) => Math.max(-max, Math.min(max, angle));
    const mix = (original, observed, weight) => original + (observed - original) * weight;
    // Let a gap in video observations fade into the fallback.
    const videoWeight = motion ? Math.min(1, (motionEnd - motionAge) / PIXY_SOURCE_FADE_MS) : 0;
    const factor = strength / 100;
    const faceX = face?.x ?? 0;
    const faceY = face?.y ?? 0;
    const fallbackFaceYaw = Math.atan(faceX * PIXY_IMAGE_PLANE_WIDTH);
    const fallbackFacePitch = Math.atan(faceY * PIXY_IMAGE_PLANE_WIDTH);
    const nativeYaw = (pixy?.pan ?? 0) * DEGREE;
    const nativePitch = (pixy?.tilt ?? 0) * DEGREE;
    // Keep the face and rotation paired during brief matching gaps. If a match
    // stays unavailable, let the current face and motor readings drive the view.
    const rotation = this.imageRotation;
    const matchAge = now - this.imageRotationAt;
    const matchWeight = rotation
      ? Math.min(
          videoWeight,
          Math.max(0, 1 - (matchAge - CAMERA_HEAD_HOLD_MS) / PIXY_MATCH_FADE_MS),
        )
      : 0;
    const liveYaw =
      nativeYaw +
      (pixy?.faceYaw ?? mix(fallbackFaceYaw, motion?.faceYaw ?? fallbackFaceYaw, videoWeight));
    const livePitch =
      nativePitch +
      (pixy?.facePitch ??
        mix(fallbackFacePitch, motion?.facePitch ?? fallbackFacePitch, videoWeight));
    const matchedYaw = rotation ? rotation.yaw + rotation.faceYaw : liveYaw;
    const matchedPitch = rotation ? rotation.pitch + rotation.facePitch : livePitch;
    const turn = motorControlled || face ? this.turn : null;
    const useVideo = motorized && !motorControlled;
    const stabilizedYaw = useVideo
      ? outsideCenter(mix(liveYaw, matchedYaw, matchWeight), DEGREE)
      : (turn?.yaw ?? 0);
    const pitch = useVideo ? mix(livePitch, matchedPitch, matchWeight) : (turn?.pitch ?? 0);
    const desired =
      factor * limit(stabilizedYaw, motorized ? Math.PI / 4 : Math.PI / 12) * (invertX ? -1 : 1);
    const desiredPitch = factor * limit(pitch, Math.PI / 12) * (invertY ? -1 : 1);
    const smoothing = 1 - Math.exp(-dt * (motorized ? 9 : 12));
    const maxStep = motorized ? 60 * DEGREE * dt : Infinity;
    this.angle += limit((desired - this.angle) * smoothing, maxStep);
    this.pitch += limit((desiredPitch - this.pitch) * smoothing, maxStep);
    if (
      Math.abs(this.angle) < 0.0001 &&
      Math.abs(this.pitch) < 0.0001 &&
      !desired &&
      !desiredPitch
    ) {
      this.angle = 0;
      this.pitch = 0;
      this.view = camera;
      return this.view;
    }

    // Keep the offset on the rendered camera, away from OrbitControls and saved views.
    const view = (this.adjusted ??= camera.clone()).copy(camera, false);
    const direction = view.position.sub(target).applyAxisAngle(camera.up, this.angle);
    if (this.pitch) {
      const right = (this.right ??= camera.position.clone()).crossVectors(camera.up, direction);
      if (right.lengthSq() > 0) {
        const elevation = Math.atan2(direction.dot(camera.up), right.length());
        const pole = Math.PI / 2 - 0.0001;
        const pitch = Math.max(-pole, Math.min(pole, elevation + this.pitch)) - elevation;
        direction.applyAxisAngle(right.normalize(), -pitch);
      }
    }
    direction.add(target);
    view.lookAt(target);
    view.updateMatrixWorld();
    this.view = view;
    return this.view;
  }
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
    this.workspace = null;
    controls.addEventListener('start', () => {
      this.interacting = !!this.id && !this.workspace;
    });
    controls.addEventListener('change', () => {
      if (this.workspace || this.programmatic || !this.id || (!this.interacting && !this.tracking))
        return;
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
    if (this.workspace) this.setWorkspace(false);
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
    const workspace = this.workspace;
    if (workspace) this.setWorkspace(false);
    // Capture a pending Free edit before switching to the new mode.
    this.settle(() => {});
    this.flush();
    this.mode = this.view();
    this.transition = null;
    this.reframe();
    if (workspace) this.setWorkspace(true, workspace.fullBody);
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
    if (!this.id || this.interacting || this.workspace) return;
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
  setWorkspace(active, fullBody = false) {
    if (!this.id) return;
    if (!active) {
      const saved = this.workspace;
      if (!saved) return;
      this.workspace = null;
      this.transition = saved.transition;
      this.temporary = saved.temporary;
      this.pending = saved.pending;
      this.lastView = saved.pose.view;
      this.apply(saved.pose);
      return;
    }
    if (!this.workspace) {
      this.settle(() => {});
      this.flush();
      this.workspace = {
        pose: this.capture(),
        transition: this.transition,
        temporary: this.temporary,
        pending: this.pending,
        fullBody,
      };
      this.transition = null;
    }
    this.workspace.fullBody = fullBody;
    this.resizeWorkspace();
  }
  resizeWorkspace() {
    const saved = this.workspace;
    if (this.mode === 'free' && !saved.fullBody) this.apply(saved.pose);
    else this.apply(this.preset(saved.fullBody ? 'body' : saved.pose.view));
  }
  resize() {
    if (this.workspace) {
      this.resizeWorkspace();
      return;
    }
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
