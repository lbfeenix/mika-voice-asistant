// Real view, chat and speech controllers with synthetic audio/network only.
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const dom = new JSDOM(
  fs.readFileSync('web/index.html', 'utf8').replace('<body>', '<body class="conversation-page">'),
  { url: 'http://127.0.0.1:8765/conversation', runScripts: 'outside-only' },
);
const w = dom.window,
  el = (id) => w.document.getElementById(id),
  played = [],
  synthesized = [];
w.HlasSettings = { updateBrand() {}, restoreSelect() {} };
w.SpeechChunks = require('../web/speech-chunks.js');
w.setTimeout = () => 1;
w.clearTimeout = () => {};
const paused = new WeakMap();
Object.defineProperty(w.HTMLMediaElement.prototype, 'paused', {
  get() {
    return paused.get(this) !== false;
  },
});
w.HTMLMediaElement.prototype.play = async function () {
  paused.set(this, false);
  played.push(this.src);
  this.dispatchEvent(new w.Event('playing'));
};
w.HTMLMediaElement.prototype.pause = function () {
  paused.set(this, true);
  this.dispatchEvent(new w.Event('pause'));
};
w.HTMLMediaElement.prototype.load = function () {};
let url = 0;
w.URL.createObjectURL = () => `blob:clip-${++url}`;
w.URL.revokeObjectURL = () => {};
let state = {
  conversation_id: 'chat',
  db_turn: 'old',
  phase: 'done',
  turn: 1,
  history: [{ role: 'assistant', content: 'První odpověď. Druhá věta.' }],
  saved_messages: [{ role: 'assistant', turn_id: 'old', content: 'První odpověď. Druhá věta.' }],
  question: '',
  text: '',
};
w.fetch = async (path, options = {}) => {
  let payload;
  if (path === '/api/app')
    payload = {
      csrf: 'test',
      auth: { connected: true, plan_enabled: true, active: 'test', revision: 1, accounts: [] },
    };
  else if (path === '/api/chat/models') payload = { models: [{ id: 'test', name: 'Test' }] };
  else if (path === '/api/chat/status') payload = state;
  else if (path === '/api/speech/voices')
    payload = { voices: [{ id: 'voice', name: 'Hlas', installed: true }] };
  else if (path === '/api/speech/synthesize') {
    synthesized.push(JSON.parse(options.body).text);
    return { ok: true, headers: { get: () => '.1' }, blob: async () => new w.Blob(['audio']) };
  } else throw Error(path);
  return { ok: true, json: async () => payload };
};
const settle = async () => {
  for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r));
};
const refresh = async () => {
  w.dispatchEvent(new w.Event('focus'));
  await settle();
};
(async () => {
  w.eval(fs.readFileSync('web/conversation.js', 'utf8'));
  w.eval(fs.readFileSync('web/speech.js', 'utf8'));
  w.eval(fs.readFileSync('web/chat.js', 'utf8'));
  await settle();
  assert.ok(el('autoSendSTT').closest('#conversationSettings'));
  const status = el('companionPhase').closest('.companion-status');
  assert.ok(status.nextElementSibling.matches('.chat-library'));
  assert.ok(status.contains(el('companionWake')));
  el('chatMessages').querySelector('.answer-replay').click();
  await settle();
  const player = el('speechPlayer'),
    original = player.closest('.chat-message');
  assert.equal(original.dataset.messageKey, 'old');
  assert.equal(played.length, 1);
  el('toggleChat').click();
  assert.equal(el('companionChat').hidden, true);
  assert.ok(el('companionVisual').closest('.companion-grid').classList.contains('chat-hidden'));
  assert.ok(w.document.body.classList.contains('avatar-focus'));
  assert.ok(el('toggleChat').classList.contains('secondary'));
  assert.equal(el('toggleChat').getAttribute('aria-pressed'), 'false');
  assert.ok(el('toggleChat').querySelector('svg.chat-icon path'));
  assert.equal(el('toggleChat').textContent, '');
  assert.equal(el('toggleChat').getAttribute('aria-expanded'), 'false');
  assert.equal(player.paused, false);
  el('toggleChat').click();
  assert.equal(el('companionChat').hidden, false);
  assert.equal(played.length, 1, 'Hiding and showing chat must not restart audio');
  assert.equal(w.document.body.classList.contains('avatar-focus'), false);
  assert.equal(el('toggleChat').classList.contains('secondary'), false);
  assert.deepEqual(
    synthesized.slice(0, 2),
    ['První odpověď.', 'Druhá věta.'],
    'Saved answers use the shared segment queue',
  );
  const removals = [];
  const observer = new w.MutationObserver((records) => {
    for (const record of records) removals.push(...record.removedNodes);
  });
  observer.observe(el('chatMessages'), { childList: true, subtree: true });
  state = {
    ...state,
    db_turn: 'new',
    turn: 2,
    phase: 'answering',
    question: 'Další otázka',
    text: 'Další odpověď',
  };
  await refresh();
  assert.equal(player.closest('.chat-message'), original);
  assert.equal(player.paused, false);
  assert.equal(
    removals.some((node) => node === player || node.contains?.(player)),
    false,
    'Chat updates must keep the playing audio and ancestors attached',
  );
  el('responseFormat').value = 'plain';
  el('responseFormat').dispatchEvent(new w.Event('change'));
  await settle();
  assert.equal(player.closest('.chat-message'), original);
  assert.equal(played.length, 1, 'Repainting must not restart playback');
  state = {
    ...state,
    phase: 'done',
    question: '',
    text: '',
    history: [{ role: 'assistant', content: 'Nová hotová odpověď.' }],
    saved_messages: [
      ...state.saved_messages,
      { role: 'assistant', turn_id: 'new', content: 'Nová hotová odpověď.' },
    ],
  };
  await refresh();
  el('chatMessages').querySelector('[data-message-key="new"] .answer-replay').click();
  await settle();
  assert.equal(player.closest('.chat-message').dataset.messageKey, 'new');
  assert.equal(synthesized.at(-1), 'Nová hotová odpověď.');
  assert.ok(player.parentElement.contains(el('downloadSpeech')));
  observer.disconnect();
  dom.window.close();
  console.log(
    'OK: settings switches, merged status above library, answer-bound playback/replay and downloads, audio remains attached during streaming and view changes.',
  );
})().catch((error) => {
  dom.window.close();
  console.error(error);
  process.exitCode = 1;
});
