import fs from 'node:fs';
import assert from 'node:assert/strict';
import { Quaternion } from 'three';
import { loadVRMA } from '../web/avatar-vrma.mjs';
if (!globalThis.ProgressEvent)
  globalThis.ProgressEvent = class {
    constructor(type, options) {
      Object.assign(this, { type }, options);
    }
  };
const read = (path) => {
  const data = fs.readFileSync(path);
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
};
const original = await loadVRMA(read('test-output/vrma/mika-bow.vrma'));
const edited = await loadVRMA(read('test-output/vrma/blender-bow.vrma'));
let maxAngle = 0;
for (const name of ['head', 'neck', 'spine', 'chest', 'leftUpperArm', 'rightUpperArm']) {
  const a = original.humanoidTracks.rotation.get(name).createInterpolant(),
    b = edited.humanoidTracks.rotation.get(name).createInterpolant();
  let max = 0;
  for (let t = 0.1; t < 3.5; t += 0.1)
    max = Math.max(
      max,
      new Quaternion().fromArray(a.evaluate(t)).angleTo(new Quaternion().fromArray(b.evaluate(t))),
    );
  console.log(name, 'max delta radians', max.toFixed(6));
  maxAngle = Math.max(maxAngle, max);
}
assert.ok(maxAngle < 0.07, 'Blender must preserve the baked bow within four degrees');
console.log('OK: actual Blender import/export preserves the bow, VRMA reload succeeds.');

const changed = await loadVRMA(read('test-output/vrma/blender-bow-edited.vrma'));
const a = edited.humanoidTracks.rotation.get('head').createInterpolant();
const b = changed.humanoidTracks.rotation.get('head').createInterpolant();
assert.ok(
  new Quaternion().fromArray(a.evaluate(1.8)).angleTo(new Quaternion().fromArray(b.evaluate(1.8))) >
    0.08,
  'An edit made in Blender must be present in the reimported VRMA',
);
console.log('OK: edited head keyframe from Blender is present after reimport.');
