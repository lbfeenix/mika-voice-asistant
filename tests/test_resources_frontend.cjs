const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

(async () => {
  const dom = new JSDOM(readPageHtml(), {
    url: 'http://127.0.0.1:8765/',
    runScripts: 'outside-only',
  });
  const window = dom.window;
  let backend = { active: false },
    fail = false,
    id = 0;
  const timers = new Map(),
    changes = [],
    notices = [];
  let scheduledDelay;
  window.setTimeout = (callback, delay) => {
    scheduledDelay = delay;
    timers.set(++id, callback);
    return id;
  };
  window.clearTimeout = (id) => timers.delete(id);
  window.HlasSettings = {
    updateBrand() {},
    get: () => 'off',
    csrf: 'test-token',
    beforeSend: async () => {},
    notify: (text, error) => notices.push({ text, error }),
  };
  window.HlasI18n = { t: (text) => text, sourceText: (node) => node.textContent };
  window.fetch = async (url, options) => {
    if (url.endsWith('notification-test')) {
      assert.equal(options.method, 'POST');
      assert.equal(options.headers['X-Local-Token'], 'test-token');
      return { ok: true, json: async () => ({ ok: true }) };
    }
    if (fail) throw new Error('Server unavailable');
    return { ok: true, json: async () => ({ ...backend }) };
  };
  window.addEventListener('hlas:resource-state', (event) => changes.push(event.detail.active));
  window.eval(fs.readFileSync('web/resources.js', 'utf8'));
  await window.HlasResources.ready;
  window.eval(fs.readFileSync('web/conversation.js', 'utf8'));
  const el = (id) => window.document.getElementById(id);
  const sources = el('conversationStatusSources');
  assert.equal(sources.hidden, true);
  for (const id of ['avatarState', 'resourceBanner', 'conversationMusicStatus', 'voiceReadiness'])
    assert.ok(sources.contains(el(id)));
  assert.ok(el('companionPhase').closest('.brand'));
  assert.equal(window.document.querySelector('.avatar-status-bubble, .companion-status'), null);
  assert.equal(window.HlasResources.active, false);
  assert.equal(window.document.getElementById('resourceBanner').hidden, true);

  const avatarStatus = el('avatarStatus');
  assert.equal(el('companionPhase').textContent, 'Loading avatar…');
  avatarStatus.hidden = true;
  await new Promise(setImmediate);
  assert.equal(el('companionPhase').textContent, 'Voice listening is off');
  assert.equal(el('companionTooltip').textContent, 'Voice listening is off');
  avatarStatus.hidden = false;
  await new Promise(setImmediate);
  assert.equal(el('companionPhase').textContent, 'Loading avatar…');
  assert.equal(el('companionTooltip').textContent, 'Loading local model…');

  async function poll() {
    const callback = timers.values().next().value;
    timers.clear();
    await callback();
  }
  backend = { active: true, released: false };
  const deliver = window.HlasResources.watchEvents();
  assert.equal(scheduledDelay, 30000, 'A pending event request replaces the short timer');
  deliver({ ...backend });
  assert.equal(window.HlasResources.active, true);
  assert.equal(window.document.getElementById('resourceBanner').hidden, false);
  assert.match(window.document.getElementById('resourceStatus').textContent, /Releasing/);
  backend.released = true;
  window.HlasResources.watchEvents()({ ...backend });
  assert.match(el('resourceBanner').textContent, /Voice and graphics are paused/);
  fail = true;
  const stale = window.HlasResources.watchEvents();
  await poll();
  stale({ active: false });
  assert.equal(
    window.HlasResources.active,
    true,
    'A network failure cannot resume voice or graphics',
  );
  assert.match(window.document.getElementById('resourceStatus').textContent, /unavailable/);
  assert.match(el('resourceBanner').textContent, /unavailable/);
  assert.ok(el('resourceBanner').classList.contains('error'));
  fail = false;
  backend = { active: false };
  await poll();
  assert.deepEqual(changes, [true, false]);
  assert.equal(el('resourceBanner').hidden, true);
  assert.equal(el('resourceBanner').classList.contains('error'), false);

  el('speechStatus').textContent = 'Speech failed.';
  el('speechStatus').classList.add('error');
  await new Promise(setImmediate);
  assert.equal(el('companionPhase').textContent, 'Voice unavailable');
  assert.ok(el('companionTooltip').textContent.includes('Speech failed.'));
  el('speechStatus').classList.remove('error');
  await new Promise(setImmediate);
  assert.notEqual(el('companionPhase').textContent, 'Voice unavailable');

  fail = true;
  await poll();
  assert.equal(el('resourceBanner').hidden, false, 'Monitoring errors remain visible when idle');
  assert.match(el('resourceBanner').textContent, /unavailable/);
  fail = false;
  await poll();
  assert.equal(el('resourceBanner').hidden, true);

  window.document.getElementById('testNativeNotification').click();
  await new Promise(setImmediate);
  assert.equal(notices[0].text, 'Windows accepted the test notification.');
  window.dispatchEvent(new window.Event('pagehide'));
  assert.equal(timers.size, 0);
  backend = { active: true };
  window.dispatchEvent(new window.PageTransitionEvent('pageshow', { persisted: true }));
  await new Promise(setImmediate);
  assert.equal(window.HlasResources.active, true, 'Returning to the page refreshes the state');
  dom.window.close();
  console.log(
    'OK: resource status, safe offline behavior, transitions and native notification testing.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
