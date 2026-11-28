// Saved audio shares the speech queue and never calls synthesis or model loading.
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  { JSDOM } = require('jsdom');
const dom = new JSDOM(fs.readFileSync('web/index.html', 'utf8'), {
  url: 'http://127.0.0.1:8765',
  runScripts: 'outside-only',
});
const w = dom.window,
  d = w.document,
  el = (id) => d.getElementById(id),
  voice = 'xtts:cs:narelle-moon';
const player = el('speechPlayer');
let paused = true,
  plays = 0,
  holdAudio = false,
  resolveAudio,
  lastSignal;
const savedSection = el('vocalReactionStatus').closest('details');
assert.ok(savedSection, 'Saved reactions have their own collapsible section');
assert.equal(
  savedSection.previousElementSibling,
  d.querySelector('#speechSettings'),
  'Saved reactions have a separate section immediately after TTS settings',
);
assert.equal(
  savedSection.closest('#speechTest'),
  null,
  'Saved reactions must not be hidden inside the collapsed voice test',
);
Object.defineProperty(player, 'paused', { get: () => paused });
player.load = () => {};
player.pause = () => {
  paused = true;
  player.dispatchEvent(new w.Event('pause'));
};
player.play = async () => {
  paused = false;
  plays++;
  player.dispatchEvent(new w.Event('playing'));
};
let urls = 0;
w.URL.createObjectURL = () => `blob:fixture-${++urls}`;
w.URL.revokeObjectURL = () => {};
w.SpeechChunks = require('../web/speech-chunks.js');
w.HlasSettings = {
  get: () => undefined,
  ready: Promise.resolve(),
  restoreSelect: () => {
    el('speechVoice').value = voice;
  },
  beforeSend: async () => {},
};
w.HlasVoiceCache = {
  ensureReady: () => {
    throw Error('Saved playback must not prepare models');
  },
};
const calls = [];
const catalog = {
  voice,
  clips: [{ id: 'fixture:laughter', kind: 'laughter', labels: { en: 'Laughter', cs: 'Smích' } }],
};
const audio = () => ({
  ok: true,
  headers: { get: () => '.1' },
  blob: async () => new Blob(['fixture audio']),
});
w.fetch = async (path, options = {}) => {
  calls.push(path);
  if (path.startsWith('/api/vocal-reactions/audio?')) {
    lastSignal = options.signal;
    return holdAudio
      ? new Promise((resolve) => {
          resolveAudio = () => resolve(audio());
        })
      : audio();
  }
  let payload;
  if (path === '/api/vocal-reactions/ensure') {
    const body = JSON.parse(options.body);
    payload = {
      operation: {
        voice: body.voice,
        phase: body.voice === voice ? 'ready' : 'disabled',
        revision: 1,
      },
    };
  } else if (path.startsWith('/api/vocal-reactions?'))
    payload =
      new URL(path, w.location).searchParams.get('voice') === voice
        ? catalog
        : { voice: 'other', clips: [] };
  else if (path === '/api/speech/voices')
    payload = {
      voices: [
        { id: voice, name: 'Narelle Moon', language: 'cs', engine: 'xtts', installed: true },
        { id: 'other', name: 'Other voice', language: 'cs', engine: 'piper', installed: true },
      ],
    };
  else if (path === '/api/app') payload = { csrf: 'fixture' };
  else if (path === '/api/speech/prepare') payload = { load_seconds: 0 };
  else throw Error('Unexpected request: ' + path);
  return { ok: true, json: async () => payload };
};
const settle = async () => {
  for (let i = 0; i < 15; i++) await new Promise((resolve) => setImmediate(resolve));
};
(async () => {
  w.eval(fs.readFileSync('web/speech.js', 'utf8'));
  await settle();
  w.eval(fs.readFileSync('web/vocal-reactions.js', 'utf8'));
  await settle();
  assert.equal(
    el('vocalReactionItems'),
    null,
    'Playback controls belong only to the editable recording list',
  );
  assert.equal(w.HlasVocalReactions.clips().length, 1);
  el('uiLanguage').value = 'en';
  w.dispatchEvent(new w.Event('hlas:ui-language'));
  assert.equal(w.HlasVocalReactions.clips()[0].labels.en, 'Laughter');
  calls.length = 0;
  assert.equal(w.HlasSpeech.previewVocalReaction({ ...catalog.clips[0], voice }), true);
  await settle();
  assert.equal(plays, 1);
  assert.equal(w.HlasSpeech.busy, true);
  assert.equal(w.HlasSpeech.previewVocalReaction({ ...catalog.clips[0], voice }), false);
  assert.equal(
    calls.some((path) => path.includes('/api/speech/')),
    false,
    'No synthesis, download or preparation during stored playback',
  );
  paused = true;
  player.dispatchEvent(new w.Event('ended'));
  await settle();
  assert.equal(w.HlasSpeech.busy, false);
  let streaming,
    outputStops = 0;
  w.HlasAudioStream = {
    Output: class {
      stop() {
        outputStops++;
      }
    },
    Playback: class {
      constructor() {
        streaming = this;
      }
      appendBytes(bytes) {
        assert.ok(bytes.byteLength > 0);
        this.appended = true;
      }
      complete() {}
      stop() {
        this.closed = true;
      }
      pause() {}
      resume() {}
      frame() {
        return { playing: !this.closed };
      }
      start(target, onEnd) {
        this.onEnd = onEnd;
        target.play();
      }
    },
  };
  assert.equal(w.HlasSpeech.previewVocalReaction({ ...catalog.clips[0], voice }), true);
  await settle();
  assert.equal(streaming.appended, true);
  assert.equal(w.HlasSpeech.streamFrame().playing, true);
  streaming.closed = true;
  streaming.onEnd();
  await settle();
  assert.equal(w.HlasSpeech.busy, false);
  assert.ok(outputStops > 0, 'Release the shared output after playback');
  delete w.HlasAudioStream;
  let soundStarted = 0,
    soundEnded = 0;
  calls.length = 0;
  assert.equal(
    w.HlasSpeech.previewVocalReactionKind({
      kind: 'laughter',
      onPlay: () => soundStarted++,
      onEnd: () => soundEnded++,
    }),
    true,
  );
  await settle();
  assert.equal(soundStarted, 1);
  paused = true;
  player.dispatchEvent(new w.Event('ended'));
  await settle();
  assert.equal(soundEnded, 1);
  assert.equal(
    calls.some((path) => path.includes('/api/speech/')),
    false,
    'Event sounds never fall back to TTS',
  );
  catalog.clips.push({
    id: 'fixture:other-laughter',
    kind: 'laughter',
    labels: { en: 'Laughter' },
    original: true,
  });
  calls.length = 0;
  assert.equal(w.HlasSpeech.previewVocalReactionKind({ kind: 'laughter' }), true);
  await settle();
  assert.ok(
    calls.some((path) => path.includes('id=fixture%3Aother-laughter')),
    'Avoid immediately repeating the previous file and allow an original-fallback candidate',
  );
  paused = true;
  player.dispatchEvent(new w.Event('ended'));
  await settle();
  catalog.clips.pop();
  const beforeMissing = plays;
  let missing;
  assert.equal(
    w.HlasSpeech.previewVocalReactionKind({
      kind: 'unavailable',
      onEnd: (result) => {
        missing = result;
      },
    }),
    true,
  );
  await settle();
  assert.equal(missing.unavailable, true);
  assert.equal(plays, beforeMissing);
  assert.equal(w.HlasSpeech.busy, false);
  const completedPlays = plays;
  holdAudio = true;
  assert.equal(w.HlasSpeech.previewVocalReaction({ ...catalog.clips[0], voice }), true);
  await settle();
  w.dispatchEvent(new w.Event('hlas:microphone-start'));
  assert.equal(lastSignal.aborted, true);
  resolveAudio();
  await settle();
  assert.equal(plays, completedPlays, 'Cancelled loading cannot start stale audio');
  assert.equal(w.HlasSpeech.busy, false);
  assert.equal(w.HlasSpeech.previewVocalReaction({ ...catalog.clips[0], voice: 'other' }), false);
  el('speechVoice').value = 'other';
  el('speechVoice').dispatchEvent(new w.Event('change'));
  await settle();
  assert.equal(
    w.HlasVocalReactions.clips().length,
    0,
    'Never use a different voice pack as fallback',
  );
  dom.window.close();
  console.log(
    'OK: saved reaction playback, queue exclusion, microphone cancellation, localization and voice changes.',
  );
})().catch((error) => {
  console.error(error);
  dom.window.close();
  process.exitCode = 1;
});
