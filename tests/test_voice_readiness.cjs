const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
};

(async () => {
  const dom = new JSDOM(fs.readFileSync('web/index.html', 'utf8'), {
    url: 'http://localhost:8765',
    runScripts: 'outside-only',
  });
  const w = dom.window;
  const banner = w.document.getElementById('voiceReadiness');
  const cs = JSON.parse(fs.readFileSync('web/locales/cs.json', 'utf8'));
  w.HlasI18n = { t: (text) => cs[text] || text, sourceText: (node) => node.textContent };
  w.HlasResources = { active: false };
  w.eval(fs.readFileSync('web/conversation.js', 'utf8'));
  assert.equal(banner.isConnected, true, 'Conversation layout must preserve the readiness banner');
  assert.equal(banner.closest('dialog'), null, 'Readiness must remain outside hidden settings');
  w.eval(fs.readFileSync('web/voice-readiness.js', 'utf8'));
  const readiness = w.HlasVoiceReadiness;
  readiness.set('speech', 'loading');
  readiness.set('recognition', 'loading');
  assert.equal(banner.hidden, false);
  assert.match(banner.textContent, /Připravuje se hlas/);
  assert.match(banner.textContent, /Načítá se rozpoznávání řeči/);
  readiness.set('speech', 'ready');
  assert.equal(banner.hidden, false, 'Recognition must finish independently of speech');
  assert.doesNotMatch(banner.textContent, /Připravuje se hlas/);
  readiness.set('recognition', 'error');
  assert.equal(banner.classList.contains('error'), true);
  assert.equal(banner.dataset.loading, 'false');
  readiness.set('recognition', 'ready');
  assert.equal(banner.hidden, true);
  readiness.set('speech', 'loading');
  w.HlasResources.active = true;
  w.dispatchEvent(new w.CustomEvent('hlas:resource-state'));
  assert.equal(banner.hidden, true);
  w.HlasResources.active = false;
  w.dispatchEvent(new w.CustomEvent('hlas:resource-state'));
  assert.equal(banner.hidden, true, 'Resuming must not restore stale preparation notices');

  let finishStatus;
  let fail = false;
  let starts = 0;
  w.fetch = async (path) => {
    if (path === '/api/app') return { ok: true, json: async () => ({ csrf: 'test' }) };
    if (path === '/api/recognition/prepare') {
      starts++;
      return { ok: true, json: async () => ({ accepted: true }) };
    }
    if (path.startsWith('/api/recognition/status?')) {
      if (fail) return { ok: false };
      return new Promise((resolve) => {
        finishStatus = (phase) => resolve({ ok: true, json: async () => ({ phase }) });
      });
    }
    throw new Error('Unexpected route: ' + path);
  };
  w.eval(fs.readFileSync('web/app.js', 'utf8'));
  const first = w.HlasRecognition.prepare();
  const duplicate = w.HlasRecognition.prepare();
  await settle();
  assert.equal(starts, 1, 'Concurrent requests must share preparation');
  assert.equal(banner.hidden, false, 'HTTP acceptance does not mean the model is ready');
  finishStatus('ready');
  await Promise.all([first, duplicate]);
  assert.equal(banner.hidden, true);

  const unavailable = w.HlasRecognition.prepare();
  await settle();
  finishStatus('unavailable');
  await unavailable;
  assert.match(banner.textContent, /není stažený/);
  assert.equal(banner.dataset.loading, 'false');
  fail = true;
  await w.HlasRecognition.prepare();
  assert.equal(banner.classList.contains('error'), true);
  assert.equal(banner.hidden, false, 'A failed status request must not leave an endless spinner');
  dom.window.close();
  console.log('OK: independent voice readiness, actual STT completion, missing models and errors.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
