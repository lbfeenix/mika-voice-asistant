import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { AvatarCamera, blockShiftLeftDrag } from '../web/avatar-camera.mjs';
import { fitAvatarPortrait, PORTRAIT_DISTANCE_SCALE } from '../web/avatar-portrait.mjs';

function fixture(saved = null, initialView = 'portrait') {
  const dom = new JSDOM('<canvas></canvas>'),
    canvas = dom.window.document.querySelector('canvas');
  Object.defineProperties(canvas, { clientWidth: { value: 640 }, clientHeight: { value: 480 } });
  canvas.setPointerCapture = () => {};
  canvas.releasePointerCapture = () => {};
  const camera = new THREE.PerspectiveCamera(28, 640 / 480, 0.01, 30);
  blockShiftLeftDrag(canvas);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = true;
  controls.enableDamping = true;
  let view = initialView,
    modelScale = 1;
  const writes = [];
  const frame = (preset = view) => {
    camera.position.set(
      0,
      (preset === 'portrait' ? 1.3 : 0.8) * modelScale,
      (preset === 'portrait' ? 3 : 5) * modelScale,
    );
    controls.target.set(0, (preset === 'portrait' ? 1.3 : 0.8) * modelScale, 0);
    controls.update();
  };
  const state = new AvatarCamera({
    camera,
    controls,
    view: () => view,
    frame,
    persist: async (pose) => {
      writes.push({ pose: structuredClone(pose) });
    },
    schedule: () => 1,
    cancel: () => {},
  });
  state.activate('builtin', saved);
  function drag(button = 0, shift = false) {
    const fire = (target, type, x, y) => {
      const event = new dom.window.MouseEvent(type, {
        button,
        buttons: type === 'pointerup' ? 0 : button === 2 ? 2 : button === 1 ? 4 : 1,
        clientX: x,
        clientY: y,
        shiftKey: shift,
        bubbles: true,
      });
      Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'mouse' } });
      target.dispatchEvent(event);
    };
    fire(canvas, 'pointerdown', 100, 100);
    fire(dom.window.document, 'pointermove', 180, 140);
    fire(dom.window.document, 'pointerup', 180, 140);
    for (let i = 0; i < 500; i++) controls.update();
  }
  function click() {
    for (const type of ['pointerdown', 'pointerup']) {
      const event = new dom.window.MouseEvent(type, {
        button: 0,
        buttons: type === 'pointerup' ? 0 : 1,
        clientX: 100,
        clientY: 100,
        bubbles: true,
      });
      Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'mouse' } });
      (type === 'pointerdown' ? canvas : dom.window.document).dispatchEvent(event);
    }
    controls.update();
  }
  return {
    dom,
    camera,
    controls,
    state,
    writes,
    drag,
    click,
    setView: (value) => {
      view = value;
    },
    setModelScale: (value) => {
      modelScale = value;
    },
    close: () => {
      controls.dispose();
      dom.window.close();
    },
  };
}

function run(f, seconds, activity = {}) {
  for (let i = 0; i < Math.ceil(seconds * 60); i++) {
    f.clock = (f.clock || 0) + 1 / 60;
    f.state.updateAutomatic(f.clock, activity);
  }
}
const distance = (f) => f.camera.position.distanceTo(f.controls.target);
const close = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-6, message);
const sameAngle = (f, rotation, message) =>
  assert.ok(f.camera.quaternion.angleTo(rotation) < 1e-6, message);
const front = (f) => sameAngle(f, new THREE.Quaternion(), 'Reset restores the front angle');

// Native OrbitControls keep all mouse controls in every mode.
for (const mode of ['portrait', 'body', 'free', 'auto']) {
  const f = fixture(null, mode),
    initial = f.state.capture(),
    initialAngle = f.camera.quaternion.clone();
  f.click();
  f.drag(0, true);
  await f.state.flush();
  assert.equal(f.writes.length, 0, 'Clicks and disabled Shift-left do not save');
  f.drag(0);
  assert.ok(f.camera.quaternion.angleTo(initialAngle) > 0.01, 'Left mouse rotates');
  const angle = f.camera.quaternion.clone();
  await f.state.flush();
  assert.ok(
    f.writes.at(-1).pose.direction,
    'Persist a shared direction, not an automatic camera position',
  );
  f.drag(2);
  assert.ok(
    f.controls.target.distanceTo(new THREE.Vector3().fromArray(initial.target)) > 0.01,
    'Right mouse pans',
  );
  sameAngle(
    f,
    angle,
    'Pan preserves rotation in ' + mode + ' (' + f.camera.quaternion.angleTo(angle) + ')',
  );
  const before = distance(f);
  f.drag(1);
  assert.ok(Math.abs(distance(f) - before) > 0.01, 'Middle mouse zooms');
  await f.state.flush();
  if (mode === 'free') assert.ok(f.writes.at(-1).pose.free, 'Free stores target and distance');
  else
    assert.equal(
      f.writes.at(-1).pose.free,
      null,
      'Temporary pan/zoom never enters the saved record',
    );
  f.close();
}

// Default timers must not receive an AvatarCamera instance as their receiver.
const timerFixture = fixture(),
  originalSchedule = globalThis.setTimeout,
  originalCancel = globalThis.clearTimeout;
let schedules = 0,
  cancels = 0;
globalThis.setTimeout = function () {
  assert.equal(this, globalThis);
  schedules++;
  return 1;
};
globalThis.clearTimeout = function () {
  assert.equal(this, globalThis);
  cancels++;
};
try {
  const timerState = new AvatarCamera({
    camera: timerFixture.camera,
    controls: timerFixture.controls,
    view: () => 'portrait',
    frame: () => {},
    persist: async () => {},
  });
  timerState.activate('timers', null);
  timerState.defer();
  await timerState.flush();
  assert.ok(schedules > 0 && cancels > 0);
} finally {
  globalThis.setTimeout = originalSchedule;
  globalThis.clearTimeout = originalCancel;
  timerFixture.close();
}

// Rotation is shared, while Free framing survives visits to every other mode.
const shared = fixture(null, 'free');
shared.drag(2);
shared.drag(1);
shared.drag(0);
await shared.state.flush();
const free = structuredClone(shared.state.state.free),
  angle = shared.camera.quaternion.clone();
for (const mode of ['portrait', 'body', 'auto', 'free']) {
  shared.setView(mode);
  await shared.state.changeView();
  sameAngle(shared, angle, 'Mode switches retain the shared angle');
  if (mode === 'free') {
    close(distance(shared), free.distance);
    assert.deepEqual(shared.controls.target.toArray(), free.target);
  } else {
    close(distance(shared), mode === 'body' ? 5 : 3);
    assert.ok(
      shared.controls.target.distanceTo(new THREE.Vector3(0, mode === 'body' ? 0.8 : 1.3, 0)) <
        1e-6,
    );
  }
}
shared.setView('portrait');
await shared.state.changeView();
shared.drag(0);
await shared.state.flush();
const newAngle = shared.camera.quaternion.clone(),
  record = shared.writes.at(-1).pose;
assert.deepEqual(record.free, free, 'Rotation in another mode cannot overwrite Free framing');
shared.setView('free');
await shared.state.changeView();
sameAngle(shared, newAngle, 'Returning to Free uses the latest shared angle');
close(distance(shared), free.distance);
const reloaded = fixture(record, 'free');
sameAngle(reloaded, newAngle, 'Shared rotation survives restart');
close(distance(reloaded), free.distance);
assert.deepEqual(reloaded.controls.target.toArray(), free.target);
shared.close();
reloaded.close();

// Fixed modes allow temporary edits, then restore their own preset on the next action.
for (const mode of ['portrait', 'body']) {
  const f = fixture(null, mode);
  f.drag(0);
  const rotation = f.camera.quaternion.clone();
  f.drag(2);
  f.drag(1);
  const manual = f.state.capture();
  run(f, 0.5);
  assert.ok(f.state.samePose(manual, f.state.capture()), 'No action means no camera reset');
  run(f, 2.2, { animationDuration: 8, animationKey: 'first' });
  close(
    distance(f),
    mode === 'portrait' ? 3 : 5,
    'A long animation restores the selected fixed framing',
  );
  sameAngle(f, rotation);
  f.drag(1);
  const edited = distance(f);
  run(f, 0.5, { animationDuration: 8, animationKey: 'first' });
  close(distance(f), edited, 'The same playing animation must not repeatedly reset manual zoom');
  run(f, 2.2, { animationDuration: 8, animationKey: 'second' });
  close(
    distance(f),
    mode === 'portrait' ? 3 : 5,
    'A new animation resets even when the requested framing is unchanged',
  );
  f.drag(2);
  f.state.requestReframe();
  run(f, 2.2, { conversation: true, answerActive: true });
  close(
    distance(f),
    mode === 'portrait' ? 3 : 5,
    'Speech restores the fixed mode rather than forcing a portrait',
  );
  sameAngle(f, rotation);
  f.close();
}

// Automatic mode uses activity, keeps silence wide, and resets all temporary pan.
const auto = fixture(null, 'auto');
auto.drag(0);
const autoAngle = auto.camera.quaternion.clone();
run(auto, 2.2, { animationDuration: 4.4, minAnimationSeconds: 8 });
assert.equal(auto.state.lastView, 'portrait');
run(auto, 0.5, { animationDuration: 8, animationKey: 'dance' });
assert.ok(distance(auto) > 3 && distance(auto) < 5, 'Transitions are gradual');
run(auto, 1, { animationDuration: 8, animationKey: 'dance' });
assert.ok(auto.state.transition, 'The transition still runs at 1.5 seconds');
run(auto, 0.7, { animationDuration: 8, animationKey: 'dance' });
close(distance(auto), 5);
auto.drag(2);
auto.drag(1);
const temp = auto.state.capture();
run(auto, 0.5, { animationDuration: 8, animationKey: 'dance' });
assert.ok(auto.state.samePose(temp, auto.state.capture()));
run(auto, 2.2, { animationDuration: 8, animationKey: 'next-dance' });
close(distance(auto), 5);
assert.deepEqual(
  auto.controls.target.toArray(),
  [0, 0.8, 0],
  'An automatic reset clears horizontal and vertical pan',
);
sameAngle(auto, autoAngle);
auto.drag(1);
run(auto, 2.2, { conversation: true, answerActive: true });
close(distance(auto), 3);
sameAngle(auto, autoAngle);
run(auto, 2.2, { dancing: true });
close(distance(auto), 5, 'Music mode is wide even without an animation');
run(auto, 1.8);
assert.equal(
  auto.state.lastView,
  'body',
  'The return delay holds the full body before two seconds',
);
run(auto, 0.4);
assert.equal(auto.state.lastView, 'portrait', 'The return to portrait starts after two seconds');
run(auto, 3.2);
close(distance(auto), 3);
await auto.state.flush();
assert.equal(
  auto.writes.at(-1).pose.free,
  null,
  'Automatic motions and temporary framing are not saved as Free',
);
auto.close();

// Zero threshold permits actual short animations, never idle.
const zero = fixture(null, 'auto');
run(zero, 2.2, { minAnimationSeconds: 0 });
close(distance(zero), 3);
run(zero, 2.2, { animationDuration: 1.2, minAnimationSeconds: 0 });
close(distance(zero), 5);
zero.close();

// Free ignores all situation-driven resets, including explicit utterance events.
const unlocked = fixture(null, 'free');
unlocked.drag(2);
unlocked.drag(1);
unlocked.drag(0);
const unlockedPose = unlocked.state.capture();
unlocked.state.requestReframe();
run(unlocked, 3, { dancing: true, conversation: true, answerActive: true, animationDuration: 10 });
assert.ok(unlocked.state.samePose(unlockedPose, unlocked.state.capture()));
unlocked.close();

// Pending actions wait for drag release. No automated frame may overwrite stored Free data.
const handoff = fixture(null, 'auto');
run(handoff, 2.2, { dancing: true });
handoff.drag(0);
handoff.drag(1);
const handoffAngle = handoff.camera.quaternion.clone();
handoff.controls.dispatchEvent({ type: 'start' });
const held = handoff.state.capture();
run(handoff, 0.5, { conversation: true });
assert.ok(handoff.state.samePose(held, handoff.state.capture()));
handoff.controls.dispatchEvent({ type: 'end' });
run(handoff, 2.2, { conversation: true });
close(distance(handoff), 3);
sameAngle(handoff, handoffAngle);
handoff.drag(1);
handoff.state.requestReframe();
run(handoff, 2.2, { conversation: true });
close(
  distance(handoff),
  3,
  'A further utterance during the same conversation resets temporary zoom',
);
handoff.close();

// Reset is complete, stays in the selected mode and does not wait for automatic zoom.
for (const [mode, activity, expected] of [
  ['portrait', { dancing: true }, 3],
  ['body', { conversation: true }, 5],
  ['free', {}, 5],
  ['auto', { dancing: true }, 5],
  ['auto', { dancing: true, conversation: true }, 3],
  ['auto', {}, 3],
]) {
  const f = fixture(null, mode);
  run(f, 0.1, activity);
  f.drag(2);
  f.drag(1);
  f.drag(0);
  f.controls.dispatchEvent({ type: 'start' });
  f.controls.rotateLeft(0.4);
  f.controls.update();
  await f.state.reset();
  for (let i = 0; i < 500; i++) f.controls.update();
  close(distance(f), expected);
  front(f);
  assert.equal(f.state.mode, mode);
  assert.equal(f.writes.at(-1).pose, null);
  assert.deepEqual(f.state.state, { direction: [0, 0, 1], free: null });
  f.state.activate('other-model', null);
  f.state.activate('builtin', record);
  front(f);
  f.close();
}

// All avatars use the latest shared data, even when catalog metadata is stale.
const cached = fixture(null, 'free');
cached.drag(0);
cached.drag(2);
await cached.state.flush();
const cacheRecord = cached.writes.at(-1).pose;
const cachedAngle = cached.camera.quaternion.clone(),
  cachedFreePose = cached.state.capture();
cached.state.activate('other-model', null);
sameAngle(cached, cachedAngle);
cached.state.activate('builtin', record);
assert.deepEqual(
  cached.state.state,
  cacheRecord,
  'Shared latest state wins over stale model metadata',
);
assert.ok(
  cached.state.samePose(cachedFreePose, cached.state.capture()),
  'Free position and zoom transfer between avatars',
);
const cachedPose = cached.state.capture();
cached.state.resize();
assert.ok(
  cached.state.samePose(cachedPose, cached.state.capture()),
  'Resize preserves a Free view',
);
cached.close();

for (const mode of ['portrait', 'body', 'auto', 'free']) {
  const f = fixture(null, mode);
  f.drag(0);
  f.drag(2);
  f.drag(1);
  const angle = f.camera.quaternion.clone(),
    pose = f.state.capture();
  const oldBase = f.state.preset(f.state.lastView),
    zoom = distance(f) / f.state.distance(oldBase);
  const pan = pose.target.map(
    (value, index) => (value - oldBase.target[index]) / f.state.distance(oldBase),
  );
  f.state.prepareSwitch();
  f.setModelScale(1.7);
  f.state.activate('new-model', record);
  sameAngle(f, angle, 'Switching avatars keeps the latest rotation in every mode');
  if (mode === 'free')
    assert.ok(
      f.state.samePose(pose, f.state.capture()),
      'Free shares the exact target and distance',
    );
  else {
    const base = f.state.preset(f.state.lastView),
      baseDistance = f.state.distance(base);
    close(
      distance(f) / baseDistance,
      zoom,
      'Temporary zoom carries over relative to the new framing',
    );
    f.controls.target
      .toArray()
      .forEach((value, index) => close((value - base.target[index]) / baseDistance, pan[index]));
    assert.equal(f.state.temporary, true);
    run(f, 2.2, { conversation: true, answerActive: true });
    close(
      distance(f),
      1.7 * (mode === 'body' ? 5 : 3),
      'The next action still resets temporary zoom',
    );
  }
  f.close();
}

const retry = fixture();
let attempts = 0;
retry.state.persist = async () => {
  if (++attempts === 1) throw Error('Temporary failure');
};
retry.drag(0);
const retryAngle = retry.camera.quaternion.clone();
await retry.state.flush();
assert.equal(retry.state.dirty, true, 'A failed shared save remains pending');
retry.state.activate('other-model', null);
await retry.state.flush();
sameAngle(retry, retryAngle);
assert.ok(
  attempts >= 2 && !retry.state.dirty,
  'Switching models does not discard a failed shared save',
);
retry.close();
console.log(
  'OK: four camera modes, real mouse controls, globally shared rotation and Free framing, temporary zoom/pan, same-view actions, activity transitions and shared reset.',
);

const resetIdle = fixture(null, 'auto');
run(resetIdle, 2.2, { dancing: true });
run(resetIdle, 0.2);
assert.equal(resetIdle.state.lastView, 'body', 'Return delay is still active');
await resetIdle.state.reset();
close(distance(resetIdle), 3, 'Reset during rest ignores an old return delay');
resetIdle.close();

const orbit = fixture(null, 'auto');
const avatarSource = readFileSync(new URL('../web/avatar.js', import.meta.url), 'utf8');
const framing = avatarSource.slice(
  avatarSource.indexOf('function cameraFrame('),
  avatarSource.indexOf('function pose('),
);
const { frameCamera, frameOrbit, projectOrbitVertex, updateOrbitFraming } = runInNewContext(
  `
    const viewWidth = 640, viewHeight = 480, modelHeight = 1.6;
    const stage = { clientWidth: viewWidth, clientHeight: viewHeight };
    const portraitFrame = {
      bounds: new THREE.Box3(new THREE.Vector3(-0.2, 1.1, -0.1), new THREE.Vector3(0.2, 1.5, 0.1)),
      focus: new THREE.Vector3(0, 1.35, 0.08),
    };
    const orbitAnchor = new THREE.Vector3(), orbitVertex = new THREE.Vector3();
    const orbitCamera = new THREE.Matrix4();
    let orbitUnit = 1, orbitRevision = 0;
    let orbitBodyDistance = 1, orbitDepthOffset = 0;
    const orbitHead = { layout: 0 };
    ${framing}
    ({ frameCamera, frameOrbit, projectOrbitVertex, updateOrbitFraming });
  `,
  {
    THREE,
    camera: orbit.camera,
    controls: orbit.controls,
    fitAvatarPortrait,
    PORTRAIT_DISTANCE_SCALE,
  },
);
orbit.state.frame = frameCamera;
frameOrbit();
orbit.state.reframe();
const bubble = [0.2, -0.1, 0.15];
const projectBubble = () => {
  orbit.camera.updateMatrixWorld();
  updateOrbitFraming();
  return projectOrbitVertex(bubble);
};
const portrait = projectBubble();
orbit.state.updateAutomatic(0, { dancing: true });
assert.equal(orbit.state.lastView, 'body');
assert.deepEqual(projectBubble(), portrait, 'Starting the transition keeps the same projection');
run(orbit, 1, { dancing: true });
const halfway = projectBubble();
close(
  halfway.bubbleScale,
  portrait.bubbleScale,
  'Bubble size stays constant during the transition',
);
run(orbit, 1.2, { dancing: true });
const fullBody = projectBubble();
const feetY = new THREE.Vector3(0, 0, 0).project(orbit.camera).y;
const headY = new THREE.Vector3(0, 1.6, 0).project(orbit.camera).y;
assert.ok(feetY > -0.94 && feetY < -0.89, 'Full body leaves a small margin below the feet');
assert.ok(headY < 0.9 && headY > 0.85, 'Full body leaves a small margin above the head');
assert.ok(portrait.scale > halfway.scale && halfway.scale > fullBody.scale);
close(fullBody.bubbleScale, portrait.bubbleScale, 'Full body uses the portrait bubble size');

const bodyPosition = orbit.camera.position.clone();
orbit.camera.position.lerp(orbit.controls.target, -0.5);
assert.ok(
  projectBubble().bubbleScale < fullBody.bubbleScale,
  'Zooming past full body shrinks bubbles',
);
orbit.camera.position.copy(bodyPosition);
orbit.state.updateAutomatic(orbit.clock, { conversation: true });
assert.deepEqual(projectBubble(), fullBody, 'Returning to portrait keeps the initial projection');
run(orbit, 2.2, { conversation: true });
assert.deepEqual(projectBubble(), portrait);
orbit.camera.position.lerp(orbit.controls.target, 0.25);
assert.ok(
  projectBubble().bubbleScale > portrait.bubbleScale,
  'Zooming past portrait grows bubbles',
);
orbit.close();
