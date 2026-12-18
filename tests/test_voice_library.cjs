const readPageHtml = require('./page-fixture.cjs');
// Unified voice selection, background preparation and explicit cache cleanup.
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  { JSDOM } = require('jsdom');
const dom = new JSDOM(readPageHtml(), {
    url: 'http://127.0.0.1:8765',
    runScripts: 'outside-only',
  }),
  w = dom.window,
  d = w.document,
  el = (id) => d.getElementById(id);
const models = [
  {
    id: 'cs-old',
    name: 'Old voice',
    language: 'cs',
    installed: true,
    size_bytes: 63e6,
    model_card_url: 'https://example.test/old',
  },
  {
    id: 'cs-new',
    name: 'New voice',
    language: 'cs',
    installed: false,
    size_bytes: 63e6,
    model_card_url: 'https://example.test/new',
  },
  { id: 'en-profile', name: 'English', language: 'en', installed: true, size_bytes: 63e6 },
  {
    id: 'xtts:cs:ana',
    name: 'XTTS Ana',
    language: 'cs',
    engine: 'xtts',
    installed: false,
    size_bytes: 1.87e9,
  },
  {
    id: 'xtts:cs:barbora',
    name: 'XTTS Barbora',
    language: 'cs',
    engine: 'xtts',
    installed: false,
    size_bytes: 1.87e9,
  },
];
let state = { voices: models, operation: { phase: 'idle', message: '' } },
  reloads = 0,
  starts = 0,
  reject = false,
  flushed = false;
const requests = [],
  timers = new Map();
let timerId = 0;
w.setTimeout = (callback) => {
  timers.set(++timerId, callback);
  return timerId;
};
w.clearTimeout = (id) => timers.delete(id);
function options() {
  const selected = el('speechVoice').value;
  el('speechVoice').replaceChildren(
    ...models.filter((v) => v.language === 'cs').map((v) => new w.Option(v.name, v.id)),
  );
  if (selected) el('speechVoice').value = selected;
}
options();
el('speechVoice').value = 'cs-new';
w.HlasSettings = {
  csrf: 'token',
  beforeSend: async () => {
    flushed = true;
  },
  notify: () => {},
};
w.HlasSpeech = {
  reloadVoices: async () => {
    reloads++;
    options();
  },
};
w.fetch = async (path, options = {}) => {
  requests.push({ path, options });
  if (options.method) {
    assert.equal(options.headers['X-Local-Token'], 'token');
    const body = JSON.parse(options.body);
    if (path.endsWith('/ensure')) {
      const item = models.find((v) => v.id === body.id),
        key = item.engine === 'xtts' ? 'xtts' : item.id;
      if (!item.installed && state.operation.phase !== 'downloading') {
        starts++;
        state.operation = {
          phase: reject ? 'error' : 'downloading',
          voice_id: item.id,
          cache_key: key,
          received: 100,
          total: item.size_bytes,
          message: reject ? 'No disk space' : 'Downloading voice model…',
        };
      }
    } else if (path.endsWith('/clean')) {
      assert.equal(flushed, true, 'Flush the selected voice before determining unused models');
      for (const item of models)
        if (
          item.id !== body.id &&
          item.id !== 'en-profile' &&
          !(body.id.startsWith('xtts:') && item.engine === 'xtts')
        )
          item.installed = false;
      state.operation = { phase: 'done', message: 'Unused voice models removed.' };
    } else throw Error('Unexpected mutation ' + path);
  }
  return { ok: true, json: async () => structuredClone(state) };
};
const settle = async () => {
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
};
const tick = async () => {
  const callbacks = [...timers.values()];
  timers.clear();
  callbacks.forEach((fn) => fn());
  await settle();
};
function finish() {
  for (const item of models)
    if (
      item.id === state.operation.voice_id ||
      (state.operation.cache_key === 'xtts' && item.engine === 'xtts')
    )
      item.installed = true;
  state.operation = { phase: 'done', message: 'Voice model is ready.' };
}
(async () => {
  assert.equal(el('voiceLibraryModel'), null, 'There is no second voice selector');
  assert.equal(el('voiceLibraryUse'), null, 'There is no separate Use voice action');
  w.eval(fs.readFileSync('web/voice-library.js', 'utf8'));
  await settle();
  const first = w.HlasVoiceCache.ensureReady('cs-new'),
    same = w.HlasVoiceCache.ensureReady('cs-new');
  assert.equal(first, same, 'Concurrent callers share the preparation promise');
  await settle();
  assert.equal(starts, 1);
  assert.equal(el('voiceCacheProgress').hidden, false);
  assert.equal(el('voiceCacheClean').disabled, true);
  finish();
  await tick();
  await first;
  assert.equal(models[0].installed, true, 'Switching voices retains cached models');
  assert.equal(el('speechVoice').value, 'cs-new');
  assert.equal(el('voiceCacheProgress').hidden, true);
  const before = requests.length;
  await w.HlasVoiceCache.ensureReady('cs-new');
  assert.equal(requests.length, before, 'Ready models work without another download request');
  models[1].installed = false;
  reject = true;
  state.operation = { phase: 'idle' };
  await w.HlasVoiceCache.refresh();
  const error = await w.HlasVoiceCache.ensureReady('cs-new').catch((error) => error);
  assert.match(error.message, /No disk space/);
  assert.equal(el('voiceCacheRetry').hidden, false);
  assert.match(el('voiceCacheStatus').textContent, /No disk space/);
  reject = false;
  el('voiceCacheRetry').click();
  await settle();
  finish();
  await tick();
  assert.equal(models[1].installed, true);
  assert.equal(el('voiceCacheRetry').hidden, true);
  const controller = new w.AbortController();
  el('speechVoice').value = 'xtts:cs:barbora';
  const startBefore = starts;
  const cancelled = w.HlasVoiceCache.ensureReady('xtts:cs:ana', controller.signal).catch(
    (error) => error,
  );
  await settle();
  controller.abort();
  assert.equal((await cancelled).name, 'AbortError');
  const second = w.HlasVoiceCache.ensureReady('xtts:cs:barbora');
  await settle();
  assert.equal(starts - startBefore, 1, 'XTTS speakers share one model download');
  finish();
  await tick();
  await second;
  assert.ok(
    models.filter((v) => v.engine === 'xtts').every((v) => v.installed),
    'All XTTS voices become ready together',
  );
  w.dispatchEvent(new w.CustomEvent('hlas:speech-state', { detail: { busy: true } }));
  assert.equal(el('voiceCacheClean').disabled, true);
  w.dispatchEvent(new w.CustomEvent('hlas:speech-state', { detail: { busy: false } }));
  el('voiceCacheClean').click();
  await settle();
  assert.equal(el('speechVoice').value, 'xtts:cs:barbora');
  assert.equal(models[0].installed, false);
  assert.equal(models[2].installed, true, 'The other language profile remains cached');
  assert.ok(models.filter((v) => v.engine === 'xtts').every((v) => v.installed));
  assert.equal(requests.filter((r) => r.path.endsWith('/clean')).length, 1);
  assert.ok(
    !requests.some((r) => /\/(delete|refresh|download)$/.test(r.path)),
    'Ordinary voice changes never delete models or require catalog administration',
  );
  assert.ok(reloads >= 3);
  dom.window.close();
  console.log(
    'OK: single selector, coalesced downloads, shared XTTS, retained cache, retry, cancellation and protected cleanup.',
  );
})().catch((error) => {
  console.error(error);
  dom.window.close();
  process.exitCode = 1;
});
