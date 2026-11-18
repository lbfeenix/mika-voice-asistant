import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { sampleRig } from './vrma_fixture.mjs';
import {
  exportGestureVRMA,
  loadVRMA,
  inspectVRMA,
  normalizeVRMA,
  VRMAPlayback,
} from '../web/avatar-vrma.mjs';
import { applyArmPose, applyGesturePose } from '../web/avatar-pose.mjs';
import { AvatarGestures } from '../web/avatar-gestures.mjs';
if (!globalThis.ProgressEvent)
  globalThis.ProgressEvent = class {
    constructor(type, options) {
      Object.assign(this, { type }, options);
    }
  };
const vrm = sampleRig(),
  bones = Object.fromEntries(
    Object.entries(vrm.humanoid.normalizedHumanBones).map(([name, { node }]) => [name, node]),
  );
const before = Object.fromEntries(
  Object.entries(bones).map(([name, node]) => [name, node.quaternion.toArray()]),
);
for (const kind of [
  'bow',
  'wake',
  'waveBoth',
  'explain',
  'explainLeft',
  'explainBoth',
  'think',
  'welcome',
  'amused',
  'curious',
]) {
  const data = exportGestureVRMA(vrm, kind, 1),
    doc = inspectVRMA(data);
  assert.equal(doc.extensions.VRMC_vrm_animation.specVersion, '1.0');
  assert.ok(doc.extensions.VRMC_vrm_animation.humanoid.humanBones.leftFoot);
  assert.ok(!doc.meshes && !doc.images);
  const animation = await loadVRMA(data),
    player = new VRMAPlayback();
  player.play(animation, vrm, 0);
  vrm.humanoid.resetNormalizedPose();
  applyArmPose(bones);
  player.apply(1.5);
  const actual = Object.fromEntries(
    Object.entries(bones).map(([name, node]) => [name, node.quaternion.clone()]),
  );
  vrm.humanoid.resetNormalizedPose();
  const gestures = new AvatarGestures();
  gestures.request(kind, 0);
  const gesture = gestures.sample(1.5);
  applyArmPose(bones, gesture?.kind === 'wave' ? gesture.age : null, gesture?.side, 1);
  applyGesturePose(bones, gesture, 1);
  for (const name of [
    'head',
    'neck',
    'spine',
    'leftUpperArm',
    'rightUpperArm',
    'rightHand',
    'leftLowerArm',
    'leftHand',
    'leftIndexProximal',
    'rightLittleDistal',
    'leftThumbProximal',
  ]) {
    assert.ok(actual[name].angleTo(bones[name].quaternion) < 0.001, `${kind}: roundtrip ${name}`);
  }
  assert.equal(player.apply(200), false);
  assert.equal(player.playing, false);
  player.clear();
  vrm.humanoid.resetNormalizedPose();
}
vrm.humanoid.resetNormalizedPose();
assert.deepEqual(
  Object.fromEntries(
    Object.entries(bones).map(([name, node]) => [name, node.quaternion.toArray()]),
  ),
  before,
);
const bow = exportGestureVRMA(vrm, 'bow', 1);
{
  const authored = await loadVRMA(bow),
    player = new VRMAPlayback();
  const target = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, 0.2, -0.5));
  authored.humanoidTracks.rotation.set(
    'rightIndexProximal',
    new THREE.QuaternionKeyframeTrack(
      'rightIndexProximal.quaternion',
      [0, authored.duration],
      [...target.toArray(), ...target.toArray()],
    ),
  );
  player.play(authored, vrm, 0);
  vrm.humanoid.resetNormalizedPose();
  applyArmPose(bones);
  player.apply(1.5);
  assert.ok(
    bones.rightIndexProximal.quaternion.angleTo(target) < 1e-6,
    'Authored finger motion overrides the relaxed hand pose',
  );
  player.clear();
  vrm.humanoid.resetNormalizedPose();
}
fs.mkdirSync('test-output/vrma', { recursive: true });
fs.writeFileSync('test-output/vrma/mika-bow.vrma', Buffer.from(bow));
assert.throws(() => inspectVRMA(new ArrayBuffer(20)));
const tampered = inspectVRMA(bow);
tampered.buffers[0].uri = 'https://example.com/file';
const json = JSON.stringify(tampered),
  bytes = new TextEncoder().encode(json),
  size = (bytes.length + 3) & ~3;
const evil = new ArrayBuffer(20 + size),
  view = new DataView(evil);
[0x46546c67, 2, evil.byteLength, size, 0x4e4f534a].forEach((v, i) =>
  view.setUint32(i * 4, v, true),
);
new Uint8Array(evil).fill(32, 20);
new Uint8Array(evil).set(bytes, 20);
assert.throws(() => inspectVRMA(evil), /external files/);
console.log(
  'OK: ten real-skeleton VRMA roundtrips, complete humanoid, authored rotation preservation, playback and external URL rejection.',
);

bones.head.rotation.set(0.2, 0.3, 0.4);
const liveHead = bones.head.quaternion.clone();
exportGestureVRMA(vrm, 'bow');
assert.ok(liveHead.angleTo(bones.head.quaternion) < 1e-6, 'Export must not mutate the live pose');
vrm.humanoid.resetNormalizedPose();
const rooted = await loadVRMA(bow),
  hips = bones.hips,
  rest = hips.position.clone();
rooted.duration = 1;
rooted.humanoidTracks.translation.set(
  'hips',
  new THREE.VectorKeyframeTrack('hips.position', [0, 1], [10, rest.y, 10, 20, rest.y - 0.1, 20]),
);
const stationary = new VRMAPlayback();
stationary.play(rooted, vrm, 0);
stationary.apply(0.5);
assert.equal(hips.position.x, rest.x);
assert.equal(hips.position.z, rest.z);
assert.ok(
  hips.position.y < rest.y,
  'Vertical hips movement remains available without horizontal travel',
);
console.log(
  'OK: export leaves live pose untouched; playback preserves vertical hip motion but locks horizontal movement.',
);
{
  const clip = await loadVRMA(bow),
    scaled = new VRMAPlayback(),
    reference = new VRMAPlayback();
  for (const rate of [1.05, 0.525]) {
    scaled.play(clip, vrm, 0, 2, 0, rate);
    assert.ok(
      Math.abs(scaled.duration - (clip.duration * 2) / rate) < 1e-10,
      'Music playback rate scales duration and repeats',
    );
    vrm.humanoid.resetNormalizedPose();
    applyArmPose(bones);
    scaled.apply(2);
    const actual = bones.spine.quaternion.clone();
    vrm.humanoid.resetNormalizedPose();
    applyArmPose(bones);
    reference.play(clip, vrm, 0, 2);
    reference.apply(2 * rate);
    assert.ok(
      actual.angleTo(bones.spine.quaternion) < 1e-6,
      'Music clips sample the correct authored frame at every-beat/half speed',
    );
    scaled.stop(1);
    assert.equal(
      scaled.apply(2.01),
      false,
      'Rate-scaled clips still stop smoothly in wall-clock time',
    );
  }
  scaled.play(clip, vrm, 0, 2);
  scaled.stop(1, 2);
  assert.equal(scaled.apply(2), true, 'A configured longer music stop keeps fading');
  assert.equal(scaled.apply(3), false, 'The configured music stop ends at its selected duration');
}

// Reproduce an authoring export whose rest skeleton already has its arms down.
function relaxedRestFile(removeStaticTracks = false) {
  const doc = inspectVRMA(bow),
    mapping = doc.extensions.VRMC_vrm_animation.humanoid.humanBones;
  const armNodes = new Set();
  for (const side of ['left', 'right']) {
    const sign = side === 'left' ? -1 : 1;
    for (const [part, angle] of [
      ['UpperArm', 1.28],
      ['LowerArm', 0.12],
    ]) {
      const index = mapping[side + part].node;
      armNodes.add(index);
      doc.nodes[index].rotation = new THREE.Quaternion()
        .setFromAxisAngle(new THREE.Vector3(0, 0, 1), sign * angle)
        .toArray();
    }
  }
  if (removeStaticTracks)
    doc.animations[0].channels = doc.animations[0].channels.filter(
      (channel) => !armNodes.has(channel.target.node),
    );
  const oldJSON = new DataView(bow).getUint32(12, true),
    bin = new Uint8Array(bow, 28 + oldJSON);
  const json = new TextEncoder().encode(JSON.stringify(doc)),
    size = (json.length + 3) & ~3;
  const result = new ArrayBuffer(28 + size + bin.length),
    view = new DataView(result),
    bytes = new Uint8Array(result);
  [0x46546c67, 2, result.byteLength, size, 0x4e4f534a].forEach((value, i) =>
    view.setUint32(i * 4, value, true),
  );
  bytes.fill(32, 20, 20 + size);
  bytes.set(json, 20);
  view.setUint32(20 + size, bin.length, true);
  view.setUint32(24 + size, 0x004e4942, true);
  bytes.set(bin, 28 + size);
  return result;
}
for (const omitStatic of [false, true]) {
  const corrected = await loadVRMA(relaxedRestFile(omitStatic));
  const canonical = await loadVRMA(bow);
  for (const name of [
    'leftUpperArm',
    'rightUpperArm',
    'leftLowerArm',
    'rightLowerArm',
    'leftHand',
    'rightHand',
    'head',
  ]) {
    const a = corrected.humanoidTracks.rotation.get(name).createInterpolant();
    const b = canonical.humanoidTracks.rotation.get(name).createInterpolant();
    for (const t of [0, 0.5, 1.5, 3.5])
      assert.ok(
        new THREE.Quaternion()
          .fromArray(a.evaluate(t))
          .angleTo(new THREE.Quaternion().fromArray(b.evaluate(t))) < 0.01,
        `${name}: relaxed rest must retain authored arms-down pose, delta=${new THREE.Quaternion().fromArray(a.evaluate(t)).angleTo(new THREE.Quaternion().fromArray(b.evaluate(t)))}`,
      );
  }
}
console.log(
  'OK: relaxed-rest VRMA keeps arms down, including exports with omitted static arm tracks.',
);

const transition = await loadVRMA(bow),
  blended = new VRMAPlayback();
vrm.humanoid.resetNormalizedPose();
blended.play(transition, vrm, 0);
const liveIdle = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.035, 0.075, 0.03));
const sampleTransition = (t) => {
  bones.head.quaternion.copy(liveIdle);
  blended.apply(t);
  return bones.head.quaternion.clone();
};
assert.ok(sampleTransition(0).angleTo(liveIdle) < 1e-6, 'VRMA starts at the live idle pose');
assert.ok(
  sampleTransition(0.05).angleTo(liveIdle) < 0.01,
  'Opening blend must not snap toward center',
);
assert.ok(sampleTransition(0.5).angleTo(liveIdle) > 0.03, 'VRMA takes over after the blend');
assert.ok(
  sampleTransition(transition.duration - 0.05).angleTo(liveIdle) < 0.01,
  'Ending blend approaches live idle',
);
assert.ok(
  sampleTransition(transition.duration).angleTo(liveIdle) < 1e-6,
  'VRMA ends at the live idle pose',
);
console.log(
  'OK: VRMA fades smoothly from and back to the running idle pose without a center snap.',
);

const alive = new VRMAPlayback(),
  held = await loadVRMA(bow);
vrm.humanoid.resetNormalizedPose();
alive.play(held, vrm, 0);
const idleLayer = new Map([[bones.head, liveIdle]]);
const heldQ = new THREE.Quaternion()
  .fromArray(held.humanoidTracks.rotation.get('head').createInterpolant().evaluate(1.5))
  .normalize();
bones.head.quaternion.copy(liveIdle);
alive.apply(1.5, idleLayer);
const halfIdle = new THREE.Quaternion().slerp(liveIdle, 0.5);
assert.ok(
  bones.head.quaternion.angleTo(heldQ.clone().multiply(halfIdle)) < 1e-6,
  'Held VRMA pose has exactly half-strength additive idle',
);
bones.head.quaternion.copy(liveIdle);
alive.apply(0, idleLayer);
assert.ok(
  bones.head.quaternion.angleTo(liveIdle) < 1e-6,
  'Additive layer retains a seamless start',
);
bones.head.quaternion.copy(liveIdle);
alive.apply(held.duration, idleLayer);
assert.ok(
  bones.head.quaternion.angleTo(liveIdle) < 1e-6,
  'Additive layer returns seamlessly to full idle',
);
held.humanoidTracks.rotation.delete('head');
alive.play(held, vrm, 0);
bones.head.quaternion.copy(liveIdle);
alive.apply(1.5, idleLayer);
assert.ok(
  bones.head.quaternion.angleTo(halfIdle) < 1e-6,
  'Untracked head also uses half-strength idle',
);
console.log(
  'OK: 50% additive idle survives held poses, including untracked bones, and fades smoothly.',
);

const composite = await loadVRMA(exportGestureVRMA(vrm, 'test', 1));
assert.ok(
  Math.abs(composite.duration - 6.8) < 0.001,
  'Complete gesture test can be downloaded too',
);
const compositeLeft = composite.humanoidTracks.rotation.get('leftUpperArm').createInterpolant();
assert.ok(
  new THREE.Quaternion()
    .fromArray(compositeLeft.evaluate(3.8))
    .angleTo(new THREE.Quaternion().fromArray(compositeLeft.evaluate(0))) > 0.5,
  'Composite export includes the left-hand wave',
);
console.log('OK: full gesture test is exported as a complete 6.8-second VRMA.');

// Repair metadata only; keep the binary motion data intact and reject explicit versions.
{
  const original = exportGestureVRMA(vrm, 'bow', 1),
    doc = inspectVRMA(original);
  const tail = new Uint8Array(original, 20 + new DataView(original).getUint32(12, true));
  function pack(value) {
    const json = new TextEncoder().encode(JSON.stringify(value)),
      size = Math.ceil(json.length / 4) * 4;
    const buffer = new ArrayBuffer(20 + size + tail.length),
      view = new DataView(buffer),
      bytes = new Uint8Array(buffer);
    bytes.set(new Uint8Array(original, 0, 20));
    view.setUint32(8, buffer.byteLength, true);
    view.setUint32(12, size, true);
    bytes.fill(32, 20, 20 + size);
    bytes.set(json, 20);
    bytes.set(tail, 20 + size);
    return buffer;
  }
  delete doc.extensions.VRMC_vrm_animation.specVersion;
  const missing = pack(doc),
    fixed = normalizeVRMA(missing);
  assert.equal(inspectVRMA(fixed).extensions.VRMC_vrm_animation.specVersion, '1.0');
  assert.deepEqual(new Uint8Array(fixed, 20 + new DataView(fixed).getUint32(12, true)), tail);
  assert.equal(normalizeVRMA(original), original);
  assert.ok((await loadVRMA(missing)).humanoidTracks.rotation.size);
  for (const version of [null, '1.0-draft', '2.0']) {
    doc.extensions.VRMC_vrm_animation.specVersion = version;
    assert.throws(() => normalizeVRMA(pack(doc)));
  }
  delete doc.extensions.VRMC_vrm_animation.specVersion;
  doc.buffers[0].uri = 'external.bin';
  assert.throws(() => normalizeVRMA(pack(doc)));
  console.log(
    'OK: missing VRMA version repaired, motion bytes preserved, explicit unsupported versions and external references rejected.',
  );
}

{
  let ended = 0;
  const motion = new VRMAPlayback(() => ended++),
    animation = await loadVRMA(bow);
  motion.play(animation, vrm, 0);
  const sample = (t) => {
    vrm.humanoid.resetNormalizedPose();
    bones.head.quaternion.copy(liveIdle);
    motion.apply(t);
    return bones.head.quaternion.clone();
  };
  const beforeStop = sample(1.5);
  motion.stop(1.5);
  assert.ok(sample(1.5).angleTo(beforeStop) < 1e-6, 'Stopping must start from the current pose');
  const half = sample(2),
    almost = sample(2.49);
  assert.ok(half.angleTo(liveIdle) < beforeStop.angleTo(liveIdle), 'Stop fades toward idle');
  assert.ok(almost.angleTo(liveIdle) < half.angleTo(liveIdle), 'Stop fade continues smoothly');
  motion.stop(1.8);
  sample(2.5);
  assert.equal(motion.playing, false);
  assert.equal(ended, 1, 'Repeated stop cannot delay completion');
  assert.ok(bones.head.quaternion.angleTo(liveIdle) < 1e-6);
  motion.clear();
  assert.equal(ended, 1, 'Completion notification fires once');
  motion.play(animation, vrm, 3);
  motion.apply(3 + animation.duration + 0.01);
  assert.equal(ended, 2, 'Normal completion updates controls');
  motion.play(animation, vrm, 10);
  motion.clear();
  assert.equal(ended, 3, 'External interruptions update controls');
  console.log(
    'OK: manual stop fades from the current pose to idle and reports completion, normal end and external interruption.',
  );
}

{
  let ended = 0;
  const animation = await loadVRMA(bow),
    motion = new VRMAPlayback(() => ended++),
    duration = animation.duration;
  motion.play(animation, vrm, 0, 3);
  const sample = (t) => {
    vrm.humanoid.resetNormalizedPose();
    motion.apply(t);
    return bones.head.quaternion.clone();
  };
  const first = sample(1.1),
    second = sample(duration + 1.1);
  assert.ok(first.angleTo(second) < 1e-6, 'Each cycle samples the same clip');
  assert.equal(motion.playing, true);
  assert.equal(ended, 0);
  sample(duration * 2 + 0.7);
  assert.equal(motion.playing, true);
  sample(duration * 3 + 0.01);
  assert.equal(motion.playing, false);
  assert.equal(ended, 1, 'Only the entire series completes playback');
  motion.play(animation, vrm, 0, 20);
  sample(duration * 2 + 0.7);
  motion.stop(duration * 2 + 0.7);
  sample(duration * 2 + 1.7 + 0.001);
  assert.equal(motion.playing, false);
  assert.equal(ended, 2, 'Stop cancels all remaining cycles');
  motion.play(animation, vrm, 0, 20);
  sample(duration * 21);
  assert.equal(motion.playing, false);
  assert.equal(ended, 3, 'A delayed frame cannot replay missed cycles');
  console.log(
    'OK: VRMA repeat cycles, sequence completion, stop during later cycles and delayed frames.',
  );
}

{
  const animation = await loadVRMA(bow),
    duration = animation.duration;
  const base = new VRMAPlayback(),
    corrected = new VRMAPlayback();
  const hips = vrm.humanoid.getNormalizedBoneNode('hips');
  function sample(motion, t) {
    vrm.humanoid.resetNormalizedPose();
    motion.apply(t);
    return hips.position.y;
  }
  for (const offset of [-100, -5.5, 0, 10.4, 100]) {
    base.play(animation, vrm, 0, 3);
    corrected.play(animation, vrm, 0, 3, offset);
    assert.ok(Math.abs(sample(corrected, 0) - sample(base, 0)) < 1e-6, 'Correction fades in');
    for (const t of [1.1, duration + 1.1, duration * 2 + 1.1]) {
      assert.ok(
        Math.abs(sample(corrected, t) - sample(base, t) - offset / 100) < 1e-6,
        'Centimeter offset remains constant across cycles',
      );
    }
    assert.ok(
      Math.abs(sample(corrected, duration * 3) - sample(base, duration * 3)) < 1e-6,
      'Correction fades out at completion',
    );
  }
  const rotationOnly = await loadVRMA(bow);
  rotationOnly.humanoidTracks.translation.clear();
  base.play(rotationOnly, vrm, 0);
  corrected.play(rotationOnly, vrm, 0, 1, 10);
  assert.ok(
    Math.abs(sample(corrected, 1) - sample(base, 1) - 0.1) < 1e-6,
    'Correction works without a translation track',
  );
  corrected.stop(1);
  base.stop(1);
  assert.ok(
    Math.abs(sample(corrected, 1.5) - sample(base, 1.5) - 0.05) < 1e-6,
    'Stop fades out the height correction',
  );
  assert.ok(
    Math.abs(sample(corrected, 2) - sample(base, 2)) < 1e-6,
    'Stop returns to the original height',
  );
  console.log(
    'OK: height correction uses centimeters, supports negative values and rotation-only clips, survives repeats and fades on stop/end.',
  );
}

{
  const animation = await loadVRMA(bow);
  animation.duration = 0.77;
  // A constant authored head pose makes the actual envelope observable.
  const target = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1);
  animation.humanoidTracks.rotation.clear();
  animation.humanoidTracks.translation.clear();
  animation.humanoidTracks.rotation.set(
    'head',
    new THREE.QuaternionKeyframeTrack(
      'head.quaternion',
      [0, 0.77],
      [...target.toArray(), ...target.toArray()],
    ),
  );
  const motion = new VRMAPlayback();
  const sample = (t) => {
    vrm.humanoid.resetNormalizedPose();
    motion.apply(t);
    return bones.head.quaternion.angleTo(new THREE.Quaternion());
  };
  motion.play(animation, vrm, 0);
  assert.ok(
    Math.abs(motion.fadeDuration - 0.1925) < 1e-10,
    'A single short clip keeps the quarter-duration ramp',
  );
  motion.play(animation, vrm, 0, 2);
  assert.equal(motion.fadeDuration, 0.5, 'Two short cycles allow half-second ramps');
  assert.ok(
    Math.abs(sample(0.25) - 0.5) < 1e-6,
    'The repeated clip is halfway faded in at a quarter second',
  );
  assert.ok(
    Math.abs(sample(0.5) - 1) < 1e-6,
    'The repeated clip reaches full weight after half a second',
  );
  assert.ok(Math.abs(sample(0.77) - 1) < 1e-6, 'Cycle boundaries do not restart the fade');
  assert.ok(
    Math.abs(sample(1.29) - 0.5) < 1e-6,
    'The entire series fades out over its last half second',
  );
  assert.ok(sample(1.54) < 1e-6, 'The series ends at the base pose');
  motion.play(animation, vrm, 0, 20);
  assert.equal(motion.fadeDuration, 1, 'Long series retain the one-second maximum');
  motion.play(animation, vrm, 0, 2, 0, 4);
  assert.ok(
    motion.fadeDuration <= motion.duration / 2,
    'Accelerated series leave room for both ramps',
  );
  assert.ok(sample(motion.duration) < 1e-6);
  console.log(
    'OK: repeated 0.77-second clips share longer entry/exit ramps without fading at cycle boundaries.',
  );
}

{
  const animation = await loadVRMA(bow),
    motion = new VRMAPlayback();
  motion.play(animation, vrm, 0, Infinity);
  for (const time of [2, 10, 1000, 100000]) {
    vrm.humanoid.resetNormalizedPose();
    assert.equal(motion.apply(time), true, 'A persistent loop has no automatic end');
    assert.ok(bones.head.quaternion.toArray().every(Number.isFinite));
  }
  motion.stop(100000);
  motion.apply(100001);
  assert.equal(motion.playing, false, 'An infinite loop can still be stopped');
}

// Observe the actual pose throughout both ramps, rather than only the envelope.
for (const version of ['0', '1']) {
  const rig = sampleRig(version),
    head = rig.humanoid.getNormalizedBoneNode('head'),
    hips = rig.humanoid.getNormalizedBoneNode('hips'),
    rest = new THREE.Vector3().fromArray(rig.humanoid.normalizedRestPose.hips.position),
    animation = await loadVRMA(bow);
  animation.duration = 4;
  animation.humanoidTracks.rotation.clear();
  animation.humanoidTracks.translation.clear();
  const authored = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1);
  animation.humanoidTracks.rotation.set(
    'head',
    new THREE.QuaternionKeyframeTrack(
      'head.quaternion',
      [0, 4],
      [...authored.toArray(), ...authored.toArray()],
    ),
  );
  for (const translated of [false, true]) {
    if (translated)
      animation.humanoidTracks.translation.set(
        'hips',
        new THREE.VectorKeyframeTrack(
          'hips.position',
          [0, 4],
          [0, animation.restHipsPosition.y * 1.1, 0, 0, animation.restHipsPosition.y * 1.1, 0],
        ),
      );
    for (const fps of [30, 60, 120]) {
      const motion = new VRMAPlayback();
      motion.play(animation, rig, 1, 2, 10);
      const convertedTarget = new THREE.Quaternion()
        .fromArray(motion.tracks.find((item) => item.bone === head).interpolant.evaluate(0))
        .normalize();
      const hipTrack = motion.tracks.find((item) => !item.rotation);
      const targetHeight = hipTrack ? hipTrack.interpolant.evaluate(0)[1] : rest.y;
      const sample = (now) => {
        rig.humanoid.resetNormalizedPose();
        const dance = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(1, 0, 0),
          (version === '0' ? -1 : 1) * (0.4 + 0.05 * Math.sin(now * 4)),
        );
        head.quaternion.copy(dance);
        hips.position.copy(rest).add(new THREE.Vector3(0.03, -0.05, 0.02));
        const elapsed = Math.max(0, now - motion.start);
        const ramp = Math.max(0, Math.min(1, elapsed, motion.duration - elapsed));
        const weight = ramp * ramp * (3 - 2 * ramp);
        motion.apply(now, null, true);
        assert.ok(
          head.quaternion.angleTo(dance.slerp(convertedTarget, weight)) < 1e-6,
          'Music clips blend directly with the moving dance at every frame',
        );
        assert.ok(
          Math.abs(
            hips.position.y - (rest.y - 0.05) * (1 - weight) - (targetHeight + 0.1) * weight,
          ) < 1e-6,
          'Pelvis translation and height correction crossfade against the dance',
        );
        assert.ok(Math.abs(hips.position.x - rest.x - 0.03 * (1 - weight)) < 1e-6);
        assert.ok(Math.abs(hips.position.z - rest.z - 0.02 * (1 - weight)) < 1e-6);
      };
      for (let frame = 0; frame <= 9 * fps; frame++) sample(frame / fps);
      sample(9 + 1 / fps);
      assert.equal(motion.playing, false);
    }
  }
}
console.log(
  'OK: music clips crossfade directly with live dance rotations and pelvis at 30/60/120 FPS on VRM 0/1.',
);
