// Exercise the actual chat UI controller with an in-memory DOM and HTTP fixtures.
// This does not replace a real-browser layout or authentication check.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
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
  }
  scrollTo(options) {
    this.scrollCalls.push(options);
    this.scrollTop = options.top;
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
  showModal() {
    this.open = true;
  }
  close() {
    this.open = false;
  }
  addEventListener() {}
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
  else if (path === '/api/chat/interrupt') {
    current = { ...current, phase: 'cancelled', message: 'Přerušeno' };
    payload = { phase: 'cancelled' };
  } else if (path === '/api/chat/local-action/claim') payload = { event_id: 'dance-stop' };
  else if (path === '/api/chat/local-action/complete') {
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
    current = {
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
        response_kind: 'memory-save',
        reaction: { event: 'memory-save', text: 'Saved acknowledgment' },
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
    payload = { accepted: true, turn: current.turn };
  } else throw new Error('Unexpected route: ' + path);
  return { ok: true, json: async () => payload };
}
const window = {
  location: { search: '', pathname: '/' },
  addEventListener: (name, fn) => listeners.set(name, fn),
  dispatchEvent(event) {
    listeners.get(event.type)?.(event);
  },
};
const context = vm.createContext({
  document: { getElementById: el, createElement: () => new Element() },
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
  assert.equal(messages.scrollCalls.length, 1, 'Loading history scrolls to the latest message');
  assert.equal(messages.scrollCalls.at(-1).top, 1200);
  assert.equal(messages.scrollCalls.at(-1).behavior, 'smooth');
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
  assert.equal(messages.scrollCalls.at(-1).behavior, 'smooth');
  const scrollCount = messages.scrollCalls.length;
  messages.scrollTop = 0;
  await listeners.get('focus')();
  assert.equal(messages.scrollCalls.length, scrollCount, 'Unchanged polling preserves scrolling');
  current = { ...current, conversation_id: 'another' };
  await listeners.get('focus')();
  assert.equal(messages.scrollCalls.length, scrollCount + 1, 'Opening another chat scrolls down');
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
  await el('sendQuestion').onclick();
  await settle();
  assert.equal(el('question').value, '');
  assert.equal(el('chatMessages').childNodes.length, 2);
  assert.equal(el('chatMessages').childNodes[1].childNodes[1].textContent, 'Dobrý den.');
  assert.equal(requests.filter((r) => r.path === '/api/chat/send').length, 1);
  el('autoSendSTT').checked = true;
  listeners.get('hlas:transcript')({
    detail: { text: 'Automatická otázka', id: 'clip-1', source: 'listener' },
  });
  await settle();
  await settle();
  assert.equal(requests.filter((r) => r.path === '/api/chat/send').length, 2);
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
  window.addEventListener('hlas:memory-saved', (event) => reactions.push(event.detail));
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
  console.log(
    'OK: sign-in state, model selection, transcript handoff, explicit question submission and response rendering.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
