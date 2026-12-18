import readPageHtml from './page-fixture.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { CameraStreams } from '../web/camera-stream.mjs';
import { CameraPresence } from '../web/camera-presence.mjs';
import { mountPhotoCamera } from '../web/camera-photo.mjs';
import { mountReactions } from '../web/reactions.mjs';

const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings;
const settle = async () => {
  for (let index = 0; index < 8; index++) await new Promise((resolve) => setImmediate(resolve));
};
function fixture(options = {}) {
  const dom = new JSDOM(readPageHtml(), {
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
        track.readyState = 'live';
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
  readPageHtml.loadDialogs(w);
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
  w.eval(fs.readFileSync('web/voice-routing.js', 'utf8') + '\nwindow.VoiceRouting = VoiceRouting;');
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
  const popup = f.w.HlasWorkPopup;
  const copied = [];
  Object.defineProperty(f.w.navigator, 'clipboard', {
    value: { writeText: async (text) => copied.push(text) },
  });
  f.el('openDictation').click();
  await settle();
  assert.equal(popup.active, 'dictation');
  assert.equal(f.el('cameraPhotoDialog').open, true);
  assert.equal(f.el('openDictation').getAttribute('aria-expanded'), 'true');
  f.el('openDictation').click();
  await settle();
  assert.equal(f.el('cameraPhotoDialog').open, false);
  assert.equal(f.el('openDictation').getAttribute('aria-expanded'), 'false');
  f.el('openDictation').click();
  await settle();
  assert.equal(popup.routeTranscript('Toto je první věta.'), true);
  assert.equal(popup.routeTranscript('Řekni mu, ať to zkopíruje.'), true);
  assert.equal(f.el('dictationText').value, 'Toto je první věta. Řekni mu, ať to zkopíruje.');
  const text = f.el('dictationText').value;
  popup.routeTranscript('Miko, zkopíruj to');
  await settle();
  assert.deepEqual(copied, [text]);
  assert.equal(f.el('dictationText').value, text, 'A standalone command is never inserted');
  popup.routeTranscript('Miko, pozastav diktování');
  await settle();
  popup.routeTranscript('This must be ignored while paused.');
  assert.equal(f.el('dictationText').value, text);
  popup.routeTranscript('Miko, pokračuj v diktování');
  await settle();
  popup.routeTranscript('Další věta.');
  assert.match(f.el('dictationText').value, /Další věta\.$/);
  await popup.execute('work-undo');
  assert.equal(f.el('dictationText').value, text);
  await popup.execute('dictation-new');
  assert.equal(f.el('dictationText').value, '');
  await popup.execute('work-undo');
  assert.equal(f.el('dictationText').value, text);
  f.el('question').value = 'Existing question';
  await popup.execute('work-attach');
  assert.equal(f.el('question').value, 'Existing question\n\n' + text);
  assert.equal(popup.active, 'dictation');
  const revision = popup.revision;
  await popup.open('photo');
  popup.routeTranscript('Late recognition', revision);
  await popup.open('dictation');
  assert.equal(f.el('dictationText').value, text, 'Switching tools keeps the dictation');
  popup.routeTranscript('Miko, konec diktátu');
  await settle();
  assert.equal(popup.active, null);
  await popup.open('dictation');
  assert.equal(f.el('dictationText').value, '', 'A newly opened session starts empty');
  f.dom.window.close();
}
{
  const f = fixture({ reactions: true });
  const popup = f.w.HlasWorkPopup;
  let speech;
  f.w.HlasSpeech = {
    previewRemark(options) {
      speech = options;
      return true;
    },
    stopRemark() {
      speech?.onEnd();
    },
  };
  await popup.open('dictation');
  popup.routeTranscript('Read this exact text.');
  await popup.execute('dictation-read');
  assert.equal(speech.text, 'Read this exact text.');
  assert.equal(popup.reading, true);
  popup.routeTranscript('Echo of the assistant voice');
  assert.equal(f.el('dictationText').value, speech.text);
  speech.onEnd();
  popup.routeTranscript('Continued.');
  assert.match(f.el('dictationText').value, /Continued\.$/);
  await popup.execute('dictation-pause');
  await popup.execute('dictation-read');
  speech.onEnd();
  popup.routeTranscript('Still paused.');
  assert.equal(f.el('dictationText').value.endsWith('Still paused.'), false);
  f.w.HlasSpeech.previewRemark = () => false;
  await assert.rejects(popup.execute('dictation-read'), /available voice/);
  assert.equal(popup.reading, false);
  f.dom.window.close();
}
{
  const f = fixture({
    reactions: true,
    clipboardImage: async () => new f.w.Blob(['png'], { type: 'image/png' }),
  });
  const popup = f.w.HlasWorkPopup;
  const copied = [];
  f.w.ClipboardItem = class {
    constructor(types) {
      this.types = types;
    }
  };
  Object.defineProperty(f.w.navigator, 'clipboard', {
    value: { write: async (items) => copied.push(items) },
  });
  await f.api.open();
  assert.equal(f.requests, 1);
  assert.equal(f.el('work-copy').disabled, true);
  await f.api.capture();
  assert.equal(f.el('cameraPhotoDialog').open, true);
  assert.equal(f.api.result.type, 'image/jpeg');
  assert.equal(f.el('cameraPhotoResult').hidden, false);
  assert.equal(f.el('cameraPhotoVideo').srcObject, null);
  assert.equal(f.stops, 1);
  assert.equal(f.w.HlasAttachments.hasFiles(), false, 'Taking a photo does not attach it');
  await popup.execute('work-copy');
  assert.equal(copied[0][0].types['image/png'].type, 'image/png');
  await popup.execute('work-attach');
  assert.equal((await f.w.HlasAttachments.prepare()).length, 1);
  assert.equal(popup.active, 'photo');
  await popup.open('dictation');
  await popup.open('photo');
  assert.equal(f.requests, 1, 'Returning to a result does not reopen the camera');
  await popup.execute('photo-retake');
  assert.equal(f.requests, 2);
  assert.equal(f.el('work-copy').disabled, true, 'Copy does not silently take a live photo');
  await popup.open('dictation');
  await popup.open('photo');
  assert.equal(
    f.api.result.type,
    'image/jpeg',
    'Retaking preserves the previous result until replaced',
  );
  popup.close();
  assert.equal(f.api.result, null);
  f.dom.window.close();
}
{
  const f = fixture({ reactions: true });
  f.w.eval(fs.readFileSync('web/listen.js', 'utf8'));
  const command = (text, probe = false) => {
    const event = new f.w.CustomEvent('hlas:text-command', {
      cancelable: true,
      detail: { text, probe },
    });
    f.w.dispatchEvent(event);
    return event.defaultPrevented;
  };
  assert.equal(command('Miko, budu diktovat', true), true);
  assert.equal(f.w.HlasWorkPopup.active, null, 'Probing has no side effects');
  assert.equal(command('budu diktovat'), false);
  assert.equal(command('Miko, budu diktovat a něco dalšího'), false);
  assert.equal(command('Miko, budu diktovat'), true);
  await settle();
  assert.equal(f.w.HlasWorkPopup.active, 'dictation');
  const definition = f.w.HlasReactions.definition('work-copy');
  definition.phrases.cs = ['ulož do schránky'];
  assert.equal(command('Miko, zkopíruj to', true), false);
  assert.equal(command('Miko, ulož do schránky', true), true);
  definition.phrases.cs = [];
  assert.equal(command('Miko, ulož do schránky', true), false);
  assert.equal(f.el('work-copy').hidden, false, 'Empty voice phrases leave the button available');
  await f.w.HlasWorkPopup.execute('work-close');
  assert.equal(command('Miko, vyfoť to', true), false, 'Tool-specific commands require the tool');
  f.dom.window.close();
}
{
  const f = fixture({ reactions: true });
  const popup = f.w.HlasWorkPopup;
  const spoken = [];
  f.w.HlasSpeech = {
    previewRemark: (options) => {
      spoken.push(options);
      return true;
    },
  };
  f.w.HlasReactions.definition('dictation-read').text.cs = ['Reading starts now.'];
  await popup.open('dictation');
  popup.routeTranscript('The actual dictation.');
  const reading = popup.perform('dictation-read');
  await settle();
  assert.equal(spoken[0].text, 'Reading starts now.');
  assert.equal(popup.reading, false, 'A configured reaction finishes before dictation playback');
  spoken[0].onPlay();
  spoken[0].onEnd();
  await reading;
  assert.equal(spoken[1].text, 'The actual dictation.');
  assert.equal(popup.reading, true);
  spoken[1].onEnd();
  f.dom.window.close();
}
for (const reason of ['conversation', 'dialog', 'hidden', 'pagehide', 'resources']) {
  const f = fixture({ reactions: true });
  const events = [];
  f.w.HlasStates = { event: (id) => events.push(id) };
  f.w.dispatchEvent(new f.w.CustomEvent('hlas:chat-view', { detail: { id: 'first' } }));
  await f.api.open();
  const close = () => {
    if (reason === 'hidden') {
      Object.defineProperty(f.d, 'hidden', { value: true, configurable: true });
      f.d.dispatchEvent(new f.w.Event('visibilitychange'));
    } else if (reason === 'resources') {
      f.w.HlasResources = { active: true };
      f.w.dispatchEvent(new f.w.Event('hlas:resource-state'));
    } else if (reason === 'conversation')
      f.w.dispatchEvent(new f.w.CustomEvent('hlas:chat-view', { detail: { id: 'second' } }));
    else if (reason === 'dialog') f.el('cameraPhotoDialog').close();
    else f.w.dispatchEvent(new f.w.Event('pagehide'));
  };
  close();
  close();
  await settle();
  assert.equal(f.api.active, false, reason);
  assert.equal(f.stops, 1, reason);
  assert.equal(events.filter((id) => id === 'photo-cancel').length, 1, reason);
  assert.equal(f.w.HlasAttachments.hasFiles(), false);
  f.dom.window.close();
}
{
  let resolve,
    releases = 0;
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
      releases++;
    },
  });
  await opening;
  assert.equal(releases, 1, 'Late camera permission releases the lease');
  assert.equal(f.api.active, false);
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
  await f.api.open();
  const capture = f.api.capture();
  f.api.cancel();
  resolve(new f.w.Blob(['late-image']));
  await capture;
  assert.equal(f.api.result, null, 'Late encoding cannot resurrect a closed result');
  f.dom.window.close();
}
{
  const f = fixture({ reactions: true });
  f.values.attachmentMaxFiles = 1;
  f.w.HlasAttachments.add(new f.w.File(['existing'], 'existing.txt'));
  await f.api.open();
  await f.api.capture();
  await assert.rejects(f.w.HlasWorkPopup.execute('work-attach'), /limits/);
  assert.ok(f.api.result, 'An attachment error retains the photo');
  f.w.dispatchEvent(new f.w.CustomEvent('hlas:chat-state', { detail: { busy: true } }));
  assert.equal(f.el('work-attach').disabled, true);
  assert.equal(
    f.el('work-copy').disabled,
    false,
    'Local copying is independent of chat availability',
  );
  assert.equal(f.api.active, true);
  f.dom.window.close();
}
{
  let finish;
  const f = fixture({
    reactions: true,
    encode: () =>
      new Promise((done) => {
        finish = done;
      }),
  });
  await f.api.open();
  let valid = true;
  const capture = f.w.HlasReactions.execute('photo-capture', () => valid);
  valid = false;
  finish(new f.w.Blob(['cancelled-image']));
  await assert.rejects(capture, /interrupted/);
  assert.equal(f.api.result, null);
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
  assert.equal(calls, 1);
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
  assert.equal(stopped, 1);
}
console.log(
  'OK: shared tools, dictation, editable commands, image clipboard, preview lifecycle and cancellation races.',
);
