import assert from 'node:assert/strict';
import { Object3D, Quaternion, Vector3 } from 'three';
import { applyIdlePose, AvatarPoseFrame } from '../web/avatar-pose.mjs';

const bones = Object.fromEntries(
  ['hips', 'spine', 'chest', 'head', 'leftHand'].map((name) => [name, new Object3D()]),
);
applyIdlePose(bones, 1, true, false, null);
assert.notEqual(bones.head.rotation.y, 0);
assert.notEqual(bones.chest.rotation.x, 0);
applyIdlePose(bones, 1, false, false, null);
assert.equal(bones.head.rotation.y, 0);
assert.equal(bones.chest.rotation.x, 0);

const frame = new AvatarPoseFrame();
frame.bind(bones);
const entries = frame.entries,
  snapshots = entries.map((entry) => entry.previous),
  idle = frame.liveIdle,
  idleSnapshots = [...idle.values()],
  hips = frame.previousHips;
// Compare reused snapshots with the former clone-based blend over a long run.
for (let i = 0; i < 10000; i++) {
  const before = bones.head.quaternion.clone(),
    beforeHips = bones.hips.position.clone();
  frame.capture();
  bones.head.rotation.set(Math.sin(i * 0.01), Math.cos(i * 0.01), 0);
  bones.hips.position.set(0, Math.sin(i * 0.02), 0);
  const expected = new Quaternion().slerpQuaternions(before, bones.head.quaternion, 0.2);
  const expectedHips = new Vector3().lerpVectors(beforeHips, bones.hips.position, 0.2);
  frame.captureIdle();
  assert.ok(idle.get(bones.head).equals(bones.head.quaternion));
  frame.blend(0.2);
  assert.ok(bones.head.quaternion.angleTo(expected) < 1e-7);
  assert.ok(bones.hips.position.distanceTo(expectedHips) < 1e-10);
}
assert.equal(frame.entries, entries);
assert.equal(frame.liveIdle, idle);
assert.equal(frame.previousHips, hips);
entries.forEach((entry, i) => assert.equal(entry.previous, snapshots[i]));
[...idle.values()].forEach((rotation, i) => assert.equal(rotation, idleSnapshots[i]));
// Replacing a model drops all references to its bones from the frame cache.
const replacement = { head: new Object3D() };
frame.bind(replacement);
assert.deepEqual(
  frame.entries.map((entry) => entry.bone),
  [replacement.head],
);
assert.deepEqual([...frame.liveIdle.keys()], [replacement.head]);
assert.equal(frame.hips, null);
frame.capture();
frame.captureIdle();
frame.blend(0.5);
frame.bind({});
frame.capture();
frame.captureIdle();
frame.blend(0.5);
console.log(
  'OK: pose snapshots remain stable for 10000 frames, preserve blending and release replaced skeletons.',
);

// Interruptions crossfade the entire visible skeleton, including hip translation.
const rig = { head: new Object3D(), hips: new Object3D() },
  crossfade = new AvatarPoseFrame();
crossfade.bind(rig);
crossfade.capture();
crossfade.transition('dance', 0);
rig.head.rotation.x = 1;
rig.hips.position.y = 0.4;
crossfade.capture();
const outgoing = rig.head.quaternion.clone();
rig.head.quaternion.identity();
rig.hips.position.y = 0;
crossfade.transition('idle', 1);
assert.ok(rig.head.quaternion.angleTo(outgoing) < 1e-7, 'Interruption starts at the visible pose');
assert.equal(rig.hips.position.y, 0.4);
crossfade.capture();
rig.head.quaternion.identity();
rig.hips.position.y = 0;
crossfade.transition('idle', 1.5);
assert.ok(Math.abs(rig.head.rotation.x - 0.5) < 1e-7);
assert.ok(Math.abs(rig.hips.position.y - 0.2) < 1e-7);
crossfade.capture();
const interrupted = rig.head.quaternion.clone();
rig.head.rotation.x = -1;
crossfade.transition('replacement', 1.5);
assert.ok(
  rig.head.quaternion.angleTo(interrupted) < 1e-7,
  'Repeated interruption stays continuous',
);
crossfade.capture();
rig.head.rotation.x = -1;
rig.hips.position.y = 0;
crossfade.transition('replacement', 2.5);
assert.ok(Math.abs(rig.head.rotation.x + 1) < 1e-7);
assert.equal(rig.hips.position.y, 0);
console.log(
  'OK: source transitions preserve pose continuity and reach the moving target after one second.',
);

// Native gesture envelopes must not be slowed by an additional idle crossfade.
crossfade.bind(rig);
crossfade.capture();
crossfade.transition('idle', 3);
crossfade.capture();
rig.head.rotation.x = 0.3;
crossfade.transition('gesture', 3.1);
assert.ok(
  Math.abs(rig.head.rotation.x - 0.3) < 1e-7,
  'Idle startup retains the native gesture envelope',
);
