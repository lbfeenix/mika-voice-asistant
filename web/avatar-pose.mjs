import { Quaternion, Vector3, Matrix4 } from 'three';

// Allocate pose snapshots when the model changes, then reuse them each frame.
export class AvatarPoseFrame {
  constructor() {
    this.bind({});
  }
  bind(bones) {
    this.entries = Object.entries(bones)
      .filter(([, bone]) => bone)
      .map(([name, bone]) => ({
        name,
        bone,
        rest: bone.position.clone(),
        previous: new Quaternion(),
        outgoing: new Quaternion(),
      }));
    this.source = undefined;
    this.transitionAt = null;
    this.outgoingHips = new Vector3();
    this.hips = bones.hips || null;
    this.previousHips = new Vector3();
    this.target = new Quaternion();
    this.liveIdle = new Map(
      ['spine', 'chest', 'head']
        .filter((name) => bones[name])
        .map((name) => [bones[name], new Quaternion()]),
    );
  }
  capture() {
    for (const entry of this.entries) entry.previous.copy(entry.bone.quaternion);
    if (this.hips) this.previousHips.copy(this.hips.position);
  }
  restore() {
    for (const { bone, rest } of this.entries) {
      bone.quaternion.identity();
      bone.position.copy(rest);
    }
  }
  captureIdle() {
    for (const [bone, rotation] of this.liveIdle) rotation.copy(bone.quaternion);
    return this.liveIdle;
  }
  // Procedural poses use VRM 1 axes. VRM 0 normalized rigs retain their
  // original axes even after rotateVRM0 turns the visible scene around.
  convertToModelAxes(metaVersion) {
    if (metaVersion !== '0') return;
    for (const { bone } of this.entries) {
      bone.quaternion.x *= -1;
      bone.quaternion.z *= -1;
    }
    for (const rotation of this.liveIdle.values()) {
      rotation.x *= -1;
      rotation.z *= -1;
    }
  }
  // Crossfade source changes from the last visible pose to the moving target.
  // A second interruption starts from the current result, without a pose jump.
  transition(source, now, duration = 1) {
    if (source !== this.source) {
      if (this.source !== undefined && (this.source !== 'idle' || this.transitionAt !== null)) {
        this.transitionAt = now;
        for (const entry of this.entries) entry.outgoing.copy(entry.previous);
        this.outgoingHips.copy(this.previousHips);
      }
      this.source = source;
    }
    if (this.transitionAt === null) return;
    const progress = Math.max(0, Math.min(1, (now - this.transitionAt) / duration));
    const weight = progress * progress * (3 - 2 * progress);
    for (const { bone, outgoing } of this.entries) {
      this.target.copy(bone.quaternion);
      bone.quaternion.slerpQuaternions(outgoing, this.target, weight);
    }
    if (this.hips) this.hips.position.lerpVectors(this.outgoingHips, this.hips.position, weight);
    if (progress === 1) this.transitionAt = null;
  }
  blend(amount) {
    if (this.hips) this.hips.position.lerpVectors(this.previousHips, this.hips.position, amount);
    for (const { bone, previous } of this.entries) {
      this.target.copy(bone.quaternion);
      bone.quaternion.slerpQuaternions(previous, this.target, amount);
    }
  }
}

// VRM 1 normalized T-pose: left arm points +X, right arm -X.
// Lowering the arms therefore needs negative Z on the left, positive on the right.
export function waveAmount(seconds) {
  if (seconds === null || seconds < 0 || seconds >= 2.6) return 0;
  const ramp = Math.max(0, Math.min(1, seconds / 0.5, (2.6 - seconds) / 0.5));
  return ramp * ramp * (3 - 2 * ramp);
}

// A loose resting hand: increasing curl toward the little finger, not a fist.
// Normalized fingers point along +/-X and the palm faces -Y, so flex on Z.
function relaxedHand(bones, side, amount = 1) {
  const sign = side === 'left' ? -1 : 1;
  const set = (part, x = 0, y = 0, z = 0) => bones[side + part]?.rotation.set(x, y, z);
  const curls = {
    Index: [10, 15, 8],
    Middle: [12, 18, 10],
    Ring: [15, 20, 12],
    Little: [18, 24, 14],
  };
  for (const [finger, angles] of Object.entries(curls)) {
    for (const [i, joint] of ['Proximal', 'Intermediate', 'Distal'].entries()) {
      set(finger + joint, 0, 0, ((sign * angles[i] * Math.PI) / 180) * amount);
    }
  }
  // Keep the thumb aligned with the index edge and lift it out of the palm plane on Z.
  // Spreading on Y would raise it along the hand instead of opening away from the fingers.
  set('ThumbMetacarpal', 0, -sign * 0.5 * amount, sign * 0.3 * amount);
  set('ThumbProximal', 0, -sign * 0.25 * amount, sign * 0.02 * amount);
  // Bend only the tip ten degrees back toward the fingers, preserving the accepted spread.
  set('ThumbDistal', 0, -sign * 0.1 * amount, sign * (0.02 - Math.PI / 18) * amount);
}

export function applyIdlePose(bones, time, moving, thinking, gesture, musicWeight = 0) {
  const scale = (gesture?.kind === 'bow' ? 1 - 0.5 * gesture.weight : 1) * (1 - musicWeight);
  const sway = moving ? Math.sin(time * 0.85) : 0;
  bones.spine?.rotation.set(0, 0, sway * 0.03 * scale);
  bones.chest?.rotation.set(moving ? Math.sin(time * 1.8) * 0.018 * scale : 0, 0, 0);
  bones.neck?.rotation.set(0, 0, 0);
  bones.head?.rotation.set(
    moving ? ((thinking ? 0.055 : 0) + Math.sin(time * 0.7) * 0.045) * scale : 0,
    moving ? Math.sin(time * 0.45) * 0.075 * scale : 0,
    sway * 0.035 * scale,
  );
  bones.leftShoulder?.rotation.set(0, 0, 0);
  bones.rightShoulder?.rotation.set(0, 0, 0);
}

export function applyArmPose(bones, waveSeconds = null, side = 'right', intensity = 1) {
  const set = (name, x = 0, y = 0, z = 0) => bones[name]?.rotation.set(x, y, z);
  set('leftUpperArm', 0, 0, -1.28);
  set('rightUpperArm', 0, 0, 1.28);
  set('leftLowerArm', 0, 0, -0.12);
  set('rightLowerArm', 0, 0, 0.12);
  set('rightHand');
  set('leftHand');
  relaxedHand(bones, 'left');
  relaxedHand(bones, 'right');
  if (waveSeconds === null || waveSeconds < 0 || waveSeconds >= 2.6) return;
  const amount = waveAmount(waveSeconds) * intensity;
  for (const arm of side === 'both' ? ['left', 'right'] : [side]) {
    const sign = arm === 'left' ? -1 : 1;
    // Open the greeting hand while retaining a soft bend in the fingers.
    relaxedHand(bones, arm, 1 - 0.65 * waveAmount(waveSeconds));
    // Bend the elbow in the front-facing XY plane; a large Y rotation
    // would swing the forearm behind the body instead of raising the hand.
    set(arm + 'UpperArm', 0, sign * 0.12 * amount, sign * (1.28 + (0.25 - 1.28) * amount));
    set(arm + 'LowerArm', 0, 0, sign * (0.12 + (-1.95 - 0.12) * amount));
    // Normalized T-pose palms face down. Twist around the hand's X axis
    // to face the viewer, independently of the selected gesture intensity.
    set(
      arm + 'Hand',
      (-Math.PI / 2) * waveAmount(waveSeconds),
      0,
      sign * Math.sin(waveSeconds * 12) * 0.3 * amount,
    );
  }
}

// Additive offsets over the neutral arms and idle head pose. Missing bones are OK.
export function applyGesturePose(bones, gesture, intensity = 1) {
  if (!gesture) return;
  const { kind, age: t, weight, direction = 1 } = gesture,
    w = weight * intensity;
  const add = (name, x = 0, y = 0, z = 0) => {
    const r = bones[name]?.rotation;
    if (r) {
      r.x += x;
      r.y += y;
      r.z += z;
    }
  };
  if (kind === 'nod')
    add(
      'head',
      Math.sin((t / 1.2) * Math.PI * 2) * 0.22 * Math.sin((t / 1.2) * Math.PI) * intensity,
    );
  if (kind === 'shake')
    add(
      'head',
      0,
      Math.sin((t / 1.6) * Math.PI * 4) * 0.27 * Math.sin((t / 1.6) * Math.PI) * intensity,
    );
  if (kind === 'think') {
    add('head', 0.07 * w, 0.2 * w * direction, -0.17 * w * direction);
    add('chest', 0, 0.04 * w * direction);
  }
  if (kind === 'welcome') {
    add('spine', 0.08 * w);
    add('chest', 0.03 * w);
    add('head', 0.025 * w);
    for (const side of ['left', 'right']) {
      const sign = side === 'left' ? -1 : 1;
      add(side + 'UpperArm', -0.25 * w, 0, -sign * 0.65 * w);
      add(
        side + 'LowerArm',
        0.15 * w,
        sign * Math.min(0.9, 0.65 * intensity) * weight,
        -sign * 0.45 * w,
      );
      palmUp(bones[side + 'Hand'], weight, null, bones.hips?.parent);
    }
  }
  if (kind === 'amused') {
    const pulse = t >= 0.5 && t <= 2.5 ? Math.sin(Math.PI * (t - 0.5)) ** 2 : 0;
    add('chest', -0.025 * w + pulse * 0.035 * w);
    add('head', -0.09 * w - pulse * 0.025 * w);
    for (const side of ['left', 'right']) {
      const sign = side === 'left' ? -1 : 1;
      add(side + 'Shoulder', 0, 0, -sign * 0.09 * pulse * w);
      // Keep the arms relaxed while the shoulders bounce.
      add(side + 'UpperArm', 0, 0, sign * 0.09 * pulse * w);
    }
  }
  if (kind === 'curious') {
    add('spine', 0.1 * w);
    add('chest', 0.07 * w);
    add('neck', 0.035 * w);
    add('head', 0.04 * w, 0.12 * w * direction, -0.18 * w * direction);
  }
  if (kind === 'bow') {
    add('spine', 0.48 * w);
    add('chest', 0.24 * w);
    if (bones.neck) {
      add('neck', 0.22 * w);
      add('head', 0.08 * w);
    } else add('head', 0.3 * w);
  }
  if (['shrug', 'explainBoth', 'explain', 'explainLeft'].includes(kind)) {
    const shrug = kind === 'shrug';
    // Counter the stronger shoulder lift so the hands keep their forward reach.
    const spread = shrug ? 0.24 : 0.32;
    // Gentle elbow flexion during explanation; keep the upper arm steady.
    const lift = shrug ? 0 : Math.sin(t * 3) * 0.18 * w;
    if (!shrug) add('chest', 0.035 * w);
    for (const side of kind === 'explain'
      ? ['right']
      : kind === 'explainLeft'
        ? ['left']
        : ['left', 'right']) {
      const sign = side === 'left' ? -1 : 1;
      add(side + 'Shoulder', 0, 0, -sign * (shrug ? 0.3 : 0.035) * w);
      add(side + 'UpperArm', -(shrug ? 0.28 : 0.2) * w, 0, -sign * spread * w);
      // Turn the forearm toward the viewer; keep explanation more forward than shrug.
      const forward = Math.min(shrug ? 1.15 : 1.4, (shrug ? 1.0 : 1.4) * intensity) * weight;
      add(side + 'LowerArm', 0.25 * w, sign * forward, -sign * 0.35 * w);
      if (!shrug) verticalElbowBeat(bones[side + 'LowerArm'], lift, bones.hips?.parent);
      palmUp(bones[side + 'Hand'], weight, shrug ? null : side, bones.hips?.parent);
    }
    if (shrug) add('head', 0.025 * w, 0, 0.07 * w);
  }
}

// Orient the palm after posing the arm, without turning the forearm behind the body.
function proceduralParentRotation(bone, root) {
  bone.parent.updateWorldMatrix(true, false);
  const parent = bone.parent.getWorldQuaternion(new Quaternion());
  // Solve in the authored rig frame, before converting to the model's axes.
  // Scene placement (including rotateVRM0) must not affect the gesture.
  return root ? root.getWorldQuaternion(new Quaternion()).invert().multiply(parent) : parent;
}

function palmUp(bone, weight, explainingSide = null, root = null) {
  if (!bone?.parent) return;
  const parent = proceduralParentRotation(bone, root);
  let target;
  if (explainingSide) {
    // Fix both finger direction and palm orientation: forward, about 20 degrees up.
    const angle = Math.PI / 9;
    const x = new Vector3(0, Math.sin(angle), Math.cos(angle)).multiplyScalar(
      explainingSide === 'left' ? 1 : -1,
    );
    const y = new Vector3(0, -Math.cos(angle), Math.sin(angle));
    const z = new Vector3().crossVectors(x, y);
    const world = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
    target = parent.invert().multiply(world);
  } else {
    const normal = new Vector3(0, 1, 0.35).normalize().applyQuaternion(parent.invert());
    target = new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), normal);
  }
  bone.quaternion.slerp(target, Math.min(1, weight));
}

// Rotate about the rig's horizontal axis, expressed in the elbow parent's frame.
// A local Euler X rotation can swing sideways once the upper arm is turned.
function verticalElbowBeat(bone, angle, root = null) {
  if (!bone?.parent) return;
  const parent = proceduralParentRotation(bone, root);
  const axis = new Vector3(1, 0, 0).applyQuaternion(parent.invert());
  bone.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis, -angle));
}
