const readPageHtml = require('./page-fixture.cjs');
// Actual chat rendering with deterministic local dates and real translation catalogs.
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  { JSDOM } = require('jsdom');
const dom = new JSDOM(readPageHtml(), {
  url: 'http://127.0.0.1:8765',
  runScripts: 'outside-only',
});
const w = dom.window,
  el = (id) => w.document.getElementById(id),
  NativeDate = w.Date;
let now = new NativeDate(2026, 10, 6, 16, 30).getTime();
w.Date = class extends NativeDate {
  constructor(...args) {
    super(...(args.length ? args : [now]));
  }
  static now() {
    return now;
  }
};
w.setTimeout = () => 1;
w.clearTimeout = () => {};
const today = new NativeDate(2026, 10, 6, 9, 5),
  yesterday = new NativeDate(2026, 10, 5, 23, 7);
let state = {
  phase: 'done',
  turn: 1,
  history: [],
  saved_messages: [
    { role: 'user', content: 'Question', turn_id: 'old', created_at: yesterday.toISOString() },
    { role: 'assistant', content: 'Answer', turn_id: 'new', created_at: today.toISOString() },
  ],
  text: '',
  question: '',
};
w.fetch = async (path) => {
  if (path.startsWith('/locales/'))
    return { ok: true, json: async () => JSON.parse(fs.readFileSync('web' + path, 'utf8')) };
  if (path === '/api/app')
    return { ok: true, json: async () => ({ csrf: 'test', auth: { connected: false } }) };
  if (path === '/api/chat/status') return { ok: true, json: async () => state };
  throw Error(path);
};
const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
};
const refresh = async () => {
  w.dispatchEvent(new w.Event('focus'));
  await settle();
};
const headers = () => [...el('chatMessages').querySelectorAll('.chat-message-meta')];
(async () => {
  w.eval(fs.readFileSync('web/i18n.js', 'utf8'));
  await w.HlasI18n.ready;
  el('profileDisplayName').value = 'Anna';
  el('profileName').value = 'Anno';
  el('assistantName').value = 'Mika';
  w.eval(fs.readFileSync('web/chat.js', 'utf8'));
  await settle();
  const copied = [];
  let rejectCopy = false;
  Object.defineProperty(w.navigator, 'clipboard', {
    value: {
      async writeText(text) {
        if (rejectCopy) throw Error('Clipboard denied');
        copied.push(text);
      },
    },
  });
  const copyButtons = [...el('chatMessages').querySelectorAll('.message-copy')];
  assert.equal(copyButtons.length, 2);
  assert.equal(copyButtons[0].title, 'Zkopírovat zprávu');
  for (const button of copyButtons) {
    button.click();
    await settle();
    assert.equal(button.getAttribute('aria-label'), 'Zpráva zkopírována');
  }
  assert.deepEqual(copied, ['Question', 'Answer']);
  rejectCopy = true;
  copyButtons[1].click();
  await settle();
  assert.equal(copyButtons[1].title, 'Zprávu se nepodařilo zkopírovat. Zkuste to znovu.');
  rejectCopy = false;
  copyButtons[1].click();
  await settle();
  assert.equal(copied.at(-1), 'Answer');
  assert.equal(headers()[0].querySelector('.chat-sender').textContent, 'Anna');
  assert.equal(headers()[1].querySelector('.chat-sender').textContent, 'Mika');
  assert.equal(
    headers()[0].querySelector('time').textContent,
    yesterday.toLocaleDateString('cs-CZ') + ' 23:07',
  );
  assert.equal(headers()[1].querySelector('time').textContent, '09:05');
  assert.equal(headers()[1].querySelector('time').dateTime, today.toISOString());
  const article = el('chatMessages').querySelector('.assistant');
  let answerEvents = 0;
  w.addEventListener('hlas:answer', () => answerEvents++);
  el('assistantName').value = '<Mika & Settings>';
  el('assistantName').dispatchEvent(new w.Event('input'));
  await settle();
  assert.equal(headers()[1].querySelector('.chat-sender').textContent, '<Mika & Settings>');
  assert.equal(
    el('chatMessages').querySelector('.assistant'),
    article,
    'Editing names must preserve the existing message/player container',
  );
  assert.equal(headers()[1].querySelector('mika'), null);
  assert.equal(answerEvents, 0);
  el('profileDisplayName').value = 'Settings';
  el('profileDisplayName').dispatchEvent(new w.Event('change'));
  await settle();
  assert.equal(
    headers()[0].querySelector('.chat-sender').textContent,
    'Settings',
    'User names must not be translated',
  );
  w.HlasI18n.setLanguage('en');
  await settle();
  assert.equal(
    headers()[0].querySelector('time').textContent,
    yesterday.toLocaleDateString('en-US') + ' 23:07',
  );
  assert.equal(headers()[0].querySelector('.chat-sender').textContent, 'Settings');
  // Both sides of an in-progress turn use server-provided timestamps, not render time.
  state = {
    phase: 'answering',
    turn: 2,
    history: [],
    saved_messages: [],
    question: 'Live question',
    text: 'Live answer',
    db_turn: 'live',
    question_created_at: today.toISOString(),
    answer_created_at: today.toISOString(),
  };
  await refresh();
  const stamp = headers()[1].querySelector('time').dateTime;
  assert.equal(headers()[0].querySelector('time').textContent, '09:05');
  assert.match(headers()[1].textContent, /RESPONDING/);
  assert.equal(w.document.getElementById('chatTiming'), null);
  state.first_token_seconds = 4.73;
  await refresh();
  assert.equal(
    headers()[1].querySelector('.chat-message-timing').textContent,
    'First text: 4.73 s',
  );
  assert.equal(headers()[0].querySelector('.chat-message-timing:not([hidden])'), null);
  state.total_seconds = 6.17;
  await refresh();
  assert.equal(
    headers()[1].querySelector('.chat-message-timing').textContent,
    'First text: 4.73 s · Complete response: 6.17 s',
  );
  w.HlasI18n.setLanguage('cs');
  await settle();
  assert.equal(
    headers()[1].querySelector('.chat-message-timing').textContent,
    'První text: 4.73 s · Celá odpověď: 6.17 s',
  );
  w.HlasI18n.setLanguage('en');
  await settle();
  state.text += ' continues';
  await refresh();
  assert.equal(headers()[1].querySelector('time').dateTime, stamp);
  now = new NativeDate(2026, 10, 7, 0, 5).getTime();
  await refresh();
  assert.equal(
    headers()[1].querySelector('time').textContent,
    today.toLocaleDateString('en-US') + ' 09:05',
    'Date must appear once the local day changes',
  );
  state = {
    phase: 'done',
    turn: 3,
    history: [],
    saved_messages: [
      { role: 'assistant', content: 'Old message without a timestamp', created_at: 'invalid' },
    ],
    question: '',
    text: '',
  };
  await refresh();
  assert.equal(headers()[0].querySelector('.chat-message-timing:not([hidden])'), null);
  assert.equal(
    headers()[0].querySelector('[data-chat-stamp]:not([hidden]) time'),
    null,
    'Do not invent dates for missing or invalid legacy timestamps',
  );
  el('profileDisplayName').value = '';
  el('assistantName').value = '';
  el('assistantName').dispatchEvent(new w.Event('input'));
  assert.equal(headers()[0].querySelector('.chat-sender').textContent, 'ChatGPT');
  dom.window.close();
  console.log(
    'OK: profile names, local message times, old/today dates, live timestamps, midnight rollover and safe header-only updates.',
  );
})().catch((error) => {
  console.error(error);
  dom.window.close();
  process.exitCode = 1;
});
