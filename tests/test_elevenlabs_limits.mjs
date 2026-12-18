import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { mountElevenLabsLimits } from '../web/elevenlabs-limits.mjs';
import { mountReactions } from '../web/reactions.mjs';
import readPageHtml from './page-fixture.cjs';

const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings;
const dom = new JSDOM(readPageHtml(), { url: 'http://127.0.0.1:8765', runScripts: 'outside-only' });
const w = dom.window,
  d = w.document,
  el = (id) => d.getElementById(id);
const settle = () => new Promise(setImmediate);
const event = 'elevenlabs-limit';
let enabled = false,
  requests = 0,
  balance,
  definitions = defaults.eventReactions;
const spoken = [];
w.HlasSettings = {
  defaults,
  csrf: 'token',
  get(key) {
    if (key === 'eventReactions') return structuredClone(definitions);
    if (key === 'elevenLabsLimitsEnabled') return enabled;
    return defaults[key];
  },
  async beforeSend() {},
  async saveEventReactions(items) {
    definitions = structuredClone(items);
    return structuredClone(items);
  },
};
w.HlasElevenLabs = { showMonitoredBalance: (credits) => (balance = credits) };
w.HlasSpeech = {
  busy: false,
  previewRemark(options) {
    spoken.push(options);
    queueMicrotask(() => {
      options.onPlay();
      options.onEnd();
    });
    return true;
  },
  stopRemark() {},
};
w.eval(fs.readFileSync('web/message-format.js', 'utf8'));
w.fetch = async (path, options) => {
  assert.equal(path, '/api/elevenlabs-limits/events?wait=1');
  assert.equal(options.headers['X-Local-Token'], 'token');
  if (++requests > 1)
    return new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(Error('Aborted')));
    });
  const credits = { remaining: 0, limit: 10000, resetsAt: 1797052137 };
  return {
    ok: true,
    json: async () => ({
      state: 'ready',
      enabled: true,
      credits,
      events: [{ event, ...credits, remainingPercent: 0 }],
    }),
  };
};

try {
  mountReactions(d, w);
  mountElevenLabsLimits(d, w);
  await settle();
  assert.equal(requests, 0);
  const warning = el('elevenLabsLimitText');
  warning.value = 'Zbývá {credits} kreditů. Obnoví se {reset}.';
  warning.dispatchEvent(new w.Event('change'));
  await settle();
  assert.equal(definitions.find((item) => item.event === event).text.cs[0], warning.value);
  enabled = true;
  el('elevenLabsLimitsEnabled').dispatchEvent(new w.Event('change'));
  await settle();
  assert.equal(balance.remaining, 0);
  assert.equal(spoken.length, 1);
  assert.match(spoken[0].text, /Zbývá 0 kreditů/);
  assert.equal(spoken[0].localSpeech, true);
  console.log(
    'OK: ElevenLabs opt-in monitoring, editable warning, reset and offline warning playback.',
  );
} finally {
  w.dispatchEvent(new w.Event('pagehide'));
  w.close();
}
