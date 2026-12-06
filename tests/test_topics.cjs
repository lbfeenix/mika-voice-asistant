const readPageHtml = require('./page-fixture.cjs');
// Run real bulk selection and confirmation handlers against synthetic HTTP data.
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  { JSDOM } = require('jsdom');
const settle = async () => {
  for (let i = 0; i < 12; i++) await new Promise((resolve) => setImmediate(resolve));
};
(async () => {
  const dom = new JSDOM(readPageHtml(), {
      url: 'http://127.0.0.1:8765/conversation',
      runScripts: 'outside-only',
    }),
    w = dom.window,
    d = w.document,
    el = (id) => d.getElementById(id);
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  const calls = [],
    defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings;
  readPageHtml.loadDialogs(w);
  let failDelete = false,
    confirmCalls = 0,
    deletedCount = 0;
  w.HlasSettings = {
    csrf: 'synthetic-token',
    get: (key) => defaults[key],
    beforeSend: async () => {},
  };
  w.HlasI18n = { t: (text) => text, locale: 'en-US' };
  w.confirm = () => {
    confirmCalls++;
    return true;
  };
  const topics = [
    {
      id: 'camera',
      title: '<Camera>',
      state: 'open',
      summary: 'A camera proposal',
      message_count: 3,
    },
    { id: 'voice', title: 'Voice', state: 'open', summary: '', message_count: 2 },
  ];
  let rows = [1, 2, 3].map((id) => ({
    id,
    role: id === 2 ? 'assistant' : 'user',
    content: 'Message ' + id,
    created_at: '2026-11-15T10:00:00Z',
    topics: id === 1 ? [{ id: 'camera', title: '<Camera>', origin: 'manual' }] : [],
    blocked_topics: [],
    attachments: [],
    topic_excluded: false,
  }));
  w.fetch = async (path, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ path, body, options });
    let data = { ok: true };
    if (path.startsWith('/api/chat/topics?')) data = { topics };
    else if (path === '/api/chat/topics/status')
      data = {
        message: 'Waiting for new messages.',
        calls_today: 0,
        job: null,
        deleted_count: deletedCount,
      };
    else if (path.startsWith('/api/chat/messages?')) data = { messages: rows, next: null };
    else if (path.endsWith('/assign')) data = { undo: 'undo-token' };
    else if (path.endsWith('/preview-delete'))
      data = {
        ids: body.ids,
        count: body.ids.length,
        token: 'reviewed-token',
        attachments: [{ id: 'file', name: '<notes>.txt', size: 12 }],
        memories: [{ id: 'memory', content: '<Saved fact>' }],
      };
    else if (path === '/api/chat/messages/delete') {
      if (failDelete)
        return {
          ok: false,
          json: async () => ({ error: 'The selection changed. Review the deletion again.' }),
        };
      rows = rows.filter((row) => !body.ids.includes(row.id));
      deletedCount += body.ids.length;
      data = { deleted: body.ids.length };
    } else if (path === '/api/chat/messages/preview-purge')
      data = { count: deletedCount, attachments: 1, memories: 1, token: 'purge-review-token' };
    else if (path === '/api/chat/messages/purge') {
      data = { purged: deletedCount };
      deletedCount = 0;
    }
    return { ok: true, json: async () => data };
  };
  w.eval(fs.readFileSync('web/topics.js', 'utf8'));
  el('manageTopics').click();
  await settle();
  assert.equal(el('topicManager').open, true);
  assert.equal(
    el('topicList').querySelector('camera'),
    null,
    'User-supplied names must be literal',
  );
  assert.equal(
    el('topicMessages').querySelector('.manual').textContent,
    '<Camera> · Manual assignment',
  );
  let checks = [...el('topicMessages').querySelectorAll('input')];
  checks[0].click();
  checks[2].dispatchEvent(new w.MouseEvent('click', { bubbles: true, shiftKey: true }));
  assert.equal(el('selectedMessages').textContent, 'Selected messages: 3');
  const topicChecks = [...el('topicList').querySelectorAll('input')];
  topicChecks[0].click();
  topicChecks[1].click();
  el('addTopicMessages').click();
  await settle();
  const assignment = calls.find((call) => call.path.endsWith('/assign'));
  assert.deepEqual(assignment.body.ids, [1, 2, 3]);
  assert.deepEqual(assignment.body.topics, ['camera', 'voice']);
  assert.equal(assignment.options.headers['X-Local-Token'], 'synthetic-token');
  assert.equal(el('undoTopicAssignment').disabled, false);
  el('undoTopicAssignment').click();
  await settle();
  assert.equal(calls.find((call) => call.path.endsWith('/undo')).body.undo, 'undo-token');
  el('deleteSelectedMessages').click();
  await settle();
  assert.equal(el('messageDeleteConfirmation').open, true);
  assert.equal(el('deleteAttachmentList').textContent, '<notes>.txt (12 B)');
  assert.equal(el('deleteAttachmentList').querySelector('notes'), null);
  assert.equal(el('deleteMemoryList').textContent, '<Saved fact>');
  assert.equal(el('deleteMessageMemories').checked, false);
  el('cancelMessageDelete').click();
  await settle();
  assert.equal(
    calls.some((call) => call.path === '/api/chat/messages/delete'),
    false,
  );
  el('deleteSelectedMessages').click();
  await settle();
  el('deleteMessageMemories').checked = true;
  el('confirmMessageDelete').click();
  await settle();
  const deletion = calls.find((call) => call.path === '/api/chat/messages/delete');
  assert.equal(deletion.body.token, 'reviewed-token');
  assert.equal(deletion.body.delete_memories, true);
  assert.deepEqual(deletion.body.ids, [1, 2, 3]);
  assert.equal(el('messageDeleteConfirmation').open, false);
  assert.equal(el('selectedMessages').textContent, 'Selected messages: 0');
  assert.equal(el('purgeDeletedMessages').textContent, 'Permanently clean deleted messages (3)');
  el('purgeDeletedMessages').click();
  await settle();
  assert.equal(el('messageCleanupConfirmation').open, true);
  assert.equal(el('cleanupMessageCount').textContent, 'Deleted messages: 3');
  assert.equal(
    calls.some((call) => call.path === '/api/chat/messages/purge'),
    false,
  );
  el('cancelMessageCleanup').click();
  await settle();
  assert.equal(el('messageCleanupConfirmation').open, false);
  assert.equal(deletedCount, 3);
  el('purgeDeletedMessages').click();
  await settle();
  el('confirmMessageCleanup').click();
  await settle();
  const cleanup = calls.find((call) => call.path === '/api/chat/messages/purge');
  assert.deepEqual(cleanup.body, { token: 'purge-review-token', confirmed: true });
  assert.equal(el('purgeDeletedMessages').textContent, 'Permanently clean deleted messages (0)');
  assert.equal(el('purgeDeletedMessages').disabled, true);
  el('recomputeAll').click();
  await settle();
  assert.ok(confirmCalls > 0);
  assert.equal(calls.find((call) => call.path.endsWith('/recompute')).body.confirmed, true);
  w.dispatchEvent(new w.CustomEvent('hlas:chat-state', { detail: { busy: true } }));
  assert.equal(el('deleteSelectedMessages').disabled, true);
  w.dispatchEvent(new w.Event('pagehide'));
  dom.window.close();
  console.log(
    'OK: bulk range selection, multiple topic targets, manual markers, undo, explicit deletion preview and memory choice, recomputation confirmation and busy locking.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
