import assert from 'node:assert/strict';
import { inspectVRMA, loadVRMA, prepareVRMAUpload, VRMAPlayback } from '../web/avatar-vrma.mjs';
import { sampleRig } from './vrma_fixture.mjs';

globalThis.ProgressEvent ??= class extends Event {};

const bones = [
  // Source name, parent ID, and local position in centimeters.
  ['Hips', 0, '0,100,0'],
  ['Spine', 1, '0,12,0'],
  ['Head', 2, '0,35,0'],
  ['LeftArm', 2, '14,20,0'],
  ['LeftForeArm', 4, '26,0,0'],
  ['LeftHand', 5, '26,0,0'],
  ['RightArm', 2, '-14,20,0'],
  ['RightForeArm', 7, '-26,0,0'],
  ['RightHand', 8, '-26,0,0'],
  ['LeftUpLeg', 1, '10,0,0'],
  ['LeftLeg', 10, '0,-43,0'],
  ['LeftFoot', 11, '0,-43,0'],
  ['RightUpLeg', 1, '-10,0,0'],
  ['RightLeg', 13, '0,-43,0'],
  ['RightFoot', 14, '0,-43,0'],
];
const models = bones
  .map(
    ([name, , position], index) => `
\tModel: ${index + 1}, "Model::mixamorig2:${name}", "LimbNode" {
\t\tProperties70: {
\t\t\tP: "Lcl Translation", "Lcl Translation", "", "A",${position}
\t\t}
\t}`,
  )
  .join('');
const connections = bones.map(([, parent], index) => `\tC: "OO",${index + 1},${parent}`).join('\n');
const curves = [
  ['R', 40, 0, 40],
  ['T', 41, 100, 130],
].map(
  ([channel, node, start, end], index) => `
\tAnimationCurveNode: ${node}, "AnimCurveNode::${channel}", "" {
\t}
\tAnimationCurve: ${42 + index}, "AnimCurve::", "" {
\t\tKeyTime: *2 {
\t\t\ta: 0,46186158000
\t\t}
\t\tKeyValueFloat: *2 {
\t\t\ta: ${start},${end}
\t\t}
\t}`,
);
const fbx = `; FBX 7.7.0 project file
FBXHeaderExtension: {
\tFBXVersion: 7700
}
Objects: {${models}
\tAnimationStack: 30, "AnimStack::Jump", "" {
\t}
\tAnimationLayer: 31, "AnimLayer::Base", "" {
\t}${curves.join('')}
}
Connections: {
${connections}
\tC: "OO",31,30
\tC: "OO",40,31
\tC: "OO",41,31
\tC: "OP",40,1,"Lcl Rotation"
\tC: "OP",41,1,"Lcl Translation"
\tC: "OP",42,40,"d|Y"
\tC: "OP",43,41,"d|Y"
}
`;
const bytes = (text) => new TextEncoder().encode(text).buffer;
const converted = prepareVRMAUpload(bytes(fbx), null, 'Jump.FBX');
const doc = inspectVRMA(converted);
assert.equal(doc.nodes.length, bones.length);
assert.equal(doc.meshes, undefined);
assert.equal(doc.images, undefined);

const animation = await loadVRMA(converted);
assert.equal(animation.duration, 1);
assert.ok(animation.humanoidTracks.rotation.has('hips'));
const translation = animation.humanoidTracks.translation.get('hips');
assert.deepEqual(
  [...translation.values].map((value) => Math.round(value * 100)),
  [0, 100, 0, 0, 130, 0],
);
const avatar = sampleRig();
const hips = avatar.humanoid.getNormalizedBoneNode('hips');
const hipHeight = hips.position.y;
const player = new VRMAPlayback();
player.play(animation, avatar, 0);
assert.equal(player.apply(0.5), true);
assert.ok(hips.position.y > hipHeight * 1.1, 'The target avatar receives the vertical jump');
assert.ok(Math.abs(hips.quaternion.y) > 0.1, 'The target avatar receives the hip rotation');
assert.throws(
  () => prepareVRMAUpload(bytes(fbx.replace('mixamorig2:Head', 'OtherHead')), null, 'Jump.fbx'),
  /supported Mixamo skeleton/,
);
assert.throws(
  () => prepareVRMAUpload(bytes('not an FBX'), null, 'Jump.fbx'),
  /FBX file could not be read/,
);
console.log(
  'OK: Mixamo animation-only FBX converts to reusable VRMA and rejects unsupported rigs.',
);
