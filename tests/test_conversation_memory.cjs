const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const html = readPageHtml(),
  source = fs.readFileSync('web/memory.js', 'utf8');
const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings;
const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((resolve) => setImmediate(resolve));
};
(async () => {
  const dom = new JSDOM(html, {
      url: 'http://127.0.0.1:8765/conversation',
      runScripts: 'outside-only',
    }),
    w = dom.window,
    d = w.document;
  let memories = [
      {
        id: 'first',
        content: 'Original fact',
        conversation_id: 'one',
        message_id: 1,
        created_at: '2026-11-10T10:00:00Z',
        updated_at: '2026-11-10T10:00:00Z',
      },
    ],
    fail = false,
    summaryContent = 'Decision [1] <img src=x onerror=alert(1)>';
  const calls = [];
  w.HlasSettings = { csrf: 'synthetic', get: (key) => defaults[key], beforeSend: async () => {} };
  w.HlasI18n = { t: (text) => text, locale: 'en-US' };
  w.confirm = () => true;
  w.fetch = async (path, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ path, options, body });
    if (fail) return { ok: false, json: async () => ({ error: 'Disk full' }) };
    if (path.endsWith('/save')) {
      if (body.id)
        memories = memories.map((m) => (m.id === body.id ? { ...m, content: body.content } : m));
      else
        memories.push({
          id: 'new',
          content: body.content,
          conversation_id: null,
          updated_at: '2026-11-10T10:00:00Z',
        });
    }
    if (path.endsWith('/delete')) memories = memories.filter((m) => m.id !== body.id);
    return {
      ok: true,
      json: async () => ({
        memories,
        summary: {
          content: summaryContent,
          model: 'test',
          updated_at: '2026-11-10T10:00:00Z',
          message_ids: [1, 2],
        },
        sources: [
          {
            id: 1,
            role: 'user',
            content: 'Original <script>unsafe()</script>',
            created_at: '2026-11-10T10:00:00Z',
          },
        ],
      }),
    };
  };
  d.getElementById('conversationPicker').add(new w.Option('One', 'one'));
  d.getElementById('conversationPicker').value = 'one';
  d.getElementById('chatModel').add(new w.Option('Test', 'test'));
  d.getElementById('chatModel').value = 'test';
  w.eval(source);
  w.HlasMemory.setCommands(
    JSON.parse(fs.readFileSync('data/conversation_memory.json', 'utf8')).commands,
  );
  assert(w.HlasMemory.isCommand('Miko, zapamatuj si, mám rád hudbu'));
  assert(!w.HlasMemory.isCommand('Mika, remember that I like music'));
  defaults.communicationLanguage = 'en';
  assert(w.HlasMemory.isCommand('Mika, remember that I like music'));
  assert(!w.HlasMemory.isCommand('Miko, zapamatuj si, mám rád hudbu'));
  defaults.communicationLanguage = 'cs';
  assert(!w.HlasMemory.isCommand('Explain remember that'));
  assert(!w.HlasMemory.isCommand('Miko nezapamatuj si text'));
  d.getElementById('refreshMemory').click();
  await settle();
  assert.match(d.getElementById('summaryContent').textContent, /Decision/);
  assert.equal(d.getElementById('summaryContent').querySelector('img'), null);
  assert.equal(d.getElementById('summarySources').querySelector('script'), null);
  let input = d.querySelector('#memoryItems textarea');
  input.value = 'Unsaved correction';
  input.dispatchEvent(new w.Event('input'));
  w.dispatchEvent(new w.CustomEvent('hlas:chat-view', { detail: { id: 'one', phase: 'done' } }));
  await settle();
  assert.equal(d.querySelector('#memoryItems textarea').value, 'Unsaved correction');
  fail = true;
  d.querySelector('#memoryItems button.secondary').click();
  await settle();
  assert.equal(d.querySelector('#memoryItems textarea').value, 'Unsaved correction');
  assert.equal(d.getElementById('memoryStatus').textContent, 'Disk full');
  fail = false;
  d.querySelector('#memoryItems button.secondary').click();
  await settle();
  assert.equal(memories[0].content, 'Unsaved correction');
  assert.equal(
    calls.find((c) => c.path.endsWith('/save')).options.headers['X-Local-Token'],
    'synthetic',
  );
  d.getElementById('newMemory').value = 'New fact';
  d.getElementById('addMemory').click();
  await settle();
  assert.equal(memories.length, 2);
  assert.equal(d.getElementById('newMemory').value, '');
  [...d.querySelectorAll('#memoryItems button')]
    .find((b) => b.textContent === 'Delete memory')
    .click();
  await settle();
  assert.equal(memories.length, 1);
  w.dispatchEvent(new w.CustomEvent('hlas:chat-state', { detail: { busy: true } }));
  assert(d.getElementById('addMemory').disabled);
  assert(d.getElementById('rebuildSummary').disabled);
  w.dispatchEvent(new w.CustomEvent('hlas:chat-state', { detail: { busy: false } }));
  d.getElementById('rebuildSummary').click();
  await settle();
  const rebuild = calls.find((c) => c.path.endsWith('/rebuild'));
  assert.equal(rebuild.body.id, 'one');
  assert.equal(rebuild.body.model, 'test');
  let settingsVisible = false;
  w.HlasSettings.outputVisible = () => settingsVisible;
  d.getElementById('conversationMemory').open = true;
  const hiddenCalls = calls.length;
  w.dispatchEvent(new w.CustomEvent('hlas:chat-view', { detail: { id: 'one', phase: 'done' } }));
  await settle();
  assert.equal(calls.length, hiddenCalls, 'Closed settings do not refresh memory diagnostics');
  settingsVisible = true;
  w.dispatchEvent(new w.Event('hlas:settings-visibility'));
  await settle();
  assert.ok(calls.length > hiddenCalls, 'Reopening settings refreshes memory diagnostics');
  summaryContent = 'Updated in the background';
  w.dispatchEvent(new w.CustomEvent('hlas:summary-updated', { detail: { id: 'one' } }));
  await settle();
  assert.equal(d.getElementById('summaryContent').textContent, summaryContent);
  dom.window.close();
  console.log(
    'OK: memory command recognition, safe source rendering, retained drafts, CRUD, CSRF and summary rebuilding.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
