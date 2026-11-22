import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { ReactionRunner } from '../web/reaction-runner.mjs';
import { mountReactions } from '../web/reactions.mjs';

const settle = async () => {
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
};
const definition = {
  id: 'amused',
  event: 'custom',
  name: 'Amused',
  enabled: true,
  animations: ['wave'],
  selection: 'random',
  phrases: { cs: [], en: [] },
  text: { cs: ['Hello'], en: ['Hello'] },
  vocalReaction: 'laughter',
  timing: 'together',
  cooldown: 10,
  clickParts: [],
};
function fixture(changes = {}) {
  const item = { ...structuredClone(definition), ...changes },
    sounds = [],
    texts = [],
    motions = [];
  let stopped = 0;
  const speech = {
    previewVocalReactionKind: (options) => {
      sounds.push(options);
      return true;
    },
    previewRemark: (options) => {
      texts.push(options);
      return true;
    },
    stopRemark: () => stopped++,
  };
  const runner = new ReactionRunner({
    items: () => [item],
    language: () => 'en',
    speech: () => speech,
    now: () => 10000,
  });
  return {
    runner,
    item,
    sounds,
    texts,
    motions,
    speech,
    get stopped() {
      return stopped;
    },
    run: (options) =>
      runner.run('custom', {
        action: (motion) => {
          motions.push(motion);
          return true;
        },
        ...options,
      }),
  };
}
{
  const f = fixture(),
    ticket = f.run();
  assert.equal(f.sounds.length, 1);
  assert.equal(f.texts.length, 0);
  f.sounds[0].onPlay();
  assert.equal(f.motions.length, 1);
  f.sounds[0].onEnd();
  assert.equal(f.texts.length, 0, 'Wait until the saved audio session is released');
  await settle();
  assert.equal(f.texts.length, 1);
  f.texts[0].onPlay();
  f.texts[0].onEnd();
  assert.equal(await ticket.done, true);
  const cooling = f.run();
  await cooling.done;
  assert.equal(f.sounds.length, 1, 'Cooldown also covers saved audio');
}
{
  const f = fixture({ timing: 'before' }),
    ticket = f.run();
  f.sounds[0].onPlay();
  assert.equal(f.motions.length, 0);
  f.sounds[0].onEnd();
  await settle();
  f.texts[0].onPlay();
  assert.equal(f.motions.length, 0);
  f.texts[0].onEnd();
  assert.equal(await ticket.done, true);
  assert.equal(f.motions.length, 1);
}
{
  const f = fixture(),
    ticket = f.run();
  f.sounds[0].onPlay();
  f.sounds[0].onEnd();
  f.runner.cancel();
  await settle();
  assert.equal(f.texts.length, 0, 'Cancellation in the sound/text gap suppresses delayed speech');
  assert.equal(await ticket.done, false);
  assert.equal(f.stopped, 1);
}
{
  const f = fixture(),
    ticket = f.run();
  f.sounds[0].onEnd({ unavailable: true });
  await settle();
  assert.equal(f.texts.length, 1, 'An unavailable sound does not suppress response text');
  f.texts[0].onPlay();
  f.texts[0].onEnd();
  assert.equal(await ticket.done, true);
}
{
  const f = fixture({ text: { cs: [], en: [] } }),
    ticket = f.run();
  f.sounds[0].onPlay();
  f.sounds[0].onEnd();
  assert.equal(await ticket.done, true);
  assert.equal(f.texts.length, 0);
  const g = fixture({ text: { cs: [], en: [] } }),
    required = g.run({ requireSpeech: true });
  g.sounds[0].onPlay();
  g.sounds[0].onEnd();
  assert.equal(await required.done, false, 'A sound cannot replace required reminder text');
}
{
  const dom = new JSDOM(fs.readFileSync('web/index.html', 'utf8'), {
      url: 'http://127.0.0.1:8765',
    }),
    w = dom.window,
    d = w.document;
  const saved = [];
  let library = [structuredClone(definition)],
    clips = [{ kind: 'laughter', labels: { en: 'Laughter' } }];
  w.structuredClone = structuredClone;
  w.HlasSettings = {
    get: (key) => (key === 'eventReactions' ? library : undefined),
    saveEventReactions: async (next) => {
      saved.push(structuredClone(next));
      library = structuredClone(next);
      return library;
    },
    notify: () => {},
  };
  w.HlasVocalReactions = { clips: () => clips };
  w.HlasSpeech = { busy: false };
  const api = mountReactions(d, w),
    select = () => d.querySelector('[data-event-id="amused"] [data-field="vocalReaction"]');
  assert.equal(select().value, 'laughter');
  assert.ok([...select().options].some((option) => option.textContent === 'Laughter'));
  clips = [];
  w.dispatchEvent(new w.Event('hlas:vocal-reactions'));
  assert.equal(select().value, 'laughter', 'Keep an authored assignment when a voice has no pack');
  select().value = '';
  select().dispatchEvent(new w.Event('change', { bubbles: true }));
  await settle();
  assert.equal(saved.at(-1)[0].vocalReaction, '');
  clips = [{ kind: 'laughter', labels: { en: 'Laughter' } }];
  w.dispatchEvent(new w.Event('hlas:vocal-reactions'));
  assert.equal(select().value, '', 'Do not restore an explicitly cleared assignment');
  w.HlasVocalLibrary = {
    groups: () => [
      { id: 'custom-empty', labels: { en: 'New empty reaction' } },
      { id: 'laughter', labels: { en: 'Renamed laughter' } },
    ],
  };
  w.dispatchEvent(new w.Event('hlas:vocal-library'));
  assert.ok(
    [...select().options].some(
      (option) => option.value === 'custom-empty' && option.textContent === 'New empty reaction',
    ),
    'Offer user groups before uploading a recording',
  );
  assert.ok(
    [...select().options].some(
      (option) => option.value === 'laughter' && option.textContent === 'Renamed laughter',
    ),
    'Prefer the editable group name',
  );
  assert.equal(select().value, '', 'Library updates keep explicitly cleared assignments');
  api.cancel();
  dom.window.close();
}
{
  const f = fixture(),
    ticket = f.run({ duringCapture: true });
  f.sounds[0].onEnd(new Error('Synthetic sound failure'));
  await settle();
  assert.equal(f.texts[0].duringCapture, true);
  f.texts[0].onEnd(new Error('Synthetic text failure'));
  await ticket.done;
  await settle();
  assert.equal(
    f.runner.generation,
    ticket.generation,
    'Capture errors never launch an ordinary spoken failure reaction',
  );
}
{
  const dom = new JSDOM(fs.readFileSync('web/index.html', 'utf8')),
    w = dom.window,
    d = w.document,
    sounds = [],
    texts = [];
  const library = ['recording-warning', 'recording-limit'].map((event) => ({
    ...structuredClone(definition),
    id: event,
    event,
    name: '',
    cooldown: 0,
  }));
  w.structuredClone = structuredClone;
  w.HlasSettings = { get: () => library, notify() {} };
  w.HlasListener = { recordingId: 'first', occupied: true, capturePlaybackAllowed: false };
  w.HlasSpeech = {
    previewVocalReactionKind(options) {
      sounds.push(options);
      return true;
    },
    previewRemark(options) {
      texts.push(options);
      return true;
    },
    stopRemark() {},
  };
  const api = mountReactions(d, w);
  const warning = () =>
    w.dispatchEvent(
      new w.CustomEvent('hlas:recording-event', {
        detail: { event: 'recording-warning', recording: true, id: 'first' },
      }),
    );
  warning();
  assert.equal(sounds.length, 0, 'Speaker warnings remain silent during capture');
  w.HlasListener.capturePlaybackAllowed = true;
  warning();
  assert.equal(sounds.length, 1);
  assert.equal(sounds[0].duringCapture, true, 'Warning audio preserves headphone capture');
  sounds[0].onPlay();
  sounds[0].onEnd();
  await settle();
  assert.equal(texts.length, 1);
  assert.equal(texts[0].duringCapture, true, 'Warning text shares the same capture protection');
  w.dispatchEvent(
    new w.CustomEvent('hlas:recording-state', {
      detail: { id: 'first', active: false },
    }),
  );
  assert.equal(texts[0].canPlay(), false, 'A warning cannot start after recording ends');
  w.HlasListener.recordingId = 'second';
  warning();
  assert.equal(sounds.length, 1, 'Events from older recordings cannot play');
  api.cancel();
  dom.window.close();
}
console.log(
  'OK: event sound/text ordering, animation timing, cancellation, cooldown, missing sounds and editable assignments.',
);
