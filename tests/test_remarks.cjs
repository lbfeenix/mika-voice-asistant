const readPageHtml = require('./page-fixture.cjs');
// Exercise the actual settings layout, remarks controller and TTS queue together.
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const dom = new JSDOM(readPageHtml(), {
  url: 'http://localhost:8765/conversation',
  runScripts: 'outside-only',
});
const w = dom.window,
  el = (id) => w.document.getElementById(id),
  calls = [],
  events = [],
  revoked = [];
let pending = null,
  release = null,
  rejectPlayback = false,
  failSynthesis = false,
  gesture = null,
  gestureStops = 0;
const configuredLibrary = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings
  .remarkLibrary;
w.HlasSettings = {
  updateBrand() {},
  get(key) {
    if (key === 'remarkLibrary') return configuredLibrary;
  },
  async beforeSend() {},
};
w.HlasListener = { occupied: false };
w.SpeechChunks = require('../web/speech-chunks.js');
w.HlasAvatarRemarks = {
  busy: false,
  play(kind) {
    gesture = kind;
  },
  stop() {
    gesture = null;
    gestureStops++;
  },
};
w.URL.createObjectURL = () => `blob:remark-${calls.length}`;
w.URL.revokeObjectURL = (url) => revoked.push(url);
const player = el('speechPlayer');
let paused = true;
Object.defineProperty(player, 'paused', { get: () => paused });
player.load = () => {};
player.pause = () => {
  paused = true;
  player.dispatchEvent(new w.Event('pause'));
};
player.play = async () => {
  if (rejectPlayback) throw new Error('Blocked');
  paused = false;
  player.dispatchEvent(new w.Event('playing'));
};
const fire = (type, detail) => w.dispatchEvent(new w.CustomEvent(type, { detail }));
const settle = async () => {
  for (let i = 0; i < 12; i++) await new Promise((resolve) => setImmediate(resolve));
};
const reply = (text) => ({
  ok: true,
  headers: { get: () => '.1' },
  blob: async () => new w.Blob([text]),
});
w.fetch = async (path, options = {}) => {
  if (path.startsWith('/locales/'))
    return { ok: true, json: async () => JSON.parse(fs.readFileSync('web' + path, 'utf8')) };
  if (path === '/api/speech/voices')
    return {
      ok: true,
      json: async () => ({
        voices: [
          { id: 'cs-test', name: 'Czech', language: 'cs', installed: true },
          { id: 'en-test', name: 'English', language: 'en', installed: true },
        ],
      }),
    };
  if (path === '/api/app') return { ok: true, json: async () => ({ csrf: 'test' }) };
  if (path === '/api/speech/prepare') return { ok: true };
  assert.equal(path, '/api/speech/synthesize', 'Remarks may only use local speech endpoints');
  const body = JSON.parse(options.body);
  calls.push(body);
  if (failSynthesis) return { ok: false, json: async () => ({ error: 'Test synthesis failure' }) };
  if (pending)
    return new Promise((resolve) => {
      release = () => resolve(reply(body.text));
    });
  return reply(body.text);
};
for (const type of [
  'hlas:speech-state',
  'hlas:speech-clip',
  'hlas:speech-target',
  'hlas:transcript',
  'hlas:answer',
])
  w.addEventListener(type, (event) => events.push(event));
(async () => {
  w.eval(fs.readFileSync('web/conversation.js', 'utf8'));
  assert.ok(
    el('conversationSettings').contains(el('remarkChoice')),
    'Remarks are a separate settings section',
  );
  assert.equal(el('remarkChoice').closest('details'), el('remarksSettings'));
  el('communicationLanguage').value = 'cs';
  el('speechSpeed').value = '1.15';
  for (const name of ['expressions', 'speech', 'remarks-scheduler', 'remarks'])
    w.eval(fs.readFileSync(`web/${name}.js`, 'utf8'));
  await settle();
  assert.equal(calls.length, 0, 'No automatic playback or synthesis on startup');
  assert.equal(el('remarksEnabled'), null, 'Manual previews need no enable checkbox');
  assert.equal(el('remarksAutomatic').checked, false);
  assert.equal(
    el('previewRemark').disabled,
    false,
    'Preview is available while automatic playback is off',
  );
  assert.equal(el('remarkChoice').options.length, 18);
  assert.equal(new Set(w.HlasRemarks.library.map((item) => item.id)).size, 18);
  for (const item of w.HlasRemarks.library) {
    assert.ok(item.text.cs);
    assert.ok(item.text.en);
  }
  const line = el('remarkText').textContent;
  el('previewRemark').click();
  await settle();
  assert.deepEqual(calls.at(-1), {
    cacheAudio: true,
    speed: 1.15,
    text: line,
    voice: 'cs-test',
    voiceName: 'Czech',
  });
  assert.equal(gesture, 'nod');
  assert.equal(el('stopRemark').disabled, false);
  assert.equal(
    events.filter((event) => event.type === 'hlas:speech-clip').at(-1).detail.cues[0].emotion,
    'happy',
  );
  assert.equal(
    events.filter((event) => event.type === 'hlas:speech-state').at(-1).detail.remark,
    true,
  );
  assert.equal(
    events.filter((event) => event.type === 'hlas:speech-target').at(-1).detail.active,
    false,
  );
  assert.equal(el('downloadSpeech').hidden, true);
  player.pause();
  player.dispatchEvent(new w.Event('ended'));
  await settle();
  assert.equal(el('stopRemark').disabled, true);
  assert.equal(gesture, null);
  assert.equal(
    player.hasAttribute('src'),
    false,
    'Release ephemeral remark audio after completion',
  );
  assert.ok(revoked.length);
  assert.equal(
    events.filter((event) => ['hlas:transcript', 'hlas:answer'].includes(event.type)).length,
    0,
    'No conversation or history events',
  );
  el('remarkMood').value = 'Playful';
  el('remarkMood').dispatchEvent(new w.Event('change'));
  assert.equal(el('remarkChoice').options.length, 6);
  const first = el('remarkChoice').value;
  el('randomRemark').click();
  assert.notEqual(el('remarkChoice').value, first);
  const chosen = el('remarkChoice').value;
  el('communicationLanguage').value = 'en';
  fire('hlas:communication-language');
  await settle();
  assert.equal(el('remarkChoice').value, chosen);
  assert.equal(
    el('remarkText').textContent,
    w.HlasRemarks.library.find((item) => item.id === chosen).text.en,
  );
  el('remarkGestures').checked = false;
  el('previewRemark').click();
  await settle();
  assert.equal(calls.at(-1).voice, 'en-test');
  assert.equal(gesture, null);
  fire('hlas:chat-state', { busy: true });
  await settle();
  assert.equal(paused, true);
  assert.equal(el('previewRemark').disabled, true);
  fire('hlas:chat-state', { busy: false });
  w.HlasListener.occupied = true;
  const beforeBusy = calls.length;
  el('previewRemark').onclick();
  await settle();
  assert.equal(calls.length, beforeBusy);
  w.HlasListener.occupied = false;
  fire('hlas:manual-audio-state', { busy: true });
  el('previewRemark').onclick();
  await settle();
  assert.equal(calls.length, beforeBusy);
  fire('hlas:manual-audio-state', { busy: false });
  pending = true;
  el('previewRemark').click();
  await settle();
  assert.ok(release);
  el('stopRemark').click();
  release();
  pending = false;
  await settle();
  assert.equal(paused, true, 'Cancelled pending synthesis cannot play late');
  rejectPlayback = true;
  el('previewRemark').click();
  await settle();
  assert.match(el('remarkStatus').textContent, /Playback was blocked/);
  assert.equal(el('stopRemark').disabled, true);
  rejectPlayback = false;
  failSynthesis = true;
  el('previewRemark').click();
  await settle();
  assert.equal(el('remarkStatus').textContent, 'Test synthesis failure');
  assert.equal(w.HlasSpeech.busy, false);
  failSynthesis = false;
  el('previewRemark').click();
  await settle();
  el('question').dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(paused, false, 'Typing does not cancel the remark');
  el('previewRemark').click();
  await settle();
  fire('hlas:stop-all');
  assert.equal(paused, true);
  assert.ok(gestureStops > 0);
  // An ordinary answer retains its replay target and preempts a remark.
  el('autoSpeak').checked = true;
  el('streamSpeech').checked = false;
  el('previewRemark').click();
  await settle();
  fire('hlas:answer', { text: 'A normal answer.', messageKey: 'normal-answer', auto: true });
  await settle();
  assert.equal(calls.at(-1).text, 'A normal answer.');
  assert.equal(
    events.filter((event) => event.type === 'hlas:speech-target').at(-1).detail.messageKey,
    'normal-answer',
  );
  assert.equal(el('downloadSpeech').hidden, false);
  // UI localization must never translate the selected character line.
  w.eval(fs.readFileSync('web/i18n.js', 'utf8'));
  await w.HlasI18n.ready;
  await settle();
  const englishLine = el('remarkText').textContent;
  assert.equal(el('previewRemark').textContent, 'Vyzkoušet průpovídku');
  w.HlasI18n.setLanguage('en');
  await settle();
  assert.equal(el('previewRemark').textContent, 'Preview remark');
  assert.equal(el('remarkText').textContent, englishLine);
  assert.equal(el('remarkChoice').selectedOptions[0].textContent, englishLine);
  w.close();
  console.log(
    'OK: localized manual remarks, settings section, voice/speed, facial/gesture cues, no history, activity priority, stale cancellation and error recovery.',
  );
})().catch((error) => {
  w.close();
  console.error(error);
  process.exitCode = 1;
});
