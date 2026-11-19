import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sampleRig } from './vrma_fixture.mjs';
import {
  exportGestureVRMA,
  inspectVRMA,
  loadVRMA,
  prepareVRMAUpload,
  VRMAPlayback,
} from '../web/avatar-vrma.mjs';

globalThis.ProgressEvent ??= class {
  constructor(type, options) {
    Object.assign(this, { type }, options);
  }
};

const vrm = sampleRig();
const original = exportGestureVRMA(vrm, 'bow');
const doc = inspectVRMA(original);
const jsonSize = new DataView(original).getUint32(12, true);
const binary = new Uint8Array(original, 28 + jsonSize);
doc.asset.generator = 'VRM Pose Editor';
doc.nodes = doc.nodes.map((node) => ({ name: node.name }));
delete doc.scene;
delete doc.scenes;
doc.buffers[0].uri =
  'data:application/octet-stream;base64,' + Buffer.from(binary).toString('base64');
const encode = (value) => new TextEncoder().encode(JSON.stringify(value)).buffer;
const text = encode(doc);
const before = JSON.stringify(vrm.humanoid.getNormalizedPose());
const converted = prepareVRMAUpload(text, vrm);
const restored = inspectVRMA(converted);
assert.equal(
  JSON.stringify(vrm.humanoid.getNormalizedPose()),
  before,
  'Import preserves the live pose',
);
assert.equal(prepareVRMAUpload(original), original, 'Binary imports need no avatar');
assert.deepEqual(restored.animations, doc.animations, 'Timing and interpolation remain unchanged');
assert.deepEqual(
  new Uint8Array(converted, 28 + new DataView(converted).getUint32(12, true)),
  binary,
  'Motion bytes remain unchanged',
);
const expected = await loadVRMA(original);
for (const version of ['1', '0']) {
  const animation = await loadVRMA(prepareVRMAUpload(text, sampleRig(version)));
  assert.equal(animation.duration, expected.duration);
  assert.equal(animation.humanoidTracks.rotation.size, expected.humanoidTracks.rotation.size);
  for (const [name, track] of expected.humanoidTracks.rotation) {
    const actual = animation.humanoidTracks.rotation.get(name);
    assert.deepEqual(actual.times, track.times);
    assert.deepEqual(actual.values, track.values, `${version}: ${name} rotations survive import`);
  }
  assert.ok(animation.restHipsPosition.y > 0.001);
}
assert.throws(() => prepareVRMAUpload(text), /original avatar/);
for (const mutate of [
  (value) => (value.buffers[0].uri = 'https://example.com/motion.bin'),
  (value) => value.buffers.push({ byteLength: 0 }),
  (value) => (value.buffers[0].byteLength = 1),
  (value) => (value.asset.generator = 'Unknown exporter'),
  (value) => (value.nodes[0].children = [0]),
  (value) => (value.images = [{}]),
  (value) => (value.extensions.VRMC_vrm_animation.humanoid.humanBones.head.node = -1),
]) {
  const invalid = structuredClone(doc);
  mutate(invalid);
  assert.throws(() => prepareVRMAUpload(encode(invalid), vrm));
}

const realFile = 'downloaded/animations/RM-Dance-Loop.vrma';
if (fs.existsSync(realFile)) {
  const data = fs.readFileSync(realFile);
  const real = prepareVRMAUpload(
    data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    vrm,
  );
  const animation = await loadVRMA(real);
  assert.equal(animation.duration, 1);
  assert.equal(animation.humanoidTracks.rotation.size, 52);
  assert.equal(animation.humanoidTracks.translation.size, 1);
  const player = new VRMAPlayback();
  player.play(animation, vrm, 0);
  vrm.humanoid.resetNormalizedPose();
  player.apply(0.5);
  const pose = vrm.humanoid.getNormalizedPose();
  assert.ok(Object.values(pose).every((bone) => bone.rotation.every(Number.isFinite)));
  assert.ok(
    Object.values(pose).some((bone) => Math.abs(bone.rotation[3]) < 0.99),
    'The imported dance drives the avatar skeleton',
  );
  player.clear();
  fs.mkdirSync('test-output/vrma', { recursive: true });
  fs.writeFileSync('test-output/vrma/RM-Dance-Loop-binary.vrma', Buffer.from(real));
}
console.log(
  'OK: Pose Maker motion import, VRM 0/1, unchanged motion and rejected invalid exports.',
);
