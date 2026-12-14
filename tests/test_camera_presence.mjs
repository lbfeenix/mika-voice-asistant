import readPageHtml from './page-fixture.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { CameraPresenceState, PIXY_IMAGE_PLANE_WIDTH } from '../web/camera-state.mjs';
import { cameraStreams } from '../web/camera-stream.mjs';
import { ReactionRunner } from '../web/reaction-runner.mjs';
import {
  CameraPresence,
  createCameraDetector,
  mountCameraPresence,
} from '../web/camera-presence.mjs';

const events = [];
const state = new CameraPresenceState({
  arrivalSeconds: 2,
  departureSeconds: 10,
  onEvent: (event) => events.push(event),
});
state.observe(false, 0);
state.observe(false, 10000);
assert.equal(state.state, 'absent');
assert.deepEqual(events, [], 'Initial empty video is not a departure');
state.observe(true, 11000);
state.observe(false, 12000);
state.observe(true, 13000);
state.observe(true, 14999);
assert.deepEqual(events, [], 'An interrupted candidate must restart its delay');
state.observe(true, 15000);
state.observe(true, 16000);
assert.deepEqual(events, ['person-present']);
state.observe(false, 17000);
state.unavailable();
state.observe(false, 50000);
state.observe(false, 59999);
assert.equal(state.state, 'unknown');
state.observe(true, 60000);
state.observe(true, 62000);
assert.deepEqual(events, ['person-present'], 'Recovery must not repeat a greeting');
state.observe(false, 63000);
state.observe(false, 73000);
assert.deepEqual(events, ['person-present', 'person-absent']);
state.observe(true, 74000);
state.observe(true, 76000);
assert.deepEqual(events, ['person-present', 'person-absent', 'person-present']);

const settle = async () => {
  for (let index = 0; index < 5; index++) await Promise.resolve();
};
function fixture() {
  let now = 0,
    nextTimer = 0,
    detections = 0,
    closed = 0,
    stopped = 0,
    present = true;
  const timers = new Map(),
    statuses = [],
    events = [];
  const track = {
    readyState: 'live',
    muted: false,
    stop() {
      stopped++;
    },
    addEventListener(type, callback) {
      this[type] = callback;
    },
  };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const video = { pause() {}, play: async () => {}, readyState: 2, currentTime: 0 };
  const settings = {
    cameraDevice: 'selected-camera',
    cameraConfidence: 0.5,
    cameraArrivalSeconds: 2,
    cameraDepartureSeconds: 10,
  };
  let constraints;
  const window = {
    navigator: {
      mediaDevices: {
        getUserMedia: async (value) => {
          constraints = value;
          return stream;
        },
      },
    },
    performance: { now: () => now },
    setTimeout(callback) {
      timers.set(++nextTimer, callback);
      return nextTimer;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  };
  const detector = () => ({
    ready: Promise.resolve(),
    async detect() {
      detections++;
      return present;
    },
    close() {
      closed++;
    },
  });
  const controller = new CameraPresence({
    window,
    video,
    settings: (key) => settings[key],
    detector,
    onStatus: (status) => statuses.push(status),
    onEvent: (event) => events.push(event),
  });
  return {
    controller,
    window,
    video,
    stream,
    track,
    statuses,
    events,
    settings,
    get constraints() {
      return constraints;
    },
    get closed() {
      return closed;
    },
    get stopped() {
      return stopped;
    },
    get detections() {
      return detections;
    },
    async tick(time, visible = true, fresh = true) {
      now = time;
      present = visible;
      if (fresh) video.currentTime++;
      const callbacks = [...timers.values()];
      timers.clear();
      for (const callback of callbacks) callback();
      await settle();
    },
  };
}
{
  const f = fixture();
  await f.controller.start();
  await settle();
  assert.equal(f.constraints.audio, false);
  assert.deepEqual(f.constraints.video.deviceId, { exact: 'selected-camera' });
  await f.tick(2000);
  assert.deepEqual(f.events, ['person-present']);
  await f.tick(2500, false);
  await f.tick(4500, false, false);
  assert.equal(f.controller.presence.state, 'unknown', 'Frozen frames invalidate presence');
  assert.equal(f.detections, 3, 'Do not repeatedly infer on a stale frame');
  await f.tick(15000, false);
  await f.tick(24999, false);
  assert.deepEqual(f.events, ['person-present']);
  await f.tick(25000, false);
  assert.deepEqual(f.events, ['person-present', 'person-absent']);
  f.track.ended();
  assert.equal(f.statuses.at(-1), 'unavailable');
  assert.equal(f.stopped, 1);
  assert.equal(f.closed, 1);
  assert.equal(f.video.srcObject, null);
  await f.tick(30000);
  assert.deepEqual(f.events, ['person-present', 'person-absent']);
}
{
  const f = fixture();
  let resolve;
  f.window.navigator.mediaDevices.getUserMedia = () =>
    new Promise((done) => {
      resolve = done;
    });
  const start = f.controller.start();
  await settle();
  f.controller.stop();
  resolve(f.stream);
  await start;
  assert.equal(
    f.video.srcObject,
    null,
    'Late permission completion cannot restart a stopped camera',
  );
  assert.equal(f.stopped, 1);
  assert.equal(f.closed, 1);
  assert.deepEqual(f.events, []);
}
{
  const f = fixture();
  f.window.navigator.mediaDevices.getUserMedia = async () => {
    const error = new Error('Permission denied');
    error.name = 'NotAllowedError';
    throw error;
  };
  await f.controller.start();
  assert.equal(f.statuses.at(-1), 'denied');
  assert.equal(f.closed, 1);
  assert.deepEqual(f.events, []);
}
{
  const f = fixture();
  await f.controller.start();
  await settle();
  await f.tick(2000);
  f.controller.stop('paused');
  await f.controller.start();
  await settle();
  await f.tick(4000);
  assert.deepEqual(f.events, ['person-present'], 'Restart preserves the last confirmed state');
  f.controller.stop();
  assert.equal(f.closed, 2);
  assert.equal(f.stopped, 2);
}
{
  let worker,
    frameClosed = 0;
  const f = fixture();
  f.window.Worker = class {
    constructor() {
      worker = this;
    }
    postMessage(message) {
      if (message.type === 'init')
        queueMicrotask(() => this.onmessage({ data: { type: 'ready' } }));
    }
    terminate() {
      this.terminated = true;
    }
  };
  let resolveBitmap;
  f.window.createImageBitmap = () =>
    new Promise((resolve) => {
      resolveBitmap = resolve;
    });
  const detector = createCameraDetector(f.window, 0.5);
  await detector.ready;
  const detection = detector.detect(f.video);
  detector.close();
  resolveBitmap({
    close() {
      frameClosed++;
    },
  });
  await assert.rejects(detection, /stopped/);
  assert.equal(worker.terminated, true);
  assert.equal(frameClosed, 1);
}
{
  const dom = new JSDOM(readPageHtml(), {
    url: 'http://localhost',
    pretendToBeVisual: true,
  });
  const w = dom.window;
  const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings;
  const dispatched = [],
    reactions = [];
  let stopped = 0;
  const runner = new ReactionRunner({
    items: () => defaults.eventReactions,
    language: () => 'en',
    speech: () => null,
  });
  const play = (event, options = {}) =>
    runner.run(event, {
      action: () => new Promise(() => {}),
      stop: () => stopped++,
      ...options,
    });
  w.HlasSettings = { get: (key) => defaults[key], restoreSelect() {} };
  w.HlasReactions = {
    definition: (event) => defaults.eventReactions.find((item) => item.event === event),
    get busy() {
      return runner.busy;
    },
    run: (event, options) => {
      reactions.push([event, options]);
      return play(event, options);
    },
  };
  w.HlasSpeech = { busy: true };
  w.HlasListener = { occupied: true };
  w.HlasAvatarRemarks = { initiativeBusy: true };
  const video = w.document.getElementById('cameraPreview');
  video.pause = () => {};
  video.play = async () => {};
  w.addEventListener('hlas:camera-presence', (event) => dispatched.push(event.detail.event));
  const controller = mountCameraPresence(w.document, w);
  controller.session = {};
  const dance = play('music-dance');
  controller.presence.observe(true, 0);
  controller.presence.observe(true, 2000);
  assert.deepEqual(dispatched, [], 'The default arrival delay requires three seconds');
  controller.presence.observe(true, 3000);
  assert.deepEqual(dispatched, ['person-present']);
  assert.equal(reactions[0][0], 'person-present');
  assert.equal(reactions[0][1].automatic, true);
  assert.equal(reactions[0][1].valid(), true);
  assert.equal(await dance.done, false, 'Arrival interrupts an active dance reaction');
  assert.equal(stopped, 1);
  controller.stop();
  controller.session = {};
  controller.presence.state = 'present';
  assert.equal(
    reactions[0][1].valid(),
    false,
    'An old reaction cannot resume in a new capture session',
  );
  w.dispatchEvent(new w.CustomEvent('hlas:chat-state', { detail: { busy: true } }));
  const previous = play('custom');
  controller.presence.observe(false, 4000);
  controller.presence.observe(false, 14000);
  assert.deepEqual(dispatched, ['person-present', 'person-absent']);
  assert.equal(reactions.length, 2, 'Busy activity does not suppress presence reactions');
  assert.equal(reactions[1][0], 'person-absent');
  assert.equal(await previous.done, false, 'Departure interrupts the previous reaction');
  assert.equal(reactions[1][1].valid(), true);
  assert.equal(w.document.getElementById('cameraStatus').textContent, 'No person is visible.');
  controller.stop();
  dom.window.close();
}

{
  const dom = new JSDOM(readPageHtml(), { url: 'http://localhost', pretendToBeVisual: true });
  const w = dom.window;
  const el = (id) => w.document.getElementById(id);
  const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings;
  w.HlasSettings = { get: (key) => defaults[key], restoreSelect() {} };
  const tracks = [];
  let captures = 0;
  let cameraLabel = 'EMEET PIXY';
  Object.defineProperty(w.navigator, 'platform', { value: 'Win32' });
  Object.defineProperty(w.navigator, 'mediaDevices', {
    value: {
      async getUserMedia() {
        captures++;
        const track = new w.EventTarget();
        track.readyState = 'live';
        track.label = cameraLabel;
        track.stop = () => {
          track.readyState = 'ended';
        };
        tracks.push(track);
        return { getTracks: () => [track], getVideoTracks: () => [track] };
      },
      addEventListener() {},
    },
  });
  Object.defineProperties(w.HTMLVideoElement.prototype, {
    readyState: { value: 2 },
    videoWidth: { value: 1280 },
    videoHeight: { value: 720 },
  });
  w.HTMLVideoElement.prototype.play = async () => {};
  w.HTMLVideoElement.prototype.pause = () => {};
  const timers = new Map();
  let nextTimer = 0;
  let now = 0;
  Object.defineProperty(w.performance, 'now', { value: () => now });
  w.setTimeout = (callback, interval) => {
    timers.set(++nextTimer, { callback, interval });
    return nextTimer;
  };
  w.clearTimeout = (id) => timers.delete(id);
  const offsets = [];
  const imageMotion = [];
  const motorFaces = [];
  w.addEventListener('hlas:camera-head-offset', (event) => offsets.push(event.detail));
  w.addEventListener('hlas:camera-image-motion', (event) => imageMotion.push(event.detail));
  w.addEventListener('hlas:camera-pixy-face', (event) => motorFaces.push(event.detail));
  const preview = el('cameraPreview');
  const headPreview = el('cameraHeadPreview');
  const faceFrame = el('cameraFaceFrame');
  const faceOffsetReading = el('cameraFaceOffset');
  let faceX = 0.55;
  let faceCount;
  let faceY = 0.5;
  let headVideo;
  let faceClosed = 0;
  let faceOptions;
  let backgroundMatches = true;
  const presence = mountCameraPresence(w.document, w, {
    detector: () => ({ ready: Promise.resolve(), detect: async () => true, close() {} }),
    faceDetector: () => ({
      ready: Promise.resolve(),
      async detect(video, options) {
        headVideo = video;
        faceOptions = options;
        const faceBox =
          faceX === null ? null : { x: faceX - 0.1, y: faceY - 0.25, width: 0.2, height: 0.5 };
        const motion = options.motion && backgroundMatches ? { yaw: 0.1, pitch: 0.02 } : null;
        return { faceX, faceBox, motion, faceCount: faceCount ?? (faceX === null ? 0 : 1) };
      },
      close() {
        faceClosed++;
      },
    }),
  });
  const toggle = () => {
    const node = el('cameraHeadTracking');
    node.checked = !node.checked;
    node.dispatchEvent(new w.Event('change'));
  };
  const step = async (position, time, height = 0.5) => {
    now = time;
    faceX = position;
    faceY = height;
    headVideo.currentTime++;
    const [id, timer] = [...timers].find(([, timer]) => timer.interval < 1000);
    timers.delete(id);
    await timer.callback();
  };
  await settle();
  assert.equal(captures, 0, 'Head tracking starts switched off');
  assert.equal(headPreview.hidden, true);
  assert.equal(faceFrame.hidden, true);
  assert.equal(faceOffsetReading.textContent, '—');
  toggle();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(captures, 1, 'Head tracking works without presence detection');
  assert.deepEqual(offsets.at(-1), { x: 0, y: 0 }, 'The first face sets both axes');
  assert.equal(faceOffsetReading.textContent, 'X -5% · Y 0%');
  assert.equal(headVideo, headPreview, 'The preview shows the video used for head tracking');
  assert.equal(headPreview.hidden, false);
  assert.equal(preview.hidden, true);
  assert.equal(faceFrame.hidden, false);
  assert.equal(faceFrame.style.top, '25%');
  assert.equal(faceFrame.style.width, '20%');
  assert.equal(faceFrame.style.height, '50%');
  await step(0.35, 100, 0.3);
  assert.ok(Math.abs(offsets.at(-1).x - 0.2) < 1e-10);
  assert.ok(Math.abs(offsets.at(-1).y - 0.2 * (720 / 1280)) < 1e-10);
  assert.equal(faceOffsetReading.textContent, 'X +15% · Y +20%');
  assert.ok(Math.abs(parseFloat(faceFrame.style.left) - 25) < 1e-10);
  const lastOffset = offsets.at(-1);
  await step(null, 165);
  assert.equal(offsets.at(-1), lastOffset, 'A missed face does not immediately reset the view');
  assert.equal(faceFrame.hidden, true, 'A missed face hides the overlay immediately');
  assert.equal(faceOffsetReading.textContent, '—', 'A missed face clears the live reading');
  await step(null, 500);
  assert.equal(offsets.at(-1), null, 'Persistent loss releases the last offset');
  await step(0.75, 565);
  assert.ok(offsets.at(-1).x < 0, 'A lost face does not replace the calibrated center');
  assert.equal(faceFrame.hidden, false);

  await presence.start();
  assert.equal(captures, 1, 'Both camera features share one stream');
  assert.equal(preview.srcObject, headPreview.srcObject);
  toggle();
  assert.equal(faceClosed, 1);
  assert.equal(offsets.at(-1), null);
  assert.equal(tracks[0].readyState, 'live', 'Disabling tracking leaves presence running');
  assert.equal(el('cameraHeadStatus').hidden, true);
  assert.equal(preview.hidden, false, 'Disabling tracking restores the presence preview');
  assert.equal(headPreview.hidden, true);
  assert.equal(faceFrame.hidden, true);
  presence.stop();
  assert.equal(tracks[0].readyState, 'ended');

  toggle();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(offsets.at(-1), { x: 0, y: 0 }, 'Re-enabling tracking calibrates a new center');
  w.HlasResources = { active: true };
  w.dispatchEvent(new w.Event('hlas:resource-state'));
  assert.equal(offsets.at(-1), null);
  assert.equal(faceFrame.hidden, true);
  assert.equal(tracks[1].readyState, 'ended');
  await settle();
  toggle();
  w.HlasResources.active = false;
  cameraLabel = 'EMEET STUDIO Virtual Camera';
  const pixyToggle = el('cameraPixyTracking');
  pixyToggle.checked = true;
  pixyToggle.dispatchEvent(new w.Event('change'));
  const pixyVideo = await cameraStreams(w).acquire(defaults.cameraDevice);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(faceOptions.motion, true, 'The PIXY virtual input also starts visual tracking');
  assert.deepEqual(imageMotion.at(-1), { yaw: 0.1, pitch: 0.02, faceYaw: 0, facePitch: 0 });
  const readingBeforeReset = faceOffsetReading.textContent;
  w.dispatchEvent(new w.Event('hlas:camera-pixy-center'));
  assert.equal(imageMotion.at(-1), null);
  assert.equal(faceOffsetReading.textContent, readingBeforeReset);
  await step(0.65, 700);
  assert.equal(faceOptions.resetMotion, true, 'The same button resets the image reference');
  assert.deepEqual(offsets.at(-1), { x: 0, y: 0 });
  assert.equal(faceOffsetReading.textContent, 'X -15% · Y 0%');
  const pan = 0.12;
  const neutralRay = Math.atan((0.65 - 0.5) * PIXY_IMAGE_PLANE_WIDTH);
  const shiftedFace = 0.5 + Math.tan(neutralRay + pan) / PIXY_IMAGE_PLANE_WIDTH;
  const tilt = 0.08;
  const shiftedHeight = 0.5 + Math.tan(tilt) / (PIXY_IMAGE_PLANE_WIDTH * (720 / 1280));
  await step(shiftedFace, 765, shiftedHeight);
  assert.ok(Math.abs(imageMotion.at(-1).faceYaw + pan) < 1e-10);
  assert.ok(Math.abs(imageMotion.at(-1).facePitch + tilt) < 1e-10);
  backgroundMatches = false;
  await step(shiftedFace, 830, shiftedHeight);
  assert.equal(imageMotion.at(-1).yaw, undefined, 'Report a missed background match');
  assert.ok(
    Math.abs(imageMotion.at(-1).faceYaw + pan) < 1e-10,
    'Keep reporting live face movement',
  );
  assert.equal(faceFrame.hidden, false);
  pixyToggle.checked = false;
  pixyToggle.dispatchEvent(new w.Event('change'));
  pixyVideo.release();
  assert.equal(tracks[2].readyState, 'ended');

  cameraLabel = 'EMEET PIXY';
  pixyToggle.checked = true;
  pixyToggle.dispatchEvent(new w.Event('change'));
  const physicalVideo = await cameraStreams(w).acquire(defaults.cameraDevice);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(faceOptions.motion, false, 'The physical camera does not use background matching');
  await step(0.35, 900, 0.3);
  assert.ok(Math.abs(motorFaces.at(-1).faceYaw - Math.atan(0.15 * PIXY_IMAGE_PLANE_WIDTH)) < 1e-10);
  assert.ok(motorFaces.at(-1).facePitch > 0);
  assert.equal(motorFaces.at(-1).at, 900);
  await step(null, 965);
  assert.deepEqual(
    motorFaces.at(-1),
    { missing: true, at: 965 },
    'A fresh empty frame enables search',
  );
  faceCount = 2;
  await step(null, 1030);
  assert.equal(motorFaces.at(-1), null, 'Several faces cancel the search');
  pixyToggle.checked = false;
  pixyToggle.dispatchEvent(new w.Event('change'));
  w.dispatchEvent(new w.CustomEvent('hlas:camera-pixy-find', { detail: true }));
  faceCount = 1;
  faceX = 0.8;
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(
    faceOffsetReading.textContent,
    'X -30% · Y 0%',
    'Find shows an off-center first face',
  );
  await step(0.5, 1100);
  assert.equal(faceOffsetReading.textContent, 'X 0% · Y 0%');
  assert.deepEqual(motorFaces.at(-1), { at: 1100, faceYaw: 0, facePitch: 0 });
  w.dispatchEvent(new w.CustomEvent('hlas:camera-pixy-find', { detail: false }));
  physicalVideo.release();
  dom.window.close();
}

console.log(
  'OK: camera presence, head tracking, shared capture, permissions, event routing and cleanup.',
);
