import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { sampleRig } from './vrma_fixture.mjs';
import { AvatarPoseFrame, applyArmPose, applyGesturePose } from '../web/avatar-pose.mjs';
import { exportGestureVRMA, loadVRMA, VRMAPlayback } from '../web/avatar-vrma.mjs';

if (!globalThis.ProgressEvent)
  globalThis.ProgressEvent = class {
    constructor(type, options) {
      Object.assign(this, { type }, options);
    }
  };
const rigs = ['1', '0'].map((version) => {
  const vrm = sampleRig(version);
  const bones = Object.fromEntries(
    Object.entries(vrm.humanoid.normalizedHumanBones).map(([name, { node }]) => [name, node]),
  );
  const frame = new AvatarPoseFrame();
  frame.bind(bones);
  return { vrm, bones, frame };
});
const position = (rig, name) =>
  rig.vrm.humanoid.getRawBoneNode(name).getWorldPosition(new Vector3());
const compare = (context = '') => {
  for (const rig of rigs) {
    rig.vrm.humanoid.update();
    rig.vrm.scene.updateMatrixWorld(true);
  }
  for (const name of [
    'head',
    'leftHand',
    'rightHand',
    'leftLowerArm',
    'rightLowerArm',
    'leftIndexDistal',
    'rightThumbDistal',
  ]) {
    assert.ok(
      position(rigs[0], name).distanceTo(position(rigs[1], name)) < 1e-5,
      `${context} ${name}: VRM versions have the same visible pose`,
    );
  }
};
for (const kind of ['rest', 'wave', 'bow', 'nod', 'explainBoth', 'welcome', 'curious']) {
  for (const rig of rigs) {
    rig.vrm.humanoid.resetNormalizedPose();
    rig.bones.head.rotation.set(0.08, 0.1, 0.03);
    rig.frame.captureIdle();
    applyArmPose(rig.bones, kind === 'wave' ? 1 : null);
    applyGesturePose(rig.bones, { kind, age: 0.7, weight: 1 });
    rig.frame.convertToModelAxes(rig.vrm.meta.metaVersion);
  }
  compare(kind);
  const idle = rigs.map((rig) => rig.frame.liveIdle.get(rig.bones.head));
  assert.ok(Math.abs(idle[0].x + idle[1].x) < 1e-8);
  assert.ok(Math.abs(idle[0].z + idle[1].z) < 1e-8);
  if (kind === 'rest')
    for (const rig of rigs)
      for (const side of ['left', 'right']) {
        assert.ok(
          position(rig, side + 'Hand').y < position(rig, side + 'UpperArm').y - 0.25,
          'Resting hands are below shoulders',
        );
      }
}
for (const source of rigs) {
  const animation = await loadVRMA(exportGestureVRMA(source.vrm, 'wave'));
  for (const rig of rigs) {
    rig.vrm.humanoid.resetNormalizedPose();
    const player = new VRMAPlayback();
    player.play(animation, rig.vrm, 0);
    player.apply(1);
  }
  compare();
  const expected = sampleRig();
  const bones = Object.fromEntries(
    Object.entries(expected.humanoid.normalizedHumanBones).map(([name, { node }]) => [name, node]),
  );
  applyArmPose(bones, 1);
  assert.ok(
    bones.rightUpperArm.quaternion.angleTo(rigs[0].bones.rightUpperArm.quaternion) < 0.001,
    'Export preserves canonical wave rotations for either source version',
  );
}
console.log(
  'OK: VRM 0/1 resting arms, gestures, idle axes and cross-version VRMA export/playback.',
);
