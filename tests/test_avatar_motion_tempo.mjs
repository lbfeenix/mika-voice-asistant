import assert from 'node:assert/strict';
import * as THREE from 'three';
import { sampleRig } from './vrma_fixture.mjs';
import { estimateMotionTempo } from '../web/avatar-motion-tempo.mjs';
import {
  exportGestureVRMA,
  inspectVRMA,
  loadVRMA,
  estimateVRMABpm,
  sampleVRMAMotion,
} from '../web/avatar-vrma.mjs';

globalThis.ProgressEvent ??= class {
  constructor(type, options) {
    Object.assign(this, { type }, options);
  }
};
const fps = 60;
const periodic = (bpm, seconds = 12) =>
  Array.from(
    { length: fps * seconds },
    (_, i) => 0.5 + 0.4 * Math.cos((((2 * Math.PI * bpm) / 60) * i) / fps + 0.7),
  );
for (const bpm of [30, 45, 60, 90, 120, 150, 180, 240, 290, 300]) {
  const result = estimateMotionTempo([{ values: periodic(bpm) }]);
  assert.ok(
    result.candidates.some((candidate) => Math.abs(candidate - bpm) < 1),
    `${bpm} BPM must be represented: ${JSON.stringify(result)}`,
  );
}
for (const fps of [30, 120]) {
  const values = Array.from(
    { length: 12 * fps },
    (_, i) => 0.5 + 0.4 * Math.cos((2 * Math.PI * 5 * i) / fps),
  );
  const result = estimateMotionTempo([{ values }], fps);
  assert.ok(
    result.candidates.some((bpm) => Math.abs(bpm - 300) < 1),
    'A three-cycle subharmonic must not displace the fundamental and its half tempo',
  );
}
for (const values of [
  [],
  Array(720).fill(0),
  periodic(120, 1),
  Array.from({ length: 720 }, (_, i) => i / 720),
]) {
  assert.equal(
    estimateMotionTempo([{ values }]).bpm,
    null,
    'Static, short and one-way motion must not invent a tempo',
  );
}
let seed = 12345;
const noise = Array.from({ length: 720 }, () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
});
assert.equal(estimateMotionTempo([{ values: noise }]).bpm, null);
const random = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
for (let trial = 0; trial < 5; trial++) {
  const unrelated = Array.from({ length: 5 }, () => ({
    values: Array.from({ length: 1800 }, random),
  }));
  assert.equal(
    estimateMotionTempo(unrelated).bpm,
    null,
    'Independent irregular limbs must not imply a shared beat',
  );
}
seed = 123;
// Stops retain a shared beat while the movement between them changes substantially.
const varying = Array.from({ length: 5 }, (_, channel) => {
  const values = Array.from({ length: 1800 }, () => 0.5 + random());
  for (let beat = 1; beat < 58; beat++) {
    const index = 30 * beat + channel * 2;
    if (random() < 0.12) continue;
    for (let offset = -3; offset <= 3; offset++)
      values[index + offset] = (Math.abs(offset) / 3) * (0.5 + random());
  }
  return { values };
});
const beatResult = estimateMotionTempo(varying);
assert.equal(beatResult.confidence, 'low', 'Event-based suggestions remain tentative');
assert.ok(
  beatResult.candidates.some((bpm) => Math.abs(bpm - 120) < 1),
  JSON.stringify(beatResult),
);
const changing = [...periodic(120, 6), ...periodic(173, 6)];
assert.equal(
  estimateMotionTempo([{ values: changing }]).bpm,
  null,
  'Different tempos across the two halves are not a stable clip tempo',
);

// Exercise real glTF interpolation and hierarchy with an authored arm swing.
const vrm = sampleRig();
const before = vrm.scene.toJSON();
const buffer = exportGestureVRMA(vrm, 'test');
const doc = inspectVRMA(buffer);
const binaryOffset = 28 + new DataView(buffer).getUint32(12, true);
const array = (index) => {
  const accessor = doc.accessors[index];
  const view = doc.bufferViews[accessor.bufferView];
  return new Float32Array(
    buffer,
    binaryOffset + (view.byteOffset || 0) + (accessor.byteOffset || 0),
    accessor.count * (accessor.type === 'VEC4' ? 4 : 1),
  );
};
const times = array(doc.animations[0].samplers[0].input);
times.forEach((_, i) => {
  times[i] = (12 * i) / (times.length - 1);
});
const q = new THREE.Quaternion();
for (const channel of doc.animations[0].channels) {
  const values = array(doc.animations[0].samplers[channel.sampler].output);
  for (let i = 0; i < times.length; i++) {
    const angle = /UpperArm/.test(doc.nodes[channel.target.node].name)
      ? 0.6 * Math.sin(2 * Math.PI * times[i])
      : 0;
    q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), angle).toArray(values, i * 4);
  }
}
const animation = await loadVRMA(buffer);
const signals = await sampleVRMAMotion(animation);
assert.ok(
  signals.every(
    ({ values, axes }) => axes.length === 3 && axes.every((axis) => axis.length === values.length),
  ),
  'Positions and speeds share sample times',
);
assert.ok(
  signals.some(({ axes }) => axes.some((axis) => Math.max(...axis) - Math.min(...axis) > 0.1)),
  'Directional motion survives sampling in addition to speed magnitudes',
);
const result = await estimateVRMABpm(animation);
assert.ok(
  result.candidates.some((bpm) => Math.abs(bpm - 120) < 2),
  JSON.stringify(result),
);
assert.deepEqual(vrm.scene.toJSON(), before, 'Analysis never poses the live avatar');
assert.equal(await estimateVRMABpm(animation), result, 'Repeated analysis uses its cached result');
console.log('OK: motion periodicity, ambiguity, rejection, VRMA sampling and isolated analysis.');
