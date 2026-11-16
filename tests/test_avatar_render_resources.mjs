import assert from 'node:assert/strict';
import { Scene, DirectionalLight, WebGLRenderTarget } from 'three';
import { releaseAvatarRenderBuffers } from '../web/avatar-render-resources.mjs';

const scene = new Scene();
const light = new DirectionalLight();
scene.add(light);
const sizes = [];
let listsReleased = 0;
const renderer = {
  setSize: (...args) => sizes.push(args),
  renderLists: { dispose: () => listsReleased++ },
  shadowMap: { needsUpdate: false },
};
let released = 0;
for (const key of ['map', 'mapPass']) {
  const target = new WebGLRenderTarget(2048, 2048);
  target.addEventListener('dispose', () => released++);
  light.shadow[key] = target;
}
releaseAvatarRenderBuffers(renderer, scene);
assert.deepEqual(sizes, [[1, 1, false]]);
assert.equal(listsReleased, 1);
assert.equal(released, 2);
assert.equal(light.shadow.map, null);
assert.equal(light.shadow.mapPass, null);
assert.equal(light.shadow.needsUpdate, true);
assert.equal(renderer.shadowMap.needsUpdate, true);
assert.equal(light.parent, scene, 'Scene objects remain available for the next render');

// Suspending again before a render must not dispose the same targets twice.
releaseAvatarRenderBuffers(renderer, scene);
assert.equal(released, 2);
console.log('OK: hidden avatar render buffers are released without removing scene objects.');
