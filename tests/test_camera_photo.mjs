import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { CameraStreams } from '../web/camera-stream.mjs';
import { CameraPresence } from '../web/camera-presence.mjs';
import { mountPhotoCamera } from '../web/camera-photo.mjs';
import { mountReactions } from '../web/reactions.mjs';
import { CompanionStates } from '../web/state-runtime.mjs';

const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings;
const settle = async () => {
  for (let index = 0; index < 8; index++) await new Promise((resolve) => setImmediate(resolve));
};
function fixture(options = {}) {
  const dom = new JSDOM(fs.readFileSync('web/index.html', 'utf8'), {
    url: 'http://127.0.0.1:8765',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const w = dom.window,
    d = w.document,
    el = (id) => d.getElementById(id);
  const values = structuredClone(defaults);
  let requests = 0,
    stops = 0;
  const notices = [],
    revoked = [];
  const track = Object.assign(new w.EventTarget(), {
    readyState: 'live',
    muted: false,
    stop() {
      stops++;
      this.readyState = 'ended';
    },
  });
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  Object.defineProperty(w.navigator, 'mediaDevices', {
    value: {
      async getUserMedia(constraints) {
        assert.equal(constraints.audio, false);
        assert.equal(constraints.video.frameRate.max, undefined);
        requests++;
        return stream;
      },
      addEventListener() {},
    },
  });
  w.HlasSettings = {
    defaults,
    get: (key) => values[key],
    speechRecognition: {},
    notify: (...args) => notices.push(args),
    saveEventReactions: async (items) => {
      values.eventReactions = structuredClone(items);
      return structuredClone(items);
    },
  };
  w.URL.createObjectURL = () => 'blob:photo-preview';
  w.URL.revokeObjectURL = (url) => revoked.push(url);
  w.HTMLMediaElement.prototype.pause = function () {};
  w.HTMLMediaElement.prototype.play = async function () {};
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new w.Event('close'));
  };
  for (const id of ['cameraPhotoVideo', 'cameraPreview']) {
    Object.defineProperties(el(id), {
      readyState: { value: 2, configurable: true },
      videoWidth: { value: 640 },
      videoHeight: { value: 480 },
    });
  }
  el('communicationLanguage').value = 'cs';
  el('assistantAddress').value = 'Miko';
  el('wakePhrase').value = 'Ahoj';
  el('stopPhrase').value = 'Konec';
  w.eval(fs.readFileSync('web/attachments.js', 'utf8'));
  if (options.reactions) mountReactions(d, w);
  const api = mountPhotoCamera(d, w, {
    encode: async () => new w.Blob(['test-image'], { type: 'image/jpeg' }),
    ...options,
  });
  return {
    dom,
    w,
    d,
    el,
    api,
    track,
    stream,
    values,
    notices,
    revoked,
    get requests() {
      return requests;
    },
    get stops() {
      return stops;
    },
  };
}
{
  const f = fixture({ reactions: true });
  const state = (busy, photoCommandPending = busy) => {
    f.w.HlasAttachments.setBusy(busy);
    f.w.dispatchEvent(
      new f.w.CustomEvent('hlas:chat-state', { detail: { busy, photoCommandPending } }),
    );
  };
  const execute = (event, valid = () => true) =>
    f.w.HlasReactions.execute(f.w.HlasReactions.definition(event).id, valid);
  const row = f.el('reactionItems').querySelector('[data-event-id="photo-open"]');
  const callable = row.querySelector('[data-field="modelCallable"]');
  const description = row.querySelector('[data-field="modelDescription"]');
  assert.equal(callable.checked, true);
  assert.match(description.value, /camera preview/);
  description.value = 'Open the camera for a portrait';
  callable.checked = false;
  callable.dispatchEvent(new f.w.Event('change', { bubbles: true }));
  await settle();
  assert.equal(f.w.HlasReactions.definition('photo-open').modelCallable, false);
  assert.equal(f.w.HlasReactions.availableIds().includes('photo-open'), false);
  assert.equal(
    f.w.HlasReactions.definition('photo-open').modelDescription,
    'Open the camera for a portrait',
  );
  callable.checked = true;
  callable.dispatchEvent(new f.w.Event('change', { bubbles: true }));
  await settle();
  state(true);
  await execute('photo-open');
  state(true);
  assert.equal(f.api.active, true, 'Model opening survives repeated pending-state updates');
  state(false);
  assert.equal(f.api.active, true, 'The preview remains open after the command completes');
  state(true);
  assert.equal(f.api.active, true, 'The preview waits for semantic photo command selection');
  assert.throws(
    () => f.w.HlasAttachments.add(new f.w.File(['x'], 'manual.jpg', { type: 'image/jpeg' })),
    /current request/,
  );
  await execute('photo-capture');
  state(false);
  assert.equal(f.api.active, false);
  assert.equal((await f.w.HlasAttachments.prepare()).length, 1);
  f.w.HlasAttachments.clear();
  state(true);
  await execute('photo-open');
  state(false);
  state(true);
  await execute('photo-cancel');
  state(false);
  assert.equal(f.api.active, false);
  assert.equal(f.w.HlasAttachments.hasFiles(), false);
  await f.api.open();
  state(true);
  state(false);
  assert.equal(f.api.active, false, 'An ordinary model answer closes the deferred preview');
  f.dom.window.close();
}
{
  let finishSnapshot;
  const f = fixture({
    reactions: true,
    encode: () =>
      new Promise((resolve) => {
        finishSnapshot = resolve;
      }),
  });
  await f.api.open();
  f.w.HlasAttachments.setBusy(true);
  f.w.dispatchEvent(
    new f.w.CustomEvent('hlas:chat-state', {
      detail: { busy: true, photoCommandPending: true },
    }),
  );
  let valid = true;
  const capture = f.w.HlasReactions.execute('photo-capture', () => valid);
  valid = false;
  finishSnapshot(new f.w.Blob(['cancelled-image'], { type: 'image/jpeg' }));
  await assert.rejects(capture, /interrupted/);
  assert.equal(
    f.w.HlasAttachments.hasFiles(),
    false,
    'An interrupted model capture cannot attach a photo',
  );
  f.dom.window.close();
}
{
  const f = fixture();
  f.el('openPhotoCamera').click();
  await settle();
  assert.equal(f.requests, 1);
  assert.equal(f.el('cameraPhotoDialog').open, true);
  assert.equal(f.el('cameraPhotoVideo').srcObject, f.stream);
  assert.equal(f.el('cameraPhotoVideo').muted, true);
  assert.equal(f.el('cameraPhotoVideo').playsInline, true);
  assert.equal(f.el('takeCameraPhoto').disabled, false);
  assert.equal(f.w.HlasAttachments.hasFiles(), false);
  f.el('question').value = 'What is this?';
  f.el('takeCameraPhoto').click();
  await settle();
  assert.equal(f.el('cameraPhotoDialog').open, false);
  assert.equal(f.el('cameraPhotoVideo').srcObject, null);
  assert.equal(f.stops, 1);
  assert.equal(f.el('question').value, 'What is this?');
  const files = await f.w.HlasAttachments.prepare();
  assert.equal(files.length, 1);
  assert.match(files[0].name, /^camera-.*\.jpg$/);
  assert.equal(Buffer.from(files[0].data, 'base64').toString(), 'test-image');
  assert.equal(f.el('attachmentList').querySelector('img').src, 'blob:photo-preview');
  f.el('attachmentList').querySelector('button').click();
  assert.deepEqual(f.revoked, ['blob:photo-preview']);
  f.dom.window.close();
}
{
  const f = fixture();
  let timeout,
    cleared = false;
  f.el('cameraPhotoVideo').play = () => new Promise(() => {});
  f.w.setTimeout = (callback, delay) => {
    assert.equal(delay, 15000);
    timeout = callback;
    return 42;
  };
  f.w.clearTimeout = (timer) => {
    assert.equal(timer, 42);
    cleared = true;
  };
  f.el('openPhotoCamera').click();
  await settle();
  assert.equal(f.el('takeCameraPhoto').disabled, true);
  timeout();
  await settle();
  assert.equal(cleared, true);
  assert.equal(f.api.active, false);
  assert.equal(f.el('cameraPhotoDialog').open, false);
  assert.equal(f.el('cameraPhotoVideo').srcObject, null);
  assert.equal(f.stops, 1, 'A stalled preview releases its camera');
  assert.match(f.notices[0][0], /did not provide a live image/);
  f.dom.window.close();
}
{
  const f = fixture();
  let finishPlayback;
  f.el('cameraPhotoVideo').play = () =>
    new Promise((resolve) => {
      finishPlayback = resolve;
    });
  const opening = f.api.open();
  await settle();
  const finishCancelledPlayback = finishPlayback;
  f.api.cancel();
  await opening;
  assert.equal(f.stops, 1, 'Cancellation also stops a pending preview');
  const reopening = f.api.open();
  await settle();
  finishCancelledPlayback();
  await settle();
  assert.equal(f.api.active, true, 'Late playback cannot close a new preview');
  finishPlayback();
  await reopening;
  f.api.cancel();
  f.dom.window.close();
}
{
  const f = fixture();
  f.w.setTimeout = () => 1;
  const presence = new CameraPresence({
    window: f.w,
    video: f.el('cameraPreview'),
    settings: (key) => f.values[key],
    onStatus() {},
    onEvent() {},
    detector: () => ({ ready: Promise.resolve(), detect: async () => false, close() {} }),
  });
  await presence.start();
  await f.api.open();
  assert.equal(f.requests, 1, 'Presence and photography share one camera acquisition');
  await f.api.capture();
  assert.equal(f.stops, 0, 'Capturing a photo preserves presence detection');
  assert.equal(f.track.readyState, 'live');
  presence.stop();
  assert.equal(f.stops, 1);
  f.dom.window.close();
}
{
  const f = fixture();
  await f.api.open();
  const event = new f.w.Event('cancel', { cancelable: true });
  f.el('cameraPhotoDialog').dispatchEvent(event);
  assert.equal(event.defaultPrevented, true);
  assert.equal(f.api.active, false);
  assert.equal(f.stops, 1);
  assert.equal(f.w.HlasAttachments.hasFiles(), false);
  f.dom.window.close();
}
{
  let release = 0,
    resolve;
  const f = fixture({
    acquire: () =>
      new Promise((done) => {
        resolve = done;
      }),
  });
  const opening = f.api.open();
  f.api.cancel();
  resolve({
    stream: f.stream,
    release() {
      release++;
    },
  });
  await opening;
  assert.equal(release, 1, 'Late permission completion releases a cancelled camera');
  assert.equal(f.api.active, false);
  assert.equal(f.el('cameraPhotoVideo').srcObject, null);
  f.dom.window.close();
}
{
  let resolve;
  const f = fixture({
    encode: () =>
      new Promise((done) => {
        resolve = done;
      }),
  });
  const reactions = [];
  f.w.HlasReactions = { run: (event) => reactions.push(event) };
  await f.api.open();
  const capturing = f.api.capture();
  f.api.cancel();
  resolve(new f.w.Blob(['late-image']));
  await capturing;
  assert.equal(
    f.w.HlasAttachments.hasFiles(),
    false,
    'Cancelled encoding cannot attach a late image',
  );
  assert.deepEqual(reactions, ['photo-cancel'], 'Late encoding cannot emit another event');
  f.dom.window.close();
}
{
  const f = fixture();
  f.values.attachmentMaxFiles = 1;
  f.w.HlasAttachments.add(new f.w.File(['kept'], 'existing.txt'));
  await f.api.open();
  await assert.rejects(f.api.capture(), /limits/);
  assert.equal(
    f.api.active,
    true,
    'A full attachment list retains the camera preview for retry or cancellation',
  );
  assert.equal((await f.w.HlasAttachments.prepare())[0].name, 'existing.txt');
  f.api.cancel();
  f.dom.window.close();
}
{
  const f = fixture({
    acquire: async () => {
      const error = new Error();
      error.name = 'NotAllowedError';
      throw error;
    },
  });
  await assert.rejects(f.api.open(), /permission was denied/);
  assert.equal(f.api.active, false);
  assert.equal(f.el('cameraPhotoDialog').open, false);
  f.dom.window.close();
}
{
  const f = fixture({ reactions: true });
  f.w.eval(
    fs.readFileSync('web/voice-routing.js', 'utf8') + '\nwindow.VoiceRouting = VoiceRouting;',
  );
  f.w.eval(fs.readFileSync('web/listen.js', 'utf8'));
  const command = (text, probe = false) => {
    const event = new f.w.CustomEvent('hlas:text-command', {
      cancelable: true,
      detail: { text, probe },
    });
    f.w.dispatchEvent(event);
    return event.defaultPrevented;
  };
  assert.equal(command('Miko, zapni fotoaparát', true), true);
  assert.equal(f.requests, 0, 'Command probing never opens the camera');
  assert.equal(command('zapni fotoaparát'), false, 'Text commands require an address');
  assert.equal(command('Miko, nezapínej fotoaparát'), false);
  assert.equal(
    command('Miko, zapni fotoaparát a řekni ahoj'),
    false,
    'Only complete configured phrases match',
  );
  assert.equal(command('Miko, zapni fotoaparát'), true);
  await settle();
  assert.equal(f.api.active, true);
  assert.equal(command('Miko, vyfoť to'), true);
  await settle();
  assert.equal(f.api.active, false);
  assert.equal(f.w.HlasAttachments.hasFiles(), true);
  f.el('communicationLanguage').value = 'en';
  const opening = f.w.HlasReactions.library.find((item) => item.event === 'photo-open');
  opening.phrases.en = [];
  assert.equal(
    command('Miko, open photo camera', true),
    false,
    'Explicit empty phrases disable the command',
  );
  opening.phrases.en = ['start my camera'];
  f.w.dispatchEvent(new f.w.Event('hlas:event-phrases'));
  assert.match(f.el('cameraPhotoCommands').textContent, /start my camera/);
  assert.equal(command('Miko, open photo camera', true), false);
  assert.equal(command('Miko, start my camera', true), true);
  assert.equal(command('Miko, start my camera'), true);
  await settle();
  assert.equal(f.api.active, true, 'Edited event phrases execute the registered camera operation');
  f.api.cancel();
  opening.enabled = false;
  assert.equal(command('Miko, start my camera', true), false);
  f.dom.window.close();
}
{
  const f = fixture();
  f.w.dispatchEvent(new f.w.CustomEvent('hlas:chat-view', { detail: { id: 'first' } }));
  await f.api.open();
  f.w.dispatchEvent(new f.w.CustomEvent('hlas:chat-view', { detail: { id: 'second' } }));
  assert.equal(f.api.active, false, 'Switching conversations cancels photo capture');
  f.dom.window.close();
}
{
  const f = fixture();
  await f.api.open();
  f.w.HlasResources = { active: true };
  f.w.dispatchEvent(new f.w.Event('hlas:resource-state'));
  assert.equal(f.api.active, false);
  assert.equal(f.stops, 1);
  assert.equal(f.el('openPhotoCamera').disabled, true);
  await assert.rejects(f.api.open(), /saving resources/);
  assert.equal(f.w.HlasAttachments.hasFiles(), false);
  f.dom.window.close();
}
{
  const f = fixture();
  await f.api.open();
  f.w.dispatchEvent(new f.w.CustomEvent('hlas:chat-state', { detail: { busy: true } }));
  assert.equal(f.api.active, false);
  assert.equal(f.el('openPhotoCamera').disabled, true);
  assert.equal(f.w.HlasAttachments.hasFiles(), false);
  f.dom.window.close();
}
{
  let resolve,
    calls = 0,
    stopped = 0;
  const streams = new CameraStreams({
    navigator: {
      mediaDevices: {
        getUserMedia() {
          calls++;
          return new Promise((done) => {
            resolve = done;
          });
        },
      },
    },
  });
  const first = streams.acquire('same'),
    second = streams.acquire('same');
  await settle();
  assert.equal(calls, 1, 'Concurrent consumers share a pending permission request');
  resolve({
    getTracks: () => [
      {
        stop() {
          stopped++;
        },
      },
    ],
  });
  const a = await first,
    b = await second;
  a.release();
  assert.equal(stopped, 0);
  b.release();
  b.release();
  assert.equal(stopped, 1, 'The last consumer releases the device exactly once');
}
{
  const f = fixture();
  const reactions = [];
  f.w.HlasReactions = { run: (event) => reactions.push(event) };
  f.el('openPhotoCamera').click();
  await settle();
  assert.deepEqual(reactions, ['photo-open']);
  f.el('takeCameraPhoto').click();
  await settle();
  assert.deepEqual(reactions, ['photo-open', 'photo-capture']);
  f.el('openPhotoCamera').click();
  await settle();
  f.el('cameraPhotoDialog').dispatchEvent(new f.w.Event('cancel', { cancelable: true }));
  await settle();
  assert.deepEqual(reactions, ['photo-open', 'photo-capture', 'photo-open', 'photo-cancel']);
  await f.api.open();
  f.w.dispatchEvent(new f.w.CustomEvent('hlas:chat-state', { detail: { busy: true } }));
  await settle();
  assert.deepEqual(reactions.slice(4), ['photo-cancel']);
  f.dom.window.close();
}
for (const reason of [
  'hidden',
  'resources',
  'conversation',
  'busy',
  'device',
  'ended',
  'dialog',
  'pagehide',
]) {
  const f = fixture({ reactions: true });
  const opening = f.w.HlasReactions.definition('photo-open');
  const cancellation = f.w.HlasReactions.definition('photo-cancel');
  opening.enabled = true;
  cancellation.enabled = true;
  const state = { id: 'photography', startEvents: [opening.id], endEvents: [cancellation.id] };
  let cancellations = 0;
  const states = new CompanionStates({ items: () => [state] });
  f.w.HlasStates = {
    event(id) {
      if (id === cancellation.id) cancellations++;
      states.event(id);
    },
  };
  f.w.dispatchEvent(new f.w.CustomEvent('hlas:chat-view', { detail: { id: 'first' } }));
  f.el('openPhotoCamera').click();
  await settle();
  assert.equal(states.active?.id, state.id);
  const closeAutomatically = () => {
    if (reason === 'hidden') {
      Object.defineProperty(f.d, 'hidden', { value: true, configurable: true });
      f.d.dispatchEvent(new f.w.Event('visibilitychange'));
    } else if (reason === 'resources') {
      f.w.HlasResources = { active: true };
      f.w.dispatchEvent(new f.w.Event('hlas:resource-state'));
    } else if (reason === 'conversation') {
      f.w.dispatchEvent(new f.w.CustomEvent('hlas:chat-view', { detail: { id: 'second' } }));
    } else if (reason === 'busy') {
      f.w.dispatchEvent(new f.w.CustomEvent('hlas:chat-state', { detail: { busy: true } }));
    } else if (reason === 'device') {
      f.el('cameraDevice').dispatchEvent(new f.w.Event('change'));
    } else if (reason === 'ended') {
      f.track.readyState = 'ended';
      f.track.dispatchEvent(new f.w.Event('ended'));
    } else if (reason === 'dialog') {
      f.el('cameraPhotoDialog').close();
    } else {
      f.w.dispatchEvent(new f.w.Event('pagehide'));
    }
  };
  closeAutomatically();
  closeAutomatically();
  await settle();
  assert.equal(f.api.active, false, reason);
  assert.equal(states.active, null, `${reason}: cancellation ends the photography state`);
  assert.equal(cancellations, 1, `${reason}: repeated cleanup never duplicates cancellation`);
  assert.equal(f.w.HlasAttachments.hasFiles(), false, reason);
  f.dom.window.close();
}
{
  const f = fixture({
    acquire: async () => {
      throw new Error('Synthetic camera failure');
    },
  });
  const reactions = [];
  f.w.HlasReactions = { run: (event) => reactions.push(event) };
  f.el('openPhotoCamera').click();
  await settle();
  assert.deepEqual(reactions, ['photo-cancel'], 'Failed opening cancels without an open reaction');
  f.dom.window.close();
}
console.log(
  'OK: photo capture, shared camera, cancellation races, limits, previews and local voice/text commands.',
);
