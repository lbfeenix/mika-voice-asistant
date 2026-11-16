import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Scene } from 'three';
import { AvatarLighting } from '../web/avatar-lighting.mjs';

const profiles = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings
  .avatarLightingProfiles;
const scene = new Scene(),
  lighting = new AvatarLighting(scene);
lighting.apply(profiles, 'original');
assert.equal(lighting.group.children.length, 2);
const [ambient, key] = lighting.group.children;
assert.equal(ambient.intensity, 2);
assert.equal(key.intensity, 2.2);
assert.deepEqual(key.position.toArray(), [1, 2, 3]);
let disposed = 0;
key.addEventListener('dispose', () => disposed++);
lighting.apply(profiles, 'dimensional');
assert.equal(disposed, 1);
assert.equal(lighting.group.children.length, 3);
assert.ok(lighting.group.children[0].intensity < ambient.intensity);
assert.equal(scene.children.length, 1, 'Switching must not accumulate scene lights');
lighting.apply([{ id: 'custom', lights: [] }], 'custom');
assert.equal(lighting.group.children.length, 0, 'Explicitly empty lights remain empty');
lighting.apply(profiles, 'removed');
assert.equal(
  lighting.group.children.length,
  0,
  'Removed profiles must not silently restore defaults',
);
console.log(
  'OK: preserved original lights, dimensional profile, repeated switching and explicit empty profiles.',
);

lighting.apply(profiles, 'dimensional', 1);
const base = lighting.group.children.map((light) => light.intensity);
lighting.setBrightness(1.5);
assert.deepEqual(
  lighting.group.children.map((light) => light.intensity),
  base.map((value) => value * 1.5),
);
lighting.setBrightness(0.25);
lighting.setBrightness(1);
assert.deepEqual(
  lighting.group.children.map((light) => light.intensity),
  base,
  'Brightness must not accumulate between slider updates',
);
console.log('OK: shared brightness preserves light ratios and exact baseline.');
