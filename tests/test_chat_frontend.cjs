// Exercise the actual chat UI controller with an in-memory DOM and HTTP fixtures.
// This does not replace a real-browser layout or authentication check.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const { readTemplates } = require('./page-fixture.cjs');
const { document: templates } = new JSDOM(
  readTemplates(
    'chatAttachmentLinkTemplate',
    'chatEmptyTemplate',
    'chatExternalLinkTemplate',
    'chatMessageTemplate',
    'chatProgressTemplate',
  ),
).window;
class Element {
  constructor() {
    this.value = '';
    this.childNodes = [];
    this.disabled = false;
    this.hidden = false;
    this.open = false;
    this.scrollHeight = 0;
    this.scrollTop = 0;
    this.clientHeight = 0;
    this.scrollCalls = [];
    this.listeners = new Map();
  }
  get children() {
    return this.childNodes;
  }
  scrollTo(options) {
    this.scrollCalls.push(options);
    this.scrollTop = Math.max(0, Math.min(options.top, this.scrollHeight - this.clientHeight));
  }
  replaceChildren(...children) {
    this.childNodes = children;
    this.value = children[0]?.value || '';
  }
  add(option) {
    this.childNodes.push(option);
    if (this.childNodes.length === 1) this.value = option.value;
  }
  append(...children) {
    this.childNodes.push(...children);
  }
  setAttribute(name, value) {
    this[name] = value;
  }
  showModal() {
    this.open = true;
  }
  close() {
    this.open = false;
  }
  addEventListener(name, callback) {
    this.listeners.set(name, callback);
  }
  focus() {}
}
const nodes = new Map(),
  listeners = new Map(),
  requests = [];
const el = (id) => {
  if (!nodes.has(id)) nodes.set(id, new Element());
  return nodes.get(id);
};
let current = { phase: 'idle', history: [], text: '', question: '', turn: 0 };
let connected = false;
let localExecutions = 0;
let resetFailure = false;
let searchSettings = { provider: 'none', region: 'auto', has_key: false };
let blueskySettings = { handle: '', connected: false, sources: ['hackernews'] };
const completedEvents = [];
async function fetch(path, options = {}) {
  requests.push({ path, options });
  let payload;
  if (path === '/api/app')
    payload = {
      csrf: 'test-csrf',
      auth: {
        connected,
        plan_enabled: connected,
        active: connected ? 'connection-test' : null,
        revision: 'test',
        accounts: [],
        message: 'Test',
      },
    };
  else if (path === '/api/chat/status') payload = current;
  else if (path === '/api/chat/models')
    payload = { models: [{ id: 'test-model', name: 'Model Test' }] };
  else if (path === '/api/ollama/web-search') {
    if (options.body) {
      assert.equal(options.headers['X-Local-Token'], 'test-csrf');
      const { provider, region, key } = JSON.parse(options.body);
      searchSettings = {
        provider,
        region,
        has_key: key === undefined ? searchSettings.has_key : !!key,
      };
    }
    payload = searchSettings;
  } else if (path === '/api/last30days') {
    if (options.body) {
      assert.equal(options.headers['X-Local-Token'], 'test-csrf');
      const { handle, password } = JSON.parse(options.body);
      blueskySettings = {
        handle,
        connected: Boolean(password),
        sources: password ? ['bluesky', 'hackernews'] : ['hackernews'],
      };
    }
    payload = blueskySettings;
  } else if (path === '/api/chat/interrupt') {
    current = { ...current, phase: 'cancelled', message: 'Přerušeno' };
    payload = { phase: 'cancelled' };
  } else if (path === '/api/chat/reset') {
    if (resetFailure)
      return { ok: false, json: async () => ({ error: 'Could not start a conversation.' }) };
    current = {
      conversation_id: 'new-' + current.turn,
      phase: 'idle',
      history: [],
      text: '',
      question: '',
      turn: current.turn + 1,
    };
    payload = { ok: true };
  } else if (path === '/api/chat/local-action/claim')
    payload =
      current.response_kind === 'development-draft'
        ? { event: 'development-draft', draft: 'Prepare a fix', agent: 'codex' }
        : { event_id: 'dance-stop' };
  else if (path === '/api/chat/local-action/complete') {
    if (current.response_kind === 'development-draft') {
      current = { ...current, phase: 'done', pending_local_action: null };
      return { ok: true, json: async () => ({ ok: true }) };
    }
    assert.equal(localExecutions, 1);
    assert.equal(completedEvents.length, 0, 'No acknowledgment is emitted before browser success');
    current = {
      ...current,
      phase: 'done',
      pending_local_action: null,
      reaction: { event: 'dance-stop', id: 'dance-stop', text: 'Dance stopped' },
      history: [
        { role: 'user', content: 'Please stop moving' },
        { role: 'assistant', content: 'Dance stopped' },
      ],
    };
    payload = { ok: true };
  } else if (path === '/api/chat/send') {
    const body = JSON.parse(options.body);
    assert.equal(options.headers['X-Local-Token'], 'test-csrf');
    const previousHistory = current.history;
    current = {
      conversation_id: body.conversation_id,
      phase: 'done',
      history: [
        { role: 'user', content: body.question },
        { role: 'assistant', content: 'Dobrý den.' },
      ],
      text: '',
      question: '',
      message: 'Hotovo',
      turn: current.turn + 1,
    };
    if (body.question === 'Remember this fact')
      current = {
        ...current,
        response_kind: 'knowledge-command',
        reaction: { event: 'knowledge-changed', text: 'Saved acknowledgment' },
      };
    if (body.question === 'Please stop moving')
      current = {
        ...current,
        phase: 'answering',
        response_kind: 'local-event',
        conversation_id: 'one',
        reaction: null,
        pending_local_action: {
          token: 'synthetic-action-token',
          turn: current.turn,
          conversation_id: 'one',
          event_id: 'dance-stop',
        },
      };
    if (body.question === 'Prepare a fix')
      current = {
        ...current,
        phase: 'answering',
        response_kind: 'development-draft',
        conversation_id: 'one',
        history: previousHistory,
        pending_local_action: {
          token: 'development-action-token',
          turn: current.turn,
          conversation_id: 'one',
          event: 'development-draft',
        },
      };
    payload = { accepted: true, turn: current.turn };
  } else throw new Error('Unexpected route: ' + path);
  return { ok: true, json: async () => payload };
}
const window = {
  location: { search: '', pathname: '/' },
  ResizeObserver: class {
    constructor(callback) {
      this.callback = callback;
      this.targets = new Set();
      window.messageResizeObserver = this;
    }
    disconnect() {
      this.targets.clear();
    }
    observe(target) {
      this.targets.add(target);
    }
  },
  addEventListener: (name, fn) => listeners.set(name, fn),
  dispatchEvent(event) {
    listeners.get(event.type)?.(event);
  },
};
const context = vm.createContext({
  document: { getElementById: (id) => templates.getElementById(id) ?? el(id) },
  window,
  Option: function (label, value) {
    this.textContent = label;
    this.value = value;
  },
  fetch,
  URLSearchParams,
  CustomEvent: function (type, options) {
    this.type = type;
    this.detail = options?.detail;
  },
  setTimeout: () => 1,
  clearTimeout() {},
  console,
});
const settle = () => new Promise((resolve) => setImmediate(resolve));
(async () => {
  const messages = el('chatMessages');
  messages.scrollHeight = 1200;
  messages.clientHeight = 200;
  current = {
    ...current,
    conversation_id: 'initial',
    history: [{ role: 'assistant', content: 'An existing answer' }],
  };
  vm.runInContext(fs.readFileSync('web/chat.js', 'utf8'), context);
  await settle();
  assert.equal(el('last30daysHandle').value, '');
  assert.equal(el('last30daysRemove').hidden, true);
  el('last30daysHandle').value = 'mika.example';
  el('last30daysPassword').value = 'aaaa-bbbb-cccc-dddd';
  await el('last30daysSave').listeners.get('click')();
  assert.equal(el('last30daysPassword').value, '');
  assert.equal(el('last30daysPassword').placeholder, '••••••••');
  assert.equal(el('last30daysRemove').hidden, false);
  await el('last30daysRemove').listeners.get('click')();
  assert.equal(el('last30daysHandle').value, '');
  assert.equal(el('last30daysPassword').placeholder, '');
  assert.equal(el('last30daysRemove').hidden, true);
  assert.equal(el('ollamaWebProvider').value, 'none');
  assert.equal(el('ollamaWebKey').placeholder, '');
  el('ollamaWebProvider').value = 'ollama';
  el('ollamaWebProvider').listeners.get('change')();
  assert.equal(el('ollamaWebOptions').hidden, false);
  assert.equal(el('ddgsWebOptions').hidden, true);
  el('ollamaWebKey').value = 'test-key';
  await el('ollamaWebSave').listeners.get('click')();
  assert.equal(el('ollamaWebKey').value, '');
  assert.equal(el('ollamaWebKey').placeholder, '••••••••');
  assert.equal(el('ollamaWebRemove').disabled, false);
  el('ollamaWebProvider').value = 'ddgs';
  el('ollamaWebProvider').listeners.get('change')();
  assert.equal(el('ollamaWebOptions').hidden, true);
  assert.equal(el('ddgsWebOptions').hidden, false);
  el('ddgsWebRegion').value = 'cz-cs';
  await el('ollamaWebSave').listeners.get('click')();
  assert.equal(el('ollamaWebKey').placeholder, '••••••••');
  await el('ollamaWebRemove').listeners.get('click')();
  assert.equal(el('ollamaWebProvider').value, 'ddgs');
  assert.equal(el('ollamaWebKey').placeholder, '');
  assert.equal(el('ollamaWebRemove').disabled, true);
  assert.deepEqual(
    requests
      .filter(({ path, options }) => path === '/api/ollama/web-search' && options.body)
      .map(({ options }) => JSON.parse(options.body)),
    [
      { provider: 'ollama', region: 'auto', key: 'test-key' },
      { provider: 'ddgs', region: 'cz-cs' },
      { provider: 'ddgs', region: 'cz-cs', key: '' },
    ],
  );
  assert.equal(messages.scrollCalls.length, 1, 'Loading history scrolls to the latest message');
  assert.equal(messages.scrollCalls.at(-1).top, 1200);
  assert.equal(messages.scrollCalls.at(-1).behavior, 'instant');
  messages.scrollTop = 0;
  messages.scrollHeight = 1600;
  current = { ...current, phase: 'answering', question: 'New question', text: 'Partial answer' };
  await listeners.get('focus')();
  assert.equal(messages.scrollCalls.length, 2, 'New messages scroll even from older history');
  assert.equal(messages.scrollCalls.at(-1).top, 1600);
  current = { ...current, text: 'A longer partial answer' };
  messages.scrollHeight = 1800;
  await listeners.get('focus')();
  assert.equal(messages.scrollCalls.at(-1).top, 1800, 'Streaming follows the growing answer');
  assert.equal(messages.scrollCalls.at(-1).behavior, 'instant');
  const scrollCount = messages.scrollCalls.length;
  messages.scrollTop = 0;
  await listeners.get('focus')();
  assert.equal(messages.scrollCalls.length, scrollCount, 'Unchanged polling preserves scrolling');
  current = { ...current, conversation_id: 'another' };
  await listeners.get('focus')();
  assert.equal(messages.scrollCalls.length, scrollCount + 1, 'Opening another chat scrolls down');
  const frames = [];
  window.requestAnimationFrame = (callback) => frames.push(callback);
  const flushFrame = () => frames.splice(0).forEach((callback) => callback());
  const resize = () => window.messageResizeObserver.callback();
  const manualScroll = (top) => {
    messages.scrollTop = top;
    messages.listeners.get('scroll')();
  };
  current = { ...current, text: 'An answer that changes layout' };
  const beforeFrame = messages.scrollCalls.length;
  await listeners.get('focus')();
  assert.equal(messages.scrollCalls.length, beforeFrame, 'Wait for the completed render');
  messages.scrollHeight = 2200;
  messages.clientHeight = 160;
  resize();
  resize();
  assert.equal(frames.length, 1, 'Coalesce rendering and resize notifications');
  flushFrame();
  assert.equal(messages.scrollTop, 2040, 'Use the final content and viewport sizes');
  assert(window.messageResizeObserver.targets.has(messages));
  for (const child of messages.children)
    assert(window.messageResizeObserver.targets.has(child), 'Watch overflowing message content');
  messages.scrollHeight = 2500;
  resize();
  flushFrame();
  assert.equal(messages.scrollTop, 2340, 'Follow content that grows after rendering');
  messages.clientHeight = 100;
  resize();
  flushFrame();
  assert.equal(messages.scrollTop, 2400, 'Follow a shrinking chat viewport');
  manualScroll(300);
  messages.scrollHeight = 2600;
  resize();
  flushFrame();
  assert.equal(messages.scrollTop, 300, 'Resizing preserves manual reading of older messages');
  current = { ...current, text: 'The next streamed update' };
  await listeners.get('focus')();
  flushFrame();
  assert.equal(messages.scrollTop, 2500, 'New content resumes automatic scrolling');
  messages.clientHeight = 0;
  messages.scrollTop = 0;
  resize();
  flushFrame();
  messages.clientHeight = 200;
  resize();
  flushFrame();
  assert.equal(messages.scrollTop, 2400, 'Revealing the chat reaches the latest message');
  delete window.requestAnimationFrame;
  current = { phase: 'idle', history: [], text: '', question: '', turn: 0 };
  await listeners.get('focus')();
  assert.equal(el('sendQuestion').disabled, true);
  assert.equal(el('chatLogin').disabled, false);
  connected = true;
  await listeners.get('focus')();
  assert.equal(el('chatModel').value, 'test-model');
  listeners.get('hlas:transcript')({ detail: 'Jak se máš?' });
  assert.equal(el('question').value, 'Jak se máš?');
  assert.equal(el('sendQuestion').disabled, false);
  el('searchSavedMemory').checked = true;
  await el('sendQuestion').onclick();
  await settle();
  assert.equal(el('searchSavedMemory').checked, false);
  assert.equal(
    JSON.parse(requests.find((r) => r.path === '/api/chat/send').options.body).search_saved_memory,
    true,
  );
  assert.equal(el('question').value, '');
  assert.equal(el('chatMessages').childNodes.length, 2);
  assert.equal(
    el('chatMessages').childNodes[1].querySelector('.chat-content').textContent,
    'Dobrý den.',
  );
  assert.equal(requests.filter((r) => r.path === '/api/chat/send').length, 1);
  el('autoSendSTT').checked = true;
  listeners.get('hlas:transcript')({
    detail: { text: 'Automatická otázka', id: 'clip-1', source: 'listener' },
  });
  await settle();
  await settle();
  assert.equal(requests.filter((r) => r.path === '/api/chat/send').length, 2);
  assert.equal(
    JSON.parse(requests.findLast((r) => r.path === '/api/chat/send').options.body)
      .search_saved_memory,
    undefined,
  );
  listeners.get('hlas:transcript')({
    detail: { text: 'Automatická otázka', id: 'clip-1', source: 'listener' },
  });
  await settle();
  assert.equal(
    requests.filter((r) => r.path === '/api/chat/send').length,
    2,
    'Same clip must not be sent twice',
  );
  el('question').value = 'Rozepsaná ruční otázka';
  listeners.get('hlas:transcript')({
    detail: { text: 'Nová věta', id: 'clip-2', source: 'listener' },
  });
  await settle();
  assert.equal(el('question').value, 'Rozepsaná ruční otázka');
  assert.equal(
    requests.filter((r) => r.path === '/api/chat/send').length,
    2,
    'Do not overwrite or send a manual draft',
  );
  el('question').value = '';
  current = {
    ...current,
    phase: 'answering',
    question: 'Původní otázka',
    text: 'Nedokončená odpověď',
  };
  await listeners.get('focus')();
  assert.equal(el('sendQuestion').disabled, true);
  await listeners.get('hlas:transcript')({
    detail: {
      text: 'Otázka po přerušení',
      id: 'clip-interrupt',
      source: 'listener',
      interrupt: true,
    },
  });
  await settle();
  await settle();
  const sequence = requests.filter(
    (r) => r.path === '/api/chat/send' || r.path === '/api/chat/interrupt',
  );
  assert.equal(sequence.at(-2).path, '/api/chat/interrupt');
  assert.equal(sequence.at(-1).path, '/api/chat/send');
  assert.equal(JSON.parse(sequence.at(-1).options.body).question, 'Otázka po přerušení');
  const reactions = [],
    answers = [],
    streams = [];
  window.HlasReactions = { definition: () => ({ enabled: true }) };
  window.addEventListener('hlas:knowledge-changed', (event) => reactions.push(event.detail));
  window.addEventListener('hlas:answer', (event) => answers.push(event.detail));
  window.addEventListener('hlas:answer-stream', (event) => streams.push(event.detail));
  el('question').value = 'Remember this fact';
  el('question').oninput();
  await el('sendQuestion').onclick();
  await settle();
  assert.equal(reactions.length, 1, 'Only a completed local save emits the memory reaction');
  assert.equal(reactions[0].text, 'Saved acknowledgment');
  assert.equal(answers.at(-1).auto, false, 'Event speech replaces ordinary automatic reading');
  assert.equal(
    streams.at(-1).own,
    false,
    'Memory confirmation never opens a streaming speech session',
  );
  await listeners.get('focus')();
  assert.equal(reactions.length, 1, 'Polling cannot replay the reaction');
  window.HlasReactions = {
    availableIds: () => ['dance-stop'],
    execute: async (id, valid) => {
      assert.equal(id, 'dance-stop');
      assert(valid());
      localExecutions++;
      return true;
    },
  };
  window.addEventListener('hlas:local-event-completed', (event) =>
    completedEvents.push(event.detail),
  );
  el('question').value = 'Please stop moving';
  el('question').oninput();
  await el('sendQuestion').onclick();
  await settle();
  await settle();
  await listeners.get('focus')();
  assert.equal(localExecutions, 1);
  assert.equal(completedEvents.length, 1);
  assert.equal(completedEvents[0].id, 'dance-stop');
  assert.equal(answers.at(-1).auto, false);
  assert.equal(streams.at(-1).own, false);
  await listeners.get('focus')();
  assert.equal(localExecutions, 1, 'Polling cannot execute a claimed action twice');
  const drafts = [];
  window.HlasDevelopmentTasks = { draft: (...args) => drafts.push(args) };
  el('question').value = 'Prepare a fix';
  el('question').oninput();
  await el('sendQuestion').onclick();
  await settle();
  await listeners.get('focus')();
  assert.deepEqual(drafts, [['Prepare a fix', 'codex']]);
  assert.equal(answers.at(-1).text, 'Dance stopped');
  assert.equal(answers.at(-1).auto, false);
  assert.equal(streams.at(-1).own, false);
  assert.equal(completedEvents.length, 1);
  let releasePreparation;
  window.HlasSettings = {
    beforeSend: () =>
      new Promise((resolve) => {
        releasePreparation = resolve;
      }),
  };
  el('question').value = 'A question still being prepared';
  el('question').oninput();
  const sendsBeforeStop = requests.filter((request) => request.path === '/api/chat/send').length;
  const pendingSubmission = el('sendQuestion').onclick();
  await settle();
  context.setTimeout = (callback, delay) =>
    delay === 100 || delay === 200 ? setTimeout(callback, delay) : 1;
  window.dispatchEvent(
    new context.CustomEvent('hlas:interrupt', {
      detail: { stopActions: true, preserveMusic: true },
    }),
  );
  releasePreparation();
  await pendingSubmission;
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(
    requests.filter((request) => request.path === '/api/chat/send').length,
    sendsBeforeStop,
    'Stop prevents a prepared question from reaching the LLM',
  );
  const resetEvents = [];
  window.addEventListener('hlas:speech-stop', () => resetEvents.push('speech-stop'));
  window.addEventListener('hlas:answer', ({ detail }) => {
    if (detail.reset) resetEvents.push('clear-answer');
  });
  window.HlasReactions.definition = (event) => ({ enabled: event === 'conversation-new' });
  window.HlasReactions.run = (event) => resetEvents.push(event);
  resetFailure = true;
  assert.equal(await window.HlasChat.startNewConversation(), false);
  assert.deepEqual(resetEvents, ['speech-stop']);
  assert.equal(el('chatStatus').textContent, 'Could not start a conversation.');
  assert.ok(messages.childNodes.length);
  resetFailure = false;
  resetEvents.length = 0;
  const creating = el('newChat').onclick();
  assert.equal(await window.HlasChat.startNewConversation(), false);
  assert.equal(await creating, true);
  assert.deepEqual(resetEvents, ['speech-stop', 'clear-answer', 'conversation-new']);
  assert.deepEqual(
    messages.childNodes.map((node) => node.className),
    ['empty'],
  );
  assert.equal(el('chatStatus').textContent, 'New conversation ready.');
  assert.equal(el('newChat').disabled, true);
  assert.equal(requests.filter((request) => request.path === '/api/chat/reset').length, 2);

  window.HlasSettings.beforeSend = async () => {};
  const destination = current.conversation_id;
  assert.equal(window.HlasChat.followUpOnMessage({ id: 21, content: 'Archived answer' }), true);
  assert.equal(el('chatMessageReference').hidden, false);
  assert.equal(el('chatMessageReferenceNumber').textContent, '#21');
  assert.equal(el('chatMessageReferencePreview').textContent, 'Archived answer');
  assert.equal(el('chatMessageReferenceCloud').hidden, false);
  el('clearChatMessageReference').onclick();
  assert.equal(el('chatMessageReference').hidden, true);

  window.HlasChat.followUpOnMessage({ id: 37, content: 'Another archived answer' });
  const sendsBeforeFollowUp = requests.filter(
    (request) => request.path === '/api/chat/send',
  ).length;
  el('question').value = '';
  await listeners.get('hlas:transcript')({
    detail: { id: 'follow-up-voice', text: 'Expand on that', forceSend: true },
  });
  assert.equal(el('question').value, 'Expand on that');
  assert.equal(
    requests.filter((request) => request.path === '/api/chat/send').length,
    sendsBeforeFollowUp,
  );
  await el('sendQuestion').onclick();
  assert.equal(
    requests.filter((request) => request.path === '/api/chat/send').length,
    sendsBeforeFollowUp + 1,
  );
  const sent = JSON.parse(requests.findLast(({ path }) => path === '/api/chat/send').options.body);
  assert.equal(sent.conversation_id, destination);
  assert.equal(sent.reference_message_id, 37);
  assert.equal(sent.question, 'Expand on that');
  assert.equal(el('chatMessageReference').hidden, true);
  window.HlasChat.followUpOnMessage({ id: 37, content: 'Another archived answer' });
  assert.equal(await window.HlasChat.startNewConversation(), true);
  assert.equal(el('chatMessageReference').hidden, true);
  console.log(
    'OK: sign-in state, model selection, transcript handoff, explicit question submission and response rendering.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
