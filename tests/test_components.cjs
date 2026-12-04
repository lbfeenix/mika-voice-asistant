const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

(async () => {
  const dom = new JSDOM(readPageHtml(), {
    url: 'http://127.0.0.1:8765/',
    runScripts: 'outside-only',
  });
  const w = dom.window,
    d = w.document;
  let translations = JSON.parse(fs.readFileSync('web/locales/cs.json', 'utf8'));
  w.HlasI18n = { t: (text) => translations[text] || text };
  w.HlasSettings = { get: () => 'cs', beforeSend: async () => {}, csrf: 'token' };
  let reloads = 0;
  w.HlasSpeech = {
    reloadVoices: () => {
      reloads++;
    },
  };
  const calls = [],
    timers = [];
  w.setTimeout = (callback) => {
    timers.push(callback);
    return timers.length;
  };
  w.clearTimeout = () => {};
  let phase = 'idle',
    fail = false,
    confirm = false;
  w.confirm = () => confirm;
  const components = JSON.parse(fs.readFileSync('data/components.json', 'utf8')).components.map(
    (item) => ({
      ...item,
      runtimeReady: false,
      modelReady: false,
      present: item.id === 'xtts',
      manageable: true,
      modelsRemovable: true,
      sizes: {
        runtime: { fileBytes: 0, allocatedBytes: 0 },
        models: { fileBytes: 100 },
        installerCache: { fileBytes: 100 },
      },
    }),
  );
  w.fetch = async (path, options = {}) => {
    calls.push({ path, options });
    if (options.method) {
      if (fail)
        return {
          ok: false,
          json: async () => ({ error: 'Not enough free disk space for this component.' }),
        };
      phase = 'queued';
    }
    return {
      ok: true,
      json: async () => ({
        components,
        freeBytes: 100 * 1024 ** 3,
        piperModels: { fileBytes: 100 },
        sharedInstallerCache: { fileBytes: 100 },
        operation: {
          phase,
          component: 'stt',
          message: phase === 'done' ? 'Component installed.' : '',
          log: phase === 'queued' ? '<img src=x onerror=alert(1)>' : '',
          received: 0,
          total: 0,
        },
      }),
    };
  };
  const settle = async () => {
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
  };
  w.eval(fs.readFileSync('web/components.js', 'utf8'));
  assert.equal(calls.length, 0, 'Closed settings do not scan component directories.');
  const panel = d.getElementById('componentPanel');
  d.getElementById('conversationSettings').open = true;
  panel.open = true;
  panel.dispatchEvent(new w.Event('toggle'));
  await settle();
  const componentLabels = () =>
    [...d.querySelectorAll('.component-item > legend')].map((legend) => legend.textContent);
  assert.deepEqual(componentLabels(), [
    'Přepis řeči na text (STT) - Whisper',
    'Hlas odpovědi (TTS) - XTTS',
    'Hlasové projevy - CosyVoice',
  ]);
  const actionLabels = () =>
    [
      ...new Set(
        [...d.querySelectorAll('.component-actions button')].map((button) => button.textContent),
      ),
    ].sort();
  assert.deepEqual(actionLabels(), [
    'Nainstalovat',
    'Odinstalovat',
    'Odstranit modely',
    'Přeinstalovat',
    'Smazat cache',
  ]);
  for (const [buttonId, hintId] of [
    ['componentPiperClean', 'componentPiperModels'],
    ['componentSharedCacheClean', 'componentSharedCache'],
  ]) {
    const column = d.getElementById(buttonId).parentElement;
    assert.ok(column.parentElement.matches('.component-cleanup'));
    assert.equal(column.querySelector('.hint').id, hintId);
    assert.equal(column.querySelectorAll('button').length, 1);
  }
  const install = () => d.querySelector('.component-actions button');
  fail = true;
  install().click();
  await settle();
  assert.match(d.getElementById('componentStatus').textContent, /dostatek volného místa/);
  assert.equal(install().disabled, false);
  fail = false;
  install().click();
  await settle();
  const post = calls.findLast((call) => call.options.method);
  assert.equal(post.options.headers['X-Local-Token'], 'token');
  assert.deepEqual(JSON.parse(post.options.body), { component: 'stt', action: 'install' });
  assert.ok(
    [...d.querySelectorAll('.component-actions button')].every((button) => button.disabled),
  );
  assert.equal(d.getElementById('componentProgress').hidden, false);
  assert.equal(d.getElementById('componentProgress').hasAttribute('value'), false);
  assert.equal(
    d.querySelector('#componentLog img'),
    null,
    'Installer output is rendered as plain text.',
  );
  assert.match(d.getElementById('componentLog').textContent, /<img/);
  phase = 'done';
  await timers.at(-1)();
  await settle();
  assert.match(d.getElementById('componentStatus').textContent, /nainstalovaná/);
  assert.equal(d.getElementById('componentProgress').hidden, true);
  assert.equal(reloads, 1);
  const remove = [...d.querySelectorAll('.component-item:first-child button')].find(
    (button) => button.textContent === 'Odstranit modely',
  );
  const postCount = () => calls.filter(({ options }) => options.method).length;
  const before = postCount();
  remove.click();
  assert.equal(postCount(), before);
  confirm = true;
  remove.click();
  await settle();
  assert.deepEqual(JSON.parse(calls.findLast((call) => call.options.method).options.body), {
    component: 'stt',
    action: 'remove-models',
  });
  phase = 'done';
  await timers.at(-1)();
  await settle();
  d.getElementById('componentSharedCacheClean').click();
  await settle();
  assert.deepEqual(JSON.parse(calls.findLast((call) => call.options.method).options.body), {
    component: 'shared',
    action: 'clear-cache',
  });
  const englishLabels = [
    'Speech-to-text (STT) - Whisper',
    'Response voice (TTS) - XTTS',
    'Vocal expressions - CosyVoice',
  ];
  assert.deepEqual(
    components.map((component) => component.name),
    englishLabels,
  );
  translations = JSON.parse(fs.readFileSync('web/locales/en.json', 'utf8'));
  w.dispatchEvent(new w.Event('hlas:ui-language'));
  assert.deepEqual(componentLabels(), englishLabels);
  assert.deepEqual(actionLabels(), [
    'Clear cache',
    'Install',
    'Reinstall',
    'Remove models',
    'Uninstall',
  ]);
  w.dispatchEvent(new w.Event('pagehide'));
  dom.window.close();
  console.log(
    'OK: optional component controls handle progress, retry, localization and safe logs.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
