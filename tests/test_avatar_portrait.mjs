import assert from 'node:assert/strict';
import {
  Bone,
  Box3,
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from 'three';
import { measureAvatarPortrait, fitAvatarPortrait } from '../web/avatar-portrait.mjs';

function fixture({
  shoulderWidth = 0.4,
  eyeWidth = 0.16,
  eyeHeight = 1.72,
  bodyHeight = 1.8,
  scale = 1,
  expressions = true,
} = {}) {
  const scene = new Group(),
    bones = {},
    material = new MeshBasicMaterial(),
    geometries = [];
  for (const [name, x, y] of [
    ['neck', 0, 1.5],
    ['head', 0, 1.6],
    ['leftUpperArm', -0.5 * shoulderWidth, 1.45],
    ['rightUpperArm', 0.5 * shoulderWidth, 1.45],
  ]) {
    const bone = new Bone();
    bone.position.set(x, y, 0);
    bones[name] = bone;
    scene.add(bone);
  }
  for (const [name, x] of [
    ['leftEye', 0.04],
    ['rightEye', -0.04],
  ]) {
    const eye = new Bone();
    eye.position.set(x, eyeHeight - 1.6, 0);
    bones[name] = eye;
    bones.head.add(eye);
  }
  function mesh(parent, width, height, depth, y) {
    const geometry = new BoxGeometry(width, height, depth);
    geometries.push(geometry);
    const result = new Mesh(geometry, material);
    result.position.y = y;
    parent.add(result);
    return result;
  }
  const headMesh = mesh(bones.head, 0.2, 0.3, 0.2, 0.1);
  const eyelids = mesh(bones.head, eyeWidth, 0.04, 0.02, eyeHeight - 1.6);
  const count = eyelids.geometry.attributes.position.count;
  eyelids.geometry.morphTargetsRelative = true;
  eyelids.geometry.morphAttributes.position = [
    new Float32BufferAttribute(
      Array.from({ length: count * 3 }, (_, i) => (i % 3 === 1 ? 0.005 : 0)),
      3,
    ),
  ];
  eyelids.updateMorphTargets();
  mesh(scene, 0.3, bodyHeight, 0.2, bodyHeight / 2);
  scene.scale.setScalar(scale);
  const blink = { binds: [{ primitives: [eyelids], index: 0 }] };
  return {
    scene,
    bones,
    mesh,
    headMesh,
    eyelids,
    humanoid: { getRawBoneNode: (name) => bones[name] },
    expressionManager: {
      getExpression: (name) => (expressions ? (name === 'blink' ? blink : { binds: [] }) : null),
    },
    dispose() {
      geometries.forEach((geometry) => geometry.dispose());
      material.dispose();
    },
  };
}
const regular = fixture(),
  frame = measureAvatarPortrait(regular),
  { bounds, focus } = frame;
assert.ok(bounds instanceof Box3 && focus.y > 1.5);
for (const bodyHeight of [1.2, 2.5, 5]) {
  const other = fixture({ bodyHeight }),
    measured = measureAvatarPortrait(other);
  assert.ok(
    bounds.equals(measured.bounds) && focus.equals(measured.focus),
    'Body height cannot change the portrait',
  );
  other.dispose();
}
const broad = fixture({ shoulderWidth: 0.8 }),
  largeFace = fixture({ eyeWidth: 0.28, eyeHeight: 1.8 });
assert.ok(
  measureAvatarPortrait(broad).bounds.getSize(new Vector3()).x > bounds.getSize(new Vector3()).x,
  'Wide shoulders limit portrait width',
);
assert.ok(
  measureAvatarPortrait(largeFace).bounds.getSize(new Vector3()).y >
    bounds.getSize(new Vector3()).y,
  'Larger facial proportions receive more space',
);
for (const [width, height, depth, y] of [
  [0.1, 1, 0.1, -0.7],
  [2, 3, 1, 0.6],
])
  regular.mesh(regular.bones.head, width, height, depth, y);
let measured = measureAvatarPortrait(regular);
assert.ok(
  bounds.equals(measured.bounds) && focus.equals(measured.focus),
  'Hair above or below the face cannot move or enlarge the portrait',
);
// Hair can share the facial mesh, so mesh names or whole-primitive bounds are insufficient.
const oldGeometry = regular.eyelids.geometry,
  newGeometry = new BufferGeometry();
newGeometry.setAttribute(
  'position',
  new Float32BufferAttribute([...oldGeometry.attributes.position.array, 3, 3, 3, -3, 3, -3], 3),
);
newGeometry.morphTargetsRelative = true;
newGeometry.morphAttributes.position = [
  new Float32BufferAttribute(
    [...oldGeometry.morphAttributes.position[0].array, 0, 0, 0, 0, 0, 0],
    3,
  ),
];
regular.eyelids.geometry = newGeometry;
measured = measureAvatarPortrait(regular);
assert.ok(
  bounds.equals(measured.bounds) && focus.equals(measured.focus),
  'Unchanged hair vertices in the facial primitive cannot affect blink landmarks',
);
regular.eyelids.geometry = oldGeometry;
newGeometry.dispose();
assert.ok(
  regular.eyelids.morphTargetInfluences.every((value) => value === 0),
  'Measurement never activates expressions',
);
const relativeMorph = oldGeometry.morphAttributes.position[0];
oldGeometry.morphAttributes.position = [
  new Float32BufferAttribute(
    Array.from(
      relativeMorph.array,
      (value, index) => value + oldGeometry.attributes.position.array[index],
    ),
    3,
  ),
];
oldGeometry.morphTargetsRelative = false;
measured = measureAvatarPortrait(regular);
assert.ok(
  measured.bounds.min.distanceTo(bounds.min) < 1e-6 &&
    measured.bounds.max.distanceTo(bounds.max) < 1e-6,
  'Absolute morph targets locate the same neutral facial region',
);
oldGeometry.morphAttributes.position = [relativeMorph];
oldGeometry.morphTargetsRelative = true;
for (const scale of [0.01, 100]) {
  const scaled = fixture({ scale }),
    result = measureAvatarPortrait(scaled);
  assert.ok(result.bounds.min.clone().divideScalar(scale).distanceTo(bounds.min) < 1e-6);
  assert.ok(result.bounds.max.clone().divideScalar(scale).distanceTo(bounds.max) < 1e-6);
  assert.ok(result.focus.clone().divideScalar(scale).distanceTo(focus) < 1e-6);
  scaled.dispose();
}
// Validate actual perspective projection, including the eye line at saved oblique angles.
for (const aspect of [0.4, 1, 2.5])
  for (const direction of [
    new Vector3(0, 0, 1),
    new Vector3(1, 0.6, 1).normalize(),
    new Vector3(-1, 0, 0),
    new Vector3(0, 1, 0),
  ]) {
    const fit = fitAvatarPortrait(frame, { fov: 28, aspect, direction });
    const camera = new PerspectiveCamera(28, aspect, 0.001, 100);
    camera.position.copy(fit.target).addScaledVector(direction, fit.distance);
    camera.lookAt(fit.target);
    camera.updateMatrixWorld(true);
    for (const x of [bounds.min.x, bounds.max.x])
      for (const y of [bounds.min.y, bounds.max.y])
        for (const z of [bounds.min.z, bounds.max.z]) {
          const projected = new Vector3(x, y, z).project(camera);
          assert.ok(
            Math.abs(projected.x) <= 1.001 && Math.abs(projected.y) <= 1.001,
            'The anatomical frame fits the actual camera projection',
          );
          assert.ok(
            projected.z > -1 && projected.z < 1,
            'The portrait stays in front of the camera',
          );
        }
    const projectedEyes = focus.clone().project(camera);
    assert.ok(
      Math.abs(projectedEyes.x) < 0.001 && Math.abs(projectedEyes.y - 0.08) < 0.001,
      'Eyes stay centered horizontally at 54 percent screen height',
    );
  }
const frontal = fitAvatarPortrait(frame, { fov: 28, aspect: 1 });
assert.ok(
  fitAvatarPortrait(frame, { fov: 28, aspect: 0.3 }).distance > frontal.distance,
  'Narrow panels fit shoulder width',
);
const incomplete = fixture();
delete incomplete.bones.head;
assert.equal(measureAvatarPortrait(incomplete), null);
const missingNeck = fixture();
delete missingNeck.bones.neck;
assert.ok(measureAvatarPortrait(missingNeck), 'Missing optional neck uses the shoulder line');
const noExpressions = fixture({ expressions: false });
assert.ok(measureAvatarPortrait(noExpressions), 'Eye bones work without blink expressions');
delete noExpressions.bones.leftEye;
delete noExpressions.bones.rightEye;
assert.ok(
  measureAvatarPortrait(noExpressions),
  'Head and neck provide a final anatomical fallback',
);
const morphOnly = fixture();
delete morphOnly.bones.leftEye;
delete morphOnly.bones.rightEye;
assert.ok(
  measureAvatarPortrait(morphOnly).focus.distanceTo(focus) < 1e-6,
  'Blink geometry locates eyes without eye bones',
);
const skinned = fixture(),
  headMesh = skinned.headMesh;
skinned.bones.head.remove(headMesh);
const count = headMesh.geometry.attributes.position.count;
headMesh.geometry.setAttribute(
  'skinIndex',
  new Uint16BufferAttribute(new Uint16Array(count * 4), 4),
);
headMesh.geometry.setAttribute(
  'skinWeight',
  new Float32BufferAttribute(
    Array.from({ length: count * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0)),
    4,
  ),
);
const skin = new SkinnedMesh(headMesh.geometry, headMesh.material);
skin.position.y = 1.7;
skinned.scene.add(skin);
skinned.scene.updateMatrixWorld(true);
skin.bind(new Skeleton([skinned.bones.head]));
for (const angle of [0, Math.PI]) {
  skinned.scene.rotation.y = angle;
  const result = measureAvatarPortrait(skinned);
  assert.ok(
    result.bounds.min.distanceTo(bounds.min) < 1e-6 &&
      result.bounds.max.distanceTo(bounds.max) < 1e-6,
    'Skinned geometry supports axis correction with stale world transforms',
  );
}
for (const item of [
  regular,
  broad,
  largeFace,
  incomplete,
  missingNeck,
  noExpressions,
  morphOnly,
  skinned,
])
  item.dispose();
console.log(
  'OK: shared facial framing, blink/eye/head fallbacks, hairstyle independence, body independence, scale, skinned meshes and projected eye-line stability.',
);
