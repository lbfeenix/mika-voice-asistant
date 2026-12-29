// Exercise the microphone controller with synthetic PCM and local HTTP fixtures.
// No microphone, account credentials or OpenAI requests are used.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const VoiceRouting = require('../web/voice-routing.js');
const nodes = new Map(),
  handlers = new Map(),
  events = [],
  calls = [];
const diagnosticReports = [];
let archiveOnly = false;
const referenceHeaders = [];
const savedReferences = new Map();
const el = (id) => {
  if (!nodes.has(id)) nodes.set(id, { value: '', checked: false, disabled: false });
  return nodes.get(id);
};
const recognitionEnabled = el('recognitionEnabled');
let changeRecognition;
recognitionEnabled.checked = true;
recognitionEnabled.addEventListener = (type, handler) => {
  if (type === 'change') changeRecognition = handler;
};
for (const [id, value] of Object.entries({
  assistantAddress: 'Miko',
  wakePhrase: 'Ahoj\nHello there',
  stopPhrase: 'Konec\nGoodbye now',
  listenTimeout: '20',
  listenThreshold: '-42',
  listenSilence: '2000',
  listenStartSilence: '2000',
  model: 'turbo',
  device: 'cuda',
}))
  el(id).value = value;
let worklet,
  audioContext,
  trackEnded,
  clock,
  now = 10000,
  stopped = false,
  nextText = '',
  job = 0,
  rejected = false,
  preparations = 0,
  microphoneOptions;
let snapshotId = 0,
  validSnapshot = null,
  statusWait = null,
  heldStatus = null;
const stream = {
  getTracks: () => [
    {
      stop() {
        stopped = true;
      },
    },
  ],
  getAudioTracks: () => [
    {
      label: 'Test headset',
      addEventListener(name, listener) {
        if (name === 'ended') trackEnded = listener;
      },
    },
  ],
};
class Context {
  constructor() {
    audioContext = this;
    this.sampleRate = 16000;
    this.state = 'running';
    this.audioWorklet = { addModule: async () => {} };
  }
  async resume() {
    this.state = 'running';
  }
  async decodeAudioData(data) {
    const frames = Number(new TextDecoder().decode(data));
    return {
      numberOfChannels: 1,
      duration: frames / 16000,
      sampleRate: 16000,
      getChannelData: () => new Float32Array(frames),
    };
  }
  async close() {
    this.state = 'closed';
  }
  createGain() {
    return { gain: { value: 0 }, connect() {} };
  }
  createMediaStreamSource() {
    return { connect() {}, disconnect() {} };
  }
}
class Worklet {
  constructor() {
    this.commands = [];
    this.port = {
      postMessage: (message) => {
        this.commands.push(message);
        if (message.type === 'finalize')
          setImmediate(() =>
            this.port.onmessage({
              data: { type: 'finalized', id: message.id, valid: message.id === validSnapshot },
            }),
          );
      },
    };
    worklet = this;
  }
  connect() {}
  disconnect() {}
}
class Offline {
  constructor() {
    this.samples = new Float32Array(16000);
  }
  createBuffer() {
    return { copyToChannel: (samples) => (this.samples = samples) };
  }
  createBufferSource() {
    return { connect() {}, start() {} };
  }
  async startRendering() {
    return { getChannelData: () => this.samples };
  }
}
const window = {
  HlasRecognition: {
    prepare() {
      preparations++;
    },
  },
  addEventListener(name, fn) {
    if (!handlers.has(name)) handlers.set(name, []);
    handlers.get(name).push(fn);
  },
  dispatchEvent(event) {
    events.push(event);
    for (const fn of handlers.get(event.type) || []) fn(event);
  },
};
const fire = (type, detail) => window.dispatchEvent({ type, detail });
async function fetch(path, options = {}) {
  calls.push(path);
  if (path === '/api/recognition/reference') {
    const metadata = JSON.parse(decodeURIComponent(options.headers['X-STT-Reference-Sample']));
    const key = metadata.microphone + ':' + metadata.language;
    const frames = Number(await options.body.text());
    const reference = {
      ...metadata,
      duration: frames / 16000,
      words: metadata.text.split(/\s+/).length,
      audio: Buffer.from(String(frames)).toString('base64'),
    };
    savedReferences.set(key, reference);
    return { ok: true, json: async () => ({ reference }) };
  }
  if (path.startsWith('/api/recognition/reference?')) {
    const query = new URLSearchParams(path.split('?')[1]);
    const reference =
      savedReferences.get(query.get('microphone') + ':' + query.get('language')) || null;
    return { ok: true, json: async () => ({ reference }) };
  }
  if (path === '/api/recognition/diagnostics') {
    diagnosticReports.push(JSON.parse(options.body));
    return { ok: true };
  }
  if (path.startsWith('/api/transcribe')) {
    referenceHeaders.push(
      options.headers['X-STT-Reference']
        ? JSON.parse(decodeURIComponent(options.headers['X-STT-Reference']))
        : null,
    );
    const hints = JSON.parse(decodeURIComponent(options.headers['X-STT-Hints']));
    assert.ok(hints.includes('Miko'));
    assert.ok(hints.includes('Ahoj Miko'));
    assert.ok(hints.includes('Konec Miko'));
    assert.ok(hints.includes('Miko Ahoj'));
    assert.ok(hints.includes('Miko Konec'));
  }
  if (path.startsWith('/api/transcribe')) {
    const hints = JSON.parse(decodeURIComponent(options.headers['X-STT-Hints']));
    assert.ok(hints.includes('Hello there Miko'));
    assert.ok(hints.includes('Miko Goodbye now'));
    assert.equal(
      hints.some((phrase) => phrase.includes('\n')),
      false,
    );
    job++;
    return {
      ok: true,
      json: async () => ({ job_id: String(job), diagnostic_id: archiveOnly ? null : String(job) }),
    };
  }
  if (path === '/api/status') {
    if (statusWait) {
      const wait = statusWait;
      statusWait = null;
      await wait;
    }
    return {
      ok: true,
      json: async () => ({
        job_id: String(job),
        phase: 'done',
        result: {
          text: nextText,
          rejected,
          ...(archiveOnly ? { question_archive_id: String(job) } : {}),
        },
      }),
    };
  }
  throw new Error('Unexpected request: ' + path);
}
let detector;
const sandbox = vm.createContext({
  MessageChannel: class {
    port1 = {};
    port2 = {};
  },
  Worker: class {
    constructor(url, options) {
      assert.equal(url, '/speech-detector.js');
      assert.equal(options.type, 'module');
      detector = this;
    }
    postMessage(port, transfer) {
      assert.equal(transfer[0], port);
    }
    terminate() {
      this.terminated = true;
    }
  },
  document: { getElementById: el },
  window,
  VoiceRouting,
  fetch,
  navigator: {
    mediaDevices: {
      getUserMedia: async (options) => {
        microphoneOptions = options;
        return stream;
      },
    },
  },
  AudioContext: Context,
  AudioWorkletNode: Worklet,
  OfflineAudioContext: Offline,
  makeWav: (samples) => new Blob([String(samples.length)]),
  atob,
  Blob,
  AbortController,
  URLSearchParams,
  CustomEvent: function (type, options) {
    this.type = type;
    this.detail = options?.detail;
    this.cancelable = !!options?.cancelable;
    this.defaultPrevented = false;
    this.preventDefault = () => {
      if (this.cancelable) this.defaultPrevented = true;
    };
  },
  Date: { now: () => now },
  setInterval: (fn) => {
    clock = (audio = true) => {
      if (audio) worklet.port.onmessage?.({ data: { type: 'level', db: -80 } });
      fn();
    };
    return 1;
  },
  clearInterval() {},
  clearTimeout() {},
  setTimeout: (fn) => {
    setImmediate(fn);
    return 1;
  },
  console,
});
const settle = () => new Promise((resolve) => setImmediate(resolve));
function onset() {
  validSnapshot = null;
  worklet.port.onmessage({ data: { type: 'speech-start' } });
}
function snapshot(seconds = 1, limit = false) {
  validSnapshot = ++snapshotId;
  worklet.port.onmessage({
    data: {
      type: 'segment',
      id: validSnapshot,
      blocks: [new Float32Array(16000 * seconds)],
      voicedMs: 700,
      limit,
    },
  });
}
async function drain() {
  for (let i = 0; i < 12; i++) await settle();
}
async function clip(text) {
  nextText = text;
  onset();
  snapshot();
  await drain();
}
(async () => {
  vm.runInContext(fs.readFileSync('web/listen.js', 'utf8'), sandbox);
  el('continuousListen').checked = true;
  await el('continuousListen').onchange();
  assert.equal(preparations, 1, 'Start loading recognition while connecting the microphone');
  assert.equal(worklet.commands.at(-1).value, true);
  assert.equal(worklet.commands.find((m) => m.type === 'start-silence').value, 2000);
  assert.equal(worklet.commands.find((m) => m.type === 'vad').threshold, 0.5);
  assert.equal(el('listenVadWarning').hidden, true);
  const firstDetector = detector;
  const warning = sandbox.console.warn;
  let failure;
  try {
    sandbox.console.warn = (message, reason) => (failure = reason);
    firstDetector.onmessage({ data: 'Model is missing' });
  } finally {
    sandbox.console.warn = warning;
  }
  assert.equal(failure, 'Model is missing');
  assert.equal(el('listenVadWarning').hidden, false);
  assert.equal(firstDetector.terminated, true);
  assert.equal(worklet.commands.at(-1).type, 'vad-unavailable');
  const micState = () => events.filter((e) => e.type === 'hlas:microphone-state').at(-1).detail;
  assert.equal(micState().state, 'standby');
  assert.equal(micState().waitingForSilence, true);
  worklet.port.onmessage({ data: { type: 'level', db: -80, waitingForSilence: false } });
  assert.ok(!micState().waitingForSilence, 'The audio thread confirmed the initial pause');
  assert.equal(
    window.HlasListener.conversationActive,
    false,
    'Standby listening is not a conversation',
  );
  const greetingCount = () =>
    events.filter((event) => event.type === 'hlas:avatar-cue' && event.detail?.kind === 'wake')
      .length;
  assert.equal(greetingCount(), 0, 'Starting listening without the preference does not greet');
  const originalWorklet = worklet;
  audioContext.state = 'suspended';
  fire('focus');
  await drain();
  assert.equal(audioContext.state, 'running', 'Returning to Mika resumes its audio context');
  assert.equal(worklet, originalWorklet, 'Resuming audio does not reconnect the microphone');
  now += 4500;
  clock(false);
  assert.notEqual(worklet, originalWorklet, 'Missing audio frames rebuild the stalled segmenter');
  assert.equal(worklet.commands.at(-1).value, true);
  assert.equal(el('continuousListen').checked, true);
  assert.equal(audioContext.state, 'running');
  clock();
  assert.equal(micState().state, 'standby');
  worklet.port.onmessage({ data: { type: 'speech-start' } });
  worklet.port.onmessage({ data: { type: 'level', db: -25, recordingSeconds: 46.8 } });
  assert.equal(
    window.HlasListener.conversationActive,
    false,
    'Raw microphone activity does not start a conversation',
  );
  assert.equal(micState().state, 'recording');
  assert.equal(micState().seconds, 46);
  assert.equal(window.HlasListener.capturePlaybackAllowed, false, 'Unknown outputs fail closed');
  el('recordingPlaybackMode').value = 'headphones';
  assert.equal(window.HlasListener.capturePlaybackAllowed, true);
  const beforeCaptureReaction = worklet.commands.length;
  const recordingId = window.HlasListener.recordingId;
  fire('hlas:speech-state', { busy: true, reaction: true, duringCapture: true });
  assert.equal(
    worklet.commands.length,
    beforeCaptureReaction,
    'A headphone reaction never resets the recorder',
  );
  assert.equal(micState().state, 'recording');
  assert.equal(micState().seconds, 46, 'A reaction preserves elapsed recording time');
  assert.equal(window.HlasListener.recordingId, recordingId);
  fire('hlas:speech-state', { busy: false, reaction: false, duringCapture: false });
  assert.equal(
    worklet.commands.length,
    beforeCaptureReaction,
    'No output cooldown interrupts capture afterwards',
  );
  el('recordingPlaybackMode').value = 'speakers';
  const warnings = () =>
    events.filter(
      (e) => e.type === 'hlas:recording-event' && e.detail.event === 'recording-warning',
    ).length;
  assert.equal(warnings(), 1);
  worklet.port.onmessage({ data: { type: 'speech-start', continuation: true } });
  worklet.port.onmessage({ data: { type: 'level', db: -25, recordingSeconds: 48 } });
  assert.equal(warnings(), 1, 'A continuation does not repeat the recording warning');

  await clip('Petře podej mi knihu.');
  assert.equal(micState().state, 'standby', 'Room speech does not open a conversation');
  assert.equal(
    events.filter((e) => e.type === 'hlas:transcript').length,
    0,
    'Room speech must not be forwarded',
  );
  assert.equal(
    events.filter((e) => e.type === 'hlas:avatar-cue').length,
    0,
    'Unaddressed speech must not trigger gestures',
  );
  await clip('Mikon, o klónu sá.');
  assert.equal(events.filter((e) => e.type === 'hlas:transcript').length, 0);
  assert.equal(
    events.filter((e) => e.type === 'hlas:listener-result').at(-1).detail.result.text,
    'Mikon, o klónu sá.',
    'Keep misrecognized commands and their audio available for diagnosis',
  );
  assert.equal(diagnosticReports.at(-1).outcome, 'ignore');
  assert.equal(diagnosticReports.at(-1).capture.threshold, -42);
  const toolTranscripts = [];
  window.HlasWorkPopup = {
    active: 'dictation',
    revision: 7,
    routeTranscript(text, revision) {
      toolTranscripts.push({ text, revision });
      return true;
    },
  };
  fire('hlas:chat-state', { busy: true });
  await clip('This is an unaddressed dictation for another application.');
  assert.equal(toolTranscripts.at(-1).revision, 7);
  assert.match(toolTranscripts.at(-1).text, /unaddressed dictation/);
  assert.equal(
    events.filter((e) => e.type === 'hlas:transcript').length,
    0,
    'Dictation bypasses chat even while a model request is running',
  );
  assert.equal(diagnosticReports.at(-1).outcome, 'tool');
  fire('hlas:work-state');
  assert.equal(
    worklet.commands.at(-2).value,
    false,
    'Switching tools resets the current audio segment',
  );
  window.HlasWorkPopup = null;
  fire('hlas:chat-state', { busy: false });
  archiveOnly = true;
  await clip('Ahoj Miko, kolik je hodin?');
  archiveOnly = false;
  assert.equal(diagnosticReports.at(-1).id, String(job));
  assert.equal(diagnosticReports.at(-1).reason, 'wake_phrase');
  assert.equal(worklet.commands.filter((m) => m.type === 'start-silence').at(-1).value, 0);
  assert.equal(
    micState().state,
    'listening',
    'The start phrase opens the green conversation state',
  );
  assert.equal(
    window.HlasListener.conversationActive,
    true,
    'Expose the addressed conversation for automatic framing',
  );
  const submitted = events.filter((e) => e.type === 'hlas:transcript');
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].detail.text, 'kolik je hodin?');
  assert.equal(
    events.filter((e) => e.type === 'hlas:listener-activity').at(-1).detail.busy,
    false,
    'Release microphone activity after STT commits',
  );
  assert.deepEqual(
    events.filter((e) => e.type === 'hlas:avatar-cue').map((e) => e.detail.kind),
    ['wake', 'question-input-completed'],
  );
  await clip('Konec Miko');
  assert.equal(worklet.commands.filter((m) => m.type === 'start-silence').at(-1).value, 2000);
  assert.equal(
    micState().state,
    'standby',
    'Stopping the conversation keeps the microphone in gray standby',
  );
  assert.equal(
    window.HlasListener.conversationActive,
    false,
    'Ending conversation releases music framing',
  );
  assert.equal(events.filter((e) => e.type === 'hlas:avatar-cue').at(-1).detail.kind, 'stop');
  await clip('Přines mi prosím vodu.');
  assert.equal(events.filter((e) => e.type === 'hlas:transcript').length, 1);
  fire('hlas:chat-state', { busy: true });
  assert.equal(worklet.commands.at(-1).value, false);
  assert.equal(micState().state, 'paused');
  const before = calls.length;
  await clip('Ahoj Miko nesmí se zpracovat');
  assert.equal(calls.length, before, 'Do not recognize incoming audio during assistant response');
  fire('hlas:chat-state', { busy: false });
  fire('hlas:speech-state', { busy: true });
  assert.equal(worklet.commands.at(-1).value, false);
  fire('hlas:speech-state', { busy: false });
  assert.equal(worklet.commands.at(-1).value, false);
  now += 700;
  clock();
  assert.equal(
    worklet.commands.at(-1).value,
    true,
    'Wait for speaker tail before re-enabling input',
  );
  el('listenWhileSpeaking').checked = true;
  el('listenWhileSpeaking').onchange();
  fire('hlas:speech-state', { busy: true, remark: true });
  assert.equal(
    worklet.commands.at(-1).value,
    false,
    'Remarks suppress recognition even in headset mode',
  );
  const beforeRemark = calls.length;
  await clip('Ahoj Miko vlastní hlas');
  assert.equal(
    calls.length,
    beforeRemark,
    'Remark audio must never enter transcription or routing',
  );
  fire('hlas:speech-state', { busy: false, remark: false });
  el('listenWhileSpeaking').onchange();
  assert.equal(
    worklet.commands.at(-1).value,
    false,
    'Changing duplex preferences cannot bypass the remark tail guard',
  );
  now += 700;
  clock();
  assert.equal(
    worklet.commands.at(-1).value,
    true,
    'Restore duplex listening after the remark tail',
  );
  fire('hlas:chat-state', { busy: true });
  fire('hlas:speech-state', { busy: true });
  assert.equal(
    worklet.commands.at(-1).value,
    true,
    'Headset mode keeps input active during LLM and TTS',
  );
  const interruptCount = events.filter((e) => e.type === 'hlas:interrupt').length;
  await clip('Petře, mluvím na tebe.');
  assert.equal(
    events.filter((e) => e.type === 'hlas:interrupt').length,
    interruptCount,
    'Do not interrupt on unaddressed room speech',
  );
  await clip('Ahoj Miko nová otázka');
  assert.equal(
    events.filter((e) => e.type === 'hlas:interrupt').length,
    interruptCount,
    'Listening alone must not interrupt the answer',
  );
  assert.equal(events.filter((e) => e.type === 'hlas:transcript').at(-1).detail.interrupt, false);
  el('interruptOnQuestion').checked = true;
  el('interruptOnQuestion').onchange();
  let visualPhrase = 'ukaž mi to na mapě';
  let visualActions = 0;
  window.addEventListener('hlas:animation-command', (event) => {
    if (event.detail.text === visualPhrase) {
      event.preventDefault();
      visualActions++;
    }
  });
  const beforeVisual = events.filter((event) => event.type === 'hlas:transcript').length;
  await clip('Miko ukaž mi to na mapě');
  visualPhrase = 'zobraz místo';
  await clip('Miko zobraz místo');
  assert.equal(visualActions, 2);
  assert.equal(events.filter((event) => event.type === 'hlas:transcript').length, beforeVisual);
  assert.equal(events.filter((event) => event.type === 'hlas:interrupt').length, interruptCount);
  await clip('Ahoj Miko otázka s přerušením');
  assert.equal(events.filter((e) => e.type === 'hlas:interrupt').length, interruptCount + 1);
  assert.equal(events.filter((e) => e.type === 'hlas:transcript').at(-1).detail.interrupt, true);
  const cueCount = events.filter((e) => e.type === 'hlas:avatar-cue').length;
  await clip('Ahoj Miko');
  assert.deepEqual(
    events
      .filter((e) => e.type === 'hlas:avatar-cue')
      .slice(cueCount)
      .map((e) => e.detail.kind),
    ['wake'],
  );
  const countBeforeRejection = events.filter((e) => e.type === 'hlas:transcript').length;
  rejected = true;
  await clip('Konec.');
  rejected = false;
  assert.equal(
    events.filter((e) => e.type === 'hlas:listener-result').at(-1).detail.result.rejected,
    true,
    'Rejected recognition remains available for diagnosis without submission',
  );
  assert.equal(diagnosticReports.at(-1).outcome, 'rejected');
  assert.equal(
    events.filter((e) => e.type === 'hlas:transcript').length,
    countBeforeRejection,
    'Uncertain recognition must not reach chat or consume the waiting question',
  );
  assert.ok(
    calls.some((path) => path.startsWith('/api/transcribe?') && path.includes('automatic=true')),
  );
  el('sttStrictness').value = 'very-strict';
  await clip('Miko jak se máš?');
  assert.ok(
    calls
      .filter((path) => path.startsWith('/api/transcribe?'))
      .at(-1)
      .includes('quality=very-strict'),
    'Apply strictness to the next clip without restarting listening',
  );
  assert.deepEqual(
    events
      .filter((e) => e.type === 'hlas:avatar-cue')
      .slice(cueCount)
      .map((e) => e.detail.kind),
    ['wake', 'question-input-completed'],
  );
  const commands = [];
  const commandMatching = [];
  const musicCommands = [];
  window.addEventListener('hlas:music-command', (event) => {
    if (event.detail.text === 'poslouchej hudbu') {
      event.preventDefault();
      musicCommands.push(event.detail.text);
      event.detail.status = 'Music analysis requested.';
    }
  });
  const beforeMusic = events.filter((event) => event.type === 'hlas:transcript').length;
  await clip('Miko poslouchej hudbu');
  assert.equal(musicCommands.length, 1);
  assert.equal(
    events.filter((event) => event.type === 'hlas:transcript').length,
    beforeMusic,
    'Music commands never reach the LLM',
  );
  await clip('poslouchej hudbu');
  assert.equal(musicCommands.length, 2, 'Open conversations accept bare music commands');
  window.addEventListener('hlas:animation-vocabulary', (event) => {
    event.detail.phrases = ['ukloň se'];
  });
  window.addEventListener('hlas:animation-command', (event) => {
    if (event.detail.text.toLowerCase().replace(/[.!?]/g, '') === 'ukloň se') {
      commandMatching.push(event.detail.allowSimilar);
      event.preventDefault();
      commands.push(event.detail.text);
      event.detail.status = 'Hlasový povel: Úklona.';
    }
  });
  const transcriptBefore = () => events.filter((event) => event.type === 'hlas:transcript').length;
  const count = transcriptBefore();
  await clip('Ahoj Miko');
  await clip('kolik je hodin?');
  assert.equal(transcriptBefore(), count + 1, 'An open conversation accepts a missing address');
  await clip('Petře, řekni Miko, ať zamává.');
  assert.equal(transcriptBefore(), count + 2, 'All speech in an open conversation is accepted');
  await clip('Miko kolik je hodin?');
  assert.equal(transcriptBefore(), count + 3);
  assert.equal(
    events.filter((event) => event.type === 'hlas:transcript').at(-1).detail.text,
    'kolik je hodin?',
  );
  const cueCountBefore = events.filter((event) => event.type === 'hlas:avatar-cue').length;
  const interruptsBefore = events.filter((event) => event.type === 'hlas:interrupt').length;
  await clip('Miko ukloň se');
  assert.equal(commands.length, 1);
  assert.equal(
    events.filter((e) => e.type === 'hlas:listener-result').at(-1).detail.result.text,
    'Miko ukloň se',
    'Successful animation commands also retain their recording',
  );
  assert.equal(diagnosticReports.at(-1).outcome, 'animation');
  assert.equal(diagnosticReports.at(-1).routed_text, 'ukloň se');
  assert.equal(transcriptBefore(), count + 3, 'Animation command never reaches LLM');
  assert.equal(
    events.filter((event) => event.type === 'hlas:avatar-cue').length,
    cueCountBefore,
    'Command does not trigger acknowledgment gestures',
  );
  assert.equal(
    events.filter((event) => event.type === 'hlas:interrupt').length,
    interruptsBefore,
    'Command leaves speech playing',
  );
  await clip('ukloň se');
  assert.equal(commands.length, 2, 'Open conversations accept bare animation commands');
  assert.deepEqual(
    commandMatching,
    [true, false],
    'Only explicit addresses allow approximate matches',
  );
  const spokenVariant = { event: 'repeat', id: 'repeat' };
  const variantRequests = [];
  window.HlasReactions = {
    definition: () => null,
    match: () => null,
    matchSpokenVariant: (text) => (text === 'zopakuj mi to' ? spokenVariant : null),
    label: () => 'Repeat',
    request: (kind, options) => variantRequests.push([kind, options.definition]),
  };
  await clip('zopakuj mi to');
  assert.deepEqual(variantRequests, [['repeat', spokenVariant]]);
  assert.equal(transcriptBefore(), count + 3);
  await clip('Miko vyprávěj mi něco');
  assert.equal(
    events.filter((event) => event.type === 'hlas:transcript').at(-1).detail.text,
    'vyprávěj mi něco',
  );
  const typedVariant = new sandbox.CustomEvent('hlas:text-command', {
    cancelable: true,
    detail: { text: 'Miko zopakuj mi to' },
  });
  window.dispatchEvent(typedVariant);
  assert.equal(typedVariant.defaultPrevented, false);
  assert.equal(variantRequests.length, 1);
  await clip('Konec Miko');
  const outsideCount = transcriptBefore();
  await clip('Miko ukloň se');
  assert.equal(variantRequests.length, 1);
  delete window.HlasReactions;
  assert.equal(commands.length, 3, 'Addressed animation works outside a conversation');
  assert.ok(el('listenStatus').textContent.includes('Hlasový povel: Úklona.'));
  await clip('Miko jaké bude počasí?');
  assert.equal(
    transcriptBefore(),
    outsideCount + 1,
    'Addressed questions work without opening a conversation',
  );
  await clip('Ahoj Miko');
  await clip('ukloň se');
  assert.equal(commands.length, 4, 'The greeting authorizes bare commands');
  await clip('Miko ukloň se');
  assert.equal(commands.length, 5);
  await clip('Miko proč říkáš ukloň se?');
  assert.equal(transcriptBefore(), outsideCount + 2, 'Addressed normal question stays a question');
  fire('hlas:chat-state', { busy: false });
  fire('hlas:speech-state', { busy: false });
  now += 700;
  clock();
  now += 21000;
  clock();
  assert.equal(micState().state, 'standby', 'Conversation timeout returns to gray standby');
  await clip('Question without an address after inactivity');
  assert.equal(transcriptBefore(), outsideCount + 2, 'Timeout rejects unaddressed speech');
  await clip('Miko otázka po nečinnosti');
  assert.equal(transcriptBefore(), outsideCount + 3, 'Timeout still allows addressed questions');
  assert.equal(micState().state, 'standby', 'A single question does not open a conversation');
  await clip('Ahoj Miko');
  const beforeLongReply = transcriptBefore();
  await clip('A question without an address');
  fire('hlas:chat-state', { busy: true });
  now += 60000;
  clock();
  assert.equal(window.HlasListener.conversationActive, true, 'Generation pauses the timeout');
  fire('hlas:speech-state', { busy: true });
  fire('hlas:chat-state', { busy: false });
  now += 60000;
  clock();
  assert.equal(window.HlasListener.conversationActive, true, 'Playback pauses the timeout');
  fire('hlas:speech-state', { busy: false });
  now += 700;
  clock();
  now += 19000;
  clock();
  assert.equal(window.HlasListener.conversationActive, true, 'Time is available after the reply');
  await clip('A follow-up near the deadline');
  assert.equal(diagnosticReports.at(-1).reason, 'open_conversation');
  assert.equal(transcriptBefore(), beforeLongReply + 2);
  now += 19000;
  clock();
  assert.equal(window.HlasListener.conversationActive, true, 'A follow-up renews the full timeout');
  now += 2000;
  clock();
  assert.equal(micState().state, 'standby');
  assert.equal(el('continuousListen').checked, true, 'Timeout keeps the microphone enabled');
  await clip('Unaddressed speech after timeout');
  assert.equal(transcriptBefore(), beforeLongReply + 2);
  el('continuousListen').checked = false;
  await el('continuousListen').onchange();
  el('listenTimeout').value = '0';
  el('continuousListen').checked = true;
  await el('continuousListen').onchange();
  await clip('Ahoj Miko');
  now += 24 * 60 * 60 * 1000;
  clock();
  assert.equal(micState().state, 'listening', 'Never keeps listening after prolonged inactivity');
  assert.equal(window.HlasListener.conversationActive, true);
  assert.equal(
    window.HlasListener.occupied,
    false,
    'Silent unlimited listening leaves room for spontaneous remarks',
  );
  onset();
  assert.equal(
    window.HlasListener.occupied,
    true,
    'Actual microphone activity still blocks remarks',
  );
  nextText = 'Room speech';
  snapshot();
  await drain();
  assert.equal(
    window.HlasListener.occupied,
    false,
    'Completing recognition releases remarks in unlimited mode',
  );
  const unlimitedCount = transcriptBefore();
  await clip('Miko question after inactivity');
  assert.equal(
    transcriptBefore(),
    unlimitedCount + 1,
    'Never allows an addressed question without another start phrase',
  );
  await clip('Konec Miko');
  assert.equal(
    micState().state,
    'standby',
    'An explicit stop still ends an unlimited conversation',
  );
  el('continuousListen').checked = false;
  await el('continuousListen').onchange();
  el('listenTimeout').value = '20';
  el('continuousListen').checked = true;
  await el('continuousListen').onchange();
  let actionStops = 0,
    speechStops = 0;
  window.HlasReactions = {
    definition: () => null,
    match: (text) =>
      text.toLowerCase() === 'stop'
        ? { event: 'actions-stop' }
        : text.toLowerCase() === 'nemluv'
          ? { event: 'speech-stop' }
          : null,
    request: (event) => {
      if (event === 'speech-stop') speechStops++;
      else {
        assert.equal(event, 'actions-stop');
        actionStops++;
      }
    },
  };
  const beforeActionStop = events.filter((event) => event.type === 'hlas:transcript').length;
  await clip('Miko, stop');
  assert.equal(actionStops, 1, 'The stop command is recognized locally from speech');
  assert.equal(
    events.filter((event) => event.type === 'hlas:transcript').length,
    beforeActionStop,
    'A stop command cannot become an LLM question',
  );
  const beforeSpeechStop = transcriptBefore();
  await clip('Miko, nemluv');
  assert.equal(speechStops, 1, 'Silencing is handled locally before question interruption');
  assert.equal(transcriptBefore(), beforeSpeechStop, 'Silencing never becomes an LLM question');
  const typedSilence = new sandbox.CustomEvent('hlas:text-command', {
    cancelable: true,
    detail: { text: 'Miko, nemluv', probe: true },
  });
  window.dispatchEvent(typedSilence);
  assert.equal(typedSilence.defaultPrevented, true);
  assert.equal(speechStops, 1, 'Command probes cannot stop speech');
  typedSilence.detail.probe = false;
  window.dispatchEvent(typedSilence);
  assert.equal(speechStops, 2, 'An addressed typed command can also silence speech');
  delete window.HlasReactions;
  const typed = (text) => {
    const event = new sandbox.CustomEvent('hlas:text-command', {
      cancelable: true,
      detail: { text },
    });
    window.dispatchEvent(event);
    return event;
  };
  assert.equal(typed('Konec Miko').defaultPrevented, true);
  const typedBefore = transcriptBefore();
  await clip('Miko otázka mimo rozhovor');
  assert.equal(transcriptBefore(), typedBefore + 1);
  assert.equal(typed('Ahoj Miko').defaultPrevented, true);
  assert.equal(micState().state, 'listening', 'A typed start also opens the green state');
  await clip('A question after the typed greeting');
  assert.equal(transcriptBefore(), typedBefore + 2, 'Text start opens the same voice session');
  assert.equal(typed('Konec Miko').defaultPrevented, true);
  assert.equal(micState().state, 'standby', 'A typed stop returns to gray standby');
  await clip('Unaddressed speech after the typed stop');
  assert.equal(transcriptBefore(), typedBefore + 2, 'Text stop rejects unaddressed speech');
  await clip('Miko otázka po textovém konci');
  assert.equal(transcriptBefore(), typedBefore + 3, 'Text stop preserves addressed questions');
  assert.equal(typed('Miko ahoj').defaultPrevented, true);
  assert.equal(typed('Miko konec').defaultPrevented, true);
  const reverseBefore = transcriptBefore();
  const cuesBefore = events.filter(
    (event) => event.type === 'hlas:avatar-cue' && event.detail.kind === 'wake',
  ).length;
  await clip('Miko ahoj, what time is it?');
  assert.equal(transcriptBefore(), reverseBefore + 1);
  assert.equal(
    events.filter((event) => event.type === 'hlas:transcript').at(-1).detail.text,
    'what time is it?',
  );
  assert.equal(
    events.filter((event) => event.type === 'hlas:avatar-cue' && event.detail.kind === 'wake')
      .length,
    cuesBefore + 1,
    'Reversed greeting triggers the greeting gesture',
  );
  await clip('Miko konec');
  await clip('Miko question outside the session');
  assert.equal(
    transcriptBefore(),
    reverseBefore + 2,
    'Reversed stop preserves addressed questions',
  );
  await clip('Miko Hello there, alternative greeting question');
  assert.equal(
    events.filter((event) => event.type === 'hlas:transcript').at(-1).detail.text,
    'alternative greeting question',
  );
  await clip('Goodbye now Miko');
  assert.equal(micState().state, 'standby');
  assert.equal(typed('Hello there Miko').defaultPrevented, true);
  assert.equal(typed('Miko Goodbye now').defaultPrevented, true);

  // Keep STT in flight while speech continues repeatedly. Only the latest
  // cumulative snapshot may be submitted, with no parallel HTTP jobs.
  const cumulativeBefore = transcriptBefore(),
    jobsBefore = job;
  statusWait = new Promise((resolve) => {
    heldStatus = resolve;
  });
  nextText = 'Ahoj Miko incomplete';
  onset();
  snapshot();
  await drain();
  assert.equal(job, jobsBefore + 1);
  assert.equal(micState().state, 'transcribing');
  assert.equal(
    worklet.commands.filter((m) => m.type === 'enable').at(-1).value,
    true,
    'Capture stays enabled during STT',
  );
  onset();
  snapshot(2);
  onset();
  snapshot(3);
  onset();
  snapshot(4);
  assert.equal(job, jobsBefore + 1, 'Do not queue concurrent recognition requests');
  nextText = 'Ahoj Miko the complete question';
  heldStatus();
  await drain();
  assert.equal(
    job,
    jobsBefore + 2,
    'Skip intermediate snapshots and transcribe only the latest audio',
  );
  assert.equal(transcriptBefore(), cumulativeBefore + 1, 'Send the cumulative question once');
  assert.equal(
    events.filter((e) => e.type === 'hlas:transcript').at(-1).detail.text,
    'the complete question',
  );
  assert.equal(
    events.filter((e) => e.type === 'hlas:listener-result').at(-1).detail.duration,
    4,
    'Final transcript uses the full cumulative recording',
  );

  // The first STT can finish before the continuation reaches its next pause.
  const activeBefore = transcriptBefore(),
    activeJobs = job;
  statusWait = new Promise((resolve) => {
    heldStatus = resolve;
  });
  nextText = 'Miko stale';
  onset();
  snapshot();
  await drain();
  onset();
  heldStatus();
  await drain();
  assert.equal(
    transcriptBefore(),
    activeBefore,
    'Do not route a stale result while the user is still speaking',
  );
  assert.equal(job, activeJobs + 1, 'Wait for the next pause before another STT request');
  assert.equal(diagnosticReports.at(-1).outcome, 'stale');
  assert.equal(micState().state, 'recording', 'Continued speech takes priority over obsolete STT');
  assert.equal(
    events.filter((e) => e.type === 'hlas:listener-activity').at(-1).detail.busy,
    true,
    'Keep activity busy while speech continues after stale STT',
  );
  nextText = 'Miko complete continuation';
  snapshot(3);
  await drain();
  assert.equal(transcriptBefore(), activeBefore + 1);
  await clip('');
  assert.ok(
    !el('listenStatus').textContent.includes('Recognizing'),
    'An empty result leaves the recognizing status',
  );
  assert.equal(events.filter((e) => e.type === 'hlas:listener-activity').at(-1).detail.busy, false);
  const limitBefore = transcriptBefore();
  const limits = () =>
    events.filter((e) => e.type === 'hlas:recording-event' && e.detail.event === 'recording-limit')
      .length;
  assert.equal(limits(), 0, 'Ordinary pauses never trigger the recording limit event');

  nextText = 'Miko incomplete long question';
  onset();
  snapshot(55, true);
  await drain();
  assert.equal(limits(), 1, 'Actual limit termination emits one system event');
  assert.equal(
    transcriptBefore(),
    limitBefore,
    'Never automatically send a question at the recording limit',
  );
  assert.ok(
    events.some(
      (e) =>
        e.type === 'hlas:microphone-state' && e.detail.alert === 'limit' && e.detail.seconds === 55,
    ),
  );

  statusWait = new Promise((resolve) => {
    heldStatus = resolve;
  });
  onset();
  snapshot();
  await drain();
  onset();
  snapshot(2);
  const stoppedJobs = job,
    stoppedTranscripts = transcriptBefore();
  el('continuousListen').checked = false;
  await el('continuousListen').onchange();
  heldStatus();
  await drain();
  assert.equal(job, stoppedJobs, 'Stopping drops the pending replacement snapshot');
  assert.equal(transcriptBefore(), stoppedTranscripts, 'Stopping suppresses in-flight results');
  el('continuousListen').checked = true;
  await el('continuousListen').onchange();
  fire('hlas:speech-state', { busy: true });
  el('listenWhileSpeaking').checked = false;
  el('listenWhileSpeaking').onchange();
  assert.equal(
    worklet.commands.at(-1).value,
    false,
    'Turning headset option off restores output gating',
  );
  el('continuousListen').checked = false;
  await el('continuousListen').onchange();
  assert.equal(stopped, true);
  assert.equal(micState().state, 'off');
  assert.equal(el('listenVadWarning').hidden, true);
  assert.ok(events.some((e) => e.type === 'hlas:listener-stop'));
  window.HlasSettings = {
    speechRecognition: {
      preRollMs: 800,
      startMs: 200,
      continuationMs: 180,
      minVoicedMs: 900,
      automaticVad: false,
      outputCooldownMs: 1200,
      microphone: {
        listener: { echoCancellation: false, noiseSuppression: false, autoGainControl: true },
      },
    },
  };
  fire('hlas:speech-state', { busy: false });
  now += 2000;
  el('continuousListen').checked = true;
  await el('continuousListen').onchange();
  assert.equal(microphoneOptions.audio.autoGainControl, true);
  assert.equal(microphoneOptions.audio.echoCancellation, false);
  const configuration = worklet.commands.find((m) => m.type === 'configure');
  assert.ok(!worklet.commands.some((m) => m.type === 'vad'), 'Automatic VAD can be disabled');
  assert.equal(configuration.preRollMs, 800);
  assert.equal(configuration.startMs, 200);
  assert.equal(configuration.continuationMs, 180);
  const customJobs = job;
  await clip('Ahoj Miko');
  assert.equal(job, customJobs, 'Configured minimum voice rejects short clips before HTTP');
  window.HlasSettings.speechRecognition.minVoicedMs = 0;
  await clip('Ahoj Miko');
  assert.equal(job, customJobs + 1);
  assert.ok(
    calls
      .filter((p) => p.startsWith('/api/transcribe'))
      .at(-1)
      .includes('vad=false'),
  );
  fire('hlas:speech-state', { busy: true });
  fire('hlas:speech-state', { busy: false });
  now += 700;
  clock();
  assert.equal(worklet.commands.at(-1).value, false, 'Custom cooldown still blocks after 700 ms');
  now += 500;
  clock();
  assert.equal(worklet.commands.at(-1).value, true);
  el('continuousListen').checked = false;
  await el('continuousListen').onchange();
  handlers.clear();
  window.HlasSettings = { ready: Promise.resolve() };
  vm.runInContext(fs.readFileSync('web/listen.js', 'utf8'), sandbox);
  const beforeDisabled = preparations;
  fire('hlas:ready');
  await drain();
  assert.equal(preparations, beforeDisabled, 'Disabled startup does not open the microphone');
  // Startup must wait for the complete application and loaded preferences.
  handlers.clear();
  let readySettings;
  window.HlasSettings = {
    ready: new Promise((resolve) => {
      readySettings = resolve;
    }),
  };
  el('autoStartListening').checked = true;
  const greetingsBeforeStartup = greetingCount();
  sandbox.clearTimeout = () => {};
  vm.runInContext(fs.readFileSync('web/listen.js', 'utf8'), sandbox);
  const beforeStartup = preparations;
  fire('hlas:ready');
  await drain();
  assert.equal(preparations, beforeStartup, 'Wait for loaded settings');
  readySettings();
  await drain();
  assert.equal(preparations, beforeStartup + 1);
  assert.equal(el('continuousListen').checked, true);
  assert.equal(micState().state, 'standby');
  assert.equal(window.HlasListener.conversationActive, false);
  assert.equal(greetingCount(), greetingsBeforeStartup, 'Automatic listening cannot greet');
  const beforeStartupSpeech = transcriptBefore();
  await clip('Unaddressed speech after automatic startup');
  assert.equal(transcriptBefore(), beforeStartupSpeech);
  await clip('Miko, single question after startup');
  assert.equal(diagnosticReports.at(-1).reason, 'address');
  assert.equal(transcriptBefore(), beforeStartupSpeech + 1);
  assert.equal(window.HlasListener.conversationActive, false);
  window.HlasDevelopmentTasks = {
    voice(text, addressed, afterPrefix) {
      assert.equal(text, 'zpust vývojovou úlohu.');
      assert.equal(addressed, true);
      assert.equal(afterPrefix(text, 'zpust vývojovou úlohu'), '');
      return 'Submitting the development task…';
    },
  };
  await clip('Miko, zpust vývojovou úlohu.');
  delete window.HlasDevelopmentTasks;
  assert.equal(diagnosticReports.at(-1).outcome, 'development');
  assert.equal(diagnosticReports.at(-1).routed_text, 'zpust vývojovou úlohu.');
  assert.equal(transcriptBefore(), beforeStartupSpeech + 1);
  fire('hlas:ready');
  await drain();
  assert.equal(
    greetingCount(),
    greetingsBeforeStartup,
    'Repeated readiness cannot open a conversation',
  );
  stopped = false;
  recognitionEnabled.checked = false;
  changeRecognition();
  await drain();
  assert.equal(stopped, true, 'Disabling recognition releases the live microphone');
  assert.equal(el('continuousListen').checked, false);
  const beforeRecognitionDisabled = preparations;
  fire('hlas:ready');
  await drain();
  assert.equal(preparations, beforeRecognitionDisabled);
  recognitionEnabled.checked = true;
  handlers.clear();
  class BlockedContext extends Context {
    async resume() {
      return new Promise(() => {});
    }
  }
  sandbox.AudioContext = BlockedContext;
  stopped = false;
  vm.runInContext(fs.readFileSync('web/listen.js', 'utf8'), sandbox);
  fire('hlas:ready');
  await drain();
  assert.equal(
    el('continuousListen').checked,
    false,
    'Blocked startup restores the manual control',
  );
  assert.equal(stopped, true, 'Blocked startup releases the microphone');
  assert.equal(greetingCount(), greetingsBeforeStartup, 'Blocked startup cannot greet');
  sandbox.AudioContext = Context;
  el('continuousListen').checked = true;
  await el('continuousListen').onchange();
  assert.equal(
    micState().state,
    'standby',
    'Manual retry waits for an address after blocked startup',
  );
  assert.equal(greetingCount(), greetingsBeforeStartup, 'Manual start cannot greet');
  assert.equal(window.HlasListener.conversationActive, false);
  await clip('Ahoj Miko');
  assert.equal(
    window.HlasListener.conversationActive,
    true,
    'An explicit greeting opens follow-ups',
  );
  const activeWorklet = worklet;
  sandbox.document.hidden = true;
  now += 4500;
  clock(false);
  assert.equal(worklet, activeWorklet, 'A hidden window does not trigger a false audio restart');
  sandbox.document.hidden = false;
  fire('focus');
  now += 4500;
  clock(false);
  assert.notEqual(worklet, activeWorklet);
  assert.equal(
    window.HlasListener.conversationActive,
    true,
    'Audio recovery preserves a live conversation',
  );
  await clip('Jak se máš?');
  assert.equal(
    events.filter((event) => event.type === 'hlas:transcript').at(-1).detail.text,
    'Jak se máš?',
  );
  clock();
  now += 4500;
  clock(false);
  now += 4500;
  clock(false);
  await drain();
  assert.equal(
    el('continuousListen').checked,
    false,
    'A second stalled graph reports an actual microphone failure',
  );
  assert.equal(micState().alert, 'error');
  el('continuousListen').checked = false;
  await el('continuousListen').onchange();
  el('continuousListen').checked = true;
  await el('continuousListen').onchange();
  assert.equal(
    window.HlasListener.conversationActive,
    false,
    'Restarting the microphone closes the previous conversation',
  );
  assert.equal(greetingCount(), greetingsBeforeStartup + 1);
  await clip('Ahoj Miko');
  assert.equal(window.HlasListener.conversationActive, true);
  window.HlasResources = { active: true };
  fire('hlas:resource-state');
  await drain();
  assert.equal(el('continuousListen').checked, false, 'Resource saving releases the microphone');
  assert.equal(stopped, true);
  window.HlasResources.active = false;
  fire('hlas:resource-state');
  await drain();
  assert.equal(el('continuousListen').checked, true, 'Listening resumes after resource saving');
  assert.equal(
    window.HlasListener.conversationActive,
    false,
    'Resource resumption waits for an address',
  );
  const afterResourceResume = transcriptBefore();
  await clip('Unaddressed speech after resource saving');
  assert.equal(transcriptBefore(), afterResourceResume);
  window.HlasResources.active = true;
  fire('hlas:resource-state');
  await drain();
  fire('hlas:stop-all');
  window.HlasResources.active = false;
  fire('hlas:resource-state');
  await drain();
  assert.equal(el('continuousListen').checked, false, 'Explicit stop cancels automatic resumption');
  el('continuousListen').checked = true;
  await el('continuousListen').onchange();
  assert.equal(
    events.filter((event) => event.type === 'hlas:microphone-availability').at(-1).detail.available,
    true,
    'A successful microphone connection reports availability',
  );
  window.HlasSettings = {
    speechRecognition: {
      referenceAudio: true,
      referenceMinWords: 6,
      referenceMaxSeconds: 12,
      referenceTargetMaxSeconds: 4,
      referenceMaxAgeSeconds: 300,
      referenceGapMs: 350,
    },
  };
  await clip('Miko short question');
  assert.equal(referenceHeaders.at(-1), null, 'Short speech cannot seed a reference');
  nextText = 'Miko this is a longer sentence with enough words';
  onset();
  snapshot(6);
  await drain();
  assert.equal(referenceHeaders.at(-1), null, 'A longer sentence uses ordinary recognition');
  assert.match(el('recognitionReferenceStatus').textContent, /ready/);
  await clip('Miko ukloň se');
  const firstReference = referenceHeaders.at(-1);
  assert.equal(firstReference.target_seconds, 1);
  assert.equal(firstReference.reference_seconds, 6);
  assert.equal(firstReference.gap_seconds, 0.35);
  assert.equal(firstReference.text, 'Miko this is a longer sentence with enough words');
  nextText = 'Miko another speaker now provides a new longer sentence';
  onset();
  snapshot(5);
  await drain();
  await clip('Miko ukloň se');
  assert.notEqual(
    referenceHeaders.at(-1).id,
    firstReference.id,
    'Long speech refreshes the reference',
  );
  await clip('Nikon ukloň se');
  assert.equal(
    diagnosticReports.at(-1).outcome,
    'ignore',
    'Reference does not relax address matching',
  );
  now += 301000;
  clock();
  await clip('Miko ukloň se');
  const savedId = referenceHeaders.at(-1).id;
  assert.ok(savedId, 'Reference audio does not expire');
  el('continuousListen').checked = false;
  await el('continuousListen').onchange();
  el('continuousListen').checked = true;
  await el('continuousListen').onchange();
  await clip('Miko ukloň se');
  assert.equal(
    referenceHeaders.at(-1).id,
    savedId,
    'Restarting listening restores the persisted sample',
  );
  trackEnded();
  await drain();
  assert.equal(el('continuousListen').checked, false, 'Disconnecting the input stops listening');
  assert.equal(
    events.filter((event) => event.type === 'hlas:microphone-availability').at(-1).detail.available,
    false,
  );
  sandbox.navigator.mediaDevices.getUserMedia = async () => {
    throw Object.assign(new Error('No input device'), { name: 'NotFoundError' });
  };
  el('continuousListen').checked = true;
  await el('continuousListen').onchange();
  assert.equal(el('continuousListen').checked, false);
  assert.equal(
    events.filter((event) => event.type === 'hlas:microphone-availability').at(-1).detail.available,
    false,
    'A missing device during startup reports unavailability',
  );
  el('continuousListen').checked = false;
  await el('continuousListen').onchange();

  // The VR switch must not persist another device ID or leave the PC listening by accident.
  el('recognitionEnabled').checked = true;
  el('autoStartListening').checked = false;
  let remoteInputs = 0;
  const previousMicrophone = el('microphone').value;
  const getMedia = sandbox.navigator.mediaDevices.getUserMedia;
  sandbox.navigator.mediaDevices.getUserMedia = async () => stream;
  window.HlasHeadset = {
    microphone: null,
    async getUserMedia(constraints) {
      if (this.microphone) remoteInputs++;
      else return sandbox.navigator.mediaDevices.getUserMedia(constraints);
      return stream;
    },
  };
  const changeHeadset = async (connected) => {
    window.HlasHeadset.microphone = connected ? {} : null;
    fire('hlas:headset-microphone');
    await drain();
  };
  await changeHeadset(true);
  assert.equal(remoteInputs, 1);
  assert.equal(el('continuousListen').checked, true);
  await changeHeadset(false);
  assert.equal(el('continuousListen').checked, false);
  el('continuousListen').checked = true;
  await el('continuousListen').onchange();
  await changeHeadset(true);
  assert.equal(remoteInputs, 2);
  await changeHeadset(false);
  assert.equal(el('continuousListen').checked, true);
  assert.equal(el('microphone').value, previousMicrophone);
  el('continuousListen').checked = false;
  await el('continuousListen').onchange();
  sandbox.navigator.mediaDevices.getUserMedia = getMedia;
  delete window.HlasHeadset;
  console.log(
    'OK: local-only standby, addressed-question routing, end phrase, LLM/TTS pause, cooldown and microphone release.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
