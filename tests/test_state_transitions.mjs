import assert from 'node:assert/strict';
import { Quaternion, QuaternionKeyframeTrack, VectorKeyframeTrack } from 'three';
import { StateAnimation } from '../web/state-runtime.mjs';
import { StateMotion } from '../web/avatar-state-motion.mjs';
import { VRMAPlayback, exportGestureVRMA, inspectVRMA, loadVRMA } from '../web/avatar-vrma.mjs';
import { sampleRig } from './vrma_fixture.mjs';

globalThis.ProgressEvent ??= class {
  constructor(type, options) {
    Object.assign(this, { type }, options);
  }
};
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
};

// Exercise actual VRMA loading with every time accessor reduced to one key at zero.
const bytes = exportGestureVRMA(sampleRig(), 'bow');
const doc = inspectVRMA(bytes);
const offset = 28 + new DataView(bytes).getUint32(12, true);
for (const sampler of doc.animations[0].samplers) {
  const accessor = doc.accessors[sampler.input];
  accessor.count = 1;
  accessor.min = [0];
  accessor.max = [0];
  const view = doc.bufferViews[accessor.bufferView];
  new DataView(bytes).setFloat32(offset + (view.byteOffset || 0), 0, true);
  doc.accessors[sampler.output].count = 1;
}
const json = new TextEncoder().encode(JSON.stringify(doc));
const size = Math.ceil(json.length / 4) * 4;
const binary = new Uint8Array(bytes, offset);
const single = new ArrayBuffer(28 + size + binary.length);
const singleView = new DataView(single);
[0x46546c67, 2, single.byteLength, size, 0x4e4f534a].forEach((v, i) =>
  singleView.setUint32(i * 4, v, true),
);
new Uint8Array(single).fill(32, 20, 20 + size);
new Uint8Array(single).set(json, 20);
singleView.setUint32(20 + size, binary.length, true);
singleView.setUint32(24 + size, 0x004e4942, true);
new Uint8Array(single).set(binary, 28 + size);
const pose = await loadVRMA(single);
assert.equal(pose.duration, 0, 'A real single-frame VRMA loads successfully');
const preview = new VRMAPlayback();
preview.play(pose, sampleRig(), 0);
assert.equal(preview.duration, 1, 'Single-frame previews have a finite duration');
preview.apply(0.5);
assert.ok(preview.tracks.every((track) => [...track.bone.quaternion].every(Number.isFinite)));

for (const version of ['0', '1']) {
  const vrm = sampleRig(version);
  const hips = vrm.humanoid.getNormalizedBoneNode('hips');
  const leg = vrm.humanoid.getNormalizedBoneNode('leftUpperLeg');
  const rotation = new Quaternion().setFromAxisAngle({ x: 1, y: 0, z: 0 }, 1);
  pose.humanoidTracks.rotation.set(
    'leftUpperLeg',
    new QuaternionKeyframeTrack('leg.quaternion', [0], rotation.toArray()),
  );
  pose.humanoidTracks.translation.set(
    'hips',
    new VectorKeyframeTrack('hips.position', [0], [0, pose.restHipsPosition.y * 0.5, 0]),
  );
  const start = leg.quaternion.clone();
  const height = hips.position.y;
  const motion = new StateMotion();
  motion.playState(pose, vrm, 0, { phase: 'hold', fadeIn: 2 });
  motion.apply(0);
  assert.ok(leg.quaternion.angleTo(start) < 1e-6);
  motion.apply(1);
  const halfway = leg.quaternion.clone();
  assert.ok(halfway.angleTo(start) > 0.1);
  assert.ok(hips.position.y < height && hips.position.y > height * 0.5);
  motion.apply(2);
  const held = leg.quaternion.clone();
  assert.ok(held.angleTo(halfway) > 0.1);
  motion.apply(100);
  assert.ok(leg.quaternion.angleTo(held) < 1e-6, 'The pose does not fade or wrap at zero duration');
  assert.equal(motion.returnToIdle(100, 2), 2);
  leg.quaternion.identity();
  hips.position.y = height;
  motion.apply(101);
  assert.ok(leg.quaternion.angleTo(held) > 0.1);
  leg.quaternion.identity();
  hips.position.y = height;
  motion.apply(102);
  assert.ok(leg.quaternion.angleTo(new Quaternion()) < 1e-6);
  assert.ok(Math.abs(hips.position.y - height) < 1e-6);
}

let now = 0,
  allowed = true,
  active = null;
const played = [],
  fades = [];
const state = {
  id: 'sit',
  animation: 'pose',
  entryAnimation: 'sit-down',
  exitAnimation: 'stand-up',
  entryDuration: 2,
  exitDuration: 3,
};
const player = new StateAnimation({
  state: () => active,
  allowed: () => allowed,
  now: () => now,
  stop: () => {},
  transition: (duration) => {
    fades.push(duration);
    return duration;
  },
  play: async (id, valid, phase) => {
    assert.ok(valid());
    played.push([id, phase.phase, phase.fadeIn]);
    return { duration: 4 };
  },
});
const tick = async (time = now) => {
  now = time;
  player.tick();
  await settle();
};
active = state;
await tick();
assert.deepEqual(played, [['sit-down', 'entry', 0.15]]);
await tick(3);
assert.equal(played.length, 1);
await tick(4);
assert.deepEqual(played.at(-1), ['pose', 'hold', 0.15]);
await tick(100);
assert.equal(played.length, 2, 'A held state is not restarted');
active = { ...state, disableIdle: true };
await tick();
assert.equal(played.length, 2, 'Behavior flags do not replay physical transitions');
allowed = false;
await tick();
allowed = true;
await tick();
assert.deepEqual(played.at(-1), ['pose', 'hold', 2], 'Foreground interruption resumes the pose');
active = null;
await tick();
assert.deepEqual(played.at(-1), ['stand-up', 'exit', 0.15]);
await tick(104);
assert.equal(player.until, null);
active = { ...state, entryAnimation: '', exitAnimation: '' };
await tick();
assert.deepEqual(played.at(-1), ['pose', 'hold', 2]);
active = null;
await tick();
assert.deepEqual(fades, [3]);
await tick(107);
active = state;
await tick();
active = { ...state, id: 'lie', animation: 'lying' };
await tick();
assert.equal(played.at(-1)[0], 'stand-up', 'Replacement finishes the old state first');
await tick(111);
assert.equal(played.at(-1)[0], 'sit-down');
await tick(115);
assert.equal(played.at(-1)[0], 'lying');

{
  let active = { ...state, entryAnimation: 'missing', exitAnimation: 'missing' };
  let busy = true;
  const calls = [];
  const runtime = new StateAnimation({
    state: () => active,
    allowed: () => !busy,
    now: () => now,
    stop: () => {},
    transition: (seconds) => {
      calls.push(['fade', seconds]);
      return seconds;
    },
    play: async (id, valid, phase) => {
      if (id === 'missing') return false;
      calls.push([id, phase.fadeIn]);
      return { duration: 0 };
    },
  });
  runtime.tick();
  await settle();
  assert.equal(calls.length, 0, 'A new state waits for the foreground to finish');
  busy = false;
  runtime.tick();
  await settle();
  runtime.tick();
  await settle();
  assert.deepEqual(calls, [['pose', 2]], 'A missing entrance uses the configured fade');
  active = null;
  runtime.tick();
  await settle();
  assert.deepEqual(calls.at(-1), ['fade', 3], 'A missing exit uses the configured return');
}
console.log('OK: single-frame poses, timed blending, state phases and interruptions.');
