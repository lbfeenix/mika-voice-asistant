// Synthetic audio player and local TTS fixtures; no real account or microphone.
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  vm = require('node:vm');
const SpeechChunks = require('../web/speech-chunks.js');
const AvatarExpressions = require('../web/expressions.js');
const historyFixture = JSON.parse(fs.readFileSync('tests/fixtures/speech-history.json', 'utf8'));
const catalogs = {
  cs: JSON.parse(fs.readFileSync('web/locales/cs.json', 'utf8')),
  en: JSON.parse(fs.readFileSync('web/locales/en.json', 'utf8')),
};
class Element {
  constructor() {
    this.value = '';
    this.childNodes = [];
    this.disabled = false;
    this.checked = false;
    this.hidden = false;
    this.paused = true;
    this.src = '';
    this.handlers = new Map();
  }
  replaceChildren(...items) {
    this.childNodes = items;
    this.value = items[0]?.value || '';
  }
  add(item) {
    this.childNodes.push(item);
    if (this.childNodes.length === 1) this.value = item.value;
  }
  addEventListener(name, fn) {
    this.handlers.set(name, fn);
  }
  emit(name) {
    this.handlers.get(name)?.();
  }
  dispatchEvent(event) {
    this.emit(event.type);
    return true;
  }
  pause() {
    this.paused = true;
    this.emit('pause');
  }
  removeAttribute(name) {
    if (name === 'src') this.src = '';
  }
  load() {}
  async play() {
    this.paused = false;
    played.push(this.src);
    this.emit('playing');
  }
  end() {
    this.paused = true;
    this.emit('pause');
    this.emit('ended');
  }
}
const elements = new Map(),
  handlers = new Map(),
  calls = [],
  synthesisModels = [],
  synthesisCacheFlags = [],
  pendingAnswers = [],
  committedAnswers = [],
  prepared = [],
  played = [],
  blobs = new Map(),
  revoked = [];
const el = (id) => {
  if (!elements.has(id)) elements.set(id, new Element());
  return elements.get(id);
};
const fire = (name, detail) => handlers.get(name)?.({ detail });
el('communicationLanguage').value = 'cs';
el('speechSpeed').value = '1';
el('autoSpeak').checked = true;
el('speechEnabled').checked = true;
el('streamSpeech').checked = true;
let deferText = null,
  resolveDeferred = null,
  busyOnce = false,
  englishInstalled = true,
  xttsInstalled = false,
  xttsError = false;
let resolveSettings,
  prepareBusyOnce = false,
  deferPrepare = false,
  resolvePrepare;
let finishAudioStream;
let blockStreamPlayback = false;
const streamPlayers = [];
const { consume } = require('../web/speech-stream.js');
class StreamPlayback {
  constructor() {
    this.samples = 0;
    this.rate = 24000;
    streamPlayers.push(this);
  }
  append() {
    this.samples += 2400;
  }
  start(player, onEnd, onBlocked, output, onPlay = () => {}) {
    this.started = true;
    this.onEnd = onEnd;
    this.play = () => player.play().then(onPlay);
    if (blockStreamPlayback) onBlocked();
    else this.play();
  }
  pause() {}
  resume() {}
  complete() {
    this.done = true;
  }
  stop() {
    this.closed = true;
  }
  blob() {
    return new Blob(['streamed WAV']);
  }
  frame() {
    return this.closed ? null : { playing: true };
  }
  end() {
    this.stop();
    this.onEnd();
  }
}
const settingsReady = new Promise((resolve) => {
  resolveSettings = resolve;
});
const reply = (text) => ({
  ok: true,
  headers: { get: () => '.1' },
  blob: async () => new Blob([text]),
});
async function fetch(path, options = {}) {
  if (path === '/api/speech/voices')
    return {
      ok: true,
      json: async () => ({
        voices: [
          { id: 'test-voice', name: 'Test', installed: true, language: 'cs', engine: 'piper' },
          {
            id: 'en-voice',
            name: 'English',
            installed: englishInstalled,
            language: 'en',
            engine: 'piper',
          },
          {
            id: 'xtts:cs:ana-florence',
            name: 'Ana Florence',
            installed: xttsInstalled,
            language: 'cs',
            engine: 'xtts',
          },
        ],
      }),
    };
  if (path === '/api/gemini') {
    const request = JSON.parse(options.body);
    if (request.action === 'status') return { ok: true, json: async () => ({ configured: true }) };
    assert.equal(request.action, 'voices');
    assert.equal(request.language, 'cs');
    return {
      ok: true,
      json: async () => ({
        voices: [
          {
            id: 'gemini:cs:lite:Sulafat',
            name: 'Sulafat',
            model: 'gemini-3.8-flash-lite-tts',
            speaker: 'Sulafat',
            engine: 'gemini',
            language: 'cs',
            installed: true,
            system: true,
          },
          {
            id: 'gemini:cs:flash31:Sulafat',
            name: 'Sulafat',
            model: 'gemini-3.1-flash-tts-preview',
            speaker: 'Sulafat',
            engine: 'gemini',
            language: 'cs',
            installed: true,
            system: true,
          },
          {
            id: 'gemini:cs:flash31:Achernar',
            name: 'Achernar',
            model: 'gemini-3.1-flash-tts-preview',
            speaker: 'Achernar',
            engine: 'gemini',
            language: 'cs',
            installed: true,
            system: true,
          },
        ],
      }),
    };
  }
  if (path === '/api/app') return { ok: true, json: async () => ({ csrf: 'test-csrf' }) };
  if (path === '/api/speech/prepare') {
    assert.equal(options.headers['X-Local-Token'], 'test-csrf');
    prepared.push(JSON.parse(options.body).voice);
    if (prepareBusyOnce) {
      prepareBusyOnce = false;
      return { ok: false, status: 409, json: async () => ({ error: 'Speech is busy.' }) };
    }
    if (xttsError)
      return { ok: false, status: 400, json: async () => ({ error: 'CUDA out of memory.' }) };
    if (deferPrepare)
      return new Promise((resolve) => {
        resolvePrepare = () =>
          resolve({ ok: true, json: async () => ({ load_seconds: 30, warmup_seconds: 2 }) });
      });
    return { ok: true, json: async () => ({ load_seconds: 0 }) };
  }
  if (path === '/api/speech/finish-answer') {
    const body = JSON.parse(options.body);
    if (body.cacheAudio) committedAnswers.push(body.pendingAnswer);
    return { ok: true };
  }
  if (path === '/api/speech/synthesize') {
    const body = JSON.parse(options.body);
    pendingAnswers.push(body.pendingAnswer);
    synthesisModels.push(body.model);
    synthesisCacheFlags.push(body.cacheAudio);
    calls.push(body.text);
    if (busyOnce) {
      busyOnce = false;
      return { ok: false, json: async () => ({ code: 'speech_busy' }) };
    }
    if (body.text === deferText)
      return new Promise((resolve) => {
        resolveDeferred = () => resolve(reply(body.text));
      });
    return reply(body.text);
  }
  if (path === '/api/speech/stream') {
    const body = JSON.parse(options.body);
    calls.push(body.text);
    return {
      ok: true,
      body: new ReadableStream({
        start(controller) {
          const send = (packet) =>
            controller.enqueue(new TextEncoder().encode(JSON.stringify(packet) + '\n'));
          send({ ok: true, event: 'audio', wav: 'test', load_seconds: 0, synthesis_seconds: 0.1 });
          finishAudioStream = () => {
            send({ ok: true, event: 'audio', wav: 'test' });
            send({ ok: true, event: 'done', synthesis_seconds: 0.2 });
            controller.close();
          };
        },
      }),
    };
  }
  throw new Error('Unexpected route: ' + path);
}
let urlNumber = 0;
const fakeURL = {
  createObjectURL: (blob) => {
    const url = 'blob:' + ++urlNumber;
    blobs.set(url, blob.text());
    return url;
  },
  revokeObjectURL: (url) => revoked.push(url),
};
const events = [];
const readinessStates = [];
const context = vm.createContext({
  crypto: require('node:crypto').webcrypto,
  document: { getElementById: el },
  window: {
    HlasI18n: { t: (text) => text, forLanguage: (key, language) => catalogs[language][key] },
    HlasVoiceReadiness: { set: (kind, phase) => readinessStates.push([kind, phase]) },
    HlasSettings: { ready: settingsReady, restoreSelect() {}, featureEnabled: () => true },
    AvatarExpressions,
    addEventListener: (name, fn) => handlers.set(name, fn),
    dispatchEvent(event) {
      events.push(event);
    },
  },
  Option: function (label, value) {
    this.value = value;
  },
  fetch,
  SpeechChunks,
  Blob,
  URL: fakeURL,
  AbortController,
  Date,
  setTimeout: (fn) => setImmediate(fn),
  Event: function (type) {
    this.type = type;
  },
  CustomEvent: function (type, options) {
    this.type = type;
    this.detail = options?.detail;
  },
  console,
});
const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((resolve) => setImmediate(resolve));
};
const stream = (turn, text, phase = 'answering') =>
  fire('hlas:answer-stream', { turn, messageKey: 'message-' + turn, text, phase, own: true });
(async () => {
  vm.runInContext(fs.readFileSync('web/gemini.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('web/speech.js', 'utf8'), context);
  await settle();
  assert.deepEqual(prepared, [], 'Wait for saved settings before selecting and preloading a voice');
  resolveSettings();
  await settle();
  delete context.window.HlasSettings;
  assert.deepEqual(
    prepared,
    ['test-voice'],
    'Preload the selected voice before any answer arrives',
  );
  assert.equal(played.length, 0, 'Preloading must remain silent');
  el('speechVoice').value = 'en-voice';
  el('speechVoice').dispatchEvent({ type: 'change' });
  await settle();
  assert.equal(prepared.at(-1), 'en-voice', 'Preload a newly selected voice');
  el('speechVoice').value = 'test-voice';
  stream(1, 'První věta. Dru');
  await settle();
  assert.equal(played.length, 1, 'Start before full LLM completion');
  assert.equal(await blobs.get(played[0]), 'První věta.');
  assert.ok(pendingAnswers.at(-1));
  const full = 'První věta. Druhá věta. Třetí věta. Čtvrtá věta. Pátá věta.';
  stream(1, full, 'done');
  await settle();
  assert.equal(calls.length, 3, 'Bound prefetch to two WAVs plus the current one');
  assert.equal(played.length, 1, 'Never overlap playback');
  for (let i = 0; i < 5; i++) {
    el('speechPlayer').end();
    await settle();
  }
  assert.deepEqual(await Promise.all(played.map((url) => blobs.get(url))), [
    'První věta.',
    'Druhá věta.',
    'Třetí věta.',
    'Čtvrtá věta.',
    'Pátá věta.',
  ]);
  assert.equal(el('stopSpeech').disabled, true);
  fire('hlas:answer', { turn: 1, text: full, auto: true });
  await settle();
  assert.equal(calls.length, 5, 'Final answer must not replay the complete text');
  assert.deepEqual(committedAnswers, [], 'A short opening does not qualify a long answer');
  assert.deepEqual(synthesisCacheFlags.slice(0, 5), Array(5).fill(undefined));
  stream(2, 'Nová věta. Další věta. Zbytek', 'answering');
  await settle();
  el('stopSpeech').onclick();
  const before = played.length,
    count = calls.length;
  stream(2, 'Nová věta. Další věta. Zbytek odpovědi.', 'done');
  await settle();
  el('speechPlayer').end();
  await settle();
  assert.equal(played.length, before);
  assert.equal(calls.length, count, 'Stop suppresses remaining snapshots of this turn');
  deferText = 'Opožděná věta.';
  stream(3, 'Opožděná věta. Další');
  await settle();
  assert.ok(resolveDeferred);
  fire('hlas:speech-stop');
  stream(4, 'Aktuální věta.', 'done');
  await settle();
  const latest = played.length;
  resolveDeferred();
  await settle();
  assert.equal(played.length, latest, 'Cancelled synthesis must never start late');
  assert.equal(await blobs.get(played.at(-1)), 'Aktuální věta.');
  fire('hlas:speech-stop');
  busyOnce = true;
  stream(5, 'Počkám na hlas.', 'done');
  await settle();
  assert.equal(
    await blobs.get(played.at(-1)),
    'Počkám na hlas.',
    'Retry a busy TTS after cancellation',
  );
  fire('hlas:speech-stop');
  stream(6, 'To mě těší 😊.', 'done');
  await settle();
  assert.equal(
    events.filter((e) => e.type === 'hlas:speech-clip').at(-1).detail.cues[0].emotion,
    'happy',
  );
  el('speechPlayer').end();
  await settle();
  stream(7, '😉', 'done');
  await settle();
  assert.equal(
    events.filter((e) => e.type === 'hlas:speech-clip').at(-1).detail.cues[0].emotion,
    'wink',
  );
  assert.equal(calls.at(-1), '😉', 'Emoji-only cue must go through the ordered queue');
  fire('hlas:speech-stop');
  const playedBefore = played.length,
    callsBefore = calls.length,
    targetsBefore = events.filter((e) => e.type === 'hlas:speech-target' && e.detail.active).length;
  stream(8, 'Odpověď osm první. Odpověď osm druhá.', 'done');
  await settle();
  stream(9, 'Odpověď devět první. Odpověď devět druhá.', 'done');
  await settle();
  assert.ok(
    calls.slice(callsBefore).includes('Odpověď devět první.'),
    'Prepare future answer audio before current playback ends',
  );
  assert.equal(played.length, playedBefore + 1, 'Future answer must not replace the current clip');
  assert.equal(await blobs.get(played.at(-1)), 'Odpověď osm první.');
  // A failed newer LLM turn must not discard an older completed answer.
  stream(10, 'Zrušená novější odpověď.', 'answering');
  await settle();
  stream(10, '', 'error');
  await settle();
  assert.equal(played.length, playedBefore + 1);
  for (let i = 0; i < 4; i++) {
    el('speechPlayer').end();
    await settle();
  }
  assert.deepEqual(await Promise.all(played.slice(playedBefore).map((url) => blobs.get(url))), [
    'Odpověď osm první.',
    'Odpověď osm druhá.',
    'Odpověď devět první.',
    'Odpověď devět druhá.',
  ]);
  assert.deepEqual(
    events
      .filter((e) => e.type === 'hlas:speech-target' && e.detail.active)
      .slice(targetsBefore)
      .map((e) => e.detail.messageKey),
    ['message-8', 'message-8', 'message-9', 'message-9'],
    'Every sentence must target its own answer, including prepared future answers',
  );
  assert.equal(el('stopSpeech').disabled, true);
  // The same preparation/playback separation applies without sentence streaming.
  el('streamSpeech').checked = false;
  fire('hlas:answer', { turn: 11, text: 'Celá jedenáctá.', auto: true });
  await settle();
  const eleven = played.length;
  fire('hlas:answer', { turn: 12, text: 'Celá dvanáctá.', auto: true });
  await settle();
  assert.equal(played.length, eleven);
  assert.equal(calls.at(-1), 'Celá dvanáctá.');
  el('speechPlayer').end();
  await settle();
  assert.equal(await blobs.get(played.at(-1)), 'Celá dvanáctá.');
  el('speechPlayer').end();
  await settle();
  el('streamSpeech').checked = true;
  el('splitSpeechClauses').checked = true;
  el('speechWholeResponse').checked = true;
  el('speechWholeResponse').emit('change');
  assert.equal(el('streamSpeech').disabled, true);
  assert.equal(el('splitSpeechClauses').disabled, true);
  const wholeBefore = calls.length;
  stream(130, 'First sentence. Second sentence, another clause.');
  await settle();
  assert.equal(calls.length, wholeBefore);
  const fullResponse =
    'First sentence. Second sentence, another clause. Third sentence. ' + 'Long text. '.repeat(40);
  stream(130, fullResponse, 'done');
  await settle();
  assert.equal(calls.length, wholeBefore);
  fire('hlas:answer', { turn: 130, text: fullResponse, auto: true });
  await settle();
  assert.deepEqual(calls.slice(wholeBefore), [fullResponse]);
  el('speechPlayer').end();
  await settle();
  fire('hlas:read-answer', { text: fullResponse, messageKey: 'whole-replay' });
  await settle();
  assert.deepEqual(calls.slice(wholeBefore), [fullResponse], 'Replay the last long WAV locally');
  el('speechPlayer').end();
  await settle();
  el('speechSpeed').value = '0.9';
  el('readAnswer').onclick();
  await settle();
  assert.deepEqual(
    calls.slice(wholeBefore),
    [fullResponse, fullResponse],
    'Speed invalidates replay',
  );
  el('speechPlayer').end();
  await settle();
  el('speechSpeed').value = '1';
  el('speechWholeResponse').checked = false;
  el('speechWholeResponse').emit('change');
  assert.equal(el('streamSpeech').disabled, false);
  assert.equal(el('splitSpeechClauses').disabled, false);
  assert.equal(el('streamSpeech').checked, true);
  assert.equal(el('splitSpeechClauses').checked, true);
  el('splitSpeechClauses').checked = false;
  stream(13, 'Hraje třináctá.', 'done');
  stream(14, 'Čeká čtrnáctá.', 'done');
  await settle();
  fire('hlas:speech-stop');
  const stoppedAt = played.length;
  el('speechPlayer').end();
  await settle();
  assert.equal(played.length, stoppedAt, 'Explicit stop clears every prepared answer');
  const bufferedBefore = calls.length;
  for (let turn = 20; turn < 32; turn++) stream(turn, `Odpověď číslo ${turn}.`, 'done');
  await settle();
  assert.equal(
    calls.length - bufferedBefore,
    8,
    'Bound precomputed WAVs across all future answers',
  );
  fire('hlas:speech-stop');
  const customSettings = { speechBufferTotal: 2, speechBufferPerAnswer: 1, speechChunkChars: 100 };
  context.window.HlasSettings = { get: (key) => customSettings[key] };
  const customBefore = calls.length;
  stream(
    40,
    'First custom sentence. Second custom sentence. Third custom sentence. Fourth custom sentence.',
    'done',
  );
  await settle();
  assert.equal(
    calls.length - customBefore,
    2,
    'Configured prefetch is one waiting clip plus the playing clip',
  );
  fire('hlas:speech-stop');
  customSettings.speechBufferTotal = 3;
  const totalBefore = calls.length;
  for (let turn = 41; turn < 47; turn++) stream(turn, `Custom answer ${turn}.`, 'done');
  await settle();
  assert.equal(calls.length - totalBefore, 3, 'Configured total buffering spans future answers');
  fire('hlas:speech-stop');
  customSettings.speechClauseMinChars = 0;
  const clauseBefore = calls.length,
    clausePlayed = played.length;
  stream(48, 'First clause, unfinished');
  await settle();
  assert.deepEqual(
    calls.slice(clauseBefore),
    ['First clause,'],
    'Prepare a clause before the sentence or answer finishes',
  );
  assert.equal(await blobs.get(played.at(-1)), 'First clause,');
  stream(48, 'First clause, unfinished (aside) then finished.', 'done');
  await settle();
  for (let i = 0; i < 4; i++) {
    el('speechPlayer').end();
    await settle();
  }
  assert.deepEqual(
    await Promise.all(played.slice(clausePlayed).map((url) => blobs.get(url))),
    ['First clause,', 'unfinished', '(aside)', 'then finished.'],
    'Clauses and parenthesized text retain playback order',
  );
  fire('hlas:speech-stop');
  delete context.window.HlasSettings;
  const linkCalls = calls.length;
  stream(
    49,
    'Read [the source](https://example.org/a(b(c))/index.html). (webcal.guru/path.name)',
    'done',
  );
  await settle();
  assert.deepEqual(
    calls.slice(linkCalls),
    ['Read the source.', '(https://webcal.guru)'],
    'Send descriptive labels and visible hostnames to the speech backend',
  );
  fire('hlas:speech-stop');
  // Saved answers use the same parser even when automatic/streamed reading is off.
  el('autoSpeak').checked = false;
  el('streamSpeech').checked = false;
  const historyCalls = calls.length,
    historyPlayed = played.length;
  fire('hlas:read-answer', { text: historyFixture.text, messageKey: 'saved-answer' });
  await settle();
  assert.deepEqual(
    calls.slice(historyCalls),
    historyFixture.segments.slice(0, 3),
    'Bound prefetch when manually reading history',
  );
  assert.equal(
    await blobs.get(played.at(-1)),
    historyFixture.segments[0],
    'Start with the first saved-text segment',
  );
  assert.equal(el('downloadSpeech').textContent, 'Save this segment as WAV');
  assert.equal(el('downloadSpeech').download, 'hlas-usek-1.wav');
  assert.match(el('speechMetrics').textContent, /Segment 1/);
  for (let i = 0; i < historyFixture.segments.length; i++) {
    el('speechPlayer').end();
    await settle();
  }
  assert.deepEqual(
    calls.slice(historyCalls),
    historyFixture.segments,
    'Generate every saved-text segment exactly once',
  );
  assert.deepEqual(
    await Promise.all(played.slice(historyPlayed).map((url) => blobs.get(url))),
    historyFixture.segments,
    'Play saved-text segments in order',
  );
  assert.equal(
    events.filter((e) => e.type === 'hlas:speech-clip').at(-1).detail.cues[0].emotion,
    'happy',
    'Keep the final emoji cue',
  );
  assert.equal(
    events.filter((e) => e.type === 'hlas:speech-target' && e.detail.active).at(-1).detail
      .messageKey,
    'saved-answer',
  );
  assert.equal(el('stopSpeech').disabled, true);
  fire('hlas:answer', { text: historyFixture.text, messageKey: 'latest-answer', auto: false });
  const latestCalls = calls.length;
  el('readAnswer').onclick();
  await settle();
  assert.equal(calls.length, latestCalls, 'Replay every saved segment without synthesis');
  assert.deepEqual(
    await Promise.all(played.slice(-1).map((url) => blobs.get(url))),
    historyFixture.segments.slice(0, 1),
  );
  el('stopSpeech').onclick();
  const stoppedHistory = calls.length;
  el('speechPlayer').end();
  await settle();
  assert.equal(
    calls.length,
    stoppedHistory,
    'Stopping a manual replay clears its pending segments',
  );
  fire('hlas:read-answer', { text: 'One two. Three four five!' });
  await settle();
  assert.deepEqual(synthesisCacheFlags.slice(-2), [true, true]);
  fire('hlas:read-answer', { text: 'One two. Three four five six!' });
  await settle();
  assert.deepEqual(synthesisCacheFlags.slice(-2), [undefined, undefined]);
  fire('hlas:speech-stop');
  el('autoSpeak').checked = true;
  el('streamSpeech').checked = true;
  stream(301, 'Hello. How');
  await settle();
  const pending = pendingAnswers.at(-1);
  assert.ok(pending);
  stream(301, 'Hello. How are you today?', 'done');
  await settle();
  assert.deepEqual(committedAnswers, [pending]);
  assert.equal(synthesisCacheFlags.at(-1), true);
  fire('hlas:speech-stop');
  el('streamSpeech').checked = false;
  assert.equal(
    context.window.HlasSpeech.previewRemark({ text: 'Event speech.', cacheAudio: true }),
    true,
  );
  await settle();
  assert.equal(synthesisCacheFlags.at(-1), true);
  assert.equal(el('speechPlayer').paused, false);
  el('autoSpeak').checked = false;
  el('autoSpeak').onchange();
  assert.equal(el('speechPlayer').paused, false, 'Automatic reading leaves event speech playing');
  const mutedCalls = calls.length;
  el('speechEnabled').checked = false;
  el('speechEnabled').emit('change');
  assert.equal(el('speechPlayer').paused, true, 'The master switch stops event speech');
  assert.equal(el('voiceSample').disabled, true);
  assert.equal(
    context.window.HlasSpeech.previewRemark({ text: 'Event speech while muted.' }),
    false,
  );
  assert.equal(context.window.HlasSpeech.previewVocalReaction({ originalPreview: true }), false);
  fire('hlas:read-answer', { text: 'A manual replay while muted.' });
  await settle();
  assert.equal(calls.length, mutedCalls);
  el('speechEnabled').checked = true;
  el('speechEnabled').emit('change');
  await settle();
  el('autoSpeak').checked = true;
  el('streamSpeech').checked = true;
  el('communicationLanguage').value = 'en';
  fire('hlas:communication-language');
  await settle();
  assert.equal(el('speechVoice').value, 'en-voice');
  el('voiceSample').onclick();
  await settle();
  assert.equal(calls.at(-1), catalogs.en['Speech synthesis sample']);
  el('communicationLanguage').value = 'cs';
  fire('hlas:communication-language');
  await settle();
  assert.equal(el('speechVoice').value, 'test-voice');
  assert.equal(el('speechPlayer').paused, true);
  el('communicationLanguage').value = 'en';
  fire('hlas:communication-language');
  await settle();
  let savedVoice = null;
  const prepareSelected = el('speechVoice').handlers.get('change');
  el('speechVoice').addEventListener('change', () => {
    savedVoice = el('speechVoice').value;
    prepareSelected();
  });
  englishInstalled = false;
  await context.window.HlasSpeech.reloadVoices(true);
  await settle();
  assert.equal(
    savedVoice,
    null,
    'Missing model data must preserve the selected voice instead of saving a fallback',
  );
  assert.equal(
    el('speechVoice').value,
    'en-voice',
    'Uninstalled voices stay selectable for automatic download',
  );
  assert.equal(el('voiceSample').disabled, true);
  assert.equal(el('speechVoice').disabled, false);
  xttsInstalled = true;
  el('communicationLanguage').value = 'cs';
  fire('hlas:communication-language');
  await settle();
  assert.equal(
    el('speechVoice').childNodes.length,
    2,
    'Installed XTTS appears beside Piper for the selected language',
  );
  el('speechVoice').value = 'xtts:cs:ana-florence';
  el('speechVoice').dispatchEvent({ type: 'change' });
  await settle();
  assert.match(el('speechStatus').textContent, /XTTS is ready/);
  const preparationsBeforeRetry = prepared.length;
  prepareBusyOnce = true;
  deferPrepare = true;
  await context.window.HlasSpeech.reloadVoices();
  await settle();
  assert.match(
    el('speechStatus').textContent,
    /Loading and warm-up/,
    'Catalog reload must not overwrite the preparation status',
  );
  assert.equal(
    prepared.length,
    preparationsBeforeRetry + 2,
    'Retry busy preparation before declaring readiness',
  );
  const beforePreparedSpeech = calls.length;
  fire('hlas:read-answer', { text: 'Prepared speech.', messageKey: 'prepared-answer' });
  await settle();
  assert.equal(
    calls.length,
    beforePreparedSpeech,
    'Share ongoing preparation instead of sending busy synthesis requests',
  );
  assert.match(el('speechStatus').textContent, /Waiting for voice preparation/);
  assert.deepEqual(readinessStates.at(-1), ['speech', 'loading']);
  resolvePrepare();
  deferPrepare = false;
  await settle();
  assert.deepEqual(readinessStates.at(-1), ['speech', 'ready']);
  assert.equal(
    calls.at(-1),
    'Prepared speech.',
    'Continue speech as soon as preparation completes',
  );
  fire('hlas:speech-stop');
  deferPrepare = true;
  await context.window.HlasSpeech.reloadVoices();
  await settle();
  const beforeCancelledPreparation = calls.length;
  fire('hlas:read-answer', { text: 'Cancelled preparation.', messageKey: 'cancelled-preparation' });
  await settle();
  fire('hlas:speech-stop');
  resolvePrepare();
  deferPrepare = false;
  await settle();
  assert.equal(
    calls.length,
    beforeCancelledPreparation,
    'Stopping while waiting must never generate stale speech',
  );
  assert.match(
    el('speechStatus').textContent,
    /XTTS is ready/,
    'Background preparation can finish after playback is stopped',
  );
  el('speechTestText').value = '  A custom voice test.  ';
  el('voiceSample').onclick();
  await settle();
  assert.equal(calls.at(-1), 'A custom voice test.', 'Voice preview synthesizes the custom text');
  fire('hlas:speech-stop');
  el('speechTestText').value = ' \n ';
  el('voiceSample').onclick();
  await settle();
  assert.equal(calls.at(-1), catalogs.cs['Speech synthesis sample']);
  el('speechTestText').value = '';
  fire('hlas:speech-stop');
  xttsError = true;
  el('speechVoice').dispatchEvent({ type: 'change' });
  await settle();
  assert.equal(
    el('speechStatus').textContent,
    'CUDA out of memory.',
    'XTTS preload errors are visible',
  );
  xttsError = false;
  el('speechVolume').value = '80';
  el('remarkVolume').value = '35';
  el('voiceSample').onclick();
  await settle();
  assert.equal(el('speechPlayer').volume, 0.8, 'Voice samples use conversation volume');
  assert.equal(synthesisCacheFlags.at(-1), undefined);
  el('remarkVolume').value = '20';
  el('remarkVolume').emit('input');
  assert.equal(el('speechPlayer').volume, 0.8, 'Changing remark volume must not change an answer');
  el('speechVolume').value = '0';
  el('speechVolume').emit('input');
  assert.equal(el('speechPlayer').volume, 0, 'Conversation can be muted during playback');
  assert.equal(el('speechVolumeValue').textContent, '0 %');
  fire('hlas:speech-stop');
  assert.equal(context.window.HlasSpeech.previewRemark({ text: 'A quiet remark.' }), true);
  await settle();
  assert.equal(el('speechPlayer').volume, 0.2, 'Remarks automatically use their own volume');
  el('remarkVolume').value = '0';
  el('remarkVolume').emit('input');
  assert.equal(el('speechPlayer').volume, 0, 'Remarks can be muted during playback');
  fire('hlas:speech-stop');
  el('speechVolume').value = '65';
  el('voiceSample').onclick();
  await settle();
  assert.equal(el('speechPlayer').volume, 0.65, 'Returning to conversation restores its volume');
  fire('hlas:speech-stop');
  context.window.HlasAudioStream = { Playback: StreamPlayback, consume };
  const streamingSettings = { xttsAudioStreaming: true, splitSpeechClauses: false };
  context.window.HlasSettings = { get: (key) => streamingSettings[key] };
  const streamCalls = calls.length;
  fire('hlas:read-answer', {
    text: 'First clause, "quoted clause" (an aside) and the end.',
    messageKey: 'audio-stream',
  });
  await settle();
  assert.equal(calls.length, streamCalls + 1);
  assert.equal(
    calls.at(-1),
    'First clause, "quoted clause" (an aside) and the end.',
    'Disabled clause splitting preserves complete sentences',
  );
  const streamedPlayer = streamPlayers.at(-1);
  assert.equal(
    streamedPlayer.started,
    true,
    'Play the first audio block before the rest is generated',
  );
  assert.equal(streamedPlayer.done, undefined);
  assert.equal(
    el('downloadSpeech').hidden,
    true,
    'Download becomes available only after the complete segment arrives',
  );
  finishAudioStream();
  await settle();
  assert.equal(streamedPlayer.done, true);
  assert.equal(el('downloadSpeech').hidden, false);
  assert.equal(context.window.HlasSpeech.busy, true);
  streamedPlayer.end();
  await settle();
  assert.equal(context.window.HlasSpeech.busy, false);
  const replayClip = events.filter((event) => event.type === 'hlas:speech-clip').at(-1).detail;
  assert.equal(replayClip.streaming, undefined, 'Replay uses the completed WAV for lip sync');
  assert.equal(replayClip.url, el('speechPlayer').src);
  assert.equal(await replayClip.blob.text(), 'streamed WAV');
  assert.deepEqual(replayClip.cues, streamedPlayer.cues || []);
  assert.equal(context.window.HlasSpeech.streamFrame(), null);
  const callsBeforeReplay = calls.length;
  await el('speechPlayer').play();
  assert.equal(context.window.HlasSpeech.busy, true);
  assert.equal(calls.length, callsBeforeReplay, 'Native replay does not synthesize again');
  el('speechPlayer').end();
  assert.equal(context.window.HlasSpeech.busy, false);
  fire('hlas:read-answer', {
    text: 'First clause, "quoted clause" (an aside) and the end.',
    messageKey: 'audio-stream',
  });
  await settle();
  assert.equal(calls.length, callsBeforeReplay, 'Reuse the completed XTTS stream as a WAV');
  assert.equal(await blobs.get(played.at(-1)), 'streamed WAV');
  el('speechPlayer').end();
  fire('hlas:read-answer', { text: 'Cancel streamed speech.', messageKey: 'cancel-audio' });
  await settle();
  const cancelledStream = streamPlayers.at(-1);
  fire('hlas:speech-stop');
  await settle();
  assert.equal(cancelledStream.closed, true);
  blockStreamPlayback = true;
  let greetingStarted = 0;
  context.window.HlasSpeech.previewRemark({
    text: 'Hello',
    reaction: true,
    onPlay: () => greetingStarted++,
  });
  await settle();
  const greetingStream = streamPlayers.at(-1);
  assert.equal(greetingStarted, 0, 'The greeting animation waits for actual audio playback');
  assert.equal(
    events.filter((event) => event.type === 'hlas:speech-state').at(-1).detail.blocked,
    true,
  );
  finishAudioStream();
  await settle();
  await greetingStream.play();
  assert.equal(greetingStarted, 1);
  assert.equal(
    events.filter((event) => event.type === 'hlas:speech-state').at(-1).detail.blocked,
    false,
  );
  greetingStream.end();
  await settle();
  let reminderError;
  assert.equal(
    context.window.HlasSpeech.previewRemark({
      text: 'Reminder',
      reaction: true,
      failOnBlocked: true,
      onEnd: (error) => {
        reminderError = error;
      },
    }),
    true,
  );
  await settle();
  assert.match(reminderError?.message, /Playback was blocked/);
  assert.equal(context.window.HlasSpeech.busy, false);
  blockStreamPlayback = false;
  assert.equal(
    context.window.HlasSpeech.busy,
    false,
    'The welcome no longer blocks automatic remarks',
  );
  el('speechVoice').value = 'test-voice';
  const wavPlayer = el('speechPlayer');
  const playWave = wavPlayer.play;
  wavPlayer.play = async () => {
    throw Object.assign(new Error('Audio requires user activation.'), { name: 'NotAllowedError' });
  };
  let briefingStarted = false;
  let briefingFinished = false;
  assert.equal(
    context.window.HlasSpeech.previewRemark({
      text: 'Today is Wednesday.',
      reaction: true,
      segment: true,
      waitForAudio: true,
      onPlay: () => {
        briefingStarted = true;
      },
      onEnd: (error) => {
        briefingFinished = !error;
      },
    }),
    true,
  );
  await settle();
  assert.equal(briefingStarted, false);
  assert.equal(
    events.filter((event) => event.type === 'hlas:speech-state').at(-1).detail.blocked,
    true,
  );
  wavPlayer.play = playWave;
  context.window.HlasSpeech.resumePlayback();
  await settle();
  assert.equal(briefingStarted, true);
  wavPlayer.end();
  await settle();
  assert.equal(briefingFinished, true);
  const streamsBeforePiper = streamPlayers.length;
  fire('hlas:read-answer', { text: 'Piper stays on WAV.', messageKey: 'piper-wav' });
  await settle();
  assert.equal(
    streamPlayers.length,
    streamsBeforePiper,
    'XTTS streaming never changes Piper delivery',
  );
  fire('hlas:speech-stop');
  delete context.window.HlasSettings;
  let reactionStarted = 0,
    reactionEnded;
  el('speechVolume').value = '65';
  el('remarkVolume').value = '20';
  el('reactionVolume').value = '45';
  assert.equal(
    context.window.HlasSpeech.previewRemark({
      text: 'Authored confirmation.',
      reaction: true,
      onPlay() {
        reactionStarted++;
      },
      onEnd: (error) => {
        reactionEnded = error;
      },
    }),
    true,
  );
  await settle();
  assert.equal(reactionStarted, 1);
  assert.equal(el('speechPlayer').volume, 0.45, 'Event reactions use their own volume');
  fire('hlas:speech-stop');
  assert.equal(
    reactionEnded?.cancelled,
    true,
    'Interrupted reaction reports cancellation instead of completion',
  );
  context.window.HlasSpeech.previewRemark({ text: 'Idle remark.', onEnd: () => {} });
  await settle();
  assert.equal(el('speechPlayer').volume, 0.2);
  assert.equal(
    context.window.HlasSpeech.previewRemark({
      text: 'Priority confirmation.',
      reaction: true,
      onPlay() {
        reactionStarted++;
      },
    }),
    true,
    'Event reactions may replace idle remarks',
  );
  await settle();
  assert.equal(reactionStarted, 2);
  assert.equal(
    el('speechPlayer').volume,
    0.45,
    'Event reactions retain their own volume when replacing a remark',
  );
  fire('hlas:speech-stop');
  const readinessBeforeReload = readinessStates.at(-1);
  const catalogReload = context.window.HlasSpeech.reloadVoices();
  assert.equal(context.window.HlasSpeech.previewRemark({ text: 'A startup greeting.' }), true);
  await catalogReload;
  await settle();
  assert.deepEqual(
    readinessStates.at(-1),
    readinessBeforeReload,
    'Refreshing the catalog during a greeting must not leave a stale voice preparation notice',
  );
  assert.match(el('speechStatus').textContent, /Playing/);
  fire('hlas:speech-stop');

  let engine = 'piper',
    paid = false,
    geminiAvailable = true,
    deliverVoices;
  context.window.HlasSettings = {
    featureEnabled: () => geminiAvailable,
    speechSelection: () => ({
      engine,
      voice:
        engine === 'piper'
          ? 'test-voice'
          : engine === 'gemini'
            ? 'gemini:cs:lite:Sulafat'
            : undefined,
    }),
    defaults: { languageProfiles: { cs: { speechVoice: 'test-voice' } } },
    setSpeechEngine(value) {
      engine = value;
    },
  };
  context.window.HlasElevenLabs = {
    request(action, { language }) {
      assert.equal(action, 'voices');
      assert.equal(language, 'cs');
      return new Promise((resolve) => {
        deliverVoices = () =>
          resolve({
            voices: [
              {
                id: 'elevenlabs:cs:cloud',
                name: 'Cloud',
                system: true,
                installed: true,
                language,
                engine: 'elevenlabs',
              },
              {
                id: 'elevenlabs:cs:library',
                name: 'A Library Voice',
                installed: true,
                language,
                engine: 'elevenlabs',
                selectable: paid,
                unavailability: paid ? undefined : 'Requires a paid ElevenLabs plan',
              },
            ],
          });
      });
    },
  };
  const chooseEngine = async (value) => {
    el('speechEngine').value = value;
    el('speechEngine').emit('change');
    await settle();
  };
  await chooseEngine('elevenlabs');
  assert.equal(el('speechVoice').value, '', 'Retire the local voice while the cloud catalog loads');
  await chooseEngine('piper');
  deliverVoices();
  await settle();
  assert.deepEqual(
    el('speechVoice').childNodes.map(({ value }) => value),
    ['test-voice'],
  );
  await chooseEngine('elevenlabs');
  deliverVoices();
  await settle();
  assert.equal(el('speechVoice').value, 'elevenlabs:cs:cloud');
  assert.equal(el('speechVoice').childNodes[0].value, 'elevenlabs:cs:cloud');
  const libraryOption = () =>
    el('speechVoice').childNodes.find((option) => option.value === 'elevenlabs:cs:library');
  assert.equal(libraryOption().disabled, true, 'Keep the Library voice visible on Free');
  paid = true;
  fire('hlas:elevenlabs-plan');
  await settle();
  deliverVoices();
  await settle();
  assert.equal(
    libraryOption().disabled,
    false,
    'Unlock the Library voice after refreshing the plan',
  );
  el('elevenLabsRefreshVoices').emit('click');
  await settle();
  deliverVoices();
  await settle();
  assert.equal(libraryOption().disabled, false, 'Reload the account catalog from the TTS settings');
  assert.equal(el('speechVoice').value, 'elevenlabs:cs:cloud');
  const cacheChecks = [];
  context.window.HlasVoiceCache = {
    async ensureReady(voice) {
      cacheChecks.push(voice);
      if (voice.startsWith('elevenlabs:'))
        throw new Error('ElevenLabs voices do not require a local model.');
    },
  };
  el('elevenLabsTtsModel').value = 'eleven_multilingual_v2';
  fire('hlas:read-answer', { text: 'Online WAV.', messageKey: 'cloud-wav' });
  await settle();
  assert.equal(calls.at(-1), 'Online WAV.');
  assert.equal(synthesisModels.at(-1), 'eleven_multilingual_v2');
  assert.deepEqual(cacheChecks, [], 'Replay skips the local model cache for an ElevenLabs voice');
  fire('hlas:speech-stop');
  stream(100, 'Online automatic playback.', 'done');
  await settle();
  assert.equal(calls.at(-1), 'Online automatic playback.');
  assert.deepEqual(cacheChecks, [], 'Automatic speech also skips the local model cache');
  fire('hlas:speech-stop');
  assert.equal(
    context.window.HlasSpeech.previewRemark({
      text: 'ElevenLabs credits are exhausted.',
      reaction: true,
      localSpeech: true,
    }),
    true,
  );
  await settle();
  assert.equal(calls.at(-1), 'ElevenLabs credits are exhausted.');
  assert.deepEqual(cacheChecks.splice(0), ['test-voice']);
  assert.equal(el('speechVoice').value, 'elevenlabs:cs:cloud');
  await chooseEngine('piper');
  assert.equal(el('speechVoice').value, 'test-voice');
  fire('hlas:read-answer', { text: 'Local replay.', messageKey: 'local-wav' });
  await settle();
  assert.equal(synthesisModels.at(-1), undefined);
  assert.deepEqual(cacheChecks, ['test-voice']);
  fire('hlas:speech-stop');
  cacheChecks.length = 0;
  await chooseEngine('gemini');
  assert.equal(el('speechVoice').value, 'gemini:cs:lite:Sulafat');
  assert.equal(prepared.at(-1), 'gemini:cs:lite:Sulafat');
  assert.equal(el('geminiTtsModel').value, 'gemini-3.8-flash-lite-tts');
  assert.equal(el('speechVoice').childNodes.length, 1);
  el('geminiTtsModel').value = 'gemini-3.1-flash-tts-preview';
  el('geminiTtsModel').emit('change');
  await settle();
  assert.equal(el('speechVoice').value, 'gemini:cs:flash31:Sulafat');
  assert.equal(prepared.at(-1), 'gemini:cs:flash31:Sulafat');
  assert.equal(el('speechVoice').childNodes.length, 2);
  fire('hlas:read-answer', { text: 'Gemini WAV.', messageKey: 'gemini-wav' });
  await settle();
  assert.equal(calls.at(-1), 'Gemini WAV.');
  assert.equal(synthesisModels.at(-1), undefined);
  assert.deepEqual(cacheChecks, [], 'Gemini voices skip local downloads');
  fire('hlas:speech-stop');
  geminiAvailable = false;
  const preparationsBeforeDisabledGemini = prepared.length;
  await chooseEngine('gemini');
  assert.equal(el('speechVoice').value, '');
  assert.equal(el('speechVoice').disabled, true);
  assert.match(el('speechVoiceCatalogStatus').textContent, /temporarily disabled/);
  assert.equal(prepared.length, preparationsBeforeDisabledGemini);
  geminiAvailable = true;
  xttsInstalled = false;
  const preparationsBeforeXtts = prepared.length;
  await chooseEngine('xtts');
  assert.equal(el('speechVoice').value, '');
  assert.equal(
    prepared.length,
    preparationsBeforeXtts,
    'Browsing XTTS voices does not install a model',
  );
  console.log(
    'OK: speech playback, cancellation, busy retry, facial cues, provider switching and stale catalog rejection.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
