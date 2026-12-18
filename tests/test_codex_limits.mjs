import readPageHtml from './page-fixture.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { mountCodexLimits } from '../web/codex-limits.mjs';
import { mountReactions } from '../web/reactions.mjs';

const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings,
  cs = JSON.parse(fs.readFileSync('web/locales/cs.json', 'utf8')),
  settle = async () => {
    for (let index = 0; index < 12; index++) await new Promise(setImmediate);
  };
const dom = new JSDOM(readPageHtml(), {
    url: 'http://127.0.0.1:8765',
    runScripts: 'outside-only',
  }),
  w = dom.window,
  d = w.document,
  el = (id) => d.getElementById(id);
let definitions = structuredClone(defaults.eventReactions),
  code = 'cs',
  enabled = true,
  requests = 0;
const spoken = [],
  events = [];
w.HlasSettings = {
  get: (key) =>
    key === 'eventReactions'
      ? structuredClone(definitions)
      : key === 'communicationLanguage'
        ? code
        : key === 'codexLimitsEnabled'
          ? enabled
          : key === 'uiLanguage'
            ? 'en'
            : defaults[key],
  defaults,
  csrf: 'local-token',
  notify() {},
  async saveEventReactions(items) {
    definitions = structuredClone(items);
    return structuredClone(items);
  },
};
w.HlasI18n = { t: (text) => text, czech: (text) => cs[text] || text, english: (text) => text };
w.eval(fs.readFileSync('web/message-format.js', 'utf8'));
w.HlasSpeech = {
  previewRemark(options) {
    spoken.push(options.text);
    queueMicrotask(() => {
      options.onPlay();
      options.onEnd();
    });
    return true;
  },
  stopRemark() {},
};
w.HlasStates = { event: (id) => events.push(id) };
el('communicationLanguage').value = code;
el('uiLanguage').value = 'en';
mountReactions(d, w);
const reset = Math.floor(Date.now() / 1000) + 18000;
w.fetch = async (path, options) => {
  assert.equal(path, '/api/codex-limits/events?wait=1');
  assert.equal(options.headers['X-Local-Token'], 'local-token');
  requests++;
  if (requests > 1)
    return new Promise((resolve, reject) =>
      options.signal.addEventListener('abort', () => reject(Error('Aborted'))),
    );
  return {
    ok: true,
    json: async () => ({
      enabled: true,
      state: 'ready',
      credits: { balance: '257.249', unlimited: false },
      windows: {
        primary: { usedPercent: 91, remainingPercent: 9, resetsAt: reset },
        secondary: { usedPercent: 100, remainingPercent: 0, resetsAt: reset + 604800 },
      },
      events: [
        { event: 'codex-limit', window: 'primary', remainingPercent: 9, resetsAt: reset },
        {
          event: 'codex-limit',
          window: 'secondary',
          remainingPercent: 0,
          resetsAt: reset + 604800,
        },
      ],
    }),
  };
};
mountCodexLimits(d, w);
assert.equal(
  el('codexLimitWindows').lastElementChild.textContent,
  'Remaining credits: Unavailable',
);
await settle();
assert.deepEqual(
  events,
  ['codex-limit', 'codex-limit'],
  'Both alerts enter the normal event runner',
);
assert.equal(spoken.length, 2, 'Independent window alerts are played sequentially');
assert.match(spoken[0], /Pětihodinový limit.*9 procent/u);
assert.match(spoken[1], /Týdenní limit.*0 procent/u);
assert.ok(!spoken.join('').includes('{remaining}'));
assert.match(el('codexLimitWindows').textContent, /Five-hour limit: Used: 91 %/u);
assert.match(el('codexLimitWindows').textContent, /Weekly limit: Used: 100 %/u);
assert.equal(el('codexLimitWindows').lastElementChild.textContent, 'Remaining credits: 257.25');
assert.equal(
  el('codexLimitText').value,
  definitions.find((item) => item.event === 'codex-limit').text.cs[0],
);
el('codexLimitText').value = 'Capacity: {remaining}%.';
el('codexLimitText').dispatchEvent(new w.Event('change'));
await settle();
assert.deepEqual(definitions.find((item) => item.event === 'codex-limit').text.cs, [
  'Capacity: {remaining}%.',
]);
assert.equal(w.HlasReactions.definition('codex-limit').text.cs[0], 'Capacity: {remaining}%.');
code = 'en';
el('communicationLanguage').value = code;
w.dispatchEvent(new w.Event('hlas:communication-language'));
assert.match(el('codexLimitText').value, /^Warning/u);
el('codexLimitText').value = '';
el('codexLimitText').dispatchEvent(new w.Event('change'));
await settle();
assert.deepEqual(definitions.find((item) => item.event === 'codex-limit').text.en, []);
assert.deepEqual(definitions.find((item) => item.event === 'codex-limit').text.cs, [
  'Capacity: {remaining}%.',
]);
el('codexLimitText').value = '{invalid';
el('codexLimitText').dispatchEvent(new w.Event('change'));
await settle();
assert.deepEqual(definitions.find((item) => item.event === 'codex-limit').text.en, []);
enabled = false;
w.dispatchEvent(new w.Event('pagehide'));
await settle();
w.close();
console.log('OK: Codex warning settings, language templates and normal event playback.');
