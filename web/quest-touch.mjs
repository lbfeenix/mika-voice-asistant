import { Sphere, Vector3 } from 'three';

export function joint(frame, hand, space, name) {
  const jointSpace = hand.get(name);
  const pose = jointSpace && frame.getJointPose(jointSpace, space);
  return pose ? new Vector3().copy(pose.transform.position) : null;
}

export function trackedHand(frame, hand, space) {
  const wrist = joint(frame, hand, space, 'wrist');
  const base = joint(frame, hand, space, 'middle-finger-phalanx-proximal');
  const tip = joint(frame, hand, space, 'middle-finger-tip');
  const index = joint(frame, hand, space, 'index-finger-tip');
  if (!wrist || !base || !tip || !index) return null;
  const length = wrist.distanceTo(base);
  if (length < 0.025) return null;
  return {
    palm: wrist.clone().lerp(base, 0.6),
    tip,
    index,
    raised: tip.y > base.y + length * 0.45 && index.y > base.y + length * 0.35,
  };
}

function position(vrm, name) {
  return vrm.humanoid.getRawBoneNode(name)?.getWorldPosition(new Vector3());
}

// A small set of spheres follows the skeleton regardless of the model's triangle count.
// Preview and hand proximity share the same world positions for the whole frame.
const regions = [
  ['hips', 'neck', 0.19, 3],
  ['neck', 'head', 0.13, 1],
  ...['left', 'right'].flatMap((side) => [
    [side + 'UpperArm', side + 'LowerArm', 0.085, 2],
    [side + 'LowerArm', side + 'Hand', 0.085, 2],
    [side + 'Hand', side + 'MiddleProximal', 0.1, 1],
    [side + 'UpperLeg', side + 'LowerLeg', 0.11, 3],
    [side + 'LowerLeg', side + 'Foot', 0.085, 3],
  ]),
];

export class QuestBody {
  constructor() {
    this.spheres = [];
    this.hit = new Vector3();
    this.count = 0;
  }

  bind(vrm) {
    this.vrm = vrm;
    const bones = new Map();
    const bone = (name) => {
      if (!bones.has(name)) {
        const node = vrm.humanoid.getRawBoneNode(name);
        bones.set(name, node && { node, point: new Vector3() });
      }
      return bones.get(name)?.point;
    };
    this.head = bone('head');
    this.hips = bone('hips');
    this.neck = bone('neck');
    this.segments = [];
    for (const [from, to, radius, steps] of regions) {
      const start = bone(from);
      const end = bone(to) || (to === 'neck' ? this.head : start);
      if (start)
        this.segments.push({
          start,
          end,
          radius,
          steps: start === end ? 0 : steps,
          leg: from.endsWith('Leg'),
        });
    }
    this.bones = [...bones.values()].filter(Boolean);
    const count = this.segments.reduce((total, segment) => total + segment.steps + 1, 1);
    while (this.spheres.length < count) this.spheres.push(new Sphere());
  }

  update(vrm) {
    if (vrm !== this.vrm) this.bind(vrm);
    this.count = 0;
    if (!this.head || !this.hips) return;
    for (const { node, point } of this.bones) node.getWorldPosition(point);
    this.scale = Math.max(0.45, Math.min(1.6, this.head.distanceTo(this.hips) / 0.65));
    const crown = this.spheres[0];
    crown.center.copy(this.head);
    if (this.neck) crown.center.sub(this.neck);
    if (!this.neck || crown.center.lengthSq() < 0.00001) crown.center.set(0, 1, 0);
    crown.center
      .normalize()
      .multiplyScalar(0.14 * this.scale)
      .add(this.head);
    crown.radius = 0.155 * this.scale;
    this.count = 1;
    for (const { start, end, radius, steps, leg } of this.segments) {
      for (let i = 0; i <= steps; i++) {
        const sphere = this.spheres[this.count++];
        sphere.leg = leg;
        sphere.center.lerpVectors(start, end, steps ? i / steps : 0);
        sphere.radius = radius * this.scale;
      }
    }
  }

  near(hand) {
    if (!this.count || hand.palm.distanceTo(this.head) > 2.2 * this.scale) return false;
    for (let i = 0; i < this.count; i++) {
      const { center, radius } = this.spheres[i];
      const limit = (radius + 0.065 * this.scale) ** 2;
      if (
        hand.palm.distanceToSquared(center) < limit ||
        hand.index.distanceToSquared(center) < limit ||
        hand.tip.distanceToSquared(center) < limit
      )
        return true;
    }
    return false;
  }

  preview(ray, range, point) {
    this.previewLeg = false;
    let nearest = range * range;
    for (let i = 0; i < this.count; i++) {
      if (!ray.intersectSphere(this.spheres[i], this.hit)) continue;
      const distance = this.hit.distanceToSquared(ray.origin);
      if (distance < nearest) {
        nearest = distance;
        this.previewLeg = this.spheres[i].leg === true;
        point.copy(this.hit);
      }
    }
    return nearest < range * range ? point : null;
  }
}

function touchTargets(vrm, side) {
  const head = position(vrm, 'head');
  const hips = position(vrm, 'hips');
  if (!head || !hips) return null;
  const scale = Math.max(0.45, Math.min(1.6, head.distanceTo(hips) / 0.65));
  // The head pivot is at the base of the skull. Follow the neck as Mika tilts.
  const neck = position(vrm, 'neck');
  const up = neck ? head.clone().sub(neck) : new Vector3();
  if (up.lengthSq() < 0.00001) up.set(0, 1, 0);
  const crown = head.clone().addScaledVector(up.normalize(), 0.14 * scale);
  const palm = position(vrm, side + 'Hand');
  if (palm) {
    const middle = position(vrm, side + 'MiddleProximal') || position(vrm, side + 'IndexProximal');
    if (middle) palm.lerp(middle, 0.65);
    else {
      const elbow = position(vrm, side + 'LowerArm');
      if (elbow) palm.addScaledVector(palm.clone().sub(elbow).normalize(), 0.045 * scale);
    }
  }
  return { head, crown, palm, scale };
}

// Track one continuous contact per hand. Measure the user's movement in room space
// so idle head movement cannot turn a resting hand into a stroke.
class HandContact {
  update({ palm, index, tip, raised }, { head, crown, scale, palm: target }, now, offered) {
    const gap = now - this.time;
    const previous = this.palm;
    this.time = now;
    this.palm = palm;
    if (gap > 0.12 && !this.stroked) this.start = null;

    const point = [palm, index, tip].find(
      (p) =>
        p.y > head.y + 0.05 * scale && p.distanceTo(crown) < scale * (this.start ? 0.15 : 0.115),
    );
    if (!point) this.start = null;
    else if (!this.start) {
      this.start = point;
      this.since = now;
      this.contact = point === palm ? 'palm' : point === index ? 'index' : 'tip';
      this.stroked = false;
    } else if (!this.stroked && now - this.since >= 0.15) {
      const current = { palm, index, tip }[this.contact];
      const distance = Math.hypot(current.x - this.start.x, current.z - this.start.z);
      if (distance >= 0.065 * scale && current.distanceTo(crown) < 0.15 * scale) {
        this.stroked = true;
        return 'headStroke';
      }
    }

    if (!raised || !target) return null;
    if (!offered && (palm.distanceTo(head) > 0.85 * scale || palm.y < head.y - 0.34 * scale))
      return null;
    if (!offered) return 'offer';
    if (!previous || gap <= 0 || gap > 0.12) return null;
    const distance = palm.distanceTo(target);
    const approach = previous.distanceTo(target) - distance;
    if (distance < 0.095 * scale && approach > 0.18 * gap) return 'highFive';
    return null;
  }
}

export class QuestTouch {
  constructor() {
    this.sources = [];
    this.hands = new Map();
    this.until = 0;
  }

  reset() {
    this.hands.clear();
    this.sources.length = 0;
    this.offer = null;
  }

  update(frame, space, sources, motion, now, interact, samples, active) {
    if (this.vrm !== motion.vrm) {
      this.reset();
      this.vrm = motion.vrm;
    }
    const hands = this.sources;
    hands.length = 0;
    for (const source of sources) if (source.hand && source !== active) hands.push(source);
    if (!hands.length) {
      if (this.hands.size || this.offer) this.reset();
      return;
    }

    for (const source of this.hands.keys()) if (!hands.includes(source)) this.hands.delete(source);
    if (this.offer !== motion.gestures.current) this.offer = null;
    const side = this.offer?.side || 'right';
    let targets;
    for (const source of hands) {
      const hand = samples?.has(source)
        ? samples.get(source)
        : trackedHand(frame, source.hand, space);
      if (!hand) {
        this.hands.delete(source);
        continue;
      }
      targets ??= touchTargets(motion.vrm, side);
      if (!targets) return;
      const state = this.hands.get(source) || new HandContact();
      this.hands.set(source, state);
      if (!hand.raised) state.invited = false;
      const event = state.update(hand, targets, now, !!this.offer);
      if (!event || now < this.until) continue;
      if (event === 'offer') {
        if (state.invited) continue;
        if (motion.occupied || motion.music.dance.enabled || motion.stateMotion.playing) continue;
        motion.playGesture('wave', motion.clock);
        state.invited = true;
        this.offer = motion.gestures.current;
        this.offer.side = source.handedness === 'left' ? 'right' : 'left';
        this.offer.highFive = true;
        return;
      }
      if (event === 'highFive' && motion.clock - this.offer.start < 0.45) continue;
      if (this.offer) motion.gestures.clear();
      if (!motion.occupied) {
        motion.playGesture(event === 'highFive' ? 'nod' : 'amused', motion.clock);
        motion.gestures.current.touchFeedback = true;
      }
      this.until = now + 1.2;
      this.offer = null;
      interact(event);
      return;
    }
  }
}
