const readPageHtml = require('./page-fixture.cjs');
// Exercise optional recognition preloading without opening a real microphone.
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const dom = new JSDOM(readPageHtml(), {
  url: 'http://127.0.0.1:8765/',
  runScripts: 'outside-only',
});
const w = dom.window,
  el = (id) => w.document.getElementById(id),
  requests = [];
w.cancelAnimationFrame = () => {};
Object.defineProperty(w.navigator, 'mediaDevices', {
  value: {
    enumerateDevices: async () => [],
    addEventListener() {},
    getUserMedia: async () => {
      throw new Error('Synthetic microphone unavailable');
    },
  },
});
w.fetch = async (url, options = {}) => {
  requests.push({ url, options });
  if (url === '/api/app') return { ok: true, json: async () => ({ csrf: 'test-token' }) };
  if (url === '/api/recognition/prepare') return { ok: true };
  throw new Error('Unexpected request: ' + url);
};
const settle = () => new Promise((resolve) => setImmediate(resolve));
(async () => {
  w.eval(fs.readFileSync('web/app.js', 'utf8'));
  await settle();
  assert.equal(requests.length, 0, 'Do not load GPU models just by opening the page');
  el('model').value = 'large-v3';
  el('device').value = 'cpu';
  await el('connect').onclick();
  await settle();
  const prepare = requests.find((item) => item.url === '/api/recognition/prepare');
  assert.ok(prepare, 'Load recognition concurrently with microphone setup');
  assert.deepEqual(JSON.parse(prepare.options.body), { model: 'large-v3', device: 'cpu' });
  assert.equal(prepare.options.headers['X-Local-Token'], 'test-token');
  const enabled = el('recognitionEnabled');
  assert.equal(el('recognitionSettings').children[1], enabled.closest('label'));
  enabled.checked = false;
  enabled.dispatchEvent(new w.Event('change'));
  assert.equal(el('continuousListen').disabled, true);
  assert.equal(el('transcribe').disabled, true);
  const previous = requests.length;
  await w.HlasRecognition.prepare();
  assert.equal(requests.length, previous);
  enabled.checked = true;
  enabled.dispatchEvent(new w.Event('change'));
  await settle();
  assert.equal(el('continuousListen').disabled, false);
  assert.equal(requests.filter((item) => item.url === '/api/recognition/prepare').length, 2);
  w.fetch = async () => {
    throw new Error('Server unavailable');
  };
  await w.HlasRecognition.prepare();
  dom.window.close();
  console.log(
    'OK: recognition preload uses selected model/device and token, starts with microphone setup and tolerates failure.',
  );
})().catch((error) => {
  dom.window.close();
  console.error(error);
  process.exitCode = 1;
});
