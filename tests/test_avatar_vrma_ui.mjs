import readPageHtml from './page-fixture.cjs';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { setupAnimationMenu } from '../web/avatar-animation-menu.mjs';
import { VRMAUI } from '../web/avatar-vrma-ui.mjs';
const dom = new JSDOM(readPageHtml(), { url: 'http://127.0.0.1:8765' }),
  w = dom.window,
  d = w.document;
w.HlasSettings = { csrf: 'token' };
setupAnimationMenu(d);
let systemRules = {},
  systemPlayed = 0;
let items = [],
  loaded = 0,
  played = 0,
  stopped = 0,
  smoothStop = false,
  invalid = false,
  exported = null,
  preparedUpload = null,
  preparedFilename = null,
  uploadedName = null,
  downloaded = null,
  revoked = false;
w.URL.createObjectURL = () => 'blob:test';
w.URL.revokeObjectURL = () => {
  revoked = true;
};
w.setTimeout = (callback) => {
  callback();
  return 1;
};
w.HTMLAnchorElement.prototype.click = function () {
  downloaded = this.download;
};
const fetch = async function (path, options = {}) {
  assert.equal(this, w, 'fetch needs the browser Window receiver');
  if (options.method) {
    assert.equal(options.headers['X-Local-Token'], 'token');
  }
  let result;
  if (path === '/api/settings') {
    if (options.method) systemRules = JSON.parse(options.body).values.systemAnimationRules;
    result = { values: { systemAnimationRules: systemRules } };
  } else if (path === '/api/animations') result = { items };
  else if (path.startsWith('/api/animations/upload?')) {
    uploadedName = new URL(path, 'http://localhost').searchParams.get('name');
    assert.equal(options.body, preparedUpload, 'Upload stores the prepared binary animation');
    items.push({ id: 'one', name: '<img onerror=evil>', url: '/file' });
    result = { id: 'one' };
  } else if (path === '/api/animations/update') {
    const body = JSON.parse(options.body);
    items[0] = {
      ...items[0],
      name: body.name,
      rules: {
        description: body.description,
        repeatCount: body.repeatCount ?? 1,
        heightOffsetCm: body.heightOffsetCm ?? null,
        danceBpm: body.danceBpm ?? null,
      },
    };
    result = { items };
  } else if (path === '/api/animations/delete') {
    items = [];
    result = { items };
  } else if (path === '/file') return { ok: true, arrayBuffer: async () => new ArrayBuffer(30) };
  else throw Error(path);
  return { ok: true, json: async () => result };
};
const ui = new VRMAUI({
  document: d,
  fetch,
  exportGesture: (kind) => {
    exported = kind;
    return new ArrayBuffer(30);
  },
  loadAnimation: async () => {
    loaded++;
    if (invalid) throw Error('bad VRMA');
    return { duration: 3 };
  },
  prepareUpload: (data, filename) => {
    preparedFilename = filename;
    preparedUpload = data.slice(0);
    return preparedUpload;
  },
  playAnimation: () => played++,
  playSystem: () => systemPlayed++,
  stopAnimation: (smooth) => {
    stopped++;
    smoothStop = smooth;
  },
});
await ui.start();
assert.equal(d.getElementById('vrmaExport'), null);
assert.equal(d.querySelector('[data-export-animation=bow]').disabled, true);
for (const event of ['music-start', 'music-stop'])
  assert.equal(
    d.querySelector('[data-event="' + event + '"]'),
    null,
    'Animation properties contain no event triggers',
  );
ui.setReady(true);
d.querySelector('[data-export-animation=bow]').click();
assert.equal(exported, 'bow');
assert.equal(downloaded, 'mika-bow.vrma');
assert.equal(revoked, true);
const input = d.getElementById('vrmaUpload');
Object.defineProperty(input, 'files', {
  configurable: true,
  value: [{ name: 'bow.vrma', size: 30, arrayBuffer: async () => new ArrayBuffer(30) }],
});
await ui.upload();
assert.equal(items.length, 1);
for (const event of ['music-start', 'music-stop'])
  assert.equal(
    d.querySelector('[data-animation-id=one] [data-event="' + event + '"]'),
    null,
    'Uploaded animation properties contain no event triggers',
  );
assert.equal(loaded, 1);
assert.equal(d.querySelector('#vrmaItems img'), null, 'Names are plain text');
await ui.play(items[0]);
assert.equal(played, 1);
const playButton = () => d.querySelector('[data-animation-id=one] [data-play-animation]');
assert.equal(playButton().getAttribute('aria-pressed'), 'true');
assert.equal(playButton().title, 'Stop');
await playButton().onclick();
assert.equal(stopped, 1);
assert.equal(smoothStop, true);
assert.equal(played, 1, 'Stop must not restart playback');
ui.setPlaying(null);
assert.equal(playButton().title, 'Play');
assert.equal(playButton().getAttribute('aria-pressed'), 'false');
await playButton().onclick();
assert.equal(played, 2);
assert.equal(playButton().title, 'Stop');
const currentEditor = d.querySelector('[data-animation-id=one] [name=name]');
currentEditor.value = 'Unsaved draft';
ui.setPlaying(null);
assert.equal(currentEditor.isConnected, true);
assert.equal(currentEditor.value, 'Unsaved draft', 'End notifications must preserve open settings');
assert.equal(playButton().title, 'Play');

const editor = d.querySelector('[data-animation-id=one] .vrma-rules');
for (const selector of [
  '[name=commands]',
  '[name=idleEnabled]',
  '[name=cooldown]',
  '[name=clickEnabled]',
  '[name=danceEnabled]',
  '[data-event]',
])
  assert.equal(
    editor.querySelector(selector),
    null,
    'Trigger settings belong exclusively to events',
  );
editor.querySelector('[name=name]').value = 'Custom clip';
editor.querySelector('[name=description]').value = 'Reference description';
editor.querySelector('[name=repeatCount]').value = '3';
editor.querySelector('[name=heightOffsetCm]').value = '10.4';
editor.querySelector('[name=danceBpm]').value = '126.5';
editor
  .querySelector('[name=heightOffsetCm]')
  .dispatchEvent(new w.Event('change', { bubbles: true }));
await ui.flush();
assert.equal(ui.items[0].rules.heightOffsetCm, 10.4);
assert.equal(ui.items[0].rules.repeatCount, 3);
assert.equal(ui.items[0].rules.danceBpm, 126.5);
assert.equal(
  ui.items[0].rules.danceEnabled,
  undefined,
  'Editing BPM does not assign the animation to an event',
);
const systemRow = d.querySelector('[data-animation-id=system-bow]');
assert.equal(systemRow.querySelectorAll('.vrma-icon').length, 3);
const systemRemove = systemRow.querySelector('[data-remove-animation]');
assert.equal(systemRemove.disabled, true);
assert.ok(systemRemove.querySelector('.ph-trash'));
assert.equal(systemRow.querySelector('[name=commands]'), null);
systemRow.querySelector('[name=intensity]').value = '2';
systemRow.querySelector('[name=heightOffsetCm]').value = '-5.5';
systemRow
  .querySelector('[name=heightOffsetCm]')
  .dispatchEvent(new w.Event('change', { bubbles: true }));
await ui.flush();
assert.equal(systemRules.bow.intensity, 2);
assert.equal(systemRules.bow.heightOffsetCm, -5.5);
assert.equal(
  systemRules.bow.commands,
  undefined,
  'Animation transport contains no historical triggers',
);
await ui.play(ui.systemItems.find((item) => item.kind === 'bow'));
assert.equal(systemPlayed, 1);
const before = JSON.stringify(ui.items);
await d.getElementById('resetSystemAnimations').onclick();
assert.equal(JSON.stringify(ui.items), before);
const originalLoader = ui.loadAnimation;
let finishLoading;
ui.cache.clear();
ui.loadAnimation = () =>
  new Promise((resolve) => {
    finishLoading = resolve;
  });
const playedBeforeStop = played,
  pendingPlay = ui.play(ui.items[0]);
for (let i = 0; i < 10 && !finishLoading; i++) await Promise.resolve();
ui.cancelPendingPlayback();
finishLoading({ duration: 3 });
assert.equal(
  await pendingPlay,
  false,
  'Stop invalidates a manually requested animation still loading',
);
assert.equal(played, playedBeforeStop);
ui.cache.clear();
finishLoading = null;
const musicPlay = ui.play(ui.items[0], { origin: 'music', automatic: true });
for (let i = 0; i < 10 && !finishLoading; i++) await Promise.resolve();
ui.cancelPendingPlayback();
finishLoading({ duration: 3 });
assert.equal(await musicPlay, true, 'Stop preserves pending music animation playback');
ui.loadAnimation = originalLoader;
invalid = true;
await ui.upload();
assert.equal(items.length, 1);
await ui.remove(items[0]);
assert.equal(items.length, 0);
invalid = false;
Object.defineProperty(input, 'files', {
  configurable: true,
  value: [{ name: 'Cutesy.VROIDPOSE', size: 30, arrayBuffer: async () => new ArrayBuffer(30) }],
});
await ui.upload();
assert.equal(items.length, 1);
assert.equal(uploadedName, 'Cutesy.vrma', 'Converted poses use the binary library filename');
assert.equal(input.accept, '.fbx,.vroidpose,.vrma');
await ui.remove(items[0]);
Object.defineProperty(input, 'files', {
  configurable: true,
  value: [
    { name: 'Jump.FBX', size: 24 * 1024 * 1024, arrayBuffer: async () => new ArrayBuffer(30) },
  ],
});
await ui.upload();
assert.equal(items.length, 1);
assert.equal(preparedFilename, 'Jump.FBX');
assert.equal(uploadedName, 'Jump.vrma');
await ui.remove(items[0]);
Object.defineProperty(input, 'files', {
  configurable: true,
  value: [
    {
      name: 'Large.fbx',
      size: 32 * 1024 * 1024 + 1,
      arrayBuffer: async () => assert.fail('Oversized FBX must not be read'),
    },
  ],
});
await ui.upload();
assert.equal(items.length, 0);
assert.match(d.getElementById('vrmaStatus').textContent, /Mixamo FBX file up to 32 MiB/);
Object.defineProperty(input, 'files', {
  configurable: true,
  value: [{ name: 'invalid.exe', size: 30, arrayBuffer: async () => new ArrayBuffer(30) }],
});
await ui.upload();
assert.equal(items.length, 0, 'Other formats are rejected before upload');
assert.match(d.getElementById('vrmaStatus').textContent, /Select \.fbx, \.vroidpose, or \.vrma/);
ui.items = [
  {
    id: 'builtin-sample',
    name: 'Bundled sample',
    url: '/assets/animations/sample.vrma',
    builtin: true,
    rules: { repeatCount: 1, heightOffsetCm: null, danceBpm: null, description: '' },
  },
];
ui.render();
const bundledRow = d.querySelector('[data-animation-id="builtin-sample"]');
assert.equal(bundledRow.querySelector('[data-remove-animation]').disabled, true);
ui.syncRows();
assert.equal(systemRemove.disabled, true);
assert.equal(bundledRow.querySelector('[data-remove-animation]').disabled, true);
assert.ok([...bundledRow.querySelectorAll('input,textarea,select')].every((node) => node.disabled));
await ui.play(ui.items[0]);
assert.equal(played > playedBeforeStop, true);
dom.window.close();
console.log(
  'OK: animation property editor, trigger removal, upload/export, clean transport and playback.',
);
