import readPageHtml from './page-fixture.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { Scene } from 'three';
import { AvatarGround } from '../web/avatar-ground.mjs';
import { AvatarGroundUI } from '../web/avatar-ground-ui.mjs';

const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8'));
const identifier = 'a'.repeat(32);
const second = 'b'.repeat(32);
const values = { avatarGround: 'custom', avatarGroundModel: identifier };
let items = [{ id: identifier, name: 'First.glb' }];
const dom = new JSDOM(readPageHtml(), {
  url: 'http://127.0.0.1:8765',
  runScripts: 'outside-only',
});
const w = dom.window;
const el = (id) => w.document.getElementById(id);

function modelBuffer() {
  const positions = new Float32Array([-1, 3, -1, 0, 3, 1, 1, 3, -1]);
  const json = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: positions.byteLength }],
    bufferViews: [{ buffer: 0, byteLength: positions.byteLength }],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 3,
        type: 'VEC3',
        min: [-1, 3, -1],
        max: [1, 3, 1],
      },
    ],
  });
  const encoded = Buffer.from(json + ' '.repeat((4 - (json.length % 4)) % 4));
  const data = Buffer.alloc(28 + encoded.length + positions.byteLength);
  data.write('glTF');
  data.writeUInt32LE(2, 4);
  data.writeUInt32LE(data.length, 8);
  data.writeUInt32LE(encoded.length, 12);
  data.writeUInt32LE(0x4e4f534a, 16);
  encoded.copy(data, 20);
  data.writeUInt32LE(positions.byteLength, 20 + encoded.length);
  data.writeUInt32LE(0x004e4942, 24 + encoded.length);
  Buffer.from(positions.buffer).copy(data, 28 + encoded.length);
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
}

let blocked = null;
let release;
w.fetch = async (path, options = {}) => {
  if (path === '/api/settings') {
    if (options.method) Object.assign(values, JSON.parse(options.body).values);
    return {
      ok: true,
      json: async () => ({
        values,
        defaults: defaults.settings,
        deviceDefaults: defaults.device,
        csrf: 'token',
      }),
    };
  }
  if (options.method) assert.equal(options.headers['X-Local-Token'], 'token');
  if (path === '/api/ground') return { ok: true, json: async () => ({ items }) };
  if (path.startsWith('/api/ground/model?id=')) {
    if (blocked) await blocked;
    return { ok: true, arrayBuffer: async () => modelBuffer() };
  }
  if (path.startsWith('/api/ground/upload?name=')) {
    items.push({ id: second, name: options.body.name });
    return { ok: true, json: async () => ({ id: second }) };
  }
  if (path === '/api/ground/delete') {
    const selected = JSON.parse(options.body).id;
    items = items.filter((item) => item.id !== selected);
    return { ok: true, json: async () => ({ items }) };
  }
  throw new Error('Unexpected request: ' + path);
};
w.eval(fs.readFileSync('web/settings.js', 'utf8'));
await w.HlasSettings.ready;
const ground = new AvatarGround(new Scene(), defaults.settings.avatarGroundAppearance);
ground.setHeight(1.7);
const ui = new AvatarGroundUI({
  document: w.document,
  fetch: w.fetch,
  ground,
  update: () => ground.setMode(el('avatarGround').value),
});
await ui.start();
assert.equal(
  ui.loaded,
  identifier,
  'A persisted model loads on startup through the real GLTF loader',
);
assert.equal(ground.custom.visible, true);
assert.equal(el('avatarGroundCustom').hidden, false);
assert.equal(el('avatarGroundColor').disabled, true);
assert.equal(
  el('avatarGround').parentElement.parentElement,
  el('avatarGroundColor').parentElement.parentElement,
);
ui.select('avatarGround', 'floor');
assert.equal(ground.custom.visible, false);
assert.equal(ground.floor.visible, true);
assert.equal(el('avatarGroundCustom').hidden, true);
assert.equal(el('avatarGroundColor').disabled, false);
el('avatarGroundColor').value = '#2468ac';
el('avatarGroundColor').dispatchEvent(new w.Event('input'));
await w.HlasSettings.flush();
assert.equal(values.avatarGroundColor, '#2468ac');
assert.equal(ground.floor.material.color.getHexString(), '2468ac');

Object.defineProperty(el('avatarGroundUpload'), 'files', {
  configurable: true,
  value: [{ name: 'Second.glb', size: 128 }],
});
await ui.upload();
for (let attempt = 0; attempt < 100 && ui.pending; attempt++) await new Promise(setImmediate);
assert.equal(ui.pending, '');
await w.HlasSettings.flush();
assert.equal(ui.loaded, second);
assert.equal(values.avatarGroundModel, second);
assert.equal(values.avatarGround, 'custom');
el('avatarGroundScale').value = '2';
el('avatarGroundScale').dispatchEvent(new w.Event('change'));
assert.equal(ground.transform.scale, 2);
let confirmed = false;
w.confirm = () => {
  confirmed = true;
  return true;
};
await ui.remove();
await w.HlasSettings.flush();
assert.equal(confirmed, true);
assert.equal(ground.custom, null);
assert.equal(values.avatarGround, 'none');
assert.equal(values.avatarGroundModel, '');
assert.equal(items.length, 1);

blocked = new Promise((resolve) => (release = resolve));
ui.select('avatarGroundModel', identifier);
ui.select('avatarGround', 'custom');
assert.equal(ui.pending, identifier);
ui.select('avatarGround', 'none');
release();
await new Promise(setImmediate);
await new Promise(setImmediate);
assert.equal(ground.custom, null, 'A late model response cannot restore a disabled support');
blocked = null;
items.push({ id: 'builtin-sample', name: 'Bundled pedestal', builtin: true });
await ui.refresh();
ui.select('avatarGroundModel', 'builtin-sample');
ui.select('avatarGround', 'custom');
for (let attempt = 0; attempt < 100 && ui.pending; attempt++) await new Promise(setImmediate);
assert.equal(ui.loaded, 'builtin-sample');
assert.equal(ground.custom.visible, true);
assert.equal(el('avatarGroundDelete').disabled, true);
confirmed = false;
await ui.remove();
assert.equal(confirmed, false, 'Bundled pedestals cannot enter the deletion flow');
assert.equal(
  items.some((item) => item.id === 'builtin-sample'),
  true,
);
await w.HlasSettings.flush();
ui.dispose();
ground.dispose();
w.close();
console.log(
  'OK: custom ground startup, upload, selection, color, transforms, deletion and stale loads.',
);
