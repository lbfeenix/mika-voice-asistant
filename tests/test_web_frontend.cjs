const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const { execFileSync } = require('node:child_process');
const dom = new JSDOM(readPageHtml(), {
  url: 'http://127.0.0.1:8765/',
  runScripts: 'outside-only',
});
const w = dom.window,
  el = (id) => w.document.getElementById(id),
  sent = [];
let state = { phase: 'idle', turn: 0, history: [], question: '', text: '' };
w.setTimeout = () => 1;
w.clearTimeout = () => {};
w.fetch = async (path, options = {}) => {
  let data;
  if (path === '/api/app')
    data = {
      csrf: 'test',
      auth: { connected: true, plan_enabled: true, active: 'test', revision: 1, accounts: [] },
    };
  else if (path === '/api/chat/models') data = { models: [{ id: 'test', name: 'Test' }] };
  else if (path === '/api/chat/status') data = state;
  else if (path === '/api/chat/send') {
    const body = JSON.parse(options.body);
    sent.push(body);
    state = {
      phase: 'done',
      turn: state.turn + 1,
      history: [
        {
          role: 'assistant',
          content:
            'Aktuálně: [Počasí](https://example.com/weather). <img src=x onerror=alert(1)> [Špatný odkaz](javascript:alert(1))',
          sources: [
            { title: 'Oficiální zdroj', url: 'https://example.com/weather' },
            { url: 'javascript:alert(1)' },
          ],
        },
      ],
    };
    data = { accepted: true, turn: state.turn };
  } else throw new Error('Unexpected ' + path);
  return { ok: true, json: async () => data };
};
const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
};
(async () => {
  w.eval(fs.readFileSync('web/vendor/markdown.bundle.js', 'utf8'));
  w.eval(fs.readFileSync('web/time.js', 'utf8'));
  w.eval(fs.readFileSync('web/location.js', 'utf8'));
  w.eval(fs.readFileSync('web/chat.js', 'utf8'));
  await settle();
  el('staticLocation').value = ' Brno ';
  const question = 'Dnešní počasí?';
  el('question').value = question;
  el('question').dispatchEvent(new w.Event('input'));
  await el('sendQuestion').onclick();
  await settle();
  assert.equal(sent[0].web_search, true);
  assert.equal(sent[0].location.text, 'Brno');
  const input = {
    text: 'Miko, ' + question,
    address: 'Miko',
    language: 'cs',
    definitions: [],
    model: { provider: 'chatgpt', model: 'test' },
    webSearch: true,
    staticLocation: el('staticLocation').value,
  };
  const { request } = JSON.parse(
    execFileSync(process.execPath, ['web/quest-routing.mjs'], { input: JSON.stringify(input) }),
  );
  assert.ok(Number.isFinite(Date.parse(request.client_clock.utc)));
  assert.ok(Number.isFinite(Date.parse(sent[0].client_clock.utc)));
  request.client_clock.utc = sent[0].client_clock.utc;
  assert.deepEqual(request, sent[0], 'The same spoken question should send the same chat context');
  assert.equal(el('chatMessages').querySelectorAll('a').length, 2);
  assert.equal(el('chatMessages').querySelector('img'), null);
  for (const a of el('chatMessages').querySelectorAll('a')) {
    assert.equal(a.protocol, 'https:');
    assert.equal(a.rel, 'noopener noreferrer');
  }
  assert.equal(el('chatMessages').querySelector('.source-links a').textContent, 'Oficiální zdroj');
  state = {
    phase: 'done',
    turn: 2,
    history: [
      { role: 'assistant', content: 'Hotovo.\n````file:test.json\n{"secret":"file body"}\n````' },
    ],
    saved_messages: [
      {
        role: 'assistant',
        content: 'Hotovo.\n````file:test.json\n{"secret":"file body"}\n````',
        attachments: [{ id: 'output-test', name: 'test.json', direction: 'output' }],
      },
    ],
  };
  w.dispatchEvent(new w.Event('focus'));
  await settle();
  assert.ok(
    el('chatMessages').querySelector('.message-attachments a').textContent.includes('test.json'),
  );
  assert.equal(
    el('chatMessages').querySelector('.chat-content').textContent.includes('file body'),
    false,
    'Show a download link rather than reading/rendering file internals',
  );
  el('webSearch').checked = false;
  el('question').value = 'Bez internetu';
  el('question').dispatchEvent(new w.Event('input'));
  await el('sendQuestion').onclick();
  await settle();
  assert.equal(sent[1].web_search, false);
  state = {
    phase: 'answering',
    turn: 3,
    question: 'Počasí',
    text: '',
    history: [],
    web_state: 'searching',
  };
  w.dispatchEvent(new w.Event('focus'));
  await settle();
  assert.equal(el('chatStatus').textContent, 'Searching the web…');
  assert.equal(el('webSearch').disabled, true);
  dom.window.close();
  console.log(
    'OK: web opt-in/out, searching state, clickable sources and untrusted HTML/link safety.',
  );
})().catch((e) => {
  dom.window.close();
  console.error(e);
  process.exitCode = 1;
});
