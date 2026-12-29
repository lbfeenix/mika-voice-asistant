import assert from 'node:assert/strict';
import {
  Scene,
  Bone,
  SkinnedMesh,
  Skeleton,
  BufferGeometry,
  Float32BufferAttribute,
  Uint16BufferAttribute,
  MeshBasicMaterial,
  DoubleSide,
  PerspectiveCamera,
  Vector3,
  Mesh,
  SphereGeometry,
} from 'three';
import { JSDOM } from 'jsdom';
import { AvatarPicker, bindAvatarDoubleClick } from '../web/avatar-picking.mjs';
const scene = new Scene(),
  hips = new Bone();
scene.add(hips);
const positions = {
  hips: [0, 0, 0],
  spine: [0, 0.25, 0],
  chest: [0, 0.55, 0],
  head: [0, 1.1, 0],
  leftUpperArm: [0.8, 0.4, 0],
  rightUpperArm: [-0.8, 0.4, 0],
  leftUpperLeg: [0.3, -0.9, 0],
  rightUpperLeg: [-0.3, -0.9, 0],
};
const bones = { hips };
for (const [name, position] of Object.entries(positions))
  if (name !== 'hips') {
    const bone = new Bone();
    bone.position.fromArray(position);
    hips.add(bone);
    bones[name] = bone;
  }
scene.updateMatrixWorld(true);
const boneList = Object.values(bones),
  skeleton = new Skeleton(boneList),
  material = new MeshBasicMaterial({ side: DoubleSide });
for (const [name, position] of Object.entries(positions)) {
  const [x, y, z] = position,
    geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute([x - 0.12, y - 0.12, z, x + 0.12, y - 0.12, z, x, y + 0.12, z], 3),
  );
  geometry.setIndex([0, 1, 2]);
  const index = boneList.indexOf(bones[name]);
  geometry.setAttribute(
    'skinIndex',
    new Uint16BufferAttribute([index, 0, 0, 0, index, 0, 0, 0, index, 0, 0, 0], 4),
  );
  geometry.setAttribute(
    'skinWeight',
    new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4),
  );
  const mesh = new SkinnedMesh(geometry, material);
  scene.add(mesh);
  mesh.bind(skeleton);
}
const humanoid = {
  rawHumanBones: Object.fromEntries(Object.entries(bones).map(([name, node]) => [name, { node }])),
  getRawBoneNode: (name) => bones[name] || null,
};
const vrm = { scene, humanoid },
  picker = new AvatarPicker(),
  camera = new PerspectiveCamera(50, 1, 0.01, 20);
camera.position.z = 4;
const origin = new Vector3(0, 0, 4);
const ray = bones.head.getWorldPosition(new Vector3()).sub(origin).normalize();
assert.equal(picker.pickRay(origin, ray, vrm).part, 'head');
assert.equal(picker.pickRay(origin, ray.clone().negate(), vrm).part, 'outside');
camera.updateMatrixWorld();
const canvas = { getBoundingClientRect: () => ({ left: 20, top: 30, width: 400, height: 400 }) };
function pointAt(world) {
  const point = world.clone().project(camera);
  return [20 + (point.x + 1) * 200, 30 + (1 - point.y) * 200];
}
function hitBone(name) {
  scene.updateMatrixWorld(true);
  return picker.pick(...pointAt(bones[name].getWorldPosition(new Vector3())), canvas, vrm, camera);
}
for (const [name, label] of Object.entries({
  hips: 'abdomen',
  spine: 'abdomen',
  chest: 'chest',
  head: 'head',
  leftUpperArm: 'left arm',
  rightUpperArm: 'right arm',
  leftUpperLeg: 'left leg',
  rightUpperLeg: 'right leg',
}))
  assert.equal(hitBone(name).label, label);
assert.equal(picker.pick(...pointAt(new Vector3(1.6, 0, 0)), canvas, vrm, camera).label, 'outside');
scene.rotation.x = 0.6;
assert.equal(hitBone('chest').label, 'chest');
assert.equal(hitBone('spine').label, 'abdomen', 'Torso split follows the posed body axis');
scene.rotation.x = 0;

bones.rightUpperArm.position.y += 0.5;
assert.equal(
  hitBone('rightUpperArm').label,
  'right arm',
  'Picking follows deformed mesh beyond old bounds',
);
scene.rotation.y = Math.PI;
assert.equal(
  hitBone('rightUpperArm').label,
  'right arm',
  'Anatomical sides survive view/model rotation',
);
scene.rotation.y = 0;
const hair = new Mesh(new SphereGeometry(0.15), material);
hair.position.z = 0.1;
bones.head.add(hair);
assert.equal(hitBone('head').label, 'head', 'Attached mesh inherits head region');
hair.name = 'Hair';
assert.equal(
  hitBone('head').label,
  'hair',
  'Recognized hair mesh distinguishes hair from generic head',
);
hair.material = material.clone();
hair.material.name = 'Face_00_SKIN';
assert.equal(
  hitBone('head').label,
  'face',
  'Specific face material wins over the generic hair mesh name',
);
hair.name = '';
hair.material.name = 'HairBack_00_HAIR';
assert.equal(hitBone('head').label, 'hair');
hair.material.name = 'EyeIris_00_EYE';
assert.equal(hitBone('head').label, 'face');
hair.material.name = '';
assert.equal(hitBone('head').label, 'head', 'Unknown surface keeps the safe generic head label');

scene.visible = false;
assert.equal(hitBone('head').label, 'outside', 'Hidden model is not pickable');
scene.visible = true;
assert.equal(picker.pick(-10, -10, canvas, vrm, camera).label, 'outside');
const pelvis = new Mesh(new SphereGeometry(0.15), material);
pelvis.position.y = -0.04;
hips.add(pelvis);
scene.updateMatrixWorld(true);
const pelvisPoint = pelvis.getWorldPosition(new Vector3());
assert.equal(
  picker.pick(...pointAt(pelvisPoint), canvas, vrm, camera).label,
  'abdomen',
  'Front of pelvis is not buttocks',
);
const upperTorso = new Mesh(new SphereGeometry(0.15), material);
upperTorso.position.y = 0.1;
bones.chest.add(upperTorso);
scene.updateMatrixWorld(true);
assert.equal(
  picker.pick(...pointAt(upperTorso.getWorldPosition(new Vector3())), canvas, vrm, camera).label,
  'chest',
);
camera.position.z = -4;
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();
assert.equal(
  picker.pick(...pointAt(upperTorso.getWorldPosition(new Vector3())), canvas, vrm, camera).label,
  'back',
  'Upper rear torso is back, not chest or buttocks',
);
assert.equal(
  picker.pick(...pointAt(pelvisPoint), canvas, vrm, camera).label,
  'buttocks',
  'Rear of pelvis is identified separately',
);
scene.rotation.y = Math.PI;
scene.updateMatrixWorld(true);
assert.equal(
  picker.pick(...pointAt(upperTorso.getWorldPosition(new Vector3())), canvas, vrm, camera).label,
  'chest',
  'Back classification follows the character orientation',
);
assert.equal(
  picker.pick(...pointAt(pelvis.getWorldPosition(new Vector3())), canvas, vrm, camera).label,
  'abdomen',
  'Back/front distinction follows character rotation',
);
scene.rotation.y = 0;
const tail = new Mesh(new SphereGeometry(0.12), material.clone());
tail.position.set(0.5, 0.05, -0.4);
tail.name = 'Tail';
hips.add(tail);
scene.updateMatrixWorld(true);
assert.equal(
  picker.pick(...pointAt(tail.getWorldPosition(new Vector3())), canvas, vrm, camera).label,
  'tail',
);
tail.name = 'PonyTail';
assert.notEqual(
  picker.pick(...pointAt(tail.getWorldPosition(new Vector3())), canvas, vrm, camera).label,
  'tail',
  'Ponytail hairstyle is not an anatomical tail',
);
tail.name = '';
tail.material.name = 'Tail_01';
assert.equal(
  picker.pick(...pointAt(tail.getWorldPosition(new Vector3())), canvas, vrm, camera).label,
  'tail',
);
tail.material.name = '';
const tailBone = new Bone();
tailBone.name = 'J_Sec_C_Tail1_01';
hips.add(tailBone);
tailBone.attach(tail);
scene.updateMatrixWorld(true);
assert.equal(
  picker.pick(...pointAt(tail.getWorldPosition(new Vector3())), canvas, vrm, camera).label,
  'tail',
  'Custom tail bone is recognized before its hips ancestor',
);
const dom = new JSDOM('<canvas></canvas>'),
  w = dom.window,
  c = w.document.querySelector('canvas'),
  shown = [];
const dispose = bindAvatarDoubleClick(c, {
  window: w,
  pick: () => ({ label: 'head' }),
  show: (value) => shown.push(value),
});
function event(target, type, x = 10, y = 10, options = {}) {
  const e = new w.MouseEvent(type, {
    bubbles: true,
    button: 0,
    clientX: x,
    clientY: y,
    ...options,
  });
  Object.defineProperty(e, 'pointerId', { value: 1 });
  target.dispatchEvent(e);
}
const click = (options = {}) => {
  event(c, 'pointerdown', 10, 10, options);
  event(w, 'pointerup', 10, 10, options);
};
click();
assert.equal(shown.length, 0, 'Single click does nothing');
click();
event(c, 'dblclick');
assert.equal(shown.length, 1);
event(c, 'pointerdown');
event(w, 'pointermove', 40, 10);
event(w, 'pointerup', 40, 10);
click();
event(c, 'dblclick');
assert.equal(shown.length, 1, 'Dragging must not trigger a pick');
click({ shiftKey: true });
click({ shiftKey: true });
event(c, 'dblclick', 10, 10, { shiftKey: true });
assert.equal(shown.length, 1, 'Shift-pan is excluded');
dispose();
click();
click();
event(c, 'dblclick');
assert.equal(shown.length, 1);
w.close();
console.log(
  'OK: animated skin surface picking, chest/abdomen and anatomical limb areas, missed/hidden model, attached meshes, double click and drag exclusion.',
);
