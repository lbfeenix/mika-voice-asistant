const readPageHtml = require('./page-fixture.cjs');
// Real view, chat and speech controllers with synthetic audio/network only.
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const dom = new JSDOM(readPageHtml(), {
  url: 'http://127.0.0.1:8765/conversation',
  runScripts: 'outside-only',
});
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
  assert.ok(el('companionPhase').closest('.brand'));
  assert.equal(w.document.querySelector('.companion-status'), null);
  const actions = el('chatMessages').querySelector('.chat-message-actions');
  const replay = actions.querySelector('.answer-replay');
  assert.ok(actions.parentElement.matches('.eyebrow.chat-message-meta'));
  assert.ok(replay.querySelector('.ph-light.ph-play[aria-hidden="true"]'));
  assert.equal(replay.textContent.trim(), '');
  assert.equal(replay.getAttribute('aria-label'), 'Play response');
  assert.equal(actions.lastElementChild.classList.contains('message-copy'), true);
  el('assistantName').value = 'Mika';
  el('assistantName').dispatchEvent(new w.Event('input'));
  assert.equal(el('chatMessages').querySelector('.answer-replay'), replay);
  replay.click();
  await settle();
  const player = el('speechPlayer'),
    original = player.closest('.chat-message');
  assert.equal(original.dataset.messageKey, 'old');
  assert.equal(played.length, 1);
  const grid = el('companionVisual').parentElement;
  assert.deepEqual(
    Array.from(grid.children, (panel) => panel.id),
    ['companionVisual', 'companionTools', 'companionChat'],
  );
  assert.equal(el('toggleChat').getAttribute('aria-controls'), 'companionTools companionChat');
  const scrollPositions = [];
  Object.defineProperty(w, 'scrollY', {
    get: () => (el('companionChat').hidden ? 0 : 120),
  });
  w.scrollTo = (_x, y) => scrollPositions.push(y);
  el('toggleChat').click();
  assert.equal(el('companionChat').hidden, true);
  assert.equal(el('companionTools').hidden, true);
  assert.ok(grid.classList.contains('side-panels-hidden'));
  assert.ok(w.document.body.classList.contains('avatar-focus'));
  assert.ok(el('toggleChat').classList.contains('secondary'));
  assert.equal(el('toggleChat').getAttribute('aria-pressed'), 'false');
  assert.ok(el('toggleChat').querySelector('.ph-light.ph-chat-circle-dots[aria-hidden="true"]'));
  assert.equal(el('toggleChat').textContent.trim(), '');
  assert.equal(el('toggleChat').getAttribute('aria-expanded'), 'false');
  assert.equal(player.paused, false);
  el('toggleChat').click();
  assert.equal(el('companionChat').hidden, false);
  assert.equal(el('companionTools').hidden, false);
  assert.deepEqual(scrollPositions, [0, 120]);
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
  const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings;
  w.HlasSettings.get = (key) => structuredClone(defaults[key]);
  w.HlasSettings.notify = () => {};
  w.eval(fs.readFileSync('web/expressions.js', 'utf8'));
  const { mountReactions } = await import('../web/reactions.mjs');
  const reactions = mountReactions(w.document, w);
  assert.equal(reactions.match('zopakuj').event, 'repeat');
  assert.ok(reactions.availableIds().includes('repeat'));
  const repeatText = 'First 😀 complete sentence. Second 😢 complete sentence.';
  const clips = [];
  w.addEventListener('hlas:speech-clip', (event) => clips.push(event.detail));
  w.dispatchEvent(
    new w.CustomEvent('hlas:answer', { detail: { text: repeatText, messageKey: 'new' } }),
  );
  el('autoSpeak').checked = false;
  const beforeRepeat = synthesized.length;
  const ticket = reactions.request('repeat');
  await ticket.done;
  await settle();
  assert.deepEqual(synthesized.slice(beforeRepeat), [
    'First 😀 complete sentence.',
    'Second 😢 complete sentence.',
  ]);
  assert.equal(clips.at(-1).cues[0].emotion, 'happy');
  player.dispatchEvent(new w.Event('ended'));
  await settle();
  assert.equal(clips.at(-1).cues[0].emotion, 'sad', 'Later segments also restore facial cues');
  assert.equal(player.closest('.chat-message').dataset.messageKey, 'new');
  el('stopSpeech').click();
  const beforeReaction = synthesized.length;
  const definition = structuredClone(reactions.definition('repeat'));
  definition.text = { cs: ['Repeating now.'], en: ['Repeating now.'] };
  reactions.request('repeat', { definition });
  await settle();
  assert.deepEqual(synthesized.slice(beforeReaction), ['Repeating now.']);
  player.dispatchEvent(new w.Event('ended'));
  await settle();
  assert.equal(synthesized.length, beforeReaction + 1, 'Only the reaction needs synthesis');
  assert.equal(clips.at(-1).cues[0].emotion, 'happy');
  el('stopSpeech').click();
  reactions.request('repeat', { definition });
  await settle();
  const beforeCancelled = synthesized.length;
  reactions.cancel();
  await settle();
  assert.equal(synthesized.length, beforeCancelled, 'An interrupted repeat must not start later');
  await reactions.execute('repeat', () => true);
  await settle();
  assert.equal(synthesized.length, beforeCancelled, 'Local repeats reuse both recorded segments');
  assert.equal(w.HlasSpeech.busy, true);
  w.dispatchEvent(new w.CustomEvent('hlas:answer', { detail: { text: '', reset: true } }));
  await assert.rejects(
    w.HlasSpeech.repeatLastAnswer({ spoken: Promise.resolve(true), valid: () => true }),
    /There is no response to repeat/,
  );
  const interruptions = [];
  w.addEventListener('hlas:interrupt', (event) => interruptions.push(event));
  assert.equal(reactions.match('nemluv').event, 'speech-stop');
  el('autoSpeak').checked = true;
  el('streamSpeech').checked = true;
  const streamAnswer = (turn, text, phase = 'answering') => {
    w.dispatchEvent(
      new w.CustomEvent('hlas:answer-stream', {
        detail: { turn, text, phase, own: true, messageKey: 'new' },
      }),
    );
  };
  streamAnswer(100, 'The response starts here. The');
  await settle();
  assert.equal(player.paused, false);
  await reactions.request('speech-stop').done;
  assert.equal(player.paused, true, 'The command stops current answer playback');
  const mutedCount = synthesized.length;
  const completeAnswer = 'The response starts here. The remaining text is complete.';
  streamAnswer(100, completeAnswer);
  streamAnswer(100, completeAnswer, 'done');
  w.dispatchEvent(
    new w.CustomEvent('hlas:answer', {
      detail: { turn: 100, text: completeAnswer, auto: true, messageKey: 'new' },
    }),
  );
  state = {
    ...state,
    turn: 100,
    history: [{ role: 'assistant', content: completeAnswer }],
    saved_messages: [{ role: 'assistant', turn_id: 'new', content: completeAnswer }],
  };
  await refresh();
  assert.equal(synthesized.length, mutedCount, 'Later snapshots and completion stay silent');
  assert.ok(el('chatMessages').textContent.includes(completeAnswer));
  assert.equal(interruptions.length, 0, 'Silencing never interrupts LLM generation');
  streamAnswer(101, 'The next answer is spoken. More');
  await settle();
  assert.equal(synthesized.at(-1), 'The next answer is spoken.');
  assert.equal(player.paused, false, 'Future answers retain automatic speech');
  el('stopSpeech').click();
  streamAnswer(102, '');
  await reactions.request('speech-stop').done;
  const earlyMuteCount = synthesized.length;
  streamAnswer(102, 'This sentence arrived after the command.', 'done');
  await settle();
  assert.equal(synthesized.length, earlyMuteCount, 'Muting before the first TTS segment works');
  el('streamSpeech').checked = false;
  streamAnswer(103, '');
  await reactions.request('speech-stop').done;
  w.dispatchEvent(
    new w.CustomEvent('hlas:answer', {
      detail: { turn: 103, text: completeAnswer, auto: true, messageKey: 'new' },
    }),
  );
  await settle();
  assert.equal(synthesized.length, earlyMuteCount, 'Whole-response TTS also stays suppressed');
  el('chatMessages').querySelector('.answer-replay').click();
  await settle();
  assert.equal(synthesized.length, earlyMuteCount + 2, 'Manual replay still works after silencing');
  observer.disconnect();
  dom.window.close();
  console.log(
    'OK: settings switches, unified header status, answer-bound playback/replay and downloads, audio remains attached during streaming and view changes.',
  );
})().catch((error) => {
  dom.window.close();
  console.error(error);
  process.exitCode = 1;
});
