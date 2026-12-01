import readPageHtml from './page-fixture.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { CameraPresenceState } from '../web/camera-state.mjs';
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
console.log(
  'OK: camera presence debounce, transitions, stale video, permissions, event routing and cleanup.',
);
