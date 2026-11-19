import assert from 'node:assert/strict';
import * as THREE from 'three';
import { sampleRig } from './vrma_fixture.mjs';
import { applyArmPose } from '../web/avatar-pose.mjs';
import { MusicDance, applyMusicPose } from '../web/avatar-music.mjs';

const { humanoid, scene } = sampleRig();
const bones = Object.fromEntries(
  Object.entries(humanoid.normalizedHumanBones).map(([name, { node }]) => [name, node]),
);
const fingers = ['Index', 'Middle', 'Ring', 'Little'];
const localPosition = (side, part) =>
  bones[side + 'Hand'].worldToLocal(bones[side + part].getWorldPosition(new THREE.Vector3()));
// Extend the final rendered segment in its bind-pose direction to include the fingertip.
const thumbTipOffsets = Object.fromEntries(
  ['left', 'right'].map((side) => {
    const distal = humanoid.getRawBoneNode(side + 'ThumbDistal');
    const end = distal.getWorldPosition(new THREE.Vector3());
    const segment = end
      .clone()
      .sub(humanoid.getRawBoneNode(side + 'ThumbProximal').getWorldPosition(new THREE.Vector3()));
    return [side, distal.worldToLocal(end.addScaledVector(segment, 0.65))];
  }),
);
const thumbTip = (side) =>
  bones[side + 'Hand'].worldToLocal(
    humanoid.getRawBoneNode(side + 'ThumbDistal').localToWorld(thumbTipOffsets[side].clone()),
  );
function assertThumbAwayFromPalm(side) {
  const tip = thumbTip(side);
  const direction = tip.clone().sub(localPosition(side, 'ThumbDistal')).normalize();
  const forward = localPosition(side, 'IndexIntermediate')
    .sub(localPosition(side, 'IndexProximal'))
    .normalize();
  // Ignore the intended lift when checking alignment within the palm plane.
  direction.y = 0;
  forward.y = 0;
  assert.ok(
    direction.normalize().dot(forward.normalize()) > 0.7,
    'The lifted thumb stays aligned with the index edge within the palm plane',
  );
  assert.ok(
    Math.abs(tip.z - localPosition(side, 'IndexProximal').z) < 0.025,
    'The thumb opens out of the palm plane instead of spreading upward along the hand',
  );
  assert.ok(
    tip.y < localPosition(side, 'IndexIntermediate').y - 0.025,
    'The thumb has a clear gap from the fingers perpendicular to the palm plane',
  );
}
const straight = {};
for (const side of ['left', 'right'])
  for (const finger of [...fingers, 'Thumb']) {
    straight[side + finger] = localPosition(side, finger + 'Distal');
  }
applyArmPose(bones);
humanoid.update();
scene.updateMatrixWorld(true);
for (const side of ['left', 'right'])
  for (const finger of fingers) {
    const base = localPosition(side, finger + 'Proximal'),
      middle = localPosition(side, finger + 'Intermediate'),
      tip = localPosition(side, finger + 'Distal');
    assert.ok(
      tip.y < straight[side + finger].y - 0.004,
      'Each finger visibly curls toward the palm',
    );
    const bend = middle.clone().sub(base).angleTo(tip.clone().sub(middle));
    assert.ok(
      bend > 0.15 && bend < 0.5,
      'The finger has a gentle joint bend rather than a straight or clenched pose',
    );
    const actual = humanoid
      .getRawBoneNode(side + finger + 'Distal')
      .getWorldPosition(new THREE.Vector3());
    const normalized = bones[side + finger + 'Distal'].getWorldPosition(new THREE.Vector3());
    assert.ok(
      actual.distanceTo(normalized) < 1e-6,
      'Relaxed fingers reach the actual rendered model',
    );
  }
for (const finger of fingers)
  for (const joint of ['Proximal', 'Intermediate', 'Distal']) {
    assert.ok(
      Math.abs(
        bones['left' + finger + joint].rotation.z + bones['right' + finger + joint].rotation.z,
      ) < 1e-12,
      'Both hands curl symmetrically',
    );
  }
for (const side of ['left', 'right']) {
  assertThumbAwayFromPalm(side);
  const actual = humanoid
    .getRawBoneNode(side + 'ThumbDistal')
    .getWorldPosition(new THREE.Vector3());
  assert.ok(
    actual.distanceTo(bones[side + 'ThumbDistal'].getWorldPosition(new THREE.Vector3())) < 1e-6,
    'The inward thumb pose reaches the rendered model',
  );
}
const restingThumb = bones.leftThumbProximal.quaternion.clone();
const resting = bones.leftIndexProximal.quaternion.clone();
for (const side of ['left', 'right']) {
  applyArmPose(bones, 1, side);
  const wave = Math.abs(bones[side + 'IndexProximal'].rotation.z);
  assert.ok(
    wave > 0 && wave < 0.1,
    'A greeting opens the hand without locking the fingers straight',
  );
  assert.ok(
    Math.abs(bones[(side === 'left' ? 'right' : 'left') + 'IndexProximal'].rotation.z) > 0.15,
    'The other hand remains relaxed',
  );
  assert.ok(
    Math.abs(bones[side + 'ThumbProximal'].rotation.z) < 0.12,
    'A greeting also opens the thumb',
  );
}
applyArmPose(bones, 2.6, 'both');
assert.ok(
  bones.leftIndexProximal.quaternion.angleTo(resting) < 1e-8,
  'The fingers return to the relaxed rest after greeting',
);
assert.ok(
  bones.leftThumbProximal.quaternion.equals(restingThumb),
  'The thumb returns to the inward relaxed pose after greeting',
);
applyArmPose(bones);
assert.ok(
  bones.leftIndexProximal.quaternion.angleTo(resting) < 1e-8,
  'Applying the default pose repeatedly cannot accumulate curl',
);
applyArmPose({ leftHand: new THREE.Object3D() }, 1, 'both');

const relaxedTips = Object.fromEntries(
  ['left', 'right'].flatMap((side) =>
    [...fingers, 'Thumb'].map((finger) => [side + finger, localPosition(side, finger + 'Distal')]),
  ),
);
const dance = new MusicDance();
const relaxedThumbTips = Object.fromEntries(
  ['left', 'right'].map((side) => [side, thumbTip(side)]),
);
dance.configure({ running: true, dance: true });
let pose;
for (let frame = 0; frame < 180; frame++) {
  const time = frame / 60;
  dance.receive(
    { energy: 0.3, rms: 0.075, silent: false, bpm: 120, confidence: 0.8, phase: (time * 2) % 1 },
    time,
  );
  pose = dance.sample(time);
}
applyArmPose(bones);
applyMusicPose(bones, pose.rotations);
humanoid.update();
scene.updateMatrixWorld(true);
for (const side of ['left', 'right']) {
  assertThumbAwayFromPalm(side);
  assert.ok(
    thumbTip(side).y < relaxedThumbTips[side].y - 0.003,
    'The dance thumb lifts over the grip instead of curling deeper into the palm',
  );
  const actual = humanoid
    .getRawBoneNode(side + 'ThumbDistal')
    .getWorldPosition(new THREE.Vector3());
  assert.ok(
    actual.distanceTo(bones[side + 'ThumbDistal'].getWorldPosition(new THREE.Vector3())) < 1e-6,
    'The tucked dance thumb reaches the rendered model',
  );
}
for (const side of ['left', 'right'])
  for (const finger of fingers) {
    const tip = localPosition(side, finger + 'Distal');
    assert.ok(
      tip.length() < relaxedTips[side + finger].length() - 0.003,
      'Dance fingers close farther into the palm than the relaxed hand',
    );
    const actual = humanoid
      .getRawBoneNode(side + finger + 'Distal')
      .getWorldPosition(new THREE.Vector3());
    assert.ok(
      actual.distanceTo(bones[side + finger + 'Distal'].getWorldPosition(new THREE.Vector3())) <
        1e-6,
      'The loose dance fist reaches the rendered finger bones',
    );
  }
applyArmPose(bones);
for (const side of ['left', 'right'])
  for (const finger of [...fingers, 'Thumb'])
    assert.ok(
      localPosition(side, finger + 'Distal').distanceTo(relaxedTips[side + finger]) < 1e-8,
      'Returning to the default pose releases the dance grip',
    );
console.log(
  'OK: relaxed mirrored fingers, loose dance fists, real-model curl, soft greeting hands, neutral return and optional finger bones.',
);
