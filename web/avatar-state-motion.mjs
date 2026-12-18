import { Quaternion, Vector3 } from 'three';
import { VRMAPlayback } from './avatar-vrma.mjs';

const smooth = (value) => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

// State clips retain their final frame until the next phase is ready. Snapshots
// bridge phases directly, without fading through the default standing pose.
export class StateMotion extends VRMAPlayback {
  clear() {
    super.clear();
    this.entries = [];
    this.targets?.clear();
    this.returning = false;
  }

  playState(animation, vrm, now, options, heightOffsetCm = 0) {
    super.play(animation, vrm, now, 1, heightOffsetCm);
    this.phase = options.phase;
    this.blendDuration = options.fadeIn;
    this.entries = Object.entries(vrm.humanoid.normalizedHumanBones)
      .filter(([name]) => !['leftEye', 'rightEye', 'jaw'].includes(name))
      .map(([name, { node: bone }]) => ({
        bone,
        name,
        from: bone.quaternion.clone(),
        rotation: new Quaternion(),
        idle: new Quaternion(),
      }));
    this.targets = new Map(this.entries.map((entry) => [entry.bone, entry]));
    this.targetHips = new Vector3();
    this.fromHips = this.hips?.position.clone();
    this.returning = false;
  }

  returnToIdle(now, duration) {
    if (!this.playing) return 0;
    this.start = now;
    this.returning = true;
    this.blendDuration = duration;
    for (const entry of this.entries) entry.from.copy(entry.bone.quaternion);
    this.fromHips = this.hips?.position.clone();
    return duration;
  }

  apply(now, liveIdle = null) {
    if (!this.playing) return false;
    const elapsed = Math.max(0, now - this.start);
    const weight = this.blendDuration === 0 ? 1 : smooth(elapsed / this.blendDuration);
    if (this.returning) {
      for (const { bone, from, rotation } of this.entries) {
        rotation.copy(bone.quaternion);
        bone.quaternion.slerpQuaternions(from, rotation, weight);
      }
      if (this.hips) this.hips.position.lerpVectors(this.fromHips, this.hips.position, weight);
      return true;
    }
    // A zero-duration clip samples its only pose. Other hold clips loop forever.
    const time =
      this.phase === 'hold' && this.clipDuration > 0
        ? elapsed % this.clipDuration
        : Math.min(elapsed, this.clipDuration);
    for (const entry of this.entries) {
      const idle = liveIdle?.get(entry.bone);
      if (idle) entry.rotation.identity().slerp(idle, 0.5);
      else entry.rotation.copy(entry.bone.quaternion);
    }
    let height = this.restHips?.y;
    for (const track of this.tracks) {
      const values = track.interpolant.evaluate(time);
      if (track.rotation) {
        const entry = this.targets.get(track.bone);
        if (!entry) continue;
        entry.rotation.fromArray(values).normalize();
        const idle = liveIdle?.get(track.bone);
        if (idle) entry.rotation.multiply(entry.idle.identity().slerp(idle, 0.5));
      } else height = values[1];
    }
    for (const { bone, from, rotation } of this.entries)
      bone.quaternion.slerpQuaternions(from, rotation, weight);
    if (this.hips) {
      this.targetHips.set(this.restHips.x, height + this.heightOffset, this.restHips.z);
      this.hips.position.lerpVectors(this.fromHips, this.targetHips, weight);
    }
    return true;
  }
}
