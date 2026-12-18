const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const { readTemplates } = require('./page-fixture.cjs');

const dom = new JSDOM(
  '<div id="avatarStage"></div><audio id="speechPlayer"></audio>' +
    '<input id="avatarEnabled" type="checkbox" checked>' +
    '<input id="jarvisShowEffects" type="checkbox" checked>' +
    '<input id="jarvisShowSolarSystem" type="checkbox">' +
    readTemplates('jarvisDisplayTemplate'),
  { runScripts: 'outside-only' },
);
const w = dom.window;
Object.defineProperty(w.document, 'hidden', { value: false, configurable: true });
Object.defineProperties(w.document.getElementById('avatarStage'), {
  clientWidth: { value: 500 },
  clientHeight: { value: 600 },
});
let pending = null;
let creations = 0;
let disposals = 0;
let losses = 0;
let restores = 0;
const frames = [];
const timers = [];
w.setTimeout = (callback) => {
  timers.push(callback);
  return 1;
};
const flushTimers = () => {
  while (timers.length) timers.shift()();
};
const control = {
  loseContext: () => losses++,
  restoreContext: () => restores++,
};
w.JarvisWebGL = {
  create() {
    creations++;
    return {
      gl: { getExtension: () => control },
      dispose: () => disposals++,
      render: (options) => frames.push(options),
      setCoastlines() {},
    };
  },
};
w.fetch = () => new Promise(() => {});
w.requestAnimationFrame = (callback) => {
  assert.equal(pending, null, 'Only one render loop may run');
  pending = callback;
  return 1;
};
w.cancelAnimationFrame = () => {
  pending = null;
};
w.HlasResources = { active: false };
w.HlasSettings = { csrf: 'test' };
let workerRequest,
  workerTerminated = false;
w.Worker = class {
  constructor(url) {
    assert.equal(url, '/jarvis-satellites.js');
  }
  postMessage({ timestamp, selected, csrf }) {
    assert.equal(csrf, 'test');
    assert.deepEqual(Array.from(selected), ['Geo', 'Leo', 'Meo']);
    workerRequest = () =>
      this.onmessage({
        data: {
          key: selected.join('/'),
          frame: {
            points: new Float32Array(6),
            start: timestamp,
            fetchedAt: timestamp,
          },
        },
      });
  }
  terminate() {
    workerTerminated = true;
  }
};
w.eval(fs.readFileSync('web/jarvis-scene.js', 'utf8'));
w.eval(fs.readFileSync('web/jarvis-satellites.js', 'utf8'));
w.JarvisScene.prototype.buildFrame = () => {
  throw new Error('GPU animation must not build CPU geometry.');
};
w.eval(fs.readFileSync('web/jarvis.js', 'utf8'));
const api = w.HlasJarvis;
const canvas = w.document.getElementById('jarvisAvatar');
const advance = (now) => {
  const next = pending;
  pending = null;
  assert.ok(next);
  next(now);
};
const resources = (active) => {
  w.HlasResources.active = active;
  w.dispatchEvent(new w.Event('hlas:resource-state'));
};
api.setActive(true);
advance(1000);
assert.equal(creations, 1);
assert.equal(frames.length, 1);
assert.equal(frames[0].size, 470);
assert.equal(canvas.width, 500);
advance(1100);
assert.ok(frames[1].phase > frames[0].phase);
const microphone = {
  state: 'running',
  createMediaStreamSource: () => ({ connect() {}, disconnect() {} }),
  createAnalyser: () => ({
    disconnect() {},
    getFloatTimeDomainData: (samples) => samples.fill(0.1),
  }),
};
const stream = {};
api.attachMicrophone(microphone, stream);
advance(1200);
assert.ok(frames[2].inputLevel > 0);
assert.ok(frames[2].phase - frames[1].phase > frames[1].phase - frames[0].phase);
assert.equal(frames[2].planetMatrix, frames[1].planetMatrix);
api.detachMicrophone(stream);
api.setActive(false);
assert.equal(disposals, 1);
assert.equal(canvas.width, 1, 'Switching avatars releases the drawing buffer');
assert.equal(pending, null);
api.setActive(true);
advance(1250);
assert.equal(creations, 2);
assert.equal(canvas.width, 500);

// Resource saving may end before the asynchronous context-lost event arrives.
resources(true);
assert.equal(disposals, 2);
assert.equal(losses, 1);
assert.equal(pending, null);
resources(false);
assert.equal(restores, 0, 'Restoration waits for the browser to observe context loss');
const lost = new w.Event('webglcontextlost', { cancelable: true });
canvas.dispatchEvent(lost);
assert.equal(lost.defaultPrevented, true);
assert.equal(restores, 0, 'Restoration waits until the loss event has finished');
flushTimers();
assert.equal(restores, 1);
assert.equal(creations, 2, 'GPU objects cannot be created before restoration');
canvas.dispatchEvent(new w.Event('webglcontextrestored'));
advance(1300);
assert.equal(creations, 3);

resources(true);
canvas.dispatchEvent(new w.Event('webglcontextlost', { cancelable: true }));
assert.equal(restores, 1, 'Resource saving keeps the context lost');
resources(false);
flushTimers();
assert.equal(restores, 2);
canvas.dispatchEvent(new w.Event('webglcontextrestored'));
advance(1400);
assert.equal(creations, 4);

// A driver-initiated loss is restored by the browser rather than forced by the application.
canvas.dispatchEvent(new w.Event('webglcontextlost', { cancelable: true }));
assert.equal(pending, null);
assert.equal(restores, 2);
canvas.dispatchEvent(new w.Event('webglcontextrestored'));
advance(1500);
assert.equal(creations, 5);

const show = w.document.getElementById('avatarEnabled');
show.checked = false;
show.dispatchEvent(new w.Event('change'));
assert.equal(canvas.width, 1);
assert.equal(pending, null);
show.checked = true;
show.dispatchEvent(new w.Event('change'));
advance(1600);
assert.equal(creations, 6);
assert.equal(workerRequest, undefined, 'Hidden layers do not start a satellite worker');
const solarSystem = w.document.getElementById('jarvisShowSolarSystem');
const effects = w.document.getElementById('jarvisShowEffects');
const defaultSize = frames.at(-1).size;
canvas.dispatchEvent(new w.KeyboardEvent('keydown', { key: '+' }));
advance(1650);
const manualSize = frames.at(-1).size;
assert.ok(manualSize > defaultSize);
solarSystem.checked = true;
solarSystem.dispatchEvent(new w.Event('change'));
effects.checked = false;
effects.dispatchEvent(new w.Event('change'));
advance(1700);
workerRequest();
advance(1800);
assert.equal(frames.at(-1).showEffects, false);
assert.equal(frames.at(-1).showEarth, true);
assert.equal(frames.at(-1).magneticOpacity, 1);
assert.equal(frames.at(-1).size, manualSize, 'Showing satellites preserves manual zoom');
assert.ok(frames.at(-1).satelliteFrame);
solarSystem.checked = false;
solarSystem.dispatchEvent(new w.Event('change'));
advance(1900);
assert.equal(frames.at(-1).satelliteFrame, null);
assert.equal(frames.at(-1).showEarth, false);
assert.equal(frames.at(-1).magneticOpacity, 0);
assert.equal(frames.at(-1).size, manualSize, 'Hiding satellites preserves manual zoom');
w.dispatchEvent(new w.Event('pagehide'));
assert.ok(workerTerminated);
assert.equal(pending, null);
assert.equal(losses, 3);
dom.window.close();
console.log('OK: Jarvis GPU rendering, avatar switching, context recovery and resource saving.');
