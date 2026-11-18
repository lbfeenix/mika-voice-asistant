import { Object3D, Vector3, Quaternion, Euler, MathUtils } from 'three';
const HEAD_GESTURES = new Set(['nod', 'shake', 'think', 'bow', 'curious', 'amused', 'welcome']);
export class AvatarGaze {
  constructor() {
    this.eyeTarget = new Object3D();
    this.reset();
  }
  reset() {
    this.yaw = 0;
    this.pitch = 0;
    this.eyeReady = false;
    this.eyeActive = false;
  }
  update({ vrm, bones, camera, enabled, gesture = null, imported = false, dance = null, dt }) {
    const head = bones.head;
    if (!head?.parent || !camera) return;
    head.parent.updateWorldMatrix(true, false);
    const origin = head.getWorldPosition(new Vector3()),
      target = camera.getWorldPosition(new Vector3());
    const front =
      vrm.lookAt?.faceFront?.clone() || new Vector3(0, 0, vrm.meta?.metaVersion === '0' ? -1 : 1);
    const basis = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), front.normalize());
    const parent = head.parent.getWorldQuaternion(new Quaternion());
    const hand = bones[dance?.side + 'Hand'];
    if (enabled && !imported && !gesture && hand && Number.isFinite(dance?.weight)) {
      // Compare directions at equal distance so camera framing does not hide
      // the hand glance. Use the actual animated hand and add no head roll.
      const direction = hand.getWorldPosition(new Vector3()).sub(origin);
      if (direction.lengthSq() > 1e-10) {
        const handTarget = origin
          .clone()
          .add(direction.normalize().multiplyScalar(Math.max(0.01, origin.distanceTo(target))));
        target.lerp(handTarget, MathUtils.clamp(dance.weight, 0, 0.8));
      }
    }
    if (enabled && !imported && !gesture && Number.isFinite(dance?.forward)) {
      // Look level in the body's forward direction, independently of camera
      // placement and without inheriting the chest's rhythmic pitch or roll.
      const direction = front
        .clone()
        .applyQuaternion(bones.hips?.getWorldQuaternion(new Quaternion()) || parent);
      direction.y = 0;
      if (direction.lengthSq() > 1e-10) {
        const forwardTarget = origin
          .clone()
          .add(direction.normalize().multiplyScalar(Math.max(0.01, origin.distanceTo(target))));
        target.lerp(forwardTarget, MathUtils.clamp(dance.forward, 0, 1));
      }
    }
    const direction = target
      .clone()
      .sub(origin)
      .applyQuaternion(parent.clone().invert())
      .applyQuaternion(basis.clone().invert());
    const yaw = Math.atan2(direction.x, direction.z),
      pitch = -Math.atan2(direction.y, Math.hypot(direction.x, direction.z));
    const frontal = 1 - MathUtils.smoothstep(Math.abs(yaw), Math.PI * 0.39, Math.PI * 0.61);
    const priority = imported ? 0 : HEAD_GESTURES.has(gesture?.kind) ? 1 - gesture.weight : 1;
    const weight = enabled ? frontal * Math.max(0, priority) : 0,
      blend = 1 - Math.exp(-Math.max(0, dt) * 6);
    this.yaw = MathUtils.lerp(this.yaw, MathUtils.clamp(yaw, -0.55, 0.55) * weight, blend);
    this.pitch = MathUtils.lerp(this.pitch, MathUtils.clamp(pitch, -0.25, 0.25) * weight, blend);
    const add = (bone, share) => {
      if (bone) {
        const delta = new Quaternion().setFromEuler(
          new Euler(this.pitch * share, this.yaw * share, 0, 'YXZ'),
        );
        bone.quaternion.multiply(basis.clone().multiply(delta).multiply(basis.clone().invert()));
      }
    };
    add(bones.neck, bones.neck ? 0.35 : 0);
    add(head, bones.neck ? 0.65 : 1);
    const lookAt = vrm.lookAt;
    if (!lookAt) return;
    if (enabled) {
      if (!this.eyeReady) {
        this.eyeTarget.position
          .copy(origin)
          .add(
            front.applyQuaternion(parent).multiplyScalar(Math.max(1, origin.distanceTo(target))),
          );
        this.eyeReady = true;
      }
      this.eyeTarget.position.lerp(target, 1 - Math.exp(-Math.max(0, dt) * 12));
      lookAt.target = this.eyeTarget;
      lookAt.autoUpdate = true;
      this.eyeActive = true;
    } else if (this.eyeActive) {
      lookAt.target = null;
      lookAt.reset();
      this.eyeActive = false;
      this.eyeReady = false;
    }
  }
}
