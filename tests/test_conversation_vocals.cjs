const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const dom = new JSDOM(readPageHtml(), {
  runScripts: 'outside-only',
  url: 'http://localhost',
});
const w = dom.window,
  el = (id) => w.document.getElementById(id);
const player = el('speechPlayer');
let paused = true,
  plays = 0,
  audioRelease,
  synthesisRelease;
Object.defineProperty(player, 'paused', { get: () => paused });
player.pause = () => {
  paused = true;
};
player.load = () => {};
player.play = async () => {
  paused = false;
  plays++;
};
w.URL.createObjectURL = () => 'blob:fixture';
w.URL.revokeObjectURL = () => {};
w.SpeechChunks = require('../web/speech-chunks.js');
const preferences = new Map();
w.HlasSettings = {
  ready: Promise.resolve(),
  get: (key) => preferences.get(key),
  setVocalGroups: (key, groups) => preferences.set(key, [...groups]),
  beforeSend: async () => {},
  restoreSelect: () => {
    el('speechVoice').value = 'fixture';
  },
};
w.HlasVoiceCache = { ensureReady: async () => {} };
const vocalGroups = [
  { id: 'hmm', labels: { cs: 'Zamyšlení', en: 'Thinking' } },
  { id: 'agreement', labels: { cs: 'Přitakání', en: 'Agreement' } },
  { id: 'system', labels: { cs: 'Systémový zvuk', en: 'System sound' }, builtin: true },
];
let holdAudio = false;
const audioCalls = [];
const audio = () => ({
  ok: true,
  headers: { get: () => '1' },
  blob: async () => new Blob(['fixture']),
});
w.fetch = async (path) => {
  if (path === '/api/speech/voices')
    return {
      ok: true,
      json: async () => ({
        voices: [
          { id: 'fixture', name: 'Fixture', installed: true, engine: 'piper', language: 'cs' },
        ],
      }),
    };
  if (path.startsWith('/api/vocal-reactions?'))
    return {
      ok: true,
      json: async () => ({
        voice: 'fixture',
        clips: [
          { id: 'one', kind: 'hmm' },
          { id: 'two', kind: 'hmm' },
          { id: 'agreement-one', kind: 'agreement' },
        ],
      }),
    };
  if (path.startsWith('/api/vocal-reactions/audio?')) {
    audioCalls.push(path);
    if (holdAudio)
      await new Promise((resolve) => {
        audioRelease = resolve;
      });
    return audio();
  }
  if (path === '/api/speech/prepare') return { ok: true, json: async () => ({ load_seconds: 0 }) };
  if (path === '/api/app') return { ok: true, json: async () => ({ csrf: 'fixture' }) };
  if (path === '/api/speech/synthesize') {
    await new Promise((resolve) => {
      synthesisRelease = resolve;
    });
    return audio();
  }
  throw Error('Unexpected request: ' + path);
};
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise(setImmediate);
};
const fire = (name, detail) => w.dispatchEvent(new w.CustomEvent(name, { detail }));
const timers = new Map();
let serial = 0;
const tick = async () => {
  assert.equal(timers.size, 1);
  const [id, timer] = timers.entries().next().value;
  timers.delete(id);
  assert.equal(timer.delay, 2500);
  timer.fn();
  await settle();
};
const answer = (turn, phase = 'answering', text = '') =>
  fire('hlas:answer-stream', { turn, phase, text, own: true });
const end = async () => {
  paused = true;
  player.dispatchEvent(new w.Event('ended'));
  await settle();
};
(async () => {
  w.eval(fs.readFileSync('web/speech.js', 'utf8'));
  await settle();
  w.setTimeout = (fn, delay) => {
    timers.set(++serial, { fn, delay });
    return serial;
  };
  w.clearTimeout = (id) => timers.delete(id);
  el('waitingVocalEnabled').checked = true;
  el('autoSpeak').checked = true;
  el('streamSpeech').checked = true;
  el('waitingVocalDelay').value = '2.5';
  w.eval(fs.readFileSync('web/conversation-vocals.js', 'utf8'));
  const inputs = (id) => Array.from(el(id).querySelectorAll('input[type=checkbox]'));
  const selectGroups = (id, selected) => {
    for (const input of inputs(id)) input.checked = selected.includes(input.value);
    inputs(id)[0].dispatchEvent(new w.Event('change', { bubbles: true }));
  };
  assert.equal(inputs('waitingVocalGroup').length, 0, 'The library loads asynchronously');
  w.HlasVocalLibrary = { groups: () => vocalGroups };
  el('uiLanguage').value = 'cs';
  fire('hlas:vocal-library');
  for (const id of ['waitingVocalGroup', 'monologueVocalGroup']) {
    assert.deepEqual(
      inputs(id).map((input) => input.value),
      ['system', 'agreement', 'hmm'],
      'Both checkbox groups use the actual catalog schema, system sounds first',
    );
    assert.equal(inputs(id)[2].nextElementSibling.textContent, 'Zamyšlení');
    assert.equal(
      inputs(id).filter((input) => input.checked).length,
      0,
      'Loading the library preserves explicit silence',
    );
  }
  selectGroups('waitingVocalGroup', ['hmm']);
  el('uiLanguage').value = 'en';
  fire('hlas:ui-language');
  assert.deepEqual(
    inputs('waitingVocalGroup')
      .filter((input) => input.checked)
      .map((input) => input.value),
    ['hmm'],
    'Language changes preserve checked groups',
  );
  assert.equal(inputs('waitingVocalGroup')[2].nextElementSibling.textContent, 'Thinking');
  w.Math.random = () => 0;
  answer(1);
  await tick();
  assert.equal(plays, 1);
  await end();
  await tick();
  assert.equal(plays, 2);
  assert.equal(audioCalls[0], audioCalls[1], 'Random selection may repeat in the same gap');
  fire('hlas:speech-stop');
  assert.equal(timers.size, 0);
  answer(1);
  assert.equal(timers.size, 0, 'Closed snapshots cannot restart a stopped turn');
  answer(2);
  await tick();
  assert.equal(audioCalls[2], audioCalls[0], 'Selection may repeat across answers');
  answer(2, 'answering', 'The first incomplete token');
  assert.equal(paused, false, 'The first token does not stop the filler');
  answer(2, 'done', 'The first incomplete token is now a complete answer.');
  await settle();
  assert.ok(synthesisRelease);
  assert.equal(paused, false, 'The filler can play during TTS preparation');
  synthesisRelease();
  await settle();
  assert.equal(plays, 4, 'The real answer replaces the filler as soon as audio is ready');
  assert.equal(timers.size, 0);
  await end();
  answer(3);
  answer(3, 'cancelled');
  assert.equal(timers.size, 0, 'Fast cancellation clears a pending delay');
  answer(4);
  holdAudio = true;
  await tick();
  const before = plays;
  fire('hlas:user-speech-start');
  audioRelease();
  await settle();
  assert.equal(plays, before, 'Cancelled loading must never play late');
  assert.equal(timers.size, 0);
  holdAudio = false;
  answer(5);
  answer(5, 'error');
  assert.equal(timers.size, 0);
  answer(8);
  answer(8, 'done', '```python\n# Skip this block.\npass\n```');
  assert.equal(timers.size, 0, 'An answer without readable text cancels the filler');
  w.HlasListener = { capturing: true, occupied: true };
  answer(6);
  assert.equal(timers.size, 0, 'Never start a filler during capture');
  fire('hlas:speech-stop');
  w.HlasListener.capturing = false;
  answer(7, 'done', 'A fast answer.');
  assert.equal(timers.size, 0, 'A completed response never starts a fresh timer');
  fire('hlas:speech-stop');
  el('streamSpeech').checked = false;
  answer(10);
  fire('hlas:microphone-start');
  assert.equal(timers.size, 0, 'Manual recording cancels the waiting timer');
  answer(9);
  await tick();
  const beforeSingleAnswer = plays;
  fire('hlas:answer', { turn: 9, text: 'A complete non-streamed answer.', auto: true });
  await settle();
  assert.equal(plays, beforeSingleAnswer, 'Non-streamed synthesis keeps the filler playing');
  synthesisRelease();
  await settle();
  assert.equal(plays, beforeSingleAnswer + 1, 'Non-streamed audio also takes immediate priority');
  assert.equal(timers.size, 0);
  await end();
  el('autoSpeak').checked = false;
  answer(11);
  await tick();
  assert.ok(!el('speechPlayer').paused, 'Waiting sounds work with automatic reading disabled');
  answer(11, 'done', 'The response has arrived.');
  await settle();
  assert.ok(el('speechPlayer').paused, 'Waiting ends when there is no automatic reading to follow');
  el('monologueVocalEnabled').checked = true;
  selectGroups('monologueVocalGroup', ['hmm']);
  el('monologueVocalDelay').value = '2.5';
  w.HlasListener.capturing = true;
  Object.defineProperty(w.HlasListener, 'capturePlaybackAllowed', {
    get: () => el('recordingPlaybackMode').value === 'headphones',
  });
  const recording = (id, seconds, active = true, warning = false) =>
    fire('hlas:recording-state', { id, seconds, active, warning });
  recording('speakers', 0);
  assert.equal(timers.size, 0, 'Speaker mode skips monologue sounds');
  assert.equal(
    w.HlasSpeech.previewVocalReactionKind({ kind: 'hmm', duringCapture: true }),
    false,
    'The speech API also rejects capture playback on speakers',
  );
  el('recordingPlaybackMode').value = 'headphones';
  el('recordingPlaybackMode').dispatchEvent(new w.Event('change'));
  recording('headphones', 0);
  recording('headphones', 2.5);
  let captureStates = [];
  w.addEventListener('hlas:speech-state', ({ detail }) => captureStates.push(detail));
  const beforeMonologue = plays;
  await tick();
  assert.equal(plays, beforeMonologue + 1, 'Monologue sounds work independently of auto-reading');
  assert.ok(captureStates.some((state) => state.busy && state.duringCapture));
  recording('headphones', 3);
  await end();
  recording('headphones', 5.5);
  await tick();
  assert.equal(plays, beforeMonologue + 2);
  assert.equal(audioCalls.at(-1), audioCalls.at(-2), 'Monologue random selection may repeat');
  fire('hlas:recording-event', { event: 'recording-warning', recording: true });
  assert.equal(paused, true, 'The recording warning preempts a monologue acknowledgement');
  assert.equal(timers.size, 0);
  recording('headphones', 46, true, true);
  assert.equal(timers.size, 0, 'No acknowledgement overtakes the warning');
  recording('next', 0);
  recording('next', 2.5);
  holdAudio = true;
  await tick();
  const beforeStoppedCapture = plays;
  recording('next', 3, false);
  audioRelease();
  await settle();
  assert.equal(plays, beforeStoppedCapture, 'A completed recording rejects late monologue audio');
  assert.equal(timers.size, 0);
  holdAudio = false;
  recording('stop', 0);
  fire('hlas:speech-stop');
  recording('stop', 4);
  assert.equal(timers.size, 0, 'Stop speech silences the rest of the current recording');
  recording('switch', 0);
  recording('switch', 2.5);
  await tick();
  el('recordingPlaybackMode').value = 'speakers';
  el('recordingPlaybackMode').dispatchEvent(new w.Event('change'));
  assert.equal(paused, true, 'Switching to speakers stops a capture reaction immediately');
  assert.equal(timers.size, 0);
  el('recordingPlaybackMode').value = 'headphones';
  recording('button-stop', 0);
  recording('button-stop', 2.5);
  await tick();
  el('stopSpeech').click();
  recording('button-stop', 5);
  assert.equal(timers.size, 0, 'The player stop button also suppresses further monologue sounds');
  assert.equal(paused, true);
  fire('hlas:speech-stop');
  w.HlasListener.capturing = false;
  selectGroups('waitingVocalGroup', ['hmm', 'agreement']);
  let randomValues = [0, 0.9];
  w.Math.random = () => randomValues.shift() ?? 0;
  el('autoSpeak').checked = true;
  answer(20);
  await tick();
  assert.ok(
    audioCalls.at(-1).includes('id=agreement-one'),
    'First choose a group, then its recording',
  );
  await end();
  randomValues = [0.9, 0.9];
  await tick();
  assert.ok(
    audioCalls.at(-1).includes('id=two'),
    'A separate random draw selects a recording in the other group',
  );
  fire('hlas:speech-stop');
  selectGroups('waitingVocalGroup', []);
  fire('hlas:vocal-library');
  assert.deepEqual(
    preferences.get('waitingVocalGroup'),
    [],
    'Unchecked groups save an explicit empty array',
  );
  answer(21);
  assert.equal(timers.size, 0, 'An empty checkbox selection stays silent after a catalog refresh');
  selectGroups('monologueVocalGroup', ['hmm', 'agreement']);
  el('recordingPlaybackMode').value = 'headphones';
  w.HlasListener.capturing = true;
  recording('multiple-groups', 0);
  recording('multiple-groups', 2.5);
  randomValues = [0, 0];
  await tick();
  assert.ok(
    audioCalls.at(-1).includes('id=agreement-one'),
    'Monologues also choose from multiple groups',
  );
  await end();
  recording('multiple-groups', 5);
  randomValues = [0.9, 0];
  await tick();
  assert.ok(audioCalls.at(-1).includes('id=one'), 'Monologues draw a new group on each reaction');
  fire('hlas:speech-stop');
  await settle();
  console.log(
    'OK: repeated random waiting sounds, TTS priority, cancellation, stale loads and capture exclusion.',
  );
  dom.window.close();
})().catch((error) => {
  console.error(error);
  dom.window.close();
  process.exitCode = 1;
});
