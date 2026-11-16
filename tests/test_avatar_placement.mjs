import assert from 'node:assert/strict';
import { BoxGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { sampleRig } from './vrma_fixture.mjs';
import { avatarPlacement } from '../web/avatar-placement.mjs';

for (const version of ['0', '1']) {
  const vrm = sampleRig(version);
  const body = new Mesh(new BoxGeometry(0.4, 1.8, 0.3), new MeshBasicMaterial());
  body.position.y = 0.9;
  vrm.scene.add(body);
  // An off-center accessory must not drag the body's center away from the camera.
  const accessory = new Mesh(new BoxGeometry(0.2, 0.2, 0.2), body.material);
  accessory.position.set(1.2, 1.5, -0.6);
  vrm.scene.add(accessory);
  vrm.scene.position.set(0.7, -0.2, 0.4);
  const { height, offset } = avatarPlacement(vrm);
  assert.ok(Math.abs(height - 1.8) < 1e-6);
  vrm.scene.position.add(offset);
  vrm.scene.updateMatrixWorld(true);
  const hips = vrm.humanoid.getRawBoneNode('hips').getWorldPosition(new Vector3());
  assert.ok(Math.abs(hips.x) < 1e-6, 'Body is horizontally centered despite asymmetric geometry');
  assert.ok(Math.abs(hips.z) < 1e-6, 'Body depth is centered for oblique camera angles');
  assert.ok(
    Math.abs(body.getWorldPosition(new Vector3()).y - 0.9) < 1e-6,
    'Geometry stays grounded',
  );
  const repeated = avatarPlacement(vrm);
  assert.ok(repeated.offset.length() < 1e-6, 'Placement is stable when applied again');
  body.geometry.dispose();
  accessory.geometry.dispose();
  body.material.dispose();
}
console.log(
  'OK: VRM 0/1 body centering ignores asymmetric accessories, preserves grounding and is idempotent.',
);

for (const version of ['0', '1'])
  for (const scale of [0.01, 1, 100]) {
    const vrm = sampleRig(version),
      material = new MeshBasicMaterial();
    const body = new Mesh(new BoxGeometry(0.4, 1.9, 0.3), material);
    body.position.y = 0.95;
    const eyes = new Mesh(new BoxGeometry(0.03, 0.02, 0.01), material);
    eyes.name = 'Detached eyes';
    eyes.position.y = 3.42;
    const stray = new Mesh(new BoxGeometry(0.02, 0.02, 0.02), material);
    stray.name = 'Stray geometry';
    stray.position.y = -2;
    vrm.scene.add(body, eyes, stray);
    vrm.scene.scale.setScalar(scale);
    vrm.scene.position.set(0.3, -0.7, 0.2);
    const result = avatarPlacement(vrm);
    assert.ok(
      Math.abs(result.height - 1.9 * scale) < 1e-5,
      'Detached meshes cannot shrink the visible body',
    );
    assert.deepEqual(result.ignoredMeshes, ['Detached eyes', 'Stray geometry']);
    vrm.scene.position.add(result.offset);
    vrm.scene.updateMatrixWorld(true);
    assert.ok(
      Math.abs(body.getWorldPosition(new Vector3()).y - 0.95 * scale) < 1e-5,
      'The body floor ignores stray geometry',
    );
    assert.ok(
      avatarPlacement(vrm).offset.length() < 1e-5,
      'Filtered placement is idempotent at every unit scale',
    );
    body.geometry.dispose();
    eyes.geometry.dispose();
    stray.geometry.dispose();
    material.dispose();
  }

// An inactive morph must not inflate the camera bounds.
const morphRig = sampleRig(),
  geometry = new BoxGeometry(0.4, 1.8, 0.3),
  material = new MeshBasicMaterial();
const positions = geometry.attributes.position.array;
geometry.morphAttributes.position = [
  new Float32BufferAttribute(
    Array.from(positions, (_, i) => (i % 3 === 1 ? 10 : 0)),
    3,
  ),
];
geometry.morphTargetsRelative = true;
const morphBody = new Mesh(geometry, material);
morphBody.position.y = 0.9;
morphRig.scene.add(morphBody);
assert.ok(
  Math.abs(avatarPlacement(morphRig).height - 1.8) < 1e-6,
  'Inactive morph extents are excluded',
);
morphBody.morphTargetInfluences[0] = 0.1;
assert.ok(
  Math.abs(avatarPlacement(morphRig).offset.y + 1) < 1e-6,
  'Active morphs use their actual vertex positions',
);
geometry.dispose();
material.dispose();
assert.throws(() => avatarPlacement(sampleRig()), /no valid geometry/);
console.log(
  'OK: detached geometry filtering, VRM versions, unit scales, grounding, active morphs and invalid geometry.',
);
