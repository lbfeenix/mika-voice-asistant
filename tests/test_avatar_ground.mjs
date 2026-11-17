import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Scene, Box3, Vector3, Group, Mesh, BoxGeometry, MeshStandardMaterial } from 'three';
import { AvatarGround, disposeGroundModel } from '../web/avatar-ground.mjs';

const appearance = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings
  .avatarGroundAppearance;
const scene = new Scene();
const ground = new AvatarGround(scene, appearance);
ground.setMode('pedestal');
assert.equal(ground.pedestal.visible, false, 'No support is shown before a model is loaded');
for (const height of [0.8, 1.7, 3]) {
  ground.setHeight(height);
  assert.equal(ground.pedestal.visible, true);
  assert.equal(ground.floor.visible, false);
  const box = new Box3().setFromObject(ground.pedestal);
  assert.ok(Math.abs(box.max.y) < height * 0.001, 'The top stays immediately below the soles');
  assert.ok(box.max.y <= 0, 'The pedestal never intersects the resting soles');
  assert.ok(box.min.y < -height * appearance.pedestalHeight);
  const size = box.getSize(new Vector3());
  assert.ok(Math.abs(size.x - height * appearance.pedestalRadius * 2) < 1e-6);
}
ground.setMode('floor');
assert.equal(ground.pedestal.visible, false);
assert.equal(ground.floor.visible, true);
assert.equal(ground.floor.receiveShadow, true);
assert.equal(ground.pedestal.receiveShadow, true);
assert.equal(ground.floor.material.depthWrite, false, 'The faded edge does not occlude the scene');
const { data, width } = ground.fade.image;
assert.equal(data[1], 0, 'The floor fades to transparent at its boundary');
assert.equal(data[((width / 2) * width + width / 2) * 4 + 1], 255);
ground.setHeight(1);
assert.equal(ground.floor.visible, true, 'Model replacement preserves the selected mode');
ground.setColor('#123456');
assert.equal(ground.pedestal.material.color.getHexString(), '123456');
assert.equal(ground.floor.material.color.getHexString(), '123456');
const model = new Group();
const base = new Mesh(new BoxGeometry(2, 1, 2), new MeshStandardMaterial({ color: '#abcdef' }));
base.position.y = 3.5;
const rim = new Mesh(new BoxGeometry(0.1, 4, 2), new MeshStandardMaterial());
rim.position.set(0.9, 5, 0);
model.add(base, rim);
ground.setCustomModel(model);
ground.setMode('custom');
assert.equal(
  ground.custom.userData.groundSurface,
  4,
  'Raised edges do not set the standing height',
);
assert.equal(ground.custom.visible, true);
assert.equal(ground.pedestal.visible, false);
assert.equal(ground.floor.visible, false);
assert.equal(base.receiveShadow, true);
ground.setColor('#ff0000');
assert.equal(base.material.color.getHexString(), 'abcdef', 'Uploaded materials keep their colors');
for (const height of [1, 2]) {
  ground.setHeight(height);
  const top = base.localToWorld(new Vector3(0, 0.5, 0));
  assert.ok(Math.abs(top.y) < height * 0.001, 'The center surface remains under the soles');
}
ground.setTransform(2, 90, 0.1);
assert.equal(ground.custom.rotation.y, Math.PI / 2);
assert.ok(Math.abs(base.localToWorld(new Vector3(0, 0.5, 0)).y - 0.1998) < 1e-6);
const missingCenter = new Group();
const offCenter = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
offCenter.position.x = 2;
missingCenter.add(offCenter);
const previous = ground.custom;
assert.throws(() => ground.setCustomModel(missingCenter), /no surface at its center/);
assert.equal(ground.custom, previous, 'A rejected model does not replace the previous support');
disposeGroundModel(missingCenter);
let customReleased = false;
base.geometry.addEventListener('dispose', () => (customReleased = true));

ground.setMode('none');
assert.equal(ground.custom.visible, false);
assert.equal(ground.floor.visible, false);
assert.equal(ground.pedestal.visible, false);
let released = 0;
for (const resource of [
  ground.floor.geometry,
  ground.pedestal.geometry,
  ground.floor.material,
  ground.pedestal.material,
  ground.fade,
]) {
  resource.addEventListener('dispose', () => released++);
}
ground.dispose();
assert.equal(scene.children.length, 0);
assert.equal(released, 5, 'All support resources are released');
assert.equal(customReleased, true);
console.log('OK: ground modes, model scaling, sole alignment, soft edges and resource cleanup.');
