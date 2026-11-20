import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  Scene,
  Group,
  Mesh,
  BoxGeometry,
  MeshStandardMaterial,
  Vector3,
  PerspectiveCamera,
} from 'three';
import { MToonMaterial } from '@pixiv/three-vrm';
import { AvatarLighting } from '../web/avatar-lighting.mjs';
import { AvatarShadows } from '../web/avatar-shadows.mjs';

const profiles = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings
  .avatarLightingProfiles;
const scene = new Scene(),
  renderer = { shadowMap: {} },
  lighting = new AvatarLighting(scene);
const shadows = new AvatarShadows(scene, renderer),
  model = new Group();
const body = new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial());
body.position.y = 1;
const hair = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ transparent: true }));
const cutout = new Mesh(
  new BoxGeometry(),
  new MeshStandardMaterial({ transparent: true, alphaTest: 0.5 }),
);
model.add(body, hair, cutout);
scene.add(model);
shadows.setModel(model);
function apply(enabled, id = 'dimensional') {
  lighting.apply(profiles, id);
  shadows.apply(lighting, enabled);
}
apply(true);
assert.equal(renderer.shadowMap.enabled, true);
assert.equal(body.castShadow, true);
assert.equal(body.receiveShadow, true);
assert.equal(hair.castShadow, false, 'Blended surfaces must not cast opaque silhouettes');
assert.equal(cutout.castShadow, true, 'Alpha-tested cutouts remain eligible');
assert.equal(shadows.floor.visible, true);
assert.ok(shadows.floor.position.y < shadows.bounds.min.y);
assert.equal(lighting.group.children.filter((light) => light.castShadow).length, 1);
const light = lighting.group.children.find((light) => light.isDirectionalLight);
const direction = light.position.clone().sub(light.target.position).normalize();
assert.ok(direction.distanceTo(new Vector3(3, 3, 2).normalize()) < 1e-10);
for (let i = 0; i < 4; i++) {
  apply(false, 'original');
  assert.equal(renderer.shadowMap.enabled, false);
  assert.equal(shadows.floor.visible, false);
  assert.equal(body.castShadow, false);
  assert.deepEqual(lighting.group.children[1].position.toArray(), [1, 2, 3]);
  apply(true);
}
const next = new Group(),
  nextBody = new Mesh(new BoxGeometry(3, 6, 3), new MeshStandardMaterial());
nextBody.position.set(4, 3, 2);
next.add(nextBody);
scene.add(next);
shadows.setModel(next);
apply(true);
assert.equal(nextBody.castShadow, true);
assert.equal(shadows.floor.position.x, 4);
assert.equal(shadows.floor.position.z, 2);
lighting.apply([], 'missing');
shadows.apply(lighting, true);
assert.equal(shadows.floor.visible, false);
shadows.dispose();
assert.equal(shadows.floor.parent, null);
console.log(
  'OK: optional body/floor shadows, cutouts, stable light direction, switching and replacement model bounds.',
);

const toon = new MToonMaterial(),
  outline = new MToonMaterial(),
  standard = new MeshStandardMaterial();
toon.shadeColorFactor.setRGB(1, 0.8, 0.6);
outline.isOutline = true;
const original = toon.shadeColorFactor.clone(),
  outlineOriginal = outline.shadeColorFactor.clone();
const toonModel = new Group();
toonModel.add(
  new Mesh(new BoxGeometry(), [toon, outline]),
  new Mesh(new BoxGeometry(), toon),
  new Mesh(new BoxGeometry(), standard),
);
shadows.setModel(toonModel);
for (let i = 0; i < 5; i++) {
  lighting.apply(profiles, 'dimensional');
  shadows.apply(lighting, true, 0.55);
  assert.ok(
    toon.shadeColorFactor
      .toArray()
      .every((value, index) => Math.abs(value - original.toArray()[index] * 0.45) < 1e-10),
  );
  assert.deepEqual(outline.shadeColorFactor, outlineOriginal);
  lighting.apply(profiles, 'original');
  shadows.apply(lighting, false, 0.55);
  assert.deepEqual(
    toon.shadeColorFactor,
    original,
    'Disabling must restore the exact authored color',
  );
}
lighting.apply(profiles, 'dimensional');
shadows.apply(lighting, true, 0);
assert.deepEqual(toon.shadeColorFactor, original, 'Explicit zero preserves authored shading');
lighting.apply(profiles, 'dimensional');
shadows.apply(lighting, true, 0.55);
shadows.setModel(next);
assert.deepEqual(toon.shadeColorFactor, original, 'Model changes restore the previous material');
shadows.setModel(toonModel);
shadows.dispose();
assert.deepEqual(toon.shadeColorFactor, original);
console.log(
  'OK: real MToon color contrast, shared materials, outline exclusion, zero override and exact restoration.',
);

const view = new PerspectiveCamera();
shadows.setModel(next);
for (const position of [
  [0, 2, 5],
  [5, 2, 0],
  [0, 2, -5],
]) {
  view.position.fromArray(position);
  view.lookAt(0, 1, 0);
  view.updateMatrixWorld();
  const screenRight = new Vector3().setFromMatrixColumn(view.matrixWorld, 0);
  screenRight.y = 0;
  screenRight.normalize();
  for (const side of ['left', 'right']) {
    lighting.apply(profiles, 'dimensional');
    shadows.apply(lighting, true, 0.55, side);
    shadows.updateDirection(view);
    const key = lighting.group.children.find((light) => light.isDirectionalLight);
    const offset = key.position.clone().sub(key.target.position);
    assert.ok(
      offset.dot(screenRight) * (side === 'left' ? -1 : 1) > 0,
      'Light source follows the selected screen side after orbiting',
    );
  }
}
lighting.apply(profiles, 'original');
shadows.apply(lighting, false, 0.55, 'none');
shadows.updateDirection(view);
assert.deepEqual(lighting.group.children[1].position.toArray(), [1, 2, 3]);
shadows.dispose();
console.log(
  'OK: left/right source follows screen coordinates and None preserves profile lighting.',
);

shadows.setModel(toonModel);
lighting.apply(profiles, 'dimensional');
shadows.apply(lighting, true, 0.55);
assert.equal(shadows.floor.material.opacity, 0.24);
assert.equal(shadows.key.shadow.intensity, 1);
shadows.setStrength(0);
assert.deepEqual(toon.shadeColorFactor, original);
assert.equal(shadows.floor.material.opacity, 0);
assert.equal(shadows.key.shadow.intensity, 0);
shadows.setStrength(0.275);
assert.equal(shadows.floor.material.opacity, 0.12);
assert.equal(shadows.key.shadow.intensity, 0.5);
shadows.setStrength(1);
assert.ok(shadows.floor.material.opacity > 0.24);
shadows.setStrength(0.55);
assert.equal(shadows.floor.material.opacity, 0.24);
lighting.apply(profiles, 'original');
shadows.apply(lighting, false, 0.55);
shadows.setStrength(1);
assert.deepEqual(
  toon.shadeColorFactor,
  original,
  'Changing strength while disabled preserves original colors',
);
shadows.dispose();
console.log('OK: continuous shared body/floor strength, zero, baseline and disabled restoration.');

const quality = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings
  .avatarShadowQuality;
for (const limit of [1024, 4096, 8192]) {
  const gpu = { shadowMap: {}, capabilities: { maxTextureSize: limit } };
  const testScene = new Scene(),
    lights = new AvatarLighting(testScene);
  const detailed = new AvatarShadows(testScene, gpu, quality);
  const figure = new Group();
  figure.add(new Mesh(new BoxGeometry(0.6, 2, 0.4), new MeshStandardMaterial()));
  testScene.add(figure);
  detailed.setModel(figure);
  for (const position of [
    [0, 0, 3],
    [3, 1, 0],
    [0, 0, -3],
  ]) {
    view.position.fromArray(position);
    view.lookAt(0, 0, 0);
    view.updateMatrixWorld();
    lights.apply(profiles, 'dimensional');
    detailed.apply(lights, true, 0.55);
    detailed.updateDirection(view);
    const key = detailed.key,
      shadow = key.shadow,
      projection = shadow.camera;
    assert.equal(shadow.mapSize.x, Math.min(quality.mapSize, limit));
    assert.equal(shadow.radius, quality.filterRadius);
    assert.ok(
      projection.right - projection.left < detailed.extent * 2,
      'Tighter horizontal coverage improves detail at the same map size',
    );
    assert.ok(projection.top - projection.bottom < detailed.extent * 2);
    for (const x of [detailed.bounds.min.x, detailed.bounds.max.x])
      for (const y of [detailed.bounds.min.y, detailed.bounds.max.y])
        for (const z of [detailed.bounds.min.z, detailed.bounds.max.z]) {
          const corner = new Vector3(x, y, z).applyMatrix4(projection.matrixWorldInverse);
          assert.ok(
            corner.x > projection.left && corner.x < projection.right,
            'All body casters stay inside the map',
          );
          assert.ok(corner.y > projection.bottom && corner.y < projection.top);
          assert.ok(-corner.z > projection.near && -corner.z < projection.far);
        }
    const before = [projection.left, projection.right, projection.bottom, projection.top];
    detailed.updateDirection(view);
    assert.deepEqual(
      [projection.left, projection.right, projection.bottom, projection.top],
      before,
      'An unchanged view keeps a stable shadow projection',
    );
    assert.ok(
      shadow.normalBias < detailed.extent * 0.001,
      'Fine shadow detail uses a smaller world-space offset',
    );
  }
  detailed.setModel(null);
  assert.equal(detailed.model, null);
  assert.equal(detailed.bounds, null);
  assert.equal(detailed.floor.visible, false, 'System avatars clear the previous model shadow');
  detailed.dispose();
}
console.log(
  'OK: detailed filtered shadows, GPU limits, tighter full-caster coverage and stable orbit projection.',
);
