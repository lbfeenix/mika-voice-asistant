const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

async function run() {
  const settings = fs.readFileSync('web/settings.html', 'utf8');
  const index = fs.readFileSync('web/index.html', 'utf8');
  const watch = index.match(/<details id="todayWatch"[^]*?<\/details>/)[0];
  const dom = new JSDOM('<textarea id="question"></textarea>' + settings + watch, {
    url: 'http://127.0.0.1:8765',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const window = dom.window;
  const document = window.document;
  const calls = [];
  window.HlasI18n = { t: (key) => key };
  window.HlasSettings = { csrf: 'local-token' };
  const entry = {
    createdAt: new Date().toISOString(),
    payload: { text: '<img src=x onerror=alert(1)>', conversationId: 'trip' },
  };
  window.fetch = async (path, options) => {
    assert.equal(options.headers['X-Local-Token'], window.HlasSettings.csrf);
    calls.push(path);
    const data = {
      addresses: ['192.168.10.2', '100.70.30.5'],
      listener: { running: path.includes('?'), address: '192.168.10.2' },
      devices: [],
      notes: [entry],
      days: [{ date: '2026-12-30', steps: 0, sleepMinutes: 425, distanceKm: 1.21 }],
      qrImage: 'data:image/png;base64,AAAA',
      qr: { expiresAt: new Date(Date.now() + 120000).toISOString() },
    };
    return { ok: true, json: async () => data };
  };
  const el = (id) => document.getElementById(id);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 12));
  try {
    window.eval(fs.readFileSync('web/mobile-desktop.js', 'utf8'));
    window.dispatchEvent(new window.Event('hlas:ready'));
    await settle();
    assert.equal(el('todayWatch').hidden, false);
    assert.match(el('todayWatchSummary').textContent, /Step count 0/);
    assert.match(el('todayWatchSummary').textContent, /7.*5/);
    assert.equal(el('todayWatchDays').querySelectorAll('dt').length, 3);
    assert.equal(el('watchSummariesInChat').checked, false);
    el('mobilePanel').open = true;
    await settle();
    assert.equal(el('mobileAddress').value, '192.168.10.2');
    assert.equal(el('mobileQr').hidden, true);
    el('mobileVpn').value = '100.70.30.5';
    el('mobilePair').click();
    await settle();
    assert.ok(calls.includes('/api/mobile/pairing?address=192.168.10.2&vpn=100.70.30.5'));
    assert.equal(el('mobileQr').hidden, false);
    assert.equal(el('mobileNotes').querySelector('img'), null);
    assert.equal(el('question').value, '');
    el('mobileNotes').querySelector('button').click();
    await settle();
    assert.equal(el('question').value, entry.payload.text);
    el('mobilePanel').open = false;
    await settle();
    assert.equal(el('mobileQr').hasAttribute('src'), false);
  } finally {
    dom.window.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
