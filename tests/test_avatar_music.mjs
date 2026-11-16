import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { VRMHumanoid } from '@pixiv/three-vrm';
import { JSDOM } from 'jsdom';
import { MusicDance, applyMusicPose, bindMusicDance } from '../web/avatar-music.mjs';
import { applyArmPose } from '../web/avatar-pose.mjs';
import { AnimationAutomation } from '../web/avatar-automation.mjs';
import { MusicLegs } from '../web/avatar-music-legs.mjs';

const features = {
  energy: 0.6,
  rms: 0.15,
  silent: false,
  bands: { bass: 0.6, mid: 0.3, treble: 0.1 },
  bpm: 120,
  confidence: 0.8,
  phase: 0,
  onset: false,
};
const size = (pose) =>
  Math.max(
    0,
    ...Object.values(pose.rotations || {})
      .flat()
      .map(Math.abs),
  );
function run(dance, start, seconds, options = {}) {
  let pose;
  for (let i = 0; i < seconds * 60; i++) {
    const now = start + i / 60;
    dance.receive({ ...features, phase: (now * 2) % 1 }, now);
    pose = dance.sample(now, options);
  }
  return pose;
}
const dance = new MusicDance();
dance.receive(features, 0);
assert.equal(dance.sample(0).rotations, null, 'No movement without explicit opt-in');
dance.configure({ running: true, dance: true });
assert.equal(
  dance.sample(0.01).rotations,
  null,
  'Enabling movement does not invent an audio source',
);
const moving = run(dance, 1, 2);
assert.ok(size(moving) > 0.05);
assert.equal(moving.reason, 'Moving to the music.');
assert.ok(Math.abs(dance.frequency - 2) < 0.01, 'Confident BPM controls movement timing');
assert.equal(
  dance.sample(3, { blocked: true }).rotations,
  null,
  'Priority actions receive no dance offsets',
);
assert.equal(
  dance.sample(3.01, { available: false }).rotations,
  null,
  'Hidden avatars do not dance',
);
let stale;
for (let i = 0; i < 240; i++) stale = dance.sample(3.02 + i / 60);
assert.equal(stale.rotations, null);
assert.match(stale.reason, /waiting/);
run(dance, 7, 1);
dance.configure({ running: false, dance: true });
for (let i = 0; i < 300; i++) stale = dance.sample(8 + i / 60);
assert.equal(stale.rotations, null);
assert.equal(stale.reason, 'Music movement is off.');

const gentle = new MusicDance(),
  lively = new MusicDance();
gentle.configure({ running: true, dance: true, intensity: 0.5 });
lively.configure({ running: true, dance: true, intensity: 1.5 });
assert.ok(
  Math.abs(run(lively, 0, 2).rotations.chest[0] / run(gentle, 0, 2).rotations.chest[0] - 3) < 1e-6,
  'Body amplitude follows intensity independently of capped elbow and wrist rotations',
);
for (const model of [gentle, lively]) {
  model.configure({ running: true, dance: true, intensity: NaN });
  assert.equal(model.intensity, 1);
  model.receive({ ...features, energy: NaN }, 100);
  assert.ok(Number.isFinite(size(model.sample(100))));
}
const noTempo = new MusicDance();
noTempo.configure({ running: true, dance: true });
let fallback;
for (let i = 0; i < 120; i++) {
  const now = i / 60;
  noTempo.receive({ ...features, bpm: null, confidence: 0, phase: null, onset: i % 30 === 0 }, now);
  fallback = noTempo.sample(now);
}
assert.ok(size(fallback) > 0.02, 'Energy and onsets work before the tempo estimate is ready');
const quiet = new MusicDance();
quiet.configure({ running: true, dance: true });
quiet.receive({ ...features, energy: 0, silent: true }, 0);
assert.equal(quiet.sample(0).rotations, null);

const dom = new JSDOM(),
  w = dom.window,
  connected = new MusicDance();
let now = 10;
const release = bindMusicDance(w, connected, () => now);
w.dispatchEvent(
  new w.CustomEvent('hlas:music-state', { detail: { running: true, dance: true, intensity: 0.5 } }),
);
w.dispatchEvent(new w.CustomEvent('hlas:music-features', { detail: { features } }));
assert.equal(connected.enabled, true);
assert.equal(connected.received, 10);
assert.equal(connected.intensity, 0.5);
release();
w.dispatchEvent(new w.CustomEvent('hlas:music-state', { detail: { running: true, dance: true } }));
assert.equal(connected.enabled, false);
dom.window.close();
let state = { enabled: true, active: true, dancing: true, thinking: false, speaking: false };
const automation = new AnimationAutomation({
  state: () => state,
  items: () => [],
  play: () => {},
  stop: () => {},
});
assert.equal(automation.allowed('idle'), false);
state.thinking = true;
assert.equal(
  automation.allowed('thinking'),
  true,
  'Dance mode preserves higher-priority thinking animations',
);
state.speaking = true;
assert.equal(automation.allowed('speaking'), true);

// Verify the full blended render path, floor contact and proportion changes.
const buffer = fs.readFileSync('web/assets/avatars/avatar.vrm');
const gltf = JSON.parse(buffer.subarray(20, 20 + buffer.readUInt32LE(12)).toString());
const nodes = gltf.nodes.map((node) => {
  const bone = new THREE.Object3D();
  if (node.translation) bone.position.fromArray(node.translation);
  if (node.rotation) bone.quaternion.fromArray(node.rotation);
  if (node.scale) bone.scale.fromArray(node.scale);
  return bone;
});
gltf.nodes.forEach((node, i) =>
  (node.children || []).forEach((child) => nodes[i].add(nodes[child])),
);
const scene = new THREE.Scene();
gltf.scenes[gltf.scene || 0].nodes.forEach((i) => scene.add(nodes[i]));
scene.updateMatrixWorld(true);
const humanoid = new VRMHumanoid(
  Object.fromEntries(
    Object.entries(gltf.extensions.VRMC_vrm.humanoid.humanBones).map(([name, bone]) => [
      name,
      { node: nodes[bone.node] },
    ]),
  ),
);
scene.add(humanoid.normalizedHumanBonesRoot);
const bones = Object.fromEntries(
  Object.keys(gltf.extensions.VRMC_vrm.humanoid.humanBones).map((name) => [
    name,
    humanoid.getNormalizedBoneNode(name),
  ]),
);
const position = (name) => bones[name].getWorldPosition(new THREE.Vector3());
const restPositions = Object.fromEntries(
  Object.entries(bones).map(([name, bone]) => [name, bone.position.clone()]),
);
const rawPosition = (name) => humanoid.getRawBoneNode(name).getWorldPosition(new THREE.Vector3());
const palmNormal = (side, at = position) => {
  const fingers = at(side + 'MiddleProximal').sub(at(side + 'Hand'));
  const across = at(side + 'IndexProximal').sub(at(side + 'LittleProximal'));
  return fingers
    .cross(across)
    .normalize()
    .multiplyScalar(side === 'left' ? 1 : -1);
};
let previousForward = 0;
for (const intensity of [0.5, 1, 1.5, 2]) {
  const forwardDance = new MusicDance();
  forwardDance.configure({ running: true, dance: true, intensity });
  let minimum = Infinity,
    maximum = 0;
  for (let i = 0; i < 180; i++) {
    const time = i / 60;
    forwardDance.receive({ ...features, energy: 1, confidence: 1, phase: (time * 2) % 1 }, time);
    const pose = forwardDance.sample(time);
    for (const bone of Object.values(bones)) bone.quaternion.identity();
    applyArmPose(bones);
    applyMusicPose(bones, pose.rotations);
    scene.updateMatrixWorld(true);
    for (const side of ['left', 'right']) {
      const direction = position(side + 'Hand')
        .sub(position(side + 'LowerArm'))
        .normalize();
      direction.applyQuaternion(
        bones[side + 'UpperArm'].getWorldQuaternion(new THREE.Quaternion()).invert(),
      );
      const forward = Math.atan2(direction.z, Math.abs(direction.x));
      const offset = pose.rotations[side + 'LowerArm'][1];
      assert.ok(
        Math.abs(offset) <= Math.PI / 4,
        'The added elbow rotation never exceeds 45 degrees',
      );
      assert.ok(
        side === 'left' ? offset < 0 : offset > 0,
        'Both elbow rotations mirror toward the model front',
      );
      // The authored hand positions have a small rest deviation from the X axis.
      assert.ok(
        forward >= -0.01 && forward <= Math.PI / 4 + 0.01,
        `Both actual forearms point forward within the cap and rest-pose tolerance: ${side}, intensity=${intensity}, frame=${i}, angle=${forward}`,
      );
      const hand = bones[side + 'Hand'],
        twist = pose.rotations[side + 'Hand'][0];
      assert.ok(
        twist < 0 && Math.abs(twist) <= Math.PI / 4,
        'Palm twist follows dance strength and stays within 45 degrees',
      );
      assert.equal(hand.rotation.y, 0);
      assert.equal(hand.rotation.z, 0, 'No sideways wrist bend is introduced');
      const palm = palmNormal(side),
        finger = position(side + 'MiddleProximal')
          .sub(position(side + 'Hand'))
          .normalize();
      humanoid.update();
      scene.updateMatrixWorld(true);
      const rawPalm = palmNormal(side, rawPosition);
      const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(
        hand.getWorldQuaternion(new THREE.Quaternion()),
      );
      hand.quaternion.identity();
      scene.updateMatrixWorld(true);
      const neutralPalm = palmNormal(side),
        neutralFinger = position(side + 'MiddleProximal')
          .sub(position(side + 'Hand'))
          .normalize();
      humanoid.update();
      scene.updateMatrixWorld(true);
      const rawNeutralPalm = palmNormal(side, rawPosition);
      if (i >= 120) {
        assert.ok(
          palm.y > neutralPalm.y + 0.015,
          `Actual finger geometry confirms that both palms turn upward: ${side}, intensity=${intensity}, frame=${i}, palm=${palm.y}, neutral=${neutralPalm.y}`,
        );
        assert.ok(
          palm.angleTo(neutralPalm) <= Math.PI / 4 + 1e-8,
          'The actual palm turns by at most 45 degrees',
        );
        assert.ok(
          rawPalm.y > rawNeutralPalm.y + 0.015,
          'The upward wrist roll reaches the actual model bones after humanoid retargeting',
        );
        assert.ok(
          rawPalm.angleTo(rawNeutralPalm) <= Math.PI / 4 + 1e-8,
          'The rendered model also respects the 45-degree wrist limit',
        );
        assert.ok(
          Math.abs(finger.dot(axis) - neutralFinger.dot(axis)) < 1e-8,
          'Twisting around the forearm preserves the fingers axial direction',
        );
      }
      hand.rotation.x = twist;
      scene.updateMatrixWorld(true);
      if (i >= 120) {
        minimum = Math.min(minimum, forward);
        maximum = Math.max(maximum, forward);
      }
    }
  }
  assert.ok(
    minimum >= Math.min(previousForward + 0.025, Math.PI / 4 - 0.01),
    'Stronger dancing turns both forearms further forward until the 45-degree cap',
  );
  previousForward = maximum;
}
assert.ok(
  Math.abs(previousForward - Math.PI / 4) < 0.01,
  'The strongest dance reaches the 45-degree cap within the authored rest-pose tolerance',
);
{
  const typical = new MusicDance();
  typical.configure({ running: true, dance: true, intensity: 1 });
  let pose;
  for (let i = 0; i < 180; i++) {
    const time = i / 60;
    typical.receive({ ...features, energy: 0.3, confidence: 0.8, phase: (time * 2) % 1 }, time);
    pose = typical.sample(time);
  }
  const degrees = (Math.abs(pose.rotations.leftHand[0]) * 180) / Math.PI;
  assert.ok(
    degrees >= 40 && degrees <= 45,
    'Ordinary music levels now produce a stronger wrist roll',
  );
  const elbowDegrees = (Math.abs(pose.rotations.leftLowerArm[1]) * 180) / Math.PI;
  assert.ok(
    elbowDegrees >= 20 && elbowDegrees <= 26,
    'Ordinary music levels turn the forearms further forward',
  );
  assert.equal(
    pose.rotations.leftHand[0],
    pose.rotations.rightHand[0],
    'Both wrists use the same roll strength',
  );
  typical.configure({ running: false, dance: true });
  for (let i = 0; i < 300; i++) pose = typical.sample(3 + i / 60);
  assert.equal(pose.rotations, null);
  assert.equal(typical.palmRoll, 0, 'Stopping clears the wrist roll after fading out');
  assert.equal(typical.elbowTurn, 0, 'Stopping also clears the elbow turn');
}
for (const rhythm of ['half', 'every'])
  for (const [scale, thigh, calf, yaw, front] of [
    [0.65, 1, 1, 0, 1],
    [1, 0.85, 1.15, 0, 1],
    [1.7, 1.1, 0.8, Math.PI, -1],
  ]) {
    for (const [name, bone] of Object.entries(bones)) {
      bone.quaternion.identity();
      bone.position.copy(restPositions[name]);
    }
    for (const side of ['left', 'right']) {
      bones[side + 'LowerLeg'].position.multiplyScalar(thigh);
      bones[side + 'Foot'].position.multiplyScalar(calf);
    }
    humanoid.normalizedHumanBonesRoot.scale.setScalar(scale);
    humanoid.normalizedHumanBonesRoot.rotation.y = yaw;
    scene.updateMatrixWorld(true);
    const feet = ['leftFoot', 'rightFoot'].map(position),
      hips = bones.hips.position.clone();
    const localRest = Object.fromEntries(
      Object.entries(bones).map(([name, bone]) => [name, bone.position.clone()]),
    );
    const orientation = ['leftFoot', 'rightFoot'].map((name) =>
      bones[name].getWorldQuaternion(new THREE.Quaternion()),
    );
    const toes = ['leftToes', 'rightToes'].map((name) => (bones[name] ? position(name) : null));
    const lateral = feet[0].clone().sub(feet[1]).normalize();
    const modelFront = new THREE.Vector3(0, 0, 1).applyQuaternion(
      humanoid.normalizedHumanBonesRoot.getWorldQuaternion(new THREE.Quaternion()),
    );
    const rig = new MusicLegs();
    rig.bind(bones, front);
    assert.equal(rig.ready, true);
    const worldLength = rig.length * scale;
    const test = new MusicDance();
    test.configure({ running: true, dance: true, intensity: 2, rhythm });
    const render = (sample) => {
      const previousPose = Object.fromEntries(
        Object.entries(bones).map(([name, bone]) => [name, bone.quaternion.clone()]),
      );
      const previousHips = bones.hips.position.clone(),
        blend = 1 - Math.exp((-14 * (sample.rate || 1)) / 60);
      for (const [name, bone] of Object.entries(bones)) {
        bone.quaternion.identity();
        bone.position.copy(localRest[name]);
      }
      applyArmPose(bones);
      applyMusicPose(bones, sample.rotations);
      rig.applyRoot(sample.lowerBody);
      bones.hips.position.lerpVectors(previousHips, bones.hips.position, blend);
      for (const [name, bone] of Object.entries(bones))
        bone.quaternion.slerpQuaternions(previousPose[name], bone.quaternion.clone(), blend);
      rig.solve(sample.lowerBody);
      scene.updateMatrixWorld(true);
    };
    let previous = null,
      maxKnee = 0,
      minHipsY = hips.y,
      maxHipsX = 0;
    for (let i = 0; i < 360; i++) {
      const time = i / 60;
      test.receive(
        { ...features, confidence: 1, phase: (time * 2) % 1, onset: i % 30 === 0 },
        time,
      );
      const sample = test.sample(time);
      if (previous && sample.rotations)
        for (const name of Object.keys(sample.rotations)) {
          for (let axis = 0; axis < 3; axis++)
            assert.ok(
              Math.abs(sample.rotations[name][axis] - previous.rotations[name][axis]) <
                (i < 30 ? 0.065 : 0.04) * (sample.rate || 1),
              `Music transitions remain smooth at the selected rhythm speed: ${name}, axis=${axis}, frame=${i}, change=${Math.abs(sample.rotations[name][axis] - previous.rotations[name][axis])}`,
            );
        }
      if (sample.rotations) previous = sample;
      render(sample);
      for (let side = 0; side < 2; side++) {
        const name = side ? 'right' : 'left',
          target = feet[side]
            .clone()
            .addScaledVector(lateral, (side ? -1 : 1) * sample.lowerBody.stance * worldLength);
        assert.ok(
          position(name + 'Foot').distanceTo(target) < 1e-5,
          'Ankles must follow the small stance target without sliding in depth or height',
        );
        assert.ok(
          bones[name + 'Foot']
            .getWorldQuaternion(new THREE.Quaternion())
            .angleTo(orientation[side]) < 1e-6,
          'Soles must retain their rest orientation',
        );
        if (toes[side])
          assert.ok(
            Math.abs(position(name + 'Toes').y - toes[side].y) < 1e-5,
            'Toes must not enter the floor',
          );
        const upper = position(name + 'UpperLeg'),
          knee = position(name + 'LowerLeg'),
          foot = position(name + 'Foot');
        const flex = Math.PI - upper.clone().sub(knee).angleTo(foot.clone().sub(knee));
        maxKnee = Math.max(maxKnee, flex);
        assert.ok(flex < 1.5, 'Knee flexion stays within a moderate squat');
        const axis = foot.clone().sub(upper).normalize(),
          offset = knee.clone().sub(upper);
        offset.addScaledVector(axis, -offset.dot(axis));
        assert.ok(
          offset.dot(modelFront) * front > 0,
          'Knees must bend toward the configured model front',
        );
        for (const part of ['UpperLeg', 'LowerLeg', 'Foot'])
          assert.ok(
            bones[name + part].position.distanceTo(localRest[name + part]) < 1e-8,
            'IK must not stretch bone segments',
          );
      }
      minHipsY = Math.min(minHipsY, bones.hips.position.y);
      maxHipsX = Math.max(maxHipsX, Math.abs(bones.hips.position.x - hips.x));
      for (const side of ['left', 'right']) {
        assert.ok(
          position(side + 'Hand').y < position('head').y - 0.14 * scale,
          `Hands remain below the face with the stronger elbow turn: scale=${scale}, frame=${i}, side=${side}, clearance=${position('head').y - position(side + 'Hand').y}`,
        );
        const depth = position(side + 'Hand')
          .sub(position(side + 'UpperArm'))
          .dot(modelFront);
        assert.ok(
          depth > -0.06 * scale,
          `Hands do not swing behind the torso: scale=${scale}, frame=${i}, depth=${depth}`,
        );
      }
    }
    assert.ok(maxKnee > 0.4, 'Both legs must visibly bend to the beat');
    assert.ok(hips.y - minHipsY > rig.length * 0.02, 'The pelvis must lower into the beat');
    assert.ok(maxHipsX > rig.length * 0.015, 'The pelvis must sway between planted feet');
    const width =
      position('leftFoot').distanceTo(position('rightFoot')) - feet[0].distanceTo(feet[1]);
    assert.ok(
      width > worldLength * 0.08 && width < worldLength * 0.1,
      'The stance widens only slightly',
    );
    test.configure({ running: false, dance: true });
    for (let i = 0; i < 300; i++) {
      render(test.sample(6 + i / 60));
      for (const [side, foot] of ['leftFoot', 'rightFoot'].entries())
        assert.ok(
          Math.abs(position(foot).y - feet[side].y) < 0.002 * scale,
          'Fade-out must preserve floor contact',
        );
    }
    for (const [side, foot] of ['leftFoot', 'rightFoot'].entries())
      assert.ok(
        position(foot).distanceTo(feet[side]) < 1e-5,
        'Stopping restores the original stance',
      );
    assert.ok(bones.hips.position.distanceTo(hips) < 1e-5, 'Stopping restores pelvis position');
  }
applyMusicPose({}, moving.rotations);
const incomplete = new MusicLegs();
incomplete.bind({ hips: bones.hips });
const unchanged = bones.hips.position.clone();
incomplete.applyRoot(moving.lowerBody);
incomplete.solve(moving.lowerBody);
assert.ok(
  bones.hips.position.equals(unchanged),
  'Models without complete legs retain upper-body motion only',
);
console.log(
  'OK: stronger music motion, beat squats, hip sway, gentle stance, priorities and foot IK on scaled/reproportioned/rotated VRM skeletons.',
);
