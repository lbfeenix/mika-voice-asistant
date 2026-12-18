const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  { JSDOM } = require('jsdom');
const distribution = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8'));
const html = readPageHtml();
const schema = Object.fromEntries(
  [
    ['resourceEnterSeconds', 0, 120, 'Automatic resource saving'],
    ['resourceResumeSeconds', 0, 600, 'Automatic resource saving'],
    ['resourceGpuPercent', 1, 100, 'Automatic resource saving'],
    ['resourceCpuPercent', 1, 100, 'Automatic resource saving'],
    ['resourceMinFreeVramMiB', 0, 65536, 'Automatic resource saving'],
    ['contextMaxMessages', 0, 2000, 'Conversation context and backups'],
    ['conversationIdleMinutes', 0, 43200, 'Conversations'],
    ['backupRetentionCount', 1, 365, 'Conversation context and backups'],
    ['speechBufferTotal', 1, 32, 'Speech playback'],
    ['speechBufferPerAnswer', 1, 16, 'Speech playback'],
    ['locationHighAccuracy', null, null, 'Browser location'],
    ['chatTimeoutSeconds', 5, 600, 'Network timeouts'],
    ['homeTimeoutSeconds', 1, 120, 'Network timeouts'],
    ['attachmentMaxFileMiB', 1, 20, 'Attachments'],
    ['attachmentMaxTotalMiB', 1, 50, 'Attachments'],
    ['contextAttachmentMiB', 1, 100, 'Attachments'],
  ].map(([key, min, max, group]) => [key, { min, max, group, label: key, help: 'Allowed range' }]),
);
let config = { values: {} },
  reject = false;
async function page(conversation = false, earlyView = false) {
  const dom = new JSDOM(html, { url: 'http://localhost:8765', runScripts: 'outside-only' }),
    w = dom.window;
  w.fetch = async (path, options = {}) => {
    if (options.method) {
      if (reject) return { ok: false, json: async () => ({ error: 'disk full' }) };
      config = { values: { ...config.values, ...JSON.parse(options.body).values } };
      return { ok: true, json: async () => config };
    }
    return {
      ok: true,
      json: async () => ({
        ...config,
        defaults: distribution.settings,
        deviceDefaults: distribution.device,
        runtimeOptions: schema,
      }),
    };
  };
  w.eval(fs.readFileSync('web/settings.js', 'utf8'));
  if (earlyView) w.eval(fs.readFileSync('web/conversation.js', 'utf8'));
  await w.HlasSettings.ready;
  if (!earlyView) w.eval(fs.readFileSync('web/conversation.js', 'utf8'));
  return dom;
}
async function change(w, id, value) {
  const input = w.document.getElementById(id);
  if (input.type === 'checkbox') input.checked = value;
  else input.value = value;
  input.dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
}
(async () => {
  const lab = await page(),
    w = lab.window,
    el = (id) => w.document.getElementById(id);
  assert.equal(
    w.document.querySelectorAll('[data-runtime-option]').length,
    Object.keys(schema).length,
    'Controls survive the sparse first-run migration response',
  );
  assert.equal(
    el('contextMaxMessages').closest('[data-runtime-group]').tagName,
    'FIELDSET',
    'Context settings stay expanded within the chat panel',
  );
  assert.ok(el('speechBufferTotal').closest('details'), 'Advanced options are collapsible');
  assert.deepEqual(config.values, {}, 'Do not save inherited defaults on first load');
  assert.ok(el('resourceEnterSeconds').closest('#resourceSettings'));
  assert.equal(el('resourceEnterSeconds').value, '6');
  const setTimeout = w.setTimeout.bind(w);
  let latestTimer;
  w.setTimeout = (callback, delay, ...args) => {
    latestTimer = { callback, delay };
    return setTimeout(callback, delay, ...args);
  };
  await change(w, 'resourceEnterSeconds', 30);
  assert.equal(el('settingsToast').textContent, 'Settings saved on the server.');
  assert.equal(latestTimer.delay, 3000);
  latestTimer.callback();
  assert.equal(el('settingsToast').hidden, true);
  assert.equal(el('resourceResumeSeconds').value, '45');
  await change(w, 'resourceResumeSeconds', 0);
  assert.equal(config.values.resourceResumeSeconds, 0);
  await change(w, 'resourceGpuPercent', 90);
  await change(w, 'resourceCpuPercent', 95);
  await change(w, 'resourceMinFreeVramMiB', 0);
  assert.equal(config.values.resourceEnterSeconds, 30);
  assert.equal(config.values.resourceMinFreeVramMiB, 0);
  await change(w, 'resourceGpuPercent', 101);
  assert.equal(config.values.resourceGpuPercent, 90);
  await change(w, 'resourceGpuPercent', 90);
  await change(w, 'contextMaxMessages', 0);
  assert.equal(el('conversationIdleMinutes').value, '120');
  await change(w, 'conversationIdleMinutes', 0);
  assert.equal(config.values.conversationIdleMinutes, 0);
  await change(w, 'locationHighAccuracy', false);
  assert.equal(w.HlasSettings.get('contextMaxMessages'), 0);
  assert.equal(config.values.locationHighAccuracy, false);
  await change(w, 'speechBufferTotal', 1);
  assert.equal(config.values.speechBufferTotal, undefined, 'Reject cross-field mismatch');
  await assert.rejects(w.HlasSettings.beforeSend());
  await change(w, 'speechBufferPerAnswer', 1);
  assert.equal(config.values.speechBufferTotal, 1);
  assert.equal(config.values.speechBufferPerAnswer, 1, 'Save related corrected drafts together');
  await change(w, 'chatTimeoutSeconds', 1.5);
  assert.equal(el('chatTimeoutSeconds').getAttribute('aria-invalid'), 'true');
  await change(w, 'chatTimeoutSeconds', 240);
  reject = true;
  await change(w, 'backupRetentionCount', 14);
  await assert.rejects(w.HlasSettings.beforeSend());
  reject = false;
  await w.HlasSettings.flush();
  assert.equal(config.values.backupRetentionCount, 14);
  const companion = await page(true),
    cw = companion.window;
  assert.ok(cw.document.getElementById('resourceEnterSeconds').closest('#conversationSettings'));
  assert.equal(cw.document.getElementById('resourceEnterSeconds').value, '30');
  assert.equal(cw.document.getElementById('resourceMinFreeVramMiB').value, '0');
  assert.ok(cw.document.getElementById('contextMaxMessages').closest('#conversationSettings'));
  assert.equal(cw.document.getElementById('contextMaxMessages').value, '0');
  assert.equal(cw.document.getElementById('locationHighAccuracy').checked, false);
  assert.equal(cw.document.getElementById('backupRetentionCount').value, '14');
  const early = await page(true, true);
  for (const window of [w, cw, early.window]) {
    const location = window.document.getElementById('locationHighAccuracy');
    const attachments = window.document.getElementById('attachmentMaxFileMiB');
    assert.ok(location.closest('#locationSettings'));
    assert.ok(location.closest('#profileSettings'));
    assert.ok(attachments.closest('#connectionSettings'));
    assert.equal(location.closest('#applicationOptions'), null);
    assert.equal(attachments.closest('#applicationOptions'), null);
    for (const [id, selector] of [
      ['chatTimeoutSeconds', '#connectionSettings'],
      ['homeTimeoutSeconds', '#homeAssistantSettings'],
      ['contextMaxMessages', '#connectionSettings'],
      ['conversationIdleMinutes', '#conversationMemory'],
      ['backupRetentionCount', '#connectionSettings'],
      ['speechBufferTotal', '#speechSettings'],
      ['speechBufferPerAnswer', '#speechSettings'],
    ]) {
      assert.ok(window.document.getElementById(id).closest(selector), id);
    }
    for (const id of ['chatTimeoutSeconds', 'homeTimeoutSeconds'])
      assert.equal(
        window.document.getElementById(id).closest('[data-runtime-group]').tagName,
        'DIV',
        'Timeouts have no separate collapsible section',
      );
    assert.equal(window.document.querySelector('[data-runtime-group="Network timeouts"]'), null);
    for (const id of [
      'applicationOptions',
      'applicationOptionsFields',
      'applicationOptionsHeading',
    ])
      assert.equal(window.document.getElementById(id), null);
    const ids = [...window.document.querySelectorAll('[id]')].map((node) => node.id);
    assert.equal(new Set(ids).size, ids.length);
  }
  await change(cw, 'locationHighAccuracy', true);
  assert.equal(config.values.locationHighAccuracy, true);
  assert.ok(cw.document.getElementById('applicationOptionsStatus').closest('#profileSettings'));
  await change(cw, 'homeTimeoutSeconds', 121);
  assert.equal(
    cw.document.getElementById('homeTimeoutSeconds').getAttribute('aria-invalid'),
    'true',
  );
  assert.ok(
    cw.document.getElementById('applicationOptionsStatus').closest('#homeAssistantSettings'),
  );
  await change(cw, 'homeTimeoutSeconds', 60);
  assert.equal(config.values.homeTimeoutSeconds, 60);
  await change(cw, 'speechBufferPerAnswer', 2);
  assert.ok(cw.document.getElementById('applicationOptionsStatus').closest('#speechSettings'));
  await change(cw, 'speechBufferTotal', 2);
  assert.equal(config.values.speechBufferTotal, 2);
  assert.equal(config.values.speechBufferPerAnswer, 2);
  await change(cw, 'attachmentMaxFileMiB', 21);
  assert.equal(
    cw.document.getElementById('attachmentMaxFileMiB').getAttribute('aria-invalid'),
    'true',
  );
  assert.ok(cw.document.getElementById('applicationOptionsStatus').closest('#connectionSettings'));
  assert.equal(
    config.values.attachmentMaxFileMiB,
    undefined,
    'Untouched attachment limits continue to inherit',
  );
  lab.window.close();
  companion.window.close();
  early.window.close();
  console.log(
    'OK: runtime controls, first-run migration, sparse persistence, relations, invalid drafts, retry and both views.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
