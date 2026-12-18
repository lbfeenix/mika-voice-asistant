import assert from 'node:assert/strict';
import * as THREE from 'three';
import { sampleRig } from './vrma_fixture.mjs';
import { MusicChoreography } from '../web/music-choreography.mjs';
import { MusicLegs } from '../web/avatar-music-legs.mjs';
import { MusicDance, applyMusicPose } from '../web/avatar-music.mjs';
import { applyArmPose } from '../web/avatar-pose.mjs';
import catalog from '../web/dance-motifs.json' with { type: 'json' };

const good = {
  energy: 0.6,
  rms: 0.15,
  silent: false,
  bpm: 120,
  confidence: 1,
  bands: { bass: 0.6, mid: 0.3, treble: 0.1 },
};
const peaks = (values) =>
  values
    .slice(1, -1)
    .filter((value, index) => value > 0.0001 && value > values[index] && value >= values[index + 2])
    .length;

for (const fps of [30, 60, 120]) {
  const choreography = new MusicChoreography();
  const pairs = new Map();
  for (let frame = 0; frame < fps * 12; frame++) {
    const pair = Math.floor(frame / fps);
    const pose = choreography.sample(
      1 / fps,
      frame > 0 && frame % fps === 0,
      ((frame % fps) / fps) * Math.PI * 2,
      0.8,
      1,
    );
    if (!pairs.has(pair)) pairs.set(pair, []);
    pairs.get(pair).push(pose.shoulderAccent);
    assert.ok(
      pose.feet.left.heel === 0 || pose.feet.right.heel === 0,
      'Heel raises alternate with a fully supported opposite foot',
    );
  }
  assert.equal(
    [...pairs.values()].filter((values) => Math.max(...values) > 0).length,
    2,
    'Shoulder accents are occasional, with several ordinary pairs between them',
  );
  for (const values of pairs.values())
    if (Math.max(...values) > 0)
      assert.equal(peaks(values), 2, 'An accent contains exactly two smooth shoulder pulses');

  for (const strength of [0, 0.1]) {
    const quiet = new MusicChoreography();
    for (let frame = 0; frame < fps * 6; frame++) {
      const pose = quiet.sample(
        1 / fps,
        frame > 0 && frame % fps === 0,
        ((frame % fps) / fps) * Math.PI * 2,
        strength,
        1,
      );
      assert.equal(pose.shoulderAccent, 0, 'Weak music does not trigger shoulder accents');
    }
  }
}

// Observe the accent on actual shoulder geometry rather than only its control signal.
for (const rhythm of ['every', 'half']) {
  const dance = new MusicDance();
  const baseline = new MusicDance({ choreography: { ...catalog, accents: null } });
  const { humanoid, scene } = sampleRig();
  const bones = Object.fromEntries(
    Object.entries(humanoid.normalizedHumanBones).map(([name, { node }]) => [name, node]),
  );
  dance.configure({ running: true, dance: true, rhythm });
  baseline.configure({ running: true, dance: true, rhythm });
  const rises = [];
  const start = rhythm === 'every' ? 4 : 8;
  const duration = rhythm === 'every' ? 1 : 2;
  for (let frame = 0; frame < (start + duration) * 60; frame++) {
    const time = frame / 60;
    dance.receive({ ...good, phase: (time * 2) % 1 }, time);
    baseline.receive({ ...good, phase: (time * 2) % 1 }, time);
    const poses = [baseline.sample(time), dance.sample(time)];
    const heights = poses.map((pose) => {
      for (const bone of Object.values(bones)) bone.quaternion.identity();
      applyArmPose(bones);
      applyMusicPose(bones, pose.rotations);
      scene.updateMatrixWorld(true);
      return bones.leftUpperArm.getWorldPosition(new THREE.Vector3()).y;
    });
    if (time >= start) rises.push(heights[1] - heights[0]);
  }
  assert.equal(peaks(rises), 2, 'Both shoulder pulses reach the actual rig at either rhythm');
}

for (const version of ['0', '1'])
  for (const fps of [30, 60, 120]) {
    const { humanoid, scene } = sampleRig(version);
    const bones = Object.fromEntries(
      Object.entries(humanoid.normalizedHumanBones).map(([name, { node }]) => [name, node]),
    );
    const rig = new MusicLegs();
    rig.bind(bones, version === '0' ? -1 : 1);
    const rest = Object.fromEntries(
      Object.entries(bones).map(([name, bone]) => [
        name,
        { position: bone.position.clone(), rotation: bone.quaternion.clone() },
      ]),
    );
    const position = (name) => bones[name].getWorldPosition(new THREE.Vector3());
    const toes = Object.fromEntries(
      ['left', 'right'].map((side) => [side, position(side + 'Toes')]),
    );
    const ankles = Object.fromEntries(
      ['left', 'right'].map((side) => [side, position(side + 'Foot')]),
    );
    const toeRotations = Object.fromEntries(
      ['left', 'right'].map((side) => [
        side,
        bones[side + 'Toes'].getWorldQuaternion(new THREE.Quaternion()),
      ]),
    );
    const maxLift = { left: 0, right: 0 };
    for (let frame = 0; frame <= fps * 4; frame++) {
      for (const [name, bone] of Object.entries(bones)) {
        bone.position.copy(rest[name].position);
        bone.quaternion.copy(rest[name].rotation);
      }
      const phase = (frame / fps) * Math.PI;
      const motion = { drop: 0.04, sway: 0, stance: 0, twist: 0, roll: 0, feet: {} };
      for (const [side, sign] of [
        ['left', 1],
        ['right', -1],
      ])
        motion.feet[side] = { heel: 0.22 * Math.max(0, sign * Math.sin(phase)) ** 4 };
      rig.applyRoot(motion);
      rig.solve(motion);
      scene.updateMatrixWorld(true);
      for (const side of ['left', 'right']) {
        assert.ok(
          position(side + 'Toes').distanceTo(toes[side]) < 1e-6,
          'Toe contact stays fixed throughout a heel raise in VRM 0 and VRM 1',
        );
        assert.ok(
          bones[side + 'Toes']
            .getWorldQuaternion(new THREE.Quaternion())
            .angleTo(toeRotations[side]) < 1e-6,
          'The toe segment stays flat beyond the anchored joint instead of rotating into the floor',
        );
        const lift = position(side + 'Foot').y - ankles[side].y;
        assert.ok(lift >= -1e-6, 'The ankle never sinks below its calibrated rest height');
        maxLift[side] = Math.max(maxLift[side], lift);
      }
    }
    assert.ok(
      maxLift.left > rig.length * 0.015 && maxLift.right > rig.length * 0.015,
      'Both heels visibly lift while their toes stay anchored',
    );
    const withoutToes = { ...bones };
    delete withoutToes.leftToes;
    delete withoutToes.rightToes;
    const fallback = new MusicLegs();
    fallback.bind(withoutToes, version === '0' ? -1 : 1);
    const foot = bones.leftFoot.getWorldQuaternion(new THREE.Quaternion());
    fallback.solve({ stance: 0, feet: { left: { heel: 0.22 } } });
    assert.ok(
      bones.leftFoot.getWorldQuaternion(new THREE.Quaternion()).angleTo(foot) < 1e-6,
      'A rig without toe bones retains the flat-foot fallback',
    );
  }
console.log(
  'OK: occasional double shoulder accents, weak-music gating, actual shoulder motion, toe-anchored alternating heels, VRM 0/1 and missing-toe fallback at 30/60/120 FPS.',
);
