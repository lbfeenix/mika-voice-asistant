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
    if (path.endsWith('/open')) active = body.id;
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
  assert.equal(el('newChat').parentElement.id, 'libraryActions');
  el('conversationPicker').value = 'second';
  el('conversationPicker').dispatchEvent(new w.Event('change'));
  assert.equal(el('conversationTitle').value, 'Druhý');
  assert.equal(el('openConversation').disabled, false);
  el('openConversation').click();
  await settle();
  assert.equal(active, 'second');
  el('conversationTitle').value = 'Přejmenováno';
  el('conversationTitle').dispatchEvent(new w.Event('input'));
  el('renameConversation').click();
  await settle();
  assert.equal(items[1].title, 'Přejmenováno');
  assert.ok(el('exportConversationJson').href.includes('id=second&format=json'));
  w.dispatchEvent(new w.CustomEvent('hlas:chat-state', { detail: { busy: true } }));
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
