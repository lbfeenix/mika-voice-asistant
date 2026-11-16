import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { VRMHumanoid } from '@pixiv/three-vrm';
import { applyArmPose, applyGesturePose } from '../web/avatar-pose.mjs';

// Use the shipped model's real bone positions and transforms, without textures/GPU.
const buffer = fs.readFileSync('web/assets/avatars/avatar.vrm');
const gltf = JSON.parse(buffer.subarray(20, 20 + buffer.readUInt32LE(12)).toString());
const nodes = gltf.nodes.map((n) => {
  const node = new THREE.Object3D();
  if (n.translation) node.position.fromArray(n.translation);
  if (n.rotation) node.quaternion.fromArray(n.rotation);
  if (n.scale) node.scale.fromArray(n.scale);
  return node;
});
gltf.nodes.forEach((n, i) => (n.children || []).forEach((child) => nodes[i].add(nodes[child])));
const scene = new THREE.Scene();
gltf.scenes[gltf.scene || 0].nodes.forEach((i) => scene.add(nodes[i]));
scene.updateMatrixWorld(true);
const humanBones = Object.fromEntries(
  Object.entries(gltf.extensions.VRMC_vrm.humanoid.humanBones).map(([name, b]) => [
    name,
    { node: nodes[b.node] },
  ]),
);
const humanoid = new VRMHumanoid(humanBones);
scene.add(humanoid.normalizedHumanBonesRoot);
const bones = Object.fromEntries(
  Object.keys(humanBones).map((name) => [name, humanoid.getNormalizedBoneNode(name)]),
);
const position = (name) => bones[name].getWorldPosition(new THREE.Vector3());
function frame(t = null) {
  applyArmPose(bones, t);
  scene.updateMatrixWorld(true);
}
frame();
const rest = position('rightHand');
for (const side of ['left', 'right']) {
  assert.ok(
    position(side + 'LowerArm').y < position(side + 'UpperArm').y - 0.15,
    'Rest elbow should hang below shoulder',
  );
  assert.ok(
    position(side + 'Hand').y < position(side + 'LowerArm').y - 0.15,
    'Rest hand should hang below elbow',
  );
}
const palmAngles = [];
for (let t = 0; t <= 2.6; t += 0.02) {
  frame(t);
  const hand = position('rightHand'),
    shoulder = position('rightUpperArm');
  assert.ok(hand.z >= shoulder.z - 0.02, 'Wave must not swing the hand behind the body');
  if (t >= 0.4 && t <= 2.2) {
    assert.ok(hand.y > position('rightLowerArm').y + 0.15, 'Raised hand must be above elbow');
    assert.ok(hand.y > shoulder.y + 0.1, 'Raised hand should reach beside head');
    palmAngles.push(bones.rightHand.rotation.z);
  }
}
assert.ok(Math.max(...palmAngles) - Math.min(...palmAngles) > 0.5, 'Wrist should wave sideways');
frame(2.6);
assert.ok(position('rightHand').distanceTo(rest) < 1e-6, 'Arm must return to rest');
console.log(
  'OK: actual VRM skeleton — arms down, hand raised in front, lateral wrist wave and return to rest.',
);
const leftRest = position('leftHand');
for (let t = 0; t <= 2.6; t += 0.02) {
  applyArmPose(bones, t, 'left');
  scene.updateMatrixWorld(true);
  const hand = position('leftHand'),
    shoulder = position('leftUpperArm');
  assert.ok(hand.z >= shoulder.z - 0.02, 'Left hand must not move behind the body');
  assert.ok(
    position('rightHand').distanceTo(rest) < 1e-6,
    'Right hand must stay down during a left-hand wave',
  );
  if (t >= 0.4 && t <= 2.2) {
    assert.ok(hand.y > position('leftLowerArm').y + 0.15, 'Left hand must rise above elbow');
    assert.ok(hand.y > shoulder.y + 0.1, 'Left hand must reach beside head');
  }
}
applyArmPose(bones, 2.6, 'left');
scene.updateMatrixWorld(true);
assert.ok(position('leftHand').distanceTo(leftRest) < 1e-6);
console.log(
  'OK: left-hand wave mirrored on the real model, right hand at rest and neutral return.',
);

for (const intensity of [0.5, 1, 1.5]) {
  for (let t = 0; t <= 3.6; t += 0.03) {
    resetPose();
    applyGesturePose(
      bones,
      { kind: 'explain', age: t, weight: Math.sin((t / 3.6) * Math.PI) },
      intensity,
    );
    scene.updateMatrixWorld(true);
    assert.ok(
      position('rightHand').z >= position('rightUpperArm').z - 0.02,
      'Explaining hand must stay in front',
    );
    assert.ok(
      position('rightHand').y < position('head').y - 0.1,
      'Explaining hand must stay below the face',
    );
  }
}
for (const kind of ['nod', 'shake', 'think', 'explain']) {
  applyArmPose(bones);
  bones.head.rotation.set(0, 0, 0);
  bones.chest.rotation.set(0, 0, 0);
  applyGesturePose(bones, { kind, age: 0.6, weight: 1 });
  assert.ok(
    Object.values(bones).every((b) =>
      [b.rotation.x, b.rotation.y, b.rotation.z].every(Number.isFinite),
    ),
  );
}
applyGesturePose({}, { kind: 'explain', age: 1, weight: 1 });
console.log(
  'OK: explaining arm stays in front and below face at all intensity levels; missing optional bones supported.',
);

const thinkingPose = (direction) => {
  bones.head.rotation.set(0, 0, 0);
  bones.chest.rotation.set(0, 0, 0);
  applyGesturePose(bones, { kind: 'think', age: 1.5, weight: 1, direction });
  return [
    bones.head.rotation.x,
    bones.head.rotation.y,
    bones.head.rotation.z,
    bones.chest.rotation.y,
  ];
};
const first = thinkingPose(1),
  second = thinkingPose(-1);
assert.equal(first[0], second[0]);
for (let i = 1; i < first.length; i++) assert.equal(first[i], -second[i]);
console.log('OK: mirrored thinking head/chest orientation with unchanged forward tilt.');

// Infer the palm normal from the real finger positions, not an assumed wrist axis.
for (const side of ['left', 'right']) {
  for (const intensity of [0.5, 1, 1.5]) {
    for (let t = 0.4; t <= 2.2; t += 0.04) {
      applyArmPose(bones, t, side, intensity);
      scene.updateMatrixWorld(true);
      const wrist = position(side + 'Hand');
      const fingers = position(side + 'MiddleProximal').sub(wrist);
      const across = position(side + 'IndexProximal').sub(position(side + 'LittleProximal'));
      const palm = fingers
        .cross(across)
        .normalize()
        .multiplyScalar(side === 'left' ? 1 : -1);
      // Allow the natural sideways wrist oscillation, including 150% intensity.
      assert.ok(palm.z > 0.7, `${side} palm must face forward throughout the wave at ${intensity}`);
    }
  }
  applyArmPose(bones, 2.6, side);
  scene.updateMatrixWorld(true);
  assert.equal(bones[side + 'Hand'].rotation.x, 0, 'Wrist twist must return to neutral');
}
console.log(
  'OK: actual finger geometry confirms both palms face forward at all intensities and return to neutral.',
);

function resetPose() {
  for (const bone of Object.values(bones)) bone.rotation.set(0, 0, 0);
  applyArmPose(bones);
  scene.updateMatrixWorld(true);
}
const palmNormal = (side) => {
  const fingers = position(side + 'MiddleProximal').sub(position(side + 'Hand'));
  const across = position(side + 'IndexProximal').sub(position(side + 'LittleProximal'));
  return fingers
    .cross(across)
    .normalize()
    .multiplyScalar(side === 'left' ? 1 : -1);
};
resetPose();
const neutralHead = position('head');
const neutralHands = { left: position('leftHand'), right: position('rightHand') };
const neutralShoulders = { left: position('leftUpperArm'), right: position('rightUpperArm') };
for (const intensity of [0.5, 1, 1.5]) {
  for (const kind of ['shrug', 'explainBoth']) {
    for (let age = 0; age <= 3.4; age += 0.1) {
      const weight = Math.max(0, Math.min(1, age / 0.9, (3.4 - age) / 0.9));
      resetPose();
      applyGesturePose(bones, { kind, age, weight }, intensity);
      scene.updateMatrixWorld(true);
      for (const side of ['left', 'right']) {
        const hand = position(side + 'Hand');
        assert.ok(
          hand.z >= position(side + 'UpperArm').z - 0.02,
          `Both hands stay in front: ${kind}, ${side}, intensity=${intensity}, age=${age}, z=${hand.z - position(side + 'UpperArm').z}`,
        );
        assert.ok(
          hand.y < position('head').y - 0.1,
          `Hands stay below face: ${kind} ${intensity} ${age} gap=${position('head').y - hand.y}`,
        );
        if (weight === 1) {
          assert.ok(
            hand.distanceTo(neutralHands[side]) > 0.15 * intensity,
            'Both arms visibly move',
          );
          assert.ok(palmNormal(side).y > 0.7, 'Both palms face upward');
          if (kind === 'shrug')
            assert.ok(
              position(side + 'UpperArm').y > neutralShoulders[side].y + 0.025 * intensity,
              'Shrug visibly lifts both shoulders',
            );
        }
      }
    }
  }
  resetPose();
  applyGesturePose(bones, { kind: 'bow', age: 1.5, weight: 1 }, intensity);
  scene.updateMatrixWorld(true);
  assert.ok(position('head').z > neutralHead.z + 0.1 * intensity, 'Bow moves head forward');
  assert.ok(position('head').y < neutralHead.y, 'Bow lowers head');
}
for (const kind of ['shrug', 'explainBoth', 'bow']) {
  resetPose();
  applyGesturePose(bones, { kind, age: 4.4, weight: 0 });
  scene.updateMatrixWorld(true);
  assert.ok(position('head').distanceTo(neutralHead) < 1e-6, 'New gestures return head to neutral');
  for (const side of ['left', 'right'])
    assert.ok(
      position(side + 'Hand').distanceTo(neutralHands[side]) < 1e-6,
      'Both arms return to neutral',
    );
  applyGesturePose({}, { kind, age: 1, weight: 1 });
}
console.log(
  'OK: new two-arm gestures, upward palms, raised shoulders, forward bow and neutral return at all intensities.',
);

for (const intensity of [0.5, 1, 1.5]) {
  const forward = {};
  for (const kind of ['shrug', 'explainBoth']) {
    resetPose();
    applyGesturePose(bones, { kind, age: 1.5, weight: 1 }, intensity);
    scene.updateMatrixWorld(true);
    forward[kind] = {};
    for (const side of ['left', 'right']) {
      const direction = position(side + 'Hand')
        .sub(position(side + 'LowerArm'))
        .normalize();
      forward[kind][side] = direction.z;
      assert.ok(direction.z > 0.35, `${kind} forearm points forward at intensity ${intensity}`);
    }
  }
  for (const side of ['left', 'right'])
    assert.ok(
      forward.explainBoth[side] > forward.shrug[side],
      `Explanation points more forward than shrug at ${intensity}`,
    );
}
console.log(
  'OK: both forearms point forward; explanation reaches further forward than shrug at every intensity.',
);

for (const intensity of [0.5, 1, 1.5]) {
  const snapshots = {};
  for (const kind of ['explain', 'explainBoth']) {
    resetPose();
    applyGesturePose(bones, { kind, age: 1.5, weight: 1 }, intensity);
    scene.updateMatrixWorld(true);
    const sides = kind === 'explain' ? ['right'] : ['left', 'right'];
    for (const side of sides) {
      const fingers = position(side + 'MiddleProximal')
        .sub(position(side + 'Hand'))
        .normalize();
      assert.ok(fingers.y > 0.15, 'Explaining fingers must tilt upwards');
      assert.ok(fingers.z > 0.4, 'Explaining fingers must still point forward');
    }
    snapshots[kind] = [position('rightHand'), bones.rightHand.quaternion.clone()];
    if (kind === 'explain')
      assert.ok(
        position('leftHand').distanceTo(neutralHands.left) < 0.03,
        'Unused left arm stays at rest',
      );
  }
  assert.ok(
    snapshots.explain[0].distanceTo(snapshots.explainBoth[0]) < 1e-6,
    'Same right arm movement in both variants',
  );
  assert.ok(
    snapshots.explain[1].angleTo(snapshots.explainBoth[1]) < 1e-6,
    'Same right palm orientation in both variants',
  );
}
console.log(
  'OK: explaining fingers tilt upwards and one-hand variant shares the same right-arm pose.',
);

for (const kind of ['explain', 'explainBoth']) {
  for (const intensity of [0.5, 1, 1.5]) {
    const heights = [],
      elbows = [],
      sideways = [];
    for (let age = 1; age < 3.4; age += 0.05) {
      resetPose();
      applyGesturePose(bones, { kind, age, weight: 1 }, intensity);
      scene.updateMatrixWorld(true);
      heights.push(position('rightHand').y);
      sideways.push(position('rightHand').x);
      elbows.push(position('rightLowerArm'));
      if (elbows.length > 1)
        assert.ok(
          elbows.at(-1).distanceTo(elbows[0]) < 1e-6,
          'Upper arm and elbow position remain steady during elbow beats',
        );
      for (const side of kind === 'explain' ? ['right'] : ['left', 'right']) {
        const fingers = position(side + 'MiddleProximal')
          .sub(position(side + 'Hand'))
          .normalize();
        assert.ok(fingers.y > 0.15 && fingers.z > 0.4, 'Vertical beats preserve upward fingers');
        assert.ok(
          position(side + 'Hand').y < position('head').y - 0.1,
          'Vertical beats stay below face',
        );
      }
    }
    assert.ok(
      Math.max(...sideways) - Math.min(...sideways) < 1e-6,
      'Elbow beats must not swing the hand sideways',
    );
    const range = Math.max(...heights) - Math.min(...heights);
    assert.ok(
      range > 0.02 * intensity && range < 0.15,
      `Explaining hands gently move up and down: ${kind} ${intensity} range=${range}`,
    );
  }
}
console.log(
  'OK: both explanation variants gently move vertically while keeping fingers tilted up.',
);

resetPose();
applyGesturePose(bones, { kind: 'bow', age: 1.5, weight: 1 });
assert.ok(bones.neck.rotation.x > 0.2, 'Bow bends the neck more clearly');
const headOnly = { head: new THREE.Object3D() };
applyGesturePose(headOnly, { kind: 'bow', age: 1.5, weight: 1 });
assert.ok(
  Math.abs(headOnly.head.rotation.x - 0.3) < 1e-6,
  'Models without a neck bone retain the stronger head tilt',
);
console.log('OK: stronger bow tilt uses neck with fallback for models without a neck bone.');

for (const intensity of [0.5, 1, 1.5]) {
  for (const kind of ['welcome', 'amused', 'curious']) {
    for (let age = 0; age < 3.8; age += 0.08) {
      const duration = kind === 'welcome' ? 3.2 : kind === 'amused' ? 3 : 3.8;
      const weight = Math.max(0, Math.min(1, age / 0.9, (duration - age) / 0.9));
      resetPose();
      applyGesturePose(bones, { kind, age, weight, direction: 1 }, intensity);
      scene.updateMatrixWorld(true);
      for (const side of ['left', 'right']) {
        assert.ok(
          position(side + 'Hand').y < position('head').y - 0.1,
          `${kind} hands stay below the face at ${intensity}`,
        );
        if (kind === 'welcome')
          assert.ok(
            position(side + 'Hand').z >= position(side + 'UpperArm').z - 0.02,
            'Welcome arms stay in front',
          );
      }
      assert.ok(
        Object.values(bones).every((b) =>
          [b.rotation.x, b.rotation.y, b.rotation.z].every(Number.isFinite),
        ),
      );
    }
    resetPose();
    applyGesturePose(bones, { kind, age: 4, weight: 0 }, intensity);
    scene.updateMatrixWorld(true);
    assert.ok(position('head').distanceTo(neutralHead) < 1e-6, 'New reaction returns to rest');
    for (const side of ['left', 'right'])
      assert.ok(position(side + 'Hand').distanceTo(neutralHands[side]) < 1e-6);
    applyGesturePose({}, { kind, age: 1, weight: 1 });
  }
  resetPose();
  applyGesturePose(bones, { kind: 'welcome', age: 1.5, weight: 1 }, intensity);
  scene.updateMatrixWorld(true);
  assert.ok(
    position('leftHand').x - position('rightHand').x >
      neutralHands.left.x - neutralHands.right.x + 0.1 * intensity,
    'Welcome visibly opens both arms',
  );
  resetPose();
  applyGesturePose(bones, { kind: 'curious', age: 1.5, weight: 1, direction: 1 }, intensity);
  scene.updateMatrixWorld(true);
  assert.ok(position('head').z > neutralHead.z + 0.025 * intensity, 'Curiosity leans forward');
}
const amusedShoulders = [];
for (const age of [0.5, 1, 1.5, 2, 2.5]) {
  resetPose();
  applyGesturePose(bones, { kind: 'amused', age, weight: 1 });
  scene.updateMatrixWorld(true);
  amusedShoulders.push(position('rightUpperArm').y);
}
assert.ok(amusedShoulders[1] > amusedShoulders[0] && amusedShoulders[1] > amusedShoulders[2]);
assert.ok(amusedShoulders[3] > amusedShoulders[2] && amusedShoulders[3] > amusedShoulders[4]);
console.log(
  'OK: welcome opens arms, amusement has two shoulder pulses, curiosity leans forward and all return to rest.',
);

for (const intensity of [0.5, 1, 1.5, 2]) {
  resetPose();
  applyArmPose(bones, 1, 'both', intensity);
  const both = Object.fromEntries(
    ['left', 'right'].map((side) => [
      side,
      Object.fromEntries(
        ['UpperArm', 'LowerArm', 'Hand'].map((part) => [
          part,
          bones[side + part].quaternion.clone(),
        ]),
      ),
    ]),
  );
  for (const side of ['left', 'right']) {
    resetPose();
    applyArmPose(bones, 1, side, intensity);
    for (const part of ['UpperArm', 'LowerArm', 'Hand'])
      assert.ok(
        both[side][part].angleTo(bones[side + part].quaternion) < 1e-6,
        'Both-hand greeting matches individual wave',
      );
  }
  resetPose();
  const rightRest = bones.rightLowerArm.quaternion.clone();
  applyGesturePose(bones, { kind: 'explainBoth', age: 1.5, weight: 1 }, intensity);
  const leftBoth = bones.leftLowerArm.quaternion.clone(),
    leftPalm = bones.leftHand.quaternion.clone();
  resetPose();
  applyGesturePose(bones, { kind: 'explainLeft', age: 1.5, weight: 1 }, intensity);
  assert.ok(
    leftBoth.angleTo(bones.leftLowerArm.quaternion) < 1e-6,
    'Left-only explanation matches both-hand explanation',
  );
  assert.ok(leftPalm.angleTo(bones.leftHand.quaternion) < 1e-6);
  assert.ok(rightRest.angleTo(bones.rightLowerArm.quaternion) < 1e-6, 'Right arm remains at rest');
}
console.log('OK: both-hand greeting and left-only explanation at all four intensity levels.');
