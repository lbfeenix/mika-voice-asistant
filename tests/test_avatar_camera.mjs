import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { AvatarCamera, AvatarHeadView, blockShiftLeftDrag } from '../web/avatar-camera.mjs';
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

const headTracking = fixture();
const headView = new AvatarHeadView();
const baseView = headTracking.state.capture();
const baseProjection = headTracking.camera.projectionMatrix.clone();
const target = headTracking.controls.target;
const updateHead = (now) => headView.update(headTracking.camera, target, now, 0.05, 50);
headView.sample({ x: 0.005, y: 0 }, 0);
assert.equal(updateHead(0), headTracking.camera, 'Small movements leave the view steady');
headView.sample({ x: 0.075, y: 0 }, 10);
const sideView = updateHead(10);
assert.ok(sideView.position.x > headTracking.camera.position.x, 'Looking from the right');
const fullStrength = new AvatarHeadView();
fullStrength.sample({ x: 0.075, y: 0 }, 10);
fullStrength.update(headTracking.camera, target, 10, 0.05, 100);
assert.ok(fullStrength.angle > 0 && fullStrength.angle < Math.PI / 12, 'The view moves gradually');
close(headView.angle * 2, fullStrength.angle, 'The same sample turns half as far at 50 percent');
const doubleStrength = new AvatarHeadView();
doubleStrength.sample({ x: 0.075, y: 0 }, 10);
doubleStrength.update(headTracking.camera, target, 10, 0.05, 200);
close(doubleStrength.angle, fullStrength.angle * 2, 'The view turns twice as far at 200 percent');
fullStrength.update(headTracking.camera, target, 20, 0.05, 0);
assert.ok(fullStrength.angle < headView.angle * 2, 'Setting zero reduces an active turn');
close(
  sideView.position.distanceTo(target),
  headTracking.camera.position.distanceTo(target),
  'Tracking keeps the viewing distance',
);
assert.ok(sideView.projectionMatrix.equals(baseProjection), 'Tracking keeps the projection');
assert.deepEqual(
  headTracking.state.capture(),
  baseView,
  'The offset does not move the base camera',
);
const trackedAngle = headView.angle;
updateHead(360);
assert.ok(headView.angle > trackedAngle, 'A short gap keeps the latest direction');
const heldAngle = headView.angle;
updateHead(410);
assert.ok(headView.angle < heldAngle && headView.angle > 0, 'Stale samples ease back to center');
headView.sample({ x: -0.2, y: 0 }, 450);
updateHead(450);
assert.ok(updateHead(500).position.x < headTracking.camera.position.x, 'Looking from the left');
headView.sample(null, 510);
for (let frame = 0; frame < 20; frame++) updateHead(510 + frame * 50);
assert.equal(headView.view, headTracking.camera, 'Loss or disabling restores the original view');

const steadyView = new AvatarHeadView();
const trackFace = (x, y, now) => {
  steadyView.sample({ x, y }, now);
  return steadyView.update(headTracking.camera, target, now, 0.065, 100);
};
trackFace(0, 0, 0);
for (const [frame, y] of [0.016, 0.015, -0.014, 0.06, -0.016, 0.014].entries()) {
  assert.equal(
    trackFace(0.005, y, (frame + 1) * 65),
    headTracking.camera,
    'Vertical jitter and one bad detection keep the front view still',
  );
}
trackFace(0, 0.05, 455);
trackFace(0, 0.05, 520);
assert.ok(steadyView.pitch > 0, 'Two consecutive higher readings raise the view');
for (let frame = 9; frame < 30; frame++) trackFace(0, 0.05, frame * 65);
const raisedPitch = steadyView.pitch;
for (let frame = 30; frame < 40; frame++) {
  trackFace(0, frame % 2 ? 0.057 : 0.043, frame * 65);
  close(steadyView.pitch, raisedPitch, 'Small fluctuations keep the raised view stable');
}
trackFace(0, -0.06, 3000);
assert.ok(steadyView.pitch < raisedPitch, 'A stale window cannot delay a new direction');

const verticalView = new AvatarHeadView();
verticalView.sample({ x: 0, y: 0.1 }, 1000);
const above = verticalView.update(headTracking.camera, target, 1000, 0.05, 100);
assert.ok(above.position.y > headTracking.camera.position.y, 'A higher face raises the view');
assert.equal(verticalView.angle, 0, 'Vertical movement does not introduce a horizontal turn');
close(above.position.distanceTo(target), headTracking.camera.position.distanceTo(target));
verticalView.sample({ x: 0, y: -0.1 }, 1050);
const below = verticalView.update(headTracking.camera, target, 1050, 0.05, 100);
assert.ok(below.position.y < headTracking.camera.position.y, 'A lower face lowers the view');

for (const [invertX, invertY] of [
  [true, false],
  [false, true],
  [true, true],
]) {
  const inverted = new AvatarHeadView();
  inverted.sample({ x: 0.1, y: 0.1 }, 1100);
  inverted.update(headTracking.camera, target, 1100, 0.05, 100, invertX, invertY);
  assert.equal(Math.sign(inverted.angle), invertX ? -1 : 1);
  assert.equal(Math.sign(inverted.pitch), invertY ? -1 : 1);

  const invertedPixy = new AvatarHeadView();
  invertedPixy.samplePixy({ pan: 6, tilt: 5, motorControlled: true }, 1100);
  invertedPixy.update(headTracking.camera, target, 1100, 0.05, 100, invertX, invertY);
  assert.equal(Math.sign(invertedPixy.angle), invertX ? -1 : 1);
  assert.equal(Math.sign(invertedPixy.pitch), invertY ? -1 : 1);
}

const settledView = new AvatarHeadView();
const settledUpdate = (now) =>
  settledView.update(headTracking.camera, target, now, 0.05, 100, true, true);
const radians = Math.PI / 180;
settledView.samplePixy({ motorControlled: true }, 1200);
settledView.sample({ x: -0.5, y: -0.2 }, 1200);
assert.equal(settledUpdate(1200), headTracking.camera, 'Wait for the first settled pair');
settledView.samplePixy(
  { motorControlled: true, pan: 4, tilt: 2, faceYaw: 6 * radians, facePitch: 3 * radians },
  1200,
);
for (let time = 1200; time <= 2800; time += 50) {
  settledView.sample({ x: -0.5, y: -0.2 }, time);
  settledView.sampleImageMotion({ yaw: -0.4, pitch: -0.1, faceYaw: 0, facePitch: 0 }, time);
  settledUpdate(time);
}
close(
  settledView.angle,
  -9 * radians,
  'The settled yaw survives a long gap and other observations',
);
close(
  settledView.pitch,
  -5 * radians,
  'The settled pitch survives a long gap and other observations',
);
settledView.samplePixy(
  { motorControlled: true, pan: 8, tilt: 4, faceYaw: 2 * radians, facePitch: radians },
  2850,
);
settledUpdate(2850);
close(settledView.angle, -9 * radians, 'Panning alone keeps the view pointed at a stationary face');
close(settledView.pitch, -5 * radians, 'Tilting alone keeps the view pointed at a stationary face');
settledView.samplePixy(null, 2900);
settledView.sampleImageMotion(null, 2900);
settledView.sample({ x: 0.1, y: 0.1 }, 2900);
settledUpdate(2900);
settledUpdate(2950);
assert.ok(
  settledView.angle < 0 && settledView.pitch < 0,
  'Inversion persists when PIXY is released',
);

const frontPixy = new AvatarHeadView();
const trackPixy = (tilt, facePitch, now) => {
  frontPixy.samplePixy({ motorControlled: true, pan: 0, tilt, faceYaw: 0, facePitch }, now);
  return frontPixy.update(headTracking.camera, target, now, 0.065, 100, true, false);
};
for (const [frame, pitch] of [0, 0.012, -0.015, 0.08, 0.007, -0.009].entries()) {
  assert.equal(
    trackPixy(0, pitch, frame * 65),
    headTracking.camera,
    'PIXY holds the front view through vertical noise and an isolated spike',
  );
}
trackPixy(0, 0.09, 390);
trackPixy(0, 0.09, 455);
assert.ok(frontPixy.pitch > 0, 'PIXY follows sustained upward movement');
for (let frame = 8; frame < 40; frame++) trackPixy(5, 0.09 - 5 * radians, frame * 65);
const fixedPitch = frontPixy.pitch;
for (let frame = 40; frame < 50; frame++) {
  trackPixy(5, 0.09 - 5 * radians + (frame % 2 ? 0.01 : -0.01), frame * 65);
  close(frontPixy.pitch, fixedPitch, 'PIXY holds the combined tilt and face angle');
}
trackPixy(5, -0.2, 3250);
trackPixy(5, -0.2, 3315);
trackPixy(5, -0.2, 3380);
assert.ok(frontPixy.pitch < 0, 'PIXY follows sustained downward movement');

const doublePixy = new AvatarHeadView();
doublePixy.samplePixy({ pan: 60, tilt: 20, motorControlled: true }, 3000);
for (let time = 3000; time <= 7000; time += 50)
  doublePixy.update(headTracking.camera, target, time, 0.05, 200);
close(doublePixy.angle, Math.PI / 2, 'Motor tracking yaw can reach ninety degrees at 200 percent');
close(
  doublePixy.pitch,
  Math.PI / 6,
  'Motor tracking pitch can reach thirty degrees at 200 percent',
);

const pixyView = new AvatarHeadView();
pixyView.sample({ x: -0.04, y: 0 }, 2000);
pixyView.samplePixy({ pan: 10, tilt: 5 }, 2000);
const motorView = pixyView.update(headTracking.camera, target, 2000, 0.05, 100);
assert.ok(motorView.position.x > headTracking.camera.position.x, 'PIXY yaw adds to face position');
assert.ok(motorView.position.y > headTracking.camera.position.y, 'PIXY tilt raises the view');
pixyView.samplePixy(null, 2010);
for (let frame = 0; frame < 5; frame++)
  pixyView.update(headTracking.camera, target, 2010 + frame * 50, 0.05, 100);
assert.ok(pixyView.angle < 0, 'Software tracking resumes when the hardware path is cleared');
const pairedMotor = new AvatarHeadView();
pairedMotor.sample({ x: -0.5, y: -0.2 }, 2400);
pairedMotor.samplePixy({ pan: 10, tilt: 5, faceYaw: 0.02, facePitch: 0.03 }, 2400);
const pairedMotorView = pairedMotor.update(headTracking.camera, target, 2400, 0.05, 100);
assert.ok(
  pairedMotorView.position.x > headTracking.camera.position.x &&
    pairedMotorView.position.y > headTracking.camera.position.y,
  'Motor-controlled views use the face sample paired with the reported motor position',
);
const stuckMotorView = new AvatarHeadView();
stuckMotorView.samplePixy({ pan: 0, tilt: 0 }, 2500);
stuckMotorView.sample({ x: 0.06, y: 0 }, 2500);
stuckMotorView.update(headTracking.camera, target, 2500, 0.05, 100);
assert.ok(stuckMotorView.angle > 0, 'A stationary driver reading does not block the face');
const centeredFace = new AvatarHeadView();
centeredFace.sample({ x: 0, y: 0 }, 2500);
centeredFace.samplePixy({ pan: 0, tilt: 0 }, 2500);
centeredFace.sampleImageMotion({ yaw: -0.2, pitch: 0.05, faceYaw: 0, facePitch: 0 }, 2500);
centeredFace.update(headTracking.camera, target, 2500, 0.05, 100);
assert.ok(centeredFace.angle < 0, 'A centered face still follows the moving camera');
assert.ok(centeredFace.pitch > 0, 'Vertical image motion also moves the view');
const firstAngle = centeredFace.angle;
centeredFace.sampleImageMotion({ yaw: -0.5, pitch: 0.05, faceYaw: 0, facePitch: 0 }, 2550);
centeredFace.update(headTracking.camera, target, 2550, 0.05, 100);
assert.ok(Math.abs(centeredFace.angle - firstAngle) <= Math.PI / 60 + 1e-6);
for (let frame = 1; frame <= 6; frame++)
  centeredFace.update(headTracking.camera, target, 2550 + frame * 50, 0.05, 100);
assert.ok(centeredFace.angle < -Math.PI / 12, 'Motor tracking can turn past the face-only limit');
const pairedImage = new AvatarHeadView();
pairedImage.sample({ x: 0.25, y: 0 }, 3000);
pairedImage.sampleImageMotion({ yaw: 0.3, pitch: 0, faceYaw: -0.3, facePitch: 0 }, 3000);
assert.equal(
  pairedImage.update(headTracking.camera, target, 3000, 0.05, 100),
  headTracking.camera,
  'A visual pose uses its own face sample',
);
pairedImage.sample({ x: 0, y: -0.1 }, 3020);
pairedImage.sampleImageMotion({ yaw: 0, pitch: 0.18, faceYaw: 0, facePitch: -0.18 }, 3020);
assert.equal(
  pairedImage.update(headTracking.camera, target, 3020, 0.05, 100),
  headTracking.camera,
  'Tilting the physical camera alone leaves a stationary person at the same viewing height',
);
pairedImage.sampleImageMotion({ yaw: 0, pitch: 0.18, faceYaw: 0, facePitch: 0.04 }, 3030);
assert.ok(
  pairedImage.update(headTracking.camera, target, 3030, 0.05, 100).position.y >
    headTracking.camera.position.y,
  'A higher person raises the view with motorized tracking too',
);
pairedImage.sampleImageMotion({ yaw: 0.5, pitch: 0.15, faceYaw: 0, facePitch: 0 }, 3050);
for (let frame = 0; frame < 5; frame++)
  pairedImage.update(headTracking.camera, target, 3050 + frame * 50, 0.05, 100);
pairedImage.sample({ x: 0, y: 0 }, 3300);
pairedImage.sampleImageMotion({ yaw: 0, pitch: 0, faceYaw: 0, facePitch: 0 }, 3300);
for (let frame = 0; frame < 24; frame++)
  pairedImage.update(headTracking.camera, target, 3300 + frame * 50, 0.05, 100);
assert.equal(pairedImage.view, headTracking.camera, 'Absolute zero brings both axes to center');

const sourceChange = new AvatarHeadView();
sourceChange.sampleImageMotion({ yaw: 0.45, pitch: 0, faceYaw: 0, facePitch: 0 }, 4000);
for (let frame = 0; frame < 20; frame++) {
  const now = 4000 + frame * 50;
  const before = sourceChange.angle;
  sourceChange.samplePixy({ pan: -28, tilt: 0 }, now);
  sourceChange.update(headTracking.camera, target, now, 0.05, 100);
  assert.ok(Math.abs(sourceChange.angle - before) <= Math.PI / 60 + 1e-6);
  if (frame === 7)
    assert.ok(sourceChange.angle > before, 'A short frame gap keeps the video reference');
}
assert.ok(sourceChange.angle < 0, 'Lost image observations eventually yield to the motor reading');

const intermittentImage = new AvatarHeadView();
const updatePixyView = (now) =>
  intermittentImage.update(headTracking.camera, target, now, 0.05, 100);
for (let now = 5000; now < 5800; now += 50) {
  intermittentImage.sample({ x: 0, y: 0 }, now);
  intermittentImage.samplePixy({ pan: 0, tilt: 0 }, now);
  intermittentImage.sampleImageMotion({ yaw: 0.4, pitch: 0.1, faceYaw: 0, facePitch: 0 }, now);
  updatePixyView(now);
}
intermittentImage.samplePixy({ pan: -10, tilt: -6 }, 5775);
updatePixyView(5775);
assert.ok(
  intermittentImage.angle > 0.38,
  'A recent image match takes priority over motor movement',
);
assert.ok(intermittentImage.pitch > 0.099);
const steadyAngle = intermittentImage.angle;
const steadyPitch = intermittentImage.pitch;
for (let now = 5800; now < 6100; now += 50) {
  intermittentImage.sample({ x: 0, y: 0 }, now);
  intermittentImage.samplePixy({ pan: 5, tilt: -2 }, now);
  intermittentImage.sampleImageMotion({ faceYaw: -0.48, facePitch: 0 }, now);
  updatePixyView(now);
}
assert.ok(
  intermittentImage.angle >= steadyAngle && intermittentImage.pitch >= steadyPitch,
  'A short gap preserves the last matched view despite disagreeing face and motor samples',
);
for (let now = 6100; now < 7100; now += 50) {
  intermittentImage.samplePixy(null, now);
  intermittentImage.sample({ x: 0.18, y: 0 }, now);
  intermittentImage.sampleImageMotion({ faceYaw: -0.24, facePitch: 0 }, now);
  updatePixyView(now);
}
const fallbackAngle = -0.24 + Math.PI / 180;
assert.ok(
  Math.abs(intermittentImage.angle - fallbackAngle) < 0.01,
  'A long gap falls back to the current face direction even if the driver has no reading',
);
assert.ok(Math.abs(intermittentImage.pitch) < 0.001, 'An expired match also releases tilt');
for (let now = 7100; now < 8100; now += 50) {
  intermittentImage.sampleImageMotion({ yaw: 0.1, pitch: 0.04, faceYaw: 0.25, facePitch: 0 }, now);
  updatePixyView(now);
}
assert.ok(intermittentImage.angle > 0.32, 'A new matching frame restores the paired view');
intermittentImage.sample(null, 8100);
intermittentImage.sampleImageMotion(null, 8100);
for (let now = 8100; now < 9100; now += 50) updatePixyView(now);
assert.equal(intermittentImage.view, headTracking.camera, 'An explicit stop clears the held pose');
assert.deepEqual(headTracking.state.capture(), baseView);
headTracking.close();

const workspace = fixture(null, 'portrait');
workspace.drag(2);
await workspace.state.flush();
const original = workspace.state.capture();
const writes = workspace.writes.length;
workspace.state.setWorkspace(true);
workspace.state.resize();
workspace.state.setWorkspace(true, true);
assert.ok(workspace.camera.position.distanceTo(workspace.controls.target) > 4);
workspace.state.setWorkspace(false);
assert.ok(workspace.state.samePose(workspace.state.capture(), original));
await workspace.state.flush();
assert.equal(workspace.writes.length, writes);
workspace.close();

const avatarSource = readFileSync(new URL('../web/avatar.js', import.meta.url), 'utf8');
const framing = avatarSource.slice(
  avatarSource.indexOf('function cameraFrame('),
  avatarSource.indexOf('function musicStatus('),
);
const body = fixture(null, 'body');
const frameCamera = runInNewContext(
  `
  const stage = { clientWidth: 640, clientHeight: 480 };
  const modelHeight = 1.6;
  const portraitFrame = null;
  ${framing}
  frameCamera;
`,
  {
    THREE,
    camera: body.camera,
    controls: body.controls,
    fitAvatarPortrait,
    PORTRAIT_DISTANCE_SCALE,
  },
);
body.state.frame = frameCamera;
body.state.reframe();
body.camera.updateMatrixWorld();
const feetY = new THREE.Vector3(0, 0, 0).project(body.camera).y;
const headY = new THREE.Vector3(0, 1.6, 0).project(body.camera).y;
assert.ok(feetY > -0.94 && feetY < -0.89);
assert.ok(headY < 0.9 && headY > 0.85);
body.close();
