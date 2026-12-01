const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  { JSDOM } = require('jsdom');
const dom = new JSDOM(readPageHtml(), {
  url: 'http://127.0.0.1:8765',
  runScripts: 'outside-only',
});
const w = dom.window,
  el = (id) => w.document.getElementById(id),
  requests = [];
let config = { url: '', enabled: false, has_token: false },
  fail = false;
w.fetch = async (url, options) => {
  const body = options?.body ? JSON.parse(options.body) : null;
  requests.push({ url, body, headers: options?.headers });
  if (fail) return { ok: false, json: async () => ({ error: 'Connection failed.' }) };
  if (url.endsWith('/test'))
    return {
      ok: true,
      json: async () => ({
        tool_count: 2,
        message: 'Home Assistant connection verified. No action was executed.',
      }),
    };
  if (url.endsWith('/delete')) config = { url: '', enabled: false, has_token: false };
  else if (body)
    config = { url: body.url, enabled: body.enabled, has_token: !!body.token || config.has_token };
  return { ok: true, json: async () => ({ ...config, csrf: 'synthetic-csrf' }) };
};
const tick = () => new Promise((resolve) => setImmediate(resolve));
(async () => {
  w.eval(fs.readFileSync('web/home-assistant.js', 'utf8'));
  await tick();
  assert.equal(el('homeSave').disabled, false);
  assert.equal(el('homeTest').disabled, true);
  assert.equal(el('homeToken').type, 'password');
  assert.equal(el('homeToken').placeholder, '');
  el('homeUrl').value = 'http://homeassistant.lan';
  el('homeToken').value = 'synthetic-ha-secret';
  el('homeEnabled').checked = true;
  await el('homeSave').onclick();
  assert.equal(el('homeToken').value, '');
  assert.equal(el('homeToken').placeholder, '••••••••');
  assert.equal(el('homeTest').disabled, false);
  assert.equal(requests.at(-1).headers['X-Local-Token'], 'synthetic-csrf');
  assert.equal(w.localStorage.length, 0, 'Credentials must not enter browser storage');
  assert.ok(!el('homeStatus').textContent.includes('synthetic-ha-secret'));
  await el('homeTest').onclick();
  assert.equal(requests.at(-1).url, '/api/home-assistant/test');
  assert.ok(el('homeStatus').textContent.includes('No action was executed'));
  el('homeUrl').dispatchEvent(new w.Event('input'));
  assert.equal(el('homeTest').disabled, true);
  fail = true;
  el('homeToken').value = 'replacement-secret';
  await el('homeSave').onclick();
  assert.equal(el('homeToken').value, '');
  assert.equal(el('homeToken').placeholder, '••••••••');
  assert.equal(el('homeSave').disabled, false);
  assert.equal(el('homeStatus').textContent, 'Connection failed.');
  fail = false;
  await el('homeDelete').onclick();
  assert.equal(el('homeEnabled').checked, false);
  assert.equal(el('homeTest').disabled, true);
  assert.equal(el('homeToken').placeholder, '');
  assert.equal(el('homeUrl').value, '');
  dom.window.close();
  console.log('Home Assistant settings UI passed.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
