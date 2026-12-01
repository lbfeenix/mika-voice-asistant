const readPageHtml = require('./page-fixture.cjs');
// A real dropdown change drives model preparation through the shared cache UI.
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
    id: 'cs-ready',
    name: 'Cached voice',
    engine: 'piper',
    language: 'cs',
    installed: true,
    size_bytes: 63e6,
  },
  {
    id: 'cs-missing',
    name: 'New voice',
    engine: 'piper',
    language: 'cs',
    installed: false,
    size_bytes: 64e6,
  },
];
let operation = { phase: 'idle' },
  saved = 'cs-ready';
const calls = [],
  timers = new Map();
let nextTimer = 0;
w.setTimeout = (callback) => {
  timers.set(++nextTimer, callback);
  return nextTimer;
};
w.clearTimeout = (id) => timers.delete(id);
w.SpeechChunks = require('../web/speech-chunks.js');
const cs = JSON.parse(fs.readFileSync('web/locales/cs.json', 'utf8'));
w.HlasI18n = { t: (text) => cs[text] || text };
w.HlasSettings = {
  csrf: 'token',
  get: () => undefined,
  restoreSelect: () => {
    if ([...el('speechVoice').options].some((o) => o.value === saved))
      el('speechVoice').value = saved;
  },
  beforeSend: async () => {},
  notify: () => {},
};
el('speechVoice').addEventListener('change', () => {
  saved = el('speechVoice').value;
});
w.fetch = async (path, options = {}) => {
  calls.push({ path, options });
  let payload = {};
  if (path === '/api/speech/voices') payload = { voices: models };
  else if (path === '/api/speech/cache') payload = { voices: models, operation };
  else if (path === '/api/app') payload = { csrf: 'token' };
  else if (path === '/api/speech/prepare') payload = { load_seconds: 0 };
  else if (path === '/api/speech/ensure') {
    const body = JSON.parse(options.body);
    assert.equal(body.id, 'cs-missing');
    operation = {
      phase: 'downloading',
      cache_key: body.id,
      voice_id: body.id,
      received: 100,
      total: 64e6,
      message: 'Downloading voice model…',
    };
    payload = { voices: models, operation };
  } else throw Error('Unexpected route: ' + path);
  return { ok: true, json: async () => structuredClone(payload) };
};
const settle = async () => {
  for (let i = 0; i < 15; i++) await new Promise((resolve) => setImmediate(resolve));
};
(async () => {
  el('communicationLanguage').value = 'cs';
  el('speechEnabled').checked = false;
  w.eval(fs.readFileSync('web/speech.js', 'utf8'));
  await settle();
  w.eval(fs.readFileSync('web/voice-library.js', 'utf8'));
  await settle();
  assert.equal(el('speechVoice').options.length, 2);
  assert.ok(!calls.some((call) => call.path === '/api/speech/prepare'));
  assert.equal(el('speechSettings').children[1], el('speechEnabled').closest('label'));
  el('speechEnabled').checked = true;
  el('speechEnabled').dispatchEvent(new w.Event('change'));
  await settle();
  assert.ok(
    calls.some(
      (call) =>
        call.path === '/api/speech/prepare' && JSON.parse(call.options.body).voice === 'cs-ready',
    ),
  );
  assert.match(el('speechVoice').options[1].textContent, /Stáhnout model.*64\.0 MB/);
  el('speechVoice').value = 'cs-missing';
  el('speechVoice').dispatchEvent(new w.Event('change'));
  await settle();
  assert.equal(saved, 'cs-missing');
  assert.equal(el('voiceSample').disabled, true);
  assert.equal(
    el('speechVoice').disabled,
    false,
    'A background download does not lock the voice selector',
  );
  assert.equal(
    calls.filter((call) => call.path === '/api/speech/ensure').length,
    1,
    'Selection alone starts one download',
  );
  models[1].installed = true;
  operation = { phase: 'done', message: 'Voice model is ready.' };
  const callbacks = [...timers.values()];
  timers.clear();
  callbacks.forEach((callback) => callback());
  await settle();
  assert.equal(el('speechVoice').value, 'cs-missing');
  assert.equal(saved, 'cs-missing');
  assert.equal(el('voiceSample').disabled, false);
  assert.match(el('speechVoice').selectedOptions[0].textContent, /Připravený/);
  assert.ok(
    calls.some(
      (call) =>
        call.path === '/api/speech/prepare' && JSON.parse(call.options.body).voice === 'cs-missing',
    ),
  );
  const downloads = calls.filter((call) => call.path === '/api/speech/ensure').length;
  el('speechVoice').value = 'cs-ready';
  el('speechVoice').dispatchEvent(new w.Event('change'));
  await settle();
  assert.equal(calls.filter((call) => call.path === '/api/speech/ensure').length, downloads);
  assert.ok(
    models.every((voice) => voice.installed),
    'Returning to a cached voice never deletes another model',
  );
  assert.ok(!calls.some((call) => /\/(delete|clean)$/.test(call.path)));
  saved = '';
  w.HlasSettings.get = (key) => (key === 'speechVoice' ? '' : undefined);
  w.HlasSettings.has = (key) => key === 'speechVoice';
  await w.HlasSpeech.reloadVoices();
  await settle();
  assert.equal(el('speechVoice').value, '', 'An explicitly empty preference remains empty');
  assert.equal(
    el('speechVoice').disabled,
    false,
    'An empty preference still allows choosing a voice',
  );
  assert.equal(el('voiceSample').disabled, true);
  models.forEach((voice) => {
    voice.installed = false;
  });
  w.HlasSettings.has = () => false;
  await w.HlasSpeech.reloadVoices();
  await settle();
  assert.equal(
    el('speechVoice').value,
    '',
    'An uncached default voice is not downloaded merely by opening the page',
  );
  assert.equal(calls.filter((call) => call.path === '/api/speech/ensure').length, downloads);
  dom.window.close();
  console.log(
    'OK: selecting an uninstalled voice automatically downloads, preserves selection and enables playback when ready.',
  );
})().catch((error) => {
  console.error(error);
  dom.window.close();
  process.exitCode = 1;
});
