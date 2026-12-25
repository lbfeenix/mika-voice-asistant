const readPageHtml = require('./page-fixture.cjs');
// LLM requests keep their order while previous answers continue playing.
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const dom = new JSDOM(readPageHtml(), {
  url: 'http://127.0.0.1:8765',
  runScripts: 'outside-only',
});
const w = dom.window,
  el = (id) => w.document.getElementById(id),
  requests = [];
let chat = {
  conversation_id: 'chat-a',
  phase: 'answering',
  turn: 1,
  question: 'První',
  text: 'Odpovídám',
  history: [],
};
w.fetch = async (path, options = {}) => {
  requests.push({ path, body: options.body && JSON.parse(options.body) });
  let payload;
  if (path.startsWith('/api/chat/updates?'))
    return new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () =>
        reject(Object.assign(Error('Aborted'), { name: 'AbortError' })),
      );
    });
  if (path === '/api/app')
    payload = {
      csrf: 'test',
      auth: { connected: true, plan_enabled: true, active: 'account-a', revision: 1, accounts: [] },
    };
  else if (path === '/api/chat/models') payload = { models: [{ id: 'model', name: 'Model' }] };
  else if (path === '/api/chat/status') payload = chat;
  else if (path === '/api/chat/send') {
    chat = {
      ...chat,
      automatic_conversation_from: null,
      turn: chat.turn + 1,
      phase: 'answering',
      text: '',
      question: JSON.parse(options.body).question,
    };
    payload = { turn: chat.turn };
  } else if (path === '/api/chat/interrupt') {
    chat = { ...chat, phase: 'cancelled' };
    payload = {};
  } else throw Error('Unexpected path ' + path);
  return { ok: true, json: async () => payload };
};
const fire = (type, detail) => w.dispatchEvent(new w.CustomEvent(type, { detail }));
const wait = () => new Promise((resolve) => setTimeout(resolve, 25));
const refresh = async () => {
  fire('focus');
  await wait();
};
const sends = () => requests.filter((r) => r.path === '/api/chat/send');
let speechStops = 0;
w.addEventListener('hlas:speech-stop', () => speechStops++);
function question(text, id) {
  fire('hlas:transcript', { text, id, source: 'listener', interrupt: false });
}
(async () => {
  w.eval(fs.readFileSync('web/chat.js', 'utf8'));
  await wait();
  el('autoSendSTT').checked = true;
  fire('hlas:speech-state', { busy: true });
  const beforeStops = speechStops;
  question('Druhá', 'two');
  question('Třetí', 'three');
  question('Druhá', 'two');
  await wait();
  assert.equal(sends().length, 0);
  assert.equal(speechStops, beforeStops);
  assert.ok(el('voiceQueueStatus').textContent.includes('(2)'));
  fire('hlas:speech-state', { busy: false });
  await wait();
  assert.equal(sends().length, 0, 'TTS finishing before LLM does not release the queue');
  fire('hlas:speech-state', { busy: true });
  chat = {
    ...chat,
    conversation_id: 'chat-after-pause',
    automatic_conversation_from: 'chat-a',
    phase: 'done',
    question: '',
    text: '',
    history: [{ role: 'assistant', content: 'Odpověď' }],
  };
  await refresh();
  assert.equal(sends().length, 1, 'LLM completion releases the next question even while TTS plays');
  assert.equal(sends()[0].body.conversation_id, 'chat-after-pause');
  // Starting a new speech session briefly emits false before true, synchronously.
  fire('hlas:speech-state', { busy: false });
  fire('hlas:speech-state', { busy: true });
  await wait();
  assert.equal(
    sends().length,
    1,
    'Speech state cannot release a question while the preceding LLM is active',
  );
  fire('hlas:speech-state', { busy: false });
  await wait();
  assert.deepEqual(
    sends().map((r) => r.body.question),
    ['Druhá'],
  );
  assert.ok(el('voiceQueueStatus').textContent.includes('(1)'));
  await refresh();
  assert.equal(sends().length, 1, 'Only one request may be active');
  chat = { ...chat, phase: 'done', question: '', history: [] };
  el('question').value = 'Ruční koncept';
  await refresh();
  assert.equal(sends().length, 1);
  el('question').value = '';
  el('question').dispatchEvent(new w.Event('input'));
  await wait();
  assert.deepEqual(
    sends().map((r) => r.body.question),
    ['Druhá', 'Třetí'],
  );
  assert.equal(
    speechStops,
    beforeStops,
    'Sending subsequent questions must preserve previous playback',
  );
  question('Zrušit', 'four');
  await wait();
  el('clearVoiceQueue').click();
  assert.equal(el('voiceQueueStatus').textContent, '');
  question('Jiný chat nesmí dostat otázku', 'five');
  chat = { ...chat, conversation_id: 'chat-b', phase: 'idle', question: '', history: [] };
  await refresh();
  assert.equal(sends().length, 2);
  assert.equal(el('voiceQueueStatus').textContent, '');
  chat = { ...chat, phase: 'answering' };
  await refresh();
  question('Zastavit naslouchání', 'six');
  fire('hlas:listener-stop');
  chat = { ...chat, phase: 'done' };
  await refresh();
  assert.equal(sends().length, 2);
  fire('hlas:speech-state', { busy: true });
  question('Před přepnutím chatu', 'seven');
  fire('hlas:conversation-changing');
  fire('hlas:speech-state', { busy: false });
  await wait();
  assert.equal(
    sends().length,
    2,
    'Switch intent must clear the queue before stopping old audio can release it',
  );
  assert.equal(requests.filter((r) => r.path === '/api/chat/interrupt').length, 0);
  // A Home Assistant tool error must not put a failed voice command back into
  // the composer, where draft protection would block every fresh utterance.
  question('Unknown light above the computer', 'failed-home-command');
  await wait();
  const failedSends = sends().length;
  question('Old question waiting before failure', 'before-home-error');
  await wait();
  assert.ok(el('voiceQueueStatus').textContent);
  chat = {
    ...chat,
    phase: 'error',
    message: 'Home Assistant reported a tool error. Check the device state before retrying.',
  };
  await refresh();
  assert.equal(el('question').value, '', 'A failed voice command must not become a blocking draft');
  assert.equal(
    el('voiceQueueStatus').textContent,
    '',
    'Discard queued actions from before the error',
  );
  assert.equal(sends().length, failedSends, 'Never retry the failed command or old queued actions');
  const failure = el('chatMessages').querySelector('.reply-failure');
  assert.match(failure?.textContent ?? '', /Home Assistant reported a tool error/);
  fire('hlas:speech-state', { busy: true });
  question('Fresh question after the tool error', 'after-home-error');
  await wait();
  assert.equal(
    sends().length,
    failedSends + 1,
    'A fresh voice question can leave the terminal error state even during playback',
  );
  assert.equal(sends().at(-1).body.question, 'Fresh question after the tool error');
  chat = { ...chat, phase: 'error', message: 'Another tool error' };
  el('question').value = 'My typed draft';
  await refresh();
  assert.equal(el('question').value, 'My typed draft', 'Preserve text the user actually typed');
  el('question').value = 'Manual failed request';
  el('question').dispatchEvent(new w.Event('input'));
  await el('sendQuestion').onclick();
  await wait();
  chat = { ...chat, phase: 'error', message: 'Manual request failed' };
  await refresh();
  assert.equal(
    el('question').value,
    'Manual failed request',
    'Manual failures retain their recoverable draft',
  );

  const reply = (id, model, status = 'complete') => ({
    id,
    role: 'assistant',
    content: 'Stored reply',
    model,
    status,
  });
  const cloudReply = reply(2, 'gpt-test');
  chat = {
    ...chat,
    conversation_id: 'previously-shared',
    phase: 'idle',
    question: '',
    saved_messages: [reply(1, 'ollama:local'), cloudReply],
  };
  el('question').value = '';
  let confirmations = 0;
  w.confirm = () => {
    confirmations++;
    return false;
  };
  await refresh();
  const beforeCloud = sends().length;
  assert.equal(el('cloudChatNotice').hidden, false);
  question('Voice question in a previously shared chat', 'shared');
  await wait();
  assert.equal(sends().length, beforeCloud + 1);
  assert.equal(el('question').value, '');
  assert.equal(confirmations, 0);

  chat = {
    ...chat,
    phase: 'idle',
    saved_messages: [
      ...chat.saved_messages,
      reply(3, 'ollama:local'),
      reply(4, 'ollama-cloud:remote'),
      reply(5, 'local-memory'),
      reply(6, 'gpt-test', 'error'),
    ],
  };
  await refresh();
  assert.equal(el('cloudChatNotice').hidden, false);
  question('Show Charles Bridge on the map', 'new-local');
  await wait();
  assert.equal(sends().length, beforeCloud + 2);
  assert.equal(sends().at(-1).body.conversation_id, chat.conversation_id);
  assert.equal(sends().at(-1).body.question, 'Show Charles Bridge on the map');
  assert.equal(el('question').value, '');

  chat = { ...chat, phase: 'idle' };
  await refresh();
  el('question').value = 'Manual follow-up';
  el('question').dispatchEvent(new w.Event('input'));
  await el('sendQuestion').onclick();
  await wait();
  assert.equal(sends().length, beforeCloud + 3);
  assert.equal(sends().at(-1).body.conversation_id, chat.conversation_id);
  assert.equal(el('question').value, '');

  chat = {
    ...chat,
    phase: 'idle',
    conversation_id: 'reopened-after-failure',
    saved_messages: [reply(7, 'ollama:local'), reply(8, 'gpt-test', 'error')],
  };
  await refresh();
  el('chatModel').dispatchEvent(new w.Event('change'));
  question('Show the bridge on the map', 'reopened');
  await wait();
  assert.equal(sends().length, beforeCloud + 4);
  assert.equal(sends().at(-1).body.conversation_id, 'reopened-after-failure');
  assert.equal(el('question').value, '');
  assert.equal(confirmations, 0, 'The selected model accepts both voice and typed questions');

  dom.window.close();
  console.log(
    'OK: voice FIFO waits only for LLM, preserves playing speech and drafts, rejects duplicates and clears on cancel/chat switch/stop.',
  );
})().catch((error) => {
  dom.window.close();
  console.error(error);
  process.exitCode = 1;
});
