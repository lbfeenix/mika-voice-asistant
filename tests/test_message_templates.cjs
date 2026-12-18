const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  { JSDOM } = require('jsdom');
const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')),
  settle = async () => {
    for (let i = 0; i < 12; i++) await new Promise((resolve) => setImmediate(resolve));
  };

(async () => {
  const dom = new JSDOM(readPageHtml(), {
      url: 'http://localhost:8765',
      runScripts: 'outside-only',
    }),
    w = dom.window,
    el = (id) => w.document.getElementById(id);
  let config = { values: {} },
    state = { phase: 'idle', total: 0, completed: 0, canUndo: false },
    poll = null;
  const requests = [],
    timeout = w.setTimeout.bind(w);
  w.setTimeout = (callback, delay, ...args) => {
    if (delay === 1000) {
      poll = callback;
      return 100000;
    }
    return timeout(callback, delay, ...args);
  };
  w.structuredClone = structuredClone;
  let spoken = null;
  w.HlasSpeech = {
    busy: false,
    stopRemark() {},
    previewRemark(options) {
      spoken = options;
      return true;
    },
  };
  w.fetch = async (path, options = {}) => {
    if (path.startsWith('/locales/'))
      return { ok: true, json: async () => JSON.parse(fs.readFileSync('web' + path, 'utf8')) };
    if (path === '/api/settings/translation') {
      if (options.method) {
        const body = JSON.parse(options.body);
        requests.push(body);
        assert.equal(options.headers['X-Local-Token'], 'test');
        if (body.action === 'start') state = { phase: 'running', total: 10, completed: 0 };
      }
      return { ok: true, json: async () => structuredClone(state) };
    }
    assert.equal(path, '/api/settings');
    if (options.method) config.values = { ...config.values, ...JSON.parse(options.body).values };
    return {
      ok: true,
      json: async () => ({
        ...structuredClone(config),
        defaults: structuredClone(defaults.settings),
        deviceDefaults: defaults.device,
        csrf: 'test',
      }),
    };
  };
  w.eval(fs.readFileSync('web/i18n.js', 'utf8'));
  await w.HlasI18n.ready;
  w.eval(fs.readFileSync('web/message-format.js', 'utf8'));
  w.eval(fs.readFileSync('web/settings.js', 'utf8'));
  await w.HlasSettings.ready;
  const template =
    '{assistantGender, select, female {Jsem připravená.} male {Jsem připravený.} other {Můžeme začít.}}';
  assert.equal(w.HlasMessageFormat.format(template), 'Jsem připravená.');
  for (const id of ['assistantGender', 'profileGender'])
    assert.deepEqual(Array.from(el(id).options, (option) => option.value).sort(), [
      'feminine',
      'masculine',
    ]);
  changeGenderChecks();
  function changeGenderChecks() {
    const settings = { get: (key) => (key === 'assistantGender' ? 'masculine' : 'feminine') };
    assert.equal(w.HlasMessageFormat.format(template, {}, settings), 'Jsem připravený.');
  }
  const change = (id, value) => {
    el(id).value = value;
    el(id).dispatchEvent(new w.Event('change', { bubbles: true }));
  };
  change('assistantGender', 'feminine');
  assert.equal(w.HlasMessageFormat.format(template), 'Jsem připravená.');
  assert.equal(
    w.HlasMessageFormat.format("It's '{user}' and ''{user}''.", { user: '{opaque}' }),
    "It's {user} and '{opaque}'.",
  );
  assert.throws(() => w.HlasMessageFormat.parse('{userGender, select, female {Hi}}'));
  assert.throws(() => w.HlasMessageFormat.parse('{count, plural, other {Hi}}'));
  w.eval(fs.readFileSync('web/remarks-scheduler.js', 'utf8'));
  w.eval(fs.readFileSync('web/remarks.js', 'utf8'));
  const { mountReactions } = await import('../web/reactions.mjs');
  const reactions = mountReactions(w.document, w);
  const wake = reactions.library.find((item) => item.event === 'wake'),
    response = el('reactionItems').querySelector(
      `[data-event-id="${wake.id}"] [data-field="text-cs"]`,
    );
  response.value = template;
  assert.equal(reactions.match(wake.phrases.en[0]), null);
  response.dispatchEvent(new w.Event('input', { bubbles: true }));
  await reactions.flush();
  reactions.run('wake', { preview: true });
  assert.equal(spoken.text, 'Jsem připravená.', 'Speech receives the evaluated template');
  spoken.onPlay();
  spoken.onEnd();
  assert.equal(el('newRemarkCs').hidden, false);
  assert.equal(el('newRemarkEn').hidden, true);
  el('newRemarkCs').value = template;
  el('newRemarkCs').dispatchEvent(new w.Event('input'));
  assert.equal(el('newRemarkCs').nextElementSibling.textContent, 'Jsem připravená.');
  await el('addRemark').onclick();
  const remark = config.values.remarkLibrary.at(-1);
  assert.equal(remark.text.cs, template);
  assert.equal(remark.text.en, '', 'A second translation is not required to save a remark');
  assert.equal(el('remarkText').textContent, 'Jsem připravená.');
  change('communicationLanguage', 'en');
  assert.equal(reactions.match(wake.phrases.cs[0]), null);
  assert.ok(reactions.match(wake.phrases.en[0]));
  const englishPhrases = el('reactionItems').querySelector(
    `[data-event-id="${wake.id}"] [data-field="phrases-en"]`,
  );
  englishPhrases.value = '';
  englishPhrases.dispatchEvent(new w.Event('input', { bubbles: true }));
  await reactions.flush();
  assert.ok(
    !reactions.availableIds().includes(wake.id),
    'An empty current-language phrase list disables its model action',
  );
  change('communicationLanguage', 'cs');
  assert.ok(reactions.availableIds().includes(wake.id));
  change('communicationLanguage', 'en');
  assert.equal(el('newRemarkCs').hidden, true);
  assert.equal(el('newRemarkEn').hidden, false);
  assert.equal(el('remarkText').textContent, '', 'An empty language must remain silent');
  assert.equal(el('previewRemark').disabled, true);
  for (const node of el('reactionItems').querySelectorAll('[data-field^="text-"]')) {
    const eventId = node.closest('[data-event-id]').dataset.eventId;
    const usesGeneratedText = ['daily-briefing', 'knowledge-changed'].includes(eventId);
    assert.equal(
      node.parentElement.hidden,
      usesGeneratedText || !node.dataset.field.endsWith('-en'),
    );
  }
  el('chatModel').add(new w.Option('Test', 'test-model'));
  el('chatModel').value = 'test-model';
  w.eval(fs.readFileSync('web/message-translation.js', 'utf8'));
  await settle();
  assert.match(el('regenerateLanguages').textContent, /Přegenerovat/);
  assert.match(el('languageGenerationStatus').textContent, /Zdrojové texty/);
  assert.equal(el('jarvisMotionRepliesCs').hidden, true);
  assert.equal(el('jarvisMotionRepliesEn').hidden, false);
  assert.equal(requests.length, 0, 'Changing language and gender must never generate translations');
  await el('regenerateLanguages').onclick();
  assert.deepEqual(requests, [{ action: 'start', source: 'en', model: 'test-model' }]);
  assert.equal(el('regenerateLanguages').disabled, true);
  assert.equal(el('reactionItems').inert, true);
  state = { phase: 'running', stage: 'repairing', total: 10, completed: 10 };
  await poll();
  assert.match(el('languageGenerationStatus').textContent, /Opravuji kolize/);
  state = { phase: 'running', stage: 'checking', total: 10, completed: 10 };
  await poll();
  assert.match(el('languageGenerationStatus').textContent, /Kontroluji a ukládám/);
  config.values.jarvisMotionRepliesCs = 'Hotovo.';
  state = {
    phase: 'completed',
    total: 10,
    completed: 10,
    canUndo: true,
    usage: [{ total_tokens: 42 }],
    mergedPhrases: 1,
    resumedItems: 3,
  };
  await poll();
  assert.equal(el('regenerateLanguages').disabled, false);
  assert.equal(el('reactionItems').inert, false);
  assert.equal(w.HlasSettings.get('jarvisMotionRepliesCs'), 'Hotovo.');
  assert.equal(el('undoLanguageGeneration').disabled, false);
  assert.match(el('languageGenerationStatus').textContent, /42/);
  assert.match(el('languageGenerationStatus').textContent, /Sloučené shodné varianty povelů: 1/);
  assert.match(el('languageGenerationStatus').textContent, /Znovu použité hotové položky: 3/);
  const conflicting = reactions.library.slice(0, 2);
  state = {
    phase: 'error',
    total: 10,
    completed: 10,
    error: 'Translated trigger phrases still conflict. No texts were saved.',
    conflicts: [{ eventIds: conflicting.map((item) => item.id), phrase: 'same command' }],
  };
  await poll();
  assert.equal(el('languageGenerationStatus').classList.contains('error'), true);
  for (const item of conflicting)
    assert.ok(el('languageGenerationStatus').textContent.includes(reactions.label(item)));
  el('newRemarkEn').value = 'Unsaved draft';
  await el('regenerateLanguages').onclick();
  assert.equal(requests.length, 1, 'Unsaved remarks block generation without losing the draft');
  assert.equal(el('newRemarkEn').value, 'Unsaved draft');
  dom.window.close();
  console.log(
    'OK: ICU gender selection, escaping, single-language editors, explicit generation, reload, usage and draft protection.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
