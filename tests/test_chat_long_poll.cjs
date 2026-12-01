const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const dom = new JSDOM(readPageHtml(), {
  url: 'http://127.0.0.1:8765/',
  runScripts: 'outside-only',
});
const w = dom.window,
  timers = new Map(),
  calls = [];
let nextTimer = 0,
  pending;
w.setTimeout = (callback, delay) => {
  timers.set(++nextTimer, { callback, delay });
  return nextTimer;
};
w.clearTimeout = (id) => timers.delete(id);
const chat = { phase: 'idle', turn: 0, history: [], question: '', text: '' };
w.fetch = async (path, options = {}) => {
  calls.push(path);
  if (path.startsWith('/api/chat/updates?'))
    return new Promise((resolve, reject) => {
      pending = { resolve, signal: options.signal };
      options.signal.addEventListener('abort', () =>
        reject(Object.assign(Error('Aborted'), { name: 'AbortError' })),
      );
    });
  return {
    ok: true,
    json: async () =>
      path === '/api/app' ? { csrf: 'token', auth: { connected: false, accounts: [] } } : chat,
  };
};
const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((resolve) => setImmediate(resolve));
};
const tick = async () => {
  const timer = [...timers.entries()].find(([, timer]) => timer.delay === 0);
  assert.ok(timer);
  timers.delete(timer[0]);
  timer[1].callback();
  await settle();
};
(async () => {
  w.eval(fs.readFileSync('web/chat.js', 'utf8'));
  await settle();
  await tick();
  const before = calls.length;
  await settle();
  assert.equal(calls.length, before, 'A pending long poll does not issue more requests');
  pending.resolve({
    ok: true,
    json: async () => ({
      revision: 'one',
      csrf: 'token',
      auth: { connected: false, accounts: [] },
      chat: {
        ...chat,
        phase: 'answering',
        question: 'Hello',
        ollama_progress: {
          message: 'Ollama returned thinking output…',
          thinking: '<img src=x>',
          summary: false,
          tools: ['run_local_event'],
          selected_tools: ['run_local_event'],
        },
      },
    }),
  });
  await settle();
  const holder = w.document.getElementById('chatMessages');
  assert.equal(holder.querySelector('.ollama-progress .chat-content').textContent, '<img src=x>');
  assert.equal(holder.querySelector('img'), null);
  assert.match(
    holder.querySelector('.ollama-progress details').textContent,
    /Tools sent: run_local_event/,
  );
  assert.match(
    holder.querySelector('.ollama-progress details').textContent,
    /Tools selected: run_local_event/,
  );
  await tick();
  assert.equal(calls.at(-1), '/api/chat/updates?revision=one');
  assert.equal(
    calls.filter((path) => path === '/api/chat/status').length,
    1,
    'Updates reuse their snapshot',
  );
  pending.resolve({ ok: true, json: async () => ({ revision: 'one' }) });
  await settle();
  await tick();
  pending.resolve({
    ok: true,
    json: async () => ({
      revision: 'two',
      csrf: 'token',
      auth: { connected: false, accounts: [] },
      chat: { ...chat, phase: 'error', question: 'Hello', message: 'Ollama timeout' },
    }),
  });
  await settle();
  assert.equal(holder.querySelector('.ollama-progress'), null);
  await tick();
  const signal = pending.signal;
  w.dispatchEvent(new w.Event('focus'));
  await settle();
  assert.equal(signal.aborted, true, 'Explicit refresh cancels the old wait');
  await tick();
  const closing = pending.signal;
  w.dispatchEvent(new w.Event('pagehide'));
  await settle();
  assert.equal(closing.aborted, true);
  assert.equal(timers.size, 0);
  dom.window.close();
  console.log(
    'OK: long polling snapshots, heartbeat renewal, explicit refresh and navigation cancellation.',
  );
})().catch((error) => {
  dom.window.close();
  console.error(error);
  process.exitCode = 1;
});
