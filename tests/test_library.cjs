const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const dom = new JSDOM(readPageHtml(), {
  url: 'http://127.0.0.1:8765/',
  runScripts: 'outside-only',
});
const w = dom.window,
  el = (id) => w.document.getElementById(id);
let active = 'first',
  rejectOpen = false,
  items = [
    { id: 'first', title: 'První', updated_at: '2026-11-05T10:00:00Z', message_count: 2 },
    { id: 'second', title: 'Druhý', updated_at: '2026-11-05T11:00:00Z', message_count: 4 },
  ];
const calls = [];
w.confirm = () => true;
w.fetch = async (path, options = {}) => {
  let result = {};
  if (path === '/api/settings') result = { csrf: 'test' };
  else if (path === '/api/chat/conversations') result = { active, conversations: items };
  else {
    const body = JSON.parse(options.body);
    calls.push({ path, body });
    assert.equal(options.headers['X-Local-Token'], 'test');
    if (path.endsWith('/open')) {
      if (rejectOpen) return { ok: false, json: async () => ({ error: 'Could not open.' }) };
      active = body.id;
    }
    if (path.endsWith('/rename')) items.find((c) => c.id === body.id).title = body.title;
    if (path.endsWith('/delete')) {
      items = items.filter((c) => c.id !== body.id);
      active = 'first';
    }
    if (path.endsWith('/backup')) result = { file: 'test.sqlite3' };
  }
  return { ok: true, json: async () => result };
};
const settle = async () => {
  for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r));
};
(async () => {
  w.eval(fs.readFileSync('web/library.js', 'utf8'));
  await settle();
  assert.deepEqual(
    Array.from(el('libraryActions').children, (button) => button.id),
    ['newChat', 'viewConversationKnowledge', 'deleteConversation'],
  );
  assert.equal(el('viewConversationKnowledge').textContent.trim(), 'Details');
  const picker = el('conversationPicker');
  const select = (id) => {
    picker.value = id;
    picker.dispatchEvent(new w.Event('change'));
  };
  rejectOpen = true;
  select('second');
  assert.equal(picker.disabled, true);
  await settle();
  assert.equal(picker.value, 'first');
  assert.equal(el('conversationTitle').value, 'První');
  assert.equal(el('libraryStatus').textContent, 'Could not open.');
  assert.equal(picker.disabled, false);

  rejectOpen = false;
  select('second');
  assert.equal(el('conversationTitle').value, 'Druhý');
  await settle();
  assert.equal(active, 'second');
  assert.deepEqual(calls.at(-1), { path: '/api/chat/open', body: { id: 'second' } });
  el('conversationTitle').value = 'Přejmenováno';
  el('conversationTitle').dispatchEvent(new w.Event('input'));
  el('renameConversation').click();
  await settle();
  assert.equal(items[1].title, 'Přejmenováno');
  assert.ok(el('exportConversationJson').href.includes('id=second&format=json'));
  w.dispatchEvent(new w.CustomEvent('hlas:chat-state', { detail: { busy: true } }));
  assert.equal(picker.disabled, true);
  assert.equal(el('deleteConversation').disabled, true);
  w.dispatchEvent(new w.CustomEvent('hlas:chat-state', { detail: { busy: false } }));
  el('deleteConversation').click();
  await settle();
  assert.equal(items.length, 1);
  assert.equal(active, 'first');
  el('backupData').click();
  await settle();
  assert.ok(el('libraryStatus').textContent.includes('test.sqlite3'));
  dom.window.close();
  console.log(
    'OK: stored conversation selection, open/rename/delete, export links, busy protection and backup control.',
  );
})().catch((e) => {
  dom.window.close();
  console.error(e);
  process.exitCode = 1;
});
