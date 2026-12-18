import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { sampleRig } from './vrma_fixture.mjs';
import { prepareVRMAUpload, loadVRMA, inspectVRMA, VRMAPlayback } from '../web/avatar-vrma.mjs';
import hands from '../web/vroid-hand-presets.json' with { type: 'json' };

globalThis.ProgressEvent ??= class {
  constructor(type, options) {
    Object.assign(this, { type }, options);
  }
};

const pose = {
  Version: 1,
  BoneDefinition: {
    HipsPosition: { x: 0.02, y: 0.8, z: 0.1 },
    Hips: { x: 0, y: 0, z: 0, w: 1 },
    LeftUpperArm: { x: Math.sin(0.2), y: 0, z: 0, w: Math.cos(0.2) },
    LeftLowerLeg: { x: Math.sin(0.3), y: 0, z: 0, w: Math.cos(0.3) },
    Neck: { x: 0, y: Math.sin(0.2), z: 0, w: Math.cos(0.2) },
    Head: { x: 0, y: 0, z: Math.sin(0.2), w: Math.cos(0.2) },
    SpineControlPointDeltaPosition: { x: 1, y: 2, z: 3 },
  },
  LeftHandAnimationName: 'L_V',
  LeftHandAnimationWeight: 0.5,
  RightHandAnimationName: 'R_V',
  RightHandAnimationWeight: 1,
};
const encode = (value) => new TextEncoder().encode(JSON.stringify(value)).buffer;
const rig = sampleRig();
const before = JSON.stringify(rig.humanoid.getNormalizedPose());
const input = JSON.stringify(pose);
const visiblePoses = [];
for (const version of ['1', '0']) {
  const vrm = sampleRig(version);
  const buffer = prepareVRMAUpload(encode(pose), vrm);
  const doc = inspectVRMA(buffer);
  assert.equal(doc.buffers[0].uri, undefined);
  assert.ok(doc.scenes.length);
  const animation = await loadVRMA(buffer);
  assert.equal(animation.duration, 1);
  const arm = animation.humanoidTracks.rotation.get('leftUpperArm');
  const armRotation = new THREE.Quaternion().fromArray(arm.values);
  assert.ok(
    new THREE.Vector3(0, -1, 0).applyQuaternion(armRotation).z < -0.3,
    'Positive source X bends a downward limb backward in canonical VRMA space',
  );
  const neckRotation = new THREE.Quaternion().fromArray(
    animation.humanoidTracks.rotation.get('neck').values,
  );
  assert.ok(
    new THREE.Vector3(0, 0, 1).applyQuaternion(neckRotation).x < -0.3,
    'Source Y yaw turns the forward direction toward negative X',
  );
  const headRotation = new THREE.Quaternion().fromArray(
    animation.humanoidTracks.rotation.get('head').values,
  );
  assert.ok(
    new THREE.Vector3(0, 1, 0).applyQuaternion(headRotation).x > 0.3,
    'Source Z tilt leans the upward direction toward positive X',
  );
  assert.deepEqual(
    [...animation.humanoidTracks.translation.get('hips').values.slice(0, 3)],
    [Math.fround(-0.02), Math.fround(0.8), Math.fround(0.1)],
  );
  for (const track of animation.humanoidTracks.rotation.values()) {
    assert.deepEqual([...track.times], [0, 1]);
    assert.deepEqual([...track.values.slice(0, 4)], [...track.values.slice(4)]);
  }
  const finger = (name) =>
    new THREE.Quaternion().fromArray(animation.humanoidTracks.rotation.get(name).values);
  assert.ok(
    Math.abs(
      finger('leftRingProximal').angleTo(new THREE.Quaternion()) - THREE.MathUtils.degToRad(36),
    ) < 1e-6,
  );
  assert.ok(
    Math.abs(
      finger('rightRingProximal').angleTo(new THREE.Quaternion()) - THREE.MathUtils.degToRad(72),
    ) < 1e-6,
  );
  assert.ok(
    finger('leftIndexIntermediate').angleTo(new THREE.Quaternion()) < 1e-6,
    'V gesture keeps the index finger extended',
  );
  const player = new VRMAPlayback();
  player.play(animation, vrm, 0);
  vrm.humanoid.resetNormalizedPose();
  player.apply(0.5);
  assert.ok(
    Object.values(vrm.humanoid.getNormalizedPose()).every((bone) =>
      bone.rotation.every(Number.isFinite),
    ),
  );
  vrm.humanoid.update();
  vrm.scene.updateMatrixWorld(true);
  const positions = Object.fromEntries(
    ['head', 'leftHand', 'rightHand', 'leftLowerLeg', 'leftFoot', 'leftRingDistal'].map((name) => [
      name,
      vrm.humanoid.getRawBoneNode(name).getWorldPosition(new THREE.Vector3()),
    ]),
  );
  assert.ok(
    positions.leftFoot.z < positions.leftLowerLeg.z - 0.1,
    'The visible knee bends backward rather than forward',
  );
  visiblePoses.push(positions);
  player.clear();
}
for (const [name, position] of Object.entries(visiblePoses[0]))
  assert.ok(
    position.distanceTo(visiblePoses[1][name]) < 1e-5,
    `${name}: VRM 0/1 have the same visible pose`,
  );
assert.equal(JSON.stringify(rig.humanoid.getNormalizedPose()), before);
assert.equal(JSON.stringify(pose), input);
const crouch = structuredClone(pose);
crouch.VRoidCustomData = { HipPositionDelta: { y: -0.1 } };
const crouched = await loadVRMA(prepareVRMAUpload(encode(crouch), rig));
assert.ok(
  Math.abs(
    crouched.humanoidTracks.translation.get('hips').values[1] -
      (rig.humanoid.normalizedRestPose.hips.position[1] * 0.8) / 0.9,
  ) < 1e-6,
  'Source neutral height scales the pose while retaining its authored crouch',
);
assert.throws(() => prepareVRMAUpload(encode(pose)), /original avatar/);
for (const mutate of [
  (value) => (value.Version = 2),
  (value) => delete value.BoneDefinition.Hips,
  (value) => (value.BoneDefinition.Hips.w = 0),
  (value) => (value.BoneDefinition.Hips.w = 1e308),
  (value) => (value.BoneDefinition.HipsPosition.y = '0.8'),
  (value) => (value.BoneDefinition.HipsPosition.y = null),
  (value) => (value.LeftHandAnimationWeight = 1.1),
  (value) => (value.LeftHandAnimationWeight = -0.1),
  (value) => (value.LeftHandAnimationName = 'R_V'),
  (value) => (value.RightHandAnimationName = 'R_Unknown'),
]) {
  const invalid = structuredClone(pose);
  mutate(invalid);
  assert.throws(() => prepareVRMAUpload(encode(invalid), rig));
}
for (const name of Object.keys(hands.presets)) {
  const value = {
    ...pose,
    LeftHandAnimationName: 'L_' + name,
    RightHandAnimationName: 'R_' + name,
  };
  await loadVRMA(prepareVRMAUpload(encode(value), rig));
}
const folder = 'downloaded/animations/Simple Vroid Poses';
for (const name of ['Cutesy', 'Flirty', 'Strong']) {
  const file = `${folder}/${name}.vroidpose`;
  if (!fs.existsSync(file)) continue;
  const value = JSON.parse(fs.readFileSync(file, 'utf8'));
  const data = prepareVRMAUpload(encode(value), rig);
  const animation = await loadVRMA(data);
  assert.equal(animation.duration, 1);
  assert.equal(animation.humanoidTracks.rotation.size, 52);
  const player = new VRMAPlayback();
  player.play(animation, rig, 0);
  rig.humanoid.resetNormalizedPose();
  player.apply(0.5);
  rig.humanoid.update();
  rig.scene.updateMatrixWorld(true);
  const position = (bone) =>
    rig.humanoid.getRawBoneNode(bone).getWorldPosition(new THREE.Vector3());
  if (name === 'Cutesy') {
    assert.ok(
      position('leftFoot').z < position('leftLowerLeg').z - 0.15,
      'Cutesy bends its raised knee backward, matching the reference',
    );
    assert.ok(position('leftFoot').y > position('rightFoot').y + 0.2);
  }
  if (name === 'Strong') {
    assert.ok(
      position('leftHand').y > position('head').y,
      'Strong raises the left hand to its head, matching the reference',
    );
    assert.ok(
      position('rightHand').y < position('chest').y,
      'Strong keeps the right hand at its hip',
    );
  }
  player.clear();
  fs.mkdirSync('test-output/vrma', { recursive: true });
  fs.writeFileSync(`test-output/vrma/${name}.vrma`, Buffer.from(data));
}
console.log(
  'OK: VRoid canonical XYZ axes, matching visible VRM 0/1 poses, reference gestures, fingers and validation.',
);
