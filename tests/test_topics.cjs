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
  w.HlasI18n = { t: (text) => text, sourceText: (node) => node.textContent, locale: 'en-US' };
  w.confirm = () => {
    confirmCalls++;
    return true;
  };
  const topics = [
    {
      id: 'camera',
      kind: 'topic',
      title: '<Camera>',
      state: 'open',
      summary: 'A camera proposal',
      message_count: 3,
      related: [{ id: 'archive', kind: 'conversation', title: 'Archived conversation' }],
    },
    { id: 'voice', kind: 'topic', title: 'Voice', state: 'open', summary: '', message_count: 2 },
  ];
  const conversation = {
    id: 'archive',
    kind: 'conversation',
    title: 'Archived conversation',
    related: [{ id: 'camera', kind: 'topic', title: '<Camera>' }],
  };
  const conversations = [
    { id: 'active', title: 'Current draft conversation' },
    conversation,
    { id: 'new-active', title: 'Another active conversation' },
  ].map((item) => ({
    ...item,
    updated_at: '2026-11-15T10:00:00Z',
    message_count: 3,
  }));
  let active = 'active';
  let followed;
  w.HlasChat = {
    get conversationId() {
      return active;
    },
    followUpOnMessage(message) {
      followed = message;
      return true;
    },
  };
  let rows = [1, 2, 3].map((id) => ({
    id,
    conversation_id: 'archive',
    role: id === 2 ? 'assistant' : 'user',
    content: 'Message ' + id,
    status: id === 3 ? 'interrupted' : 'complete',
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
    if (path === '/api/settings') data = { csrf: 'synthetic-token' };
    else if (path === '/api/chat/conversations') data = { active, conversations };
    else if (path.startsWith('/api/chat/knowledge')) {
      assert.equal(options.headers['X-Local-Token'], 'synthetic-token');
      const query = new URL(path, w.location.href).searchParams;
      const items = query.get('kind') === 'topic' ? topics : [conversation];
      data = query.has('id')
        ? items.find((item) => item.id === query.get('id'))
        : query.has('kind')
          ? { items }
          : { pins: [] };
    } else if (path === '/api/chat/topics/status')
      data = {
        message: 'Waiting for new messages.',
        calls_today: 0,
        job: null,
        deleted_count: deletedCount,
      };
    else if (path.startsWith('/api/chat/messages?')) {
      const query = new URL(path, w.location.href).searchParams;
      data = {
        messages: rows,
        next: query.get('q') === 'example' && !query.has('before') ? 3 : null,
      };
      if (query.get('before') === '3') data.messages = [{ ...rows[0], id: 4 }];
    } else if (path.endsWith('/change')) {
      const topic = topics.find((item) => item.id === body.topic);
      if (body.action === 'close') topic.state = 'closed';
      if (body.action === 'reopen') topic.state = 'open';
      if (body.action === 'rename') topic.title = body.title;
      if (body.action === 'delete') topics.splice(topics.indexOf(topic), 1);
      if (body.action === 'create') data = { id: 'new-topic' };
    } else if (path.endsWith('/assign')) data = { undo: 'undo-token' };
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
  for (const script of ['conversation', 'library', 'topics', 'knowledge'])
    w.eval(fs.readFileSync(`web/${script}.js`, 'utf8'));
  const { mountDevelopmentTasks } = await import('../web/development-tasks.mjs');
  mountDevelopmentTasks(d, w);
  const lastHistoryQuery = () =>
    new URL(
      calls.findLast((call) => call.path.startsWith('/api/chat/messages?')).path,
      w.location.href,
    ).searchParams;
  const click = (panelId, label) => {
    const control = [...el(panelId).querySelectorAll('button, summary')].find(
      (node) => node.textContent === label,
    );
    assert.ok(control, label);
    control.click();
    return control;
  };
  const expand = async (panelId, label) => {
    const summary = click(panelId, label);
    await new Promise((resolve) =>
      summary.parentElement.addEventListener('toggle', resolve, { once: true }),
    );
    await settle();
  };
  assert.equal(el('openTopics'), null);
  assert.equal(el('topicManager'), null);
  el('openKnowledge').click();
  await settle();
  assert.equal(el('knowledgeDialog').open, true);
  assert.equal(el('knowledgeHistoryPanel').hidden, false);
  assert.equal(el('messageEditButton').disabled, true);
  for (const [name, ids] of [
    ['Selection', ['selectMessagePage', 'clearMessageSelection', 'invertMessageSelection']],
    [
      'Edit',
      ['createTopic', 'excludeTopicMessages', 'allowExcludedMessages', 'deleteSelectedMessages'],
    ],
  ]) {
    const trigger = el('message' + name + 'Button');
    const options = el(trigger.getAttribute('popovertarget'));
    assert.equal(options.getAttribute('popover'), 'auto');
    assert.deepEqual(
      [...options.querySelectorAll('button')].map((button) => button.id),
      ids,
    );
  }
  assert.equal(el('clearMessageSelection').disabled, true);
  assert.equal(el('historyTopicTargets').hidden, true);
  el('historyScope').value = 'conversation';
  el('historyScope').dispatchEvent(new w.Event('change'));
  await settle();
  assert.equal(lastHistoryQuery().get('conversation'), 'active');
  el('question').value = 'Unsent question';
  el('knowledgeConversationTab').click();
  await settle();
  await expand('knowledgeConversationPanel', conversation.title);
  const topicLinks = el('knowledgeConversationPanel').querySelector('details.knowledge-links');
  assert.equal(topicLinks.open, false);
  assert.equal(topicLinks.querySelector('summary').textContent, 'Topics');
  topicLinks.querySelector('summary').click();
  assert.equal(topicLinks.open, true);
  assert.equal(topicLinks.querySelector('ul button').textContent, '<Camera>');
  click('knowledgeConversationPanel', 'Show message history');
  await settle();
  assert.equal(lastHistoryQuery().get('conversation'), 'archive');
  assert.equal(el('historyScope').selectedOptions[0].textContent, conversation.title);
  assert.equal(
    el('topicMessages').querySelector('[data-message-conversation]').textContent,
    conversation.title,
  );
  active = 'new-active';
  w.dispatchEvent(new w.CustomEvent('hlas:chat-view', { detail: { id: active } }));
  await settle();
  assert.equal(lastHistoryQuery().get('conversation'), 'archive');
  assert.equal(el('question').value, 'Unsent question');

  const followUpActions = el('topicMessages').querySelectorAll('[data-message-follow-up]');
  assert.equal(followUpActions[2].hidden, true);
  assert.equal(followUpActions[1].hidden, false);
  const action = followUpActions[1];
  const header = action.closest('.topic-message-header');
  assert.equal(header.lastElementChild, action);
  assert.ok(header.querySelector('label [data-message-select]'));
  assert.ok(header.querySelector('label [data-message-heading]'));
  assert.equal(action.getAttribute('aria-label'), 'Follow up on this message');
  assert.ok(action.querySelector('.ph-light.ph-arrows-split[aria-hidden="true"]'));
  el('developmentTab').click();
  el('toggleChat').click();
  assert.equal(el('companionChat').hidden, true);
  assert.equal(el('conversationPanel').hidden, true);
  action.click();
  await settle();
  assert.equal(followed.id, 2);
  assert.equal(el('knowledgeDialog').open, false);
  assert.equal(el('companionChat').hidden, false);
  assert.equal(el('conversationPanel').hidden, false);
  assert.equal(d.activeElement, el('question'));
  assert.equal(el('question').value, 'Unsent question');
  assert.equal(
    calls.some(({ path }) => path === '/api/chat/open' || path === '/api/chat/send'),
    false,
  );
  el('knowledgeDialog').showModal();
  el('knowledgeTopicTab').click();
  await settle();
  await expand('knowledgeTopicPanel', '<Camera>');
  const conversationLinks = el('knowledgeTopicPanel').querySelector('details.knowledge-links');
  assert.equal(conversationLinks.open, false);
  assert.equal(conversationLinks.querySelector('summary').textContent, 'Conversations');
  conversationLinks.querySelector('summary').click();
  assert.equal(conversationLinks.open, true);
  assert.equal(conversationLinks.querySelector('ul button').textContent, conversation.title);
  click('knowledgeTopicPanel', 'Close topic');
  await settle();
  click('knowledgeTopicPanel', 'Reopen topic');
  await settle();
  click('knowledgeTopicPanel', 'Resume this topic');
  await settle();
  assert.deepEqual(
    calls.filter((call) => call.path.endsWith('/change')).map((call) => call.body.action),
    ['close', 'reopen', 'resume'],
  );
  click('knowledgeTopicPanel', 'Show message history');
  await settle();
  assert.equal(lastHistoryQuery().get('topic'), 'camera');
  assert.equal(lastHistoryQuery().has('conversation'), false);
  el('historySearch').value = 'example';
  el('historySearchForm').requestSubmit();
  await settle();
  assert.equal(lastHistoryQuery().get('q'), 'example');
  assert.equal(lastHistoryQuery().get('topic'), 'camera');
  el('topicMessages').querySelector('[data-message-select]').click();
  el('historySearch').value = 'unsubmitted edit';
  el('historyOlder').click();
  await settle();
  assert.equal(lastHistoryQuery().get('before'), '3');
  assert.equal(lastHistoryQuery().get('q'), 'example');
  el('topicMessages').querySelector('[data-message-select]').click();
  assert.equal(el('selectedMessages').textContent, 'Selected messages: 2');
  el('historyNewer').click();
  await settle();
  assert.equal(el('topicMessages').querySelector('[data-message-select]').checked, true);
  let selectionMenuClosed = false;
  el('messageSelectionOptions').hidePopover = () => (selectionMenuClosed = true);
  el('invertMessageSelection').click();
  assert.equal(selectionMenuClosed, true);
  assert.deepEqual(
    [...el('topicMessages').querySelectorAll('[data-message-select]')].map(
      ({ checked }) => checked,
    ),
    [false, true, true],
  );
  assert.equal(el('selectedMessages').textContent, 'Selected messages: 3');
  el('historyOlder').click();
  await settle();
  assert.equal(el('topicMessages').querySelector('[data-message-select]').checked, true);
  el('historyNewer').click();
  await settle();
  el('selectMessagePage').click();
  assert.equal(el('selectedMessages').textContent, 'Selected messages: 4');
  el('clearMessageSelection').click();
  assert.equal(el('selectedMessages').textContent, 'Selected messages: 0');
  assert.equal(el('messageEditButton').disabled, true);
  el('knowledgeTopicTab').click();
  await settle();
  el('manageTopics').click();
  await settle();
  assert.equal(el('knowledgeDialog').open, true);
  assert.equal(el('knowledgeHistoryPanel').hidden, false);
  assert.equal(lastHistoryQuery().has('topic'), false);
  assert.equal(
    el('topicMessages').querySelector('.manual').textContent,
    '<Camera> · Manual assignment',
  );
  let checks = [...el('topicMessages').querySelectorAll('input')];
  checks[0].click();
  checks[2].dispatchEvent(new w.MouseEvent('click', { bubbles: true, shiftKey: true }));
  assert.equal(el('selectedMessages').textContent, 'Selected messages: 3');
  assert.equal(el('messageEditButton').disabled, false);
  assert.equal(el('historyTopicTargets').hidden, false);
  assert.equal(el('historyTopicTargets').open, false);
  const targetsOpened = new Promise((resolve) =>
    el('historyTopicTargets').addEventListener('toggle', resolve, { once: true }),
  );
  el('historyTopicTargets').querySelector('summary').click();
  await targetsOpened;
  await settle();
  assert.equal(el('topicList').querySelector('[data-topic-title]').textContent, '<Camera>');
  assert.equal(el('topicList').querySelector('camera'), null);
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
  w.prompt = () => 'From selected';
  el('createTopic').click();
  await settle();
  assert.deepEqual(calls.findLast((call) => call.path.endsWith('/change')).body, {
    action: 'create',
    title: 'From selected',
  });
  assert.deepEqual(calls.findLast((call) => call.path.endsWith('/assign')).body, {
    action: 'add',
    ids: [1, 2, 3],
    topics: ['new-topic'],
  });
  for (const [button, action] of [
    ['excludeTopicMessages', 'exclude'],
    ['allowExcludedMessages', 'allow'],
  ]) {
    el(button).click();
    await settle();
    assert.equal(calls.findLast((call) => call.path.endsWith('/assign')).body.action, action);
  }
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
  assert.equal(el('messageEditButton').disabled, true);
  assert.equal(el('historyTopicTargets').open, false);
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
  assert.equal(el('knowledgeTopicTab').disabled, false);
  w.dispatchEvent(new w.CustomEvent('hlas:chat-state', { detail: { busy: false } }));
  el('knowledgeTopicTab').click();
  await settle();
  await expand('knowledgeTopicPanel', '<Camera>');
  const picker = el('knowledgeTopicPanel').querySelector('.knowledge-editor');
  const pickerOpened = new Promise((resolve) =>
    picker.addEventListener('toggle', resolve, { once: true }),
  );
  click('knowledgeTopicPanel', 'Merge into another topic');
  await pickerOpened;
  await settle();
  assert.deepEqual(
    [...picker.querySelectorAll('[data-results] button')].map((control) => control.textContent),
    ['Voice'],
  );
  click('knowledgeTopicPanel', 'Voice');
  await settle();
  assert.deepEqual(calls.findLast((call) => call.path.endsWith('/change')).body, {
    action: 'merge',
    topic: 'camera',
    target: 'voice',
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  await settle();
  const merged = el('knowledgeTopicPanel').querySelector('.list-disclosure[open]');
  assert.equal(merged.firstElementChild.textContent, 'Voice');
  click('knowledgeTopicPanel', 'Show message history');
  await settle();
  assert.equal(el('historyScope').value, 'linked');
  el('knowledgeTopicTab').click();
  await settle();
  await expand('knowledgeTopicPanel', 'Voice');
  const changes = () => calls.filter(({ path }) => path.endsWith('/change'));
  const changeCount = changes().length;
  for (const approved of [false, true]) {
    let question;
    w.confirm = (message) => {
      question = message;
      return approved;
    };
    click('knowledgeTopicPanel', 'Delete this topic');
    await settle();
    assert.equal(question, 'Delete topic “Voice” and its links? Messages will be kept.');
    assert.equal(changes().length, changeCount + Number(approved));
  }
  assert.deepEqual(changes().at(-1).body, { action: 'delete', topic: 'voice' });
  assert.equal(el('historyScope').value, 'all');
  assert.ok(!el('knowledgeTopicPanel').textContent.includes('Voice'));
  w.dispatchEvent(new w.Event('pagehide'));
  dom.window.close();
  console.log(
    'OK: bulk range selection, multiple topic targets, manual markers, undo, explicit deletion preview and memory choice, recomputation confirmation and busy locking.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
