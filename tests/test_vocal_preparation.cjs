const readPageHtml = require('./page-fixture.cjs');
// Voice selection drives serialized preparation; stale fetches never restore old clips.
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  { JSDOM } = require('jsdom');
const dom = new JSDOM(readPageHtml(), {
  url: 'http://127.0.0.1:8765',
  runScripts: 'outside-only',
});
const w = dom.window,
  d = w.document,
  el = (id) => d.getElementById(id);
el('speechVoice').replaceChildren(...['', 'a', 'b', 'c', 'd'].map((id) => new w.Option(id, id)));
el('speechVoice').value = 'a';
w.HlasSettings = { csrf: 'token', beforeSend: async () => {} };
w.HlasSpeech = { busy: false };
const clip = (voice) => ({ id: voice + ':laugh', kind: 'laughter', labels: { en: voice } });
const catalogs = new Map([['a', [clip('a')]]]),
  ensures = [],
  cancels = [],
  timers = new Map();
let nextTimer = 0,
  operation,
  releaseD;
w.setTimeout = (callback) => {
  timers.set(++nextTimer, callback);
  return nextTimer;
};
w.clearTimeout = (id) => timers.delete(id);
let changed = 0;
w.addEventListener('hlas:vocal-reactions', () => changed++);
w.fetch = async (path, options = {}) => {
  let payload;
  if (path.startsWith('/api/vocal-reactions?')) {
    const voice = new URL(path, w.location).searchParams.get('voice');
    if (voice === 'd')
      await new Promise((resolve) => {
        releaseD = resolve;
      });
    payload = { voice, clips: catalogs.get(voice) || [] };
  } else if (path === '/api/vocal-reactions/ensure') {
    const body = JSON.parse(options.body);
    ensures.push(body);
    operation = {
      voice: body.voice,
      phase: body.voice ? (catalogs.has(body.voice) ? 'ready' : 'loading') : 'idle',
      completed: 0,
      total: 3,
      revision: ensures.length,
    };
    payload = { operation };
  } else if (path === '/api/vocal-reactions/preparation') payload = { operation };
  else if (path === '/api/vocal-reactions/cancel') {
    const body = JSON.parse(options.body);
    cancels.push(body);
    operation = { ...operation, phase: 'cancelled' };
    payload = { operation };
  } else throw Error('Unexpected route: ' + path);
  return { ok: true, json: async () => structuredClone(payload) };
};
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
};
const select = async (value) => {
  el('speechVoice').value = value;
  el('speechVoice').dispatchEvent(new w.Event('change'));
  await settle();
};
const poll = async () => {
  const callbacks = [...timers.values()];
  timers.clear();
  callbacks.forEach((callback) => callback());
  await settle();
};
(async () => {
  w.eval(fs.readFileSync('web/vocal-reactions.js', 'utf8'));
  await settle();
  assert.equal(w.HlasVocalReactions.clips()[0].labels.en, 'a');
  assert.equal(timers.size, 0);
  await select('b');
  assert.equal(w.HlasVocalReactions.clips().length, 0, 'Clear the previous voice immediately');
  assert.equal(el('vocalReactionProgress').hidden, false);
  assert.equal(el('vocalReactionCancel').hidden, false);
  operation = { ...operation, phase: 'converting', completed: 2 };
  await poll();
  assert.match(el('vocalReactionStatus').textContent, /2\/3/);
  catalogs.set('b', [clip('b')]);
  operation = { ...operation, phase: 'ready' };
  await poll();
  assert.equal(w.HlasVocalReactions.clips()[0].labels.en, 'b');
  assert.equal(el('vocalReactionProgress').hidden, true);
  assert.ok(changed >= 4, 'Refresh event type choices after a set is ready');
  await select('c');
  el('vocalReactionCancel').click();
  await settle();
  assert.equal(cancels.at(-1).voice, 'c');
  assert.equal(cancels.at(-1).revision, operation.revision);
  assert.equal(el('vocalReactionRetry').hidden, false);
  assert.equal(timers.size, 0);
  el('vocalReactionRetry').click();
  await settle();
  assert.equal(ensures.at(-1).retry, true);
  w.dispatchEvent(new w.Event('hlas:stop-all'));
  await settle();
  assert.equal(cancels.length, 2, 'Stop all also stops background sound preparation');
  assert.equal(el('vocalReactionRetry').hidden, false);
  await select('d');
  assert.equal(typeof releaseD, 'function');
  await select('a');
  releaseD();
  await settle();
  assert.equal(w.HlasVocalReactions.clips()[0].labels.en, 'a');
  assert.equal(
    ensures.some((body) => body.voice === 'd'),
    false,
    'Ignore stale selections before starting a job',
  );
  assert.ok(
    ensures.every((body, index) => !index || body.selection >= ensures[index - 1].selection),
  );
  await select('');
  assert.equal(ensures.at(-1).voice, '');
  assert.equal(w.HlasVocalReactions.clips().length, 0);
  dom.window.close();
  console.log(
    'OK: cached sets, missing-set preparation, progress, cancellation, retry, stale replies and empty selection.',
  );
})().catch((error) => {
  console.error(error);
  dom.window.close();
  process.exitCode = 1;
});
