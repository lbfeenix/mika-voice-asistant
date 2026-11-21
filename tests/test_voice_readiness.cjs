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
  assert.ok(
    banner.closest('#conversationStatusSources').hidden,
    'Readiness has no separate visible overlay',
  );
  w.eval(fs.readFileSync('web/voice-readiness.js', 'utf8'));
  const readiness = w.HlasVoiceReadiness;
  const phase = () => w.document.getElementById('companionPhase').textContent;
  const tooltip = () => w.document.getElementById('companionTooltip').textContent;
  const event = (name, detail) => w.dispatchEvent(new w.CustomEvent(name, { detail }));
  readiness.set('speech', 'loading');
  readiness.set('recognition', 'loading');
  await settle();
  assert.equal(phase(), 'Připravuji hlasové funkce…');
  assert.match(tooltip(), /Připravuje se hlas/);
  assert.match(tooltip(), /Načítá se rozpoznávání řeči/);
  assert.equal(banner.hidden, false);
  assert.match(banner.textContent, /Připravuje se hlas/);
  assert.match(banner.textContent, /Načítá se rozpoznávání řeči/);
  readiness.set('speech', 'ready');
  await settle();
  assert.equal(phase(), 'Načítám rozpoznávání řeči…');
  assert.equal(banner.hidden, false, 'Recognition must finish independently of speech');
  assert.doesNotMatch(banner.textContent, /Připravuje se hlas/);
  readiness.set('recognition', 'error');
  await settle();
  assert.equal(phase(), 'Rozpoznávání řeči není dostupné');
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

  readiness.set('speech', 'ready');
  readiness.set('recognition', 'ready');
  w.document.getElementById('avatarStatus').textContent = 'Avatar ready.';
  w.eval(fs.readFileSync('web/microphone-indicator.js', 'utf8'));
  const button = w.document.getElementById('startConversation');
  button.click();
  assert.equal(w.document.getElementById('continuousListen').checked, true);
  assert.equal(button.getAttribute('aria-pressed'), 'true');
  assert.equal(button.getAttribute('aria-label'), 'Vypnout naslouchání');
  assert.equal(phase(), 'Naslouchání je zapnuté');
  event('hlas:microphone-state', { state: 'recording', seconds: 12, limit: 55 });
  assert.equal(phase(), cs['Listening']);
  event('hlas:chat-state', { busy: true });
  event('hlas:microphone-state', { state: 'paused', seconds: 0, limit: 55 });
  assert.equal(phase(), cs['Thinking']);
  assert.equal(
    button.getAttribute('aria-pressed'),
    'true',
    'Paused capture keeps listening enabled',
  );
  assert.equal(button.dataset.state, 'paused');
  event('hlas:microphone-availability', { available: false });
  assert.equal(phase(), cs['Thinking'], 'Device errors must not hide the active reply');
  assert.ok(w.document.querySelector('.brand.status-error'));
  assert.match(tooltip(), /žádný mikrofon/);
  event('hlas:chat-state', { busy: false });
  assert.equal(phase(), 'Mikrofon není dostupný');
  event('hlas:microphone-availability', { available: true });
  button.click();
  event('hlas:microphone-state', { state: 'off', seconds: 0, limit: 55 });
  assert.equal(phase(), cs['Voice listening is off']);
  assert.equal(button.getAttribute('aria-label'), 'Zapnout naslouchání');
  w.document.getElementById('toggleChat').click();
  assert.equal(w.document.getElementById('companionChat').hidden, true);
  assert.equal(w.document.getElementById('companionPhase').closest('[hidden]'), null);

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
  console.log(
    'OK: unified header, microphone actions, concurrent readiness, reply priority, missing models and errors.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
