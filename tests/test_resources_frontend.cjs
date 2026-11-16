const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

(async () => {
  const dom = new JSDOM(fs.readFileSync('web/index.html', 'utf8'), {
    url: 'http://127.0.0.1:8765/',
    runScripts: 'outside-only',
  });
  const window = dom.window;
  let backend = { active: false, nativeReminders: true },
    fail = false,
    id = 0;
  const timers = new Map(),
    changes = [],
    notices = [];
  window.setTimeout = (callback) => {
    timers.set(++id, callback);
    return id;
  };
  window.clearTimeout = (id) => timers.delete(id);
  window.HlasSettings = {
    get: () => 'off',
    csrf: 'test-token',
    beforeSend: async () => {},
    notify: (text, error) => notices.push({ text, error }),
  };
  window.HlasI18n = { t: (text) => text };
  window.fetch = async (url, options) => {
    if (url.endsWith('notification-test')) {
      assert.equal(options.method, 'POST');
      assert.equal(options.headers['X-Local-Token'], 'test-token');
      return { ok: true, json: async () => ({ ok: true }) };
    }
    if (fail) throw new Error('Server unavailable');
    return { ok: true, json: async () => backend };
  };
  window.addEventListener('hlas:resource-state', (event) => changes.push(event.detail.active));
  window.eval(fs.readFileSync('web/resources.js', 'utf8'));
  await window.HlasResources.ready;
  assert.equal(window.HlasResources.active, false);
  assert.equal(window.HlasResources.nativeReminders, true);
  assert.equal(window.document.getElementById('resourceBanner').hidden, true);

  async function poll() {
    const callback = timers.values().next().value;
    timers.clear();
    await callback();
  }
  backend = { active: true, released: false, nativeReminders: true };
  await poll();
  assert.equal(window.HlasResources.active, true);
  assert.equal(window.document.getElementById('resourceBanner').hidden, false);
  assert.match(window.document.getElementById('resourceStatus').textContent, /Releasing/);
  fail = true;
  await poll();
  assert.equal(
    window.HlasResources.active,
    true,
    'A network failure cannot resume voice or graphics',
  );
  assert.match(window.document.getElementById('resourceStatus').textContent, /unavailable/);
  fail = false;
  backend = { active: false, nativeReminders: false };
  await poll();
  assert.deepEqual(changes, [true, false]);
  assert.equal(window.HlasResources.nativeReminders, false);

  window.document.getElementById('testNativeNotification').click();
  await new Promise(setImmediate);
  assert.equal(notices[0].text, 'Windows accepted the test notification.');
  window.dispatchEvent(new window.Event('pagehide'));
  assert.equal(timers.size, 0);
  dom.window.close();
  console.log(
    'OK: resource status, safe offline behavior, transitions and native notification testing.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
