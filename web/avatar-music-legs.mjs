import { Euler, Quaternion, Vector3 } from 'three';

const point = (bone) => bone.getWorldPosition(new Vector3());
const worldRotation = (bone) => bone.getWorldQuaternion(new Quaternion());

function aim(bone, child, target) {
  const origin = point(bone),
    from = point(child).sub(origin),
    to = target.clone().sub(origin);
  if (from.lengthSq() < 1e-12 || to.lengthSq() < 1e-12) return;
  const delta = new Quaternion().setFromUnitVectors(from.normalize(), to.normalize());
  const rotation = delta.multiply(worldRotation(bone));
  bone.quaternion.copy(worldRotation(bone.parent).invert().multiply(rotation));
  bone.updateWorldMatrix(false, true);
}

// Analytic two-bone IK over normalized humanoid bones. Targets live in the
// hips-parent frame so model placement, rotation and uniform scale are preserved.
export class MusicLegs {
  constructor() {
    this.ready = false;
  }
  bind(bones, front = 1) {
    this.ready = false;
    this.hips = bones.hips;
    this.legs = [];
    if (!this.hips?.parent) return;
    this.parent = this.hips.parent;
    this.parent.updateWorldMatrix(true, true);
    this.front = front;
    const local = (bone) => this.parent.worldToLocal(point(bone));
    for (const side of ['left', 'right']) {
      const upper = bones[side + 'UpperLeg'],
        lower = bones[side + 'LowerLeg'],
        foot = bones[side + 'Foot'];
      if (!upper?.parent || !lower?.parent || !foot?.parent) return;
      const a = local(upper).distanceTo(local(lower)),
        b = local(lower).distanceTo(local(foot));
      if (a < 1e-5 || b < 1e-5) return;
      this.legs.push({
        upper,
        lower,
        foot,
        target: local(foot),
        length: a + b,
        orientation: worldRotation(this.parent).invert().multiply(worldRotation(foot)),
        sign: side === 'left' ? 1 : -1,
      });
    }
    this.length = Math.min(...this.legs.map((leg) => leg.length));
    this.lateral = this.legs[0].target.clone().sub(this.legs[1].target);
    this.lateral.y = 0;
    if (this.lateral.lengthSq() < 1e-10) this.lateral.set(1, 0, 0);
    this.lateral.normalize();
    this.ready = true;
  }
  applyRoot(motion) {
    if (!this.ready || !motion) return;
    this.hips.position.addScaledVector(this.lateral, motion.sway * this.length);
    this.hips.position.y -= motion.drop * this.length;
    this.hips.quaternion.multiply(
      new Quaternion().setFromEuler(new Euler(0, motion.twist, motion.roll, 'YXZ')),
    );
  }
  solve(motion) {
    if (!this.ready || !motion) return;
    this.parent.updateWorldMatrix(true, true);
    const parentRotation = worldRotation(this.parent);
    for (const leg of this.legs) {
      const target = this.parent.localToWorld(
        leg.target.clone().addScaledVector(this.lateral, leg.sign * motion.stance * this.length),
      );
      const hip = point(leg.upper),
        knee = point(leg.lower),
        ankle = point(leg.foot);
      const a = hip.distanceTo(knee),
        b = knee.distanceTo(ankle);
      const direction = target.clone().sub(hip),
        distance = direction.length();
      if (distance < 1e-8) continue;
      direction.divideScalar(distance);
      const reach = Math.max(Math.abs(a - b) + 1e-7, Math.min(distance, a + b - 1e-7));
      const along = (a * a - b * b + reach * reach) / (2 * reach);
      const height = Math.sqrt(Math.max(0, a * a - along * along));
      // Knees bend toward the model's front, with a small outward bias.
      const pole = new Vector3(0, 0, this.front)
        .addScaledVector(this.lateral, leg.sign * 0.12)
        .applyQuaternion(worldRotation(this.hips));
      pole.addScaledVector(direction, -pole.dot(direction));
      if (pole.lengthSq() < 1e-10)
        pole.copy(this.lateral).applyQuaternion(parentRotation).cross(direction);
      const desiredKnee = hip
        .clone()
        .addScaledVector(direction, along)
        .addScaledVector(pole.normalize(), height);
      aim(leg.upper, leg.lower, desiredKnee);
      aim(leg.lower, leg.foot, target);
      // Keep the ankle orientation at its calibrated rest orientation, preventing
      // a bent knee from tipping the sole into or above the floor.
      leg.foot.quaternion.copy(
        worldRotation(leg.foot.parent)
          .invert()
          .multiply(parentRotation.clone().multiply(leg.orientation)),
      );
      leg.foot.updateWorldMatrix(false, true);
    }
  }
}
