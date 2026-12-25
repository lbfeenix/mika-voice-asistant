import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { mountPixyCamera } from '../web/camera-pixy.mjs';
import readPageHtml from './page-fixture.cjs';

const dom = new JSDOM(readPageHtml(), { url: 'http://localhost', pretendToBeVisual: true });
const window = dom.window;
const { document } = window;
const el = (id) => document.getElementById(id);
let now = 0;
let nextTimer = 0;
const timers = new Map();
Object.defineProperty(window.performance, 'now', { value: () => now });
window.setTimeout = (callback, delay = 0) => {
  const id = ++nextTimer;
  timers.set(id, { callback, delay });
  return id;
};
window.clearTimeout = (id) => timers.delete(id);
async function tick(at) {
  now = at;
  const [id, timer] = timers.entries().next().value;
  timers.delete(id);
  await timer.callback();
}

const device = { pan: 10, tilt: 5, zoom: 150, mode: 'manual', motorControl: true };
const commands = [];
const reads = [];
let readError = false;
let savedCenter = null;
let saveError = false;
window.HlasSettings = {
  csrf: 'test',
  get: (name) => (name === 'cameraPixyCenter' ? savedCenter : ''),
  has: () => false,
  async savePixyCenter(center) {
    if (saveError) throw new Error('Settings unavailable.');
    savedCenter = center;
  },
};
window.fetch = async (path, options) => {
  assert.equal(options.headers['X-Local-Token'], 'test');
  if (readError) return { ok: false, json: async () => ({ error: 'Device query failed.' }) };
  if (options.method === 'POST') {
    const body = JSON.parse(options.body);
    commands.push(body);
    if ('tracking' in body) device.mode = body.tracking ? 'tracking' : 'manual';
    if ('zoom' in body) device.zoom = body.zoom;
    if ('pan' in body) Object.assign(device, body);
  } else {
    reads.push(path);
  }
  const { mode, ...position } = device;
  const result = path.endsWith('?mode=1') || options.method === 'POST' ? device : position;
  return { ok: true, json: async () => ({ ...result }) };
};
let cameraLabel = 'EMEET PIXY (328f:00c0)';
const stream = { getVideoTracks: () => [{ label: cameraLabel }] };
const notifyStream = (active) =>
  window.dispatchEvent(
    new window.CustomEvent('hlas:camera-stream', { detail: { stream, active } }),
  );
let acquisitions = 0;
let releases = 0;
mountPixyCamera(document, window, {
  windows: true,
  streams: {
    async acquire() {
      acquisitions++;
      device.zoom = 150;
      notifyStream(true);
      return {
        stream,
        release() {
          releases++;
          notifyStream(false);
        },
      };
    },
  },
});
const offsets = [];
const rotationReading = el('cameraPixyRotation');
const relativeRotation = el('cameraPixyRelativeRotation');
window.addEventListener('hlas:camera-pixy-offset', ({ detail }) => offsets.push(detail));
el('cameraPixyZoom').value = '100';
window.dispatchEvent(new window.Event('hlas:ready'));
await tick(0);
assert.equal(el('cameraPixyControls').hidden, false);
assert.equal(
  rotationReading.textContent,
  '—',
  'Without a live preview there is no rotation reading',
);
assert.deepEqual(commands, [], 'Detecting a device does not change it');

const change = (name, value) => {
  const control = el(name);
  if (typeof value === 'boolean') control.checked = value;
  else control.value = value;
  control.dispatchEvent(new window.Event('change'));
};
device.mode = 'tracking';
change('cameraPixyTracking', true);
await tick(10);
assert.equal(acquisitions, 1);
assert.deepEqual(commands, [{ tracking: false }, { zoom: 100 }], 'Mika takes over the motors');
assert.deepEqual(offsets.at(-1), { motorControlled: true });
assert.equal(rotationReading.textContent, 'Pan +10° · Tilt +5°');

const face = (at, yaw, pitch) => {
  const radians = Math.PI / 180;
  const detail = yaw === null ? null : { at, faceYaw: yaw * radians, facePitch: pitch * radians };
  window.dispatchEvent(new window.CustomEvent('hlas:camera-pixy-face', { detail }));
  return detail;
};
face(220, 8.8, 6);
const movedFace = face(250, 10, 6);
await tick(250);
reads.length = 0;
assert.deepEqual(
  commands.at(-1),
  { pan: 20, tilt: 11 },
  'One command applies the full measured angle on both axes',
);
const pairedOffset = offsets.at(-1);
assert.deepEqual(pairedOffset, {
  pan: 0,
  tilt: 0,
  faceYaw: movedFace.faceYaw,
  facePitch: movedFace.facePitch,
  motorControlled: true,
});
face(350, 6, 3);
await tick(350);
assert.deepEqual(commands.at(-1), { pan: 20, tilt: 11 });
assert.equal(offsets.at(-1), pairedOffset, 'Motor movement alone keeps the prior view');
const movingFace = face(480, 13, 8);
assert.deepEqual(
  offsets.at(-1),
  {
    pan: 0,
    tilt: 0,
    faceYaw: movingFace.faceYaw,
    facePitch: movingFace.facePitch,
    motorControlled: true,
  },
  'The face can move the avatar before the motors settle',
);
await tick(480);
assert.deepEqual(
  commands.at(-1),
  { pan: 20, tilt: 11 },
  'The motors still wait for a settled frame',
);
face(569, -18, 1);
await tick(569);
assert.deepEqual(
  commands.at(-1),
  { pan: 20, tilt: 11 },
  'The settle time allows for the full travel before accepting another correction',
);
face(590, 19, 1);
await tick(590);
assert.deepEqual(commands.at(-1), { pan: 39, tilt: 11 }, 'One settled frame sets a new target');
const steadyFace = face(1100, 1, 0);
await tick(1100);
assert.equal(
  commands.filter((command) => 'pan' in command).length,
  2,
  'No moves inside the deadband',
);
const steadyOffset = {
  pan: 29,
  tilt: 6,
  faceYaw: steadyFace.faceYaw,
  facePitch: 0,
  motorControlled: true,
};
assert.deepEqual(offsets.at(-1), steadyOffset);
face(1150, null);
await tick(1150);
assert.equal(
  commands.filter((command) => 'pan' in command).length,
  2,
  'Loss of the face stops motor commands',
);
assert.deepEqual(offsets.at(-1), steadyOffset, 'A lost face holds the last settled view');
for (let time = 1235; time < 2000; time += 85) {
  face(time, 1, 0);
  await tick(time);
}
assert.deepEqual(reads, [], 'Motor replies supply the position between mode checks');

Object.assign(device, { pan: -4, tilt: 12, mode: 'tracking', zoom: 150 });
const cameraPanel = el('cameraSettings');
const controls = el('cameraPixyControls');
controls.getClientRects = () => (cameraPanel.open ? [{}] : []);
cameraPanel.open = true;
await tick(2250);
cameraPanel.open = false;
assert.deepEqual(reads, ['/api/camera/pixy?mode=1'], 'One read refreshes mode and position');
assert.deepEqual(commands.slice(-2), [{ tracking: false }, { zoom: 100 }]);
assert.deepEqual(offsets.at(-1), steadyOffset, 'Taking over the motors waits for a new pair');
assert.equal(rotationReading.textContent, 'Pan -4° · Tilt +12°');
await tick(2450);
el('cameraPixyCenter').click();
await tick(2460);
assert.deepEqual(
  reads,
  ['/api/camera/pixy?mode=1', '/api/camera/pixy'],
  'Saving the center reads the current angles',
);
assert.deepEqual(savedCenter, { pan: -4, tilt: 12 });
assert.deepEqual(offsets.at(-1), steadyOffset);
assert.equal(rotationReading.textContent, 'Pan -4° · Tilt +12°', 'Saving preserves raw angles');
assert.equal(relativeRotation.textContent, 'Pan 0° · Tilt 0°');
assert.equal(el('cameraPixyStatus').textContent, 'Camera rotation saved as zero.');
change('cameraPixyZoom', '118');
await tick(2470);
assert.deepEqual(commands.at(-1), { zoom: 118 });
assert.equal(el('cameraPixyZoomValue').value, '118 %');
readError = true;
notifyStream(true);
await tick(2480);
assert.equal(rotationReading.textContent, '—', 'A failed device read clears the displayed angles');
assert.deepEqual(offsets.at(-1), steadyOffset, 'A failed read holds the managed view');
readError = false;

change('cameraPixyInvertX', true);
face(2880, 6, 6);
face(2905, 6, 6);
await tick(2905);
assert.deepEqual(
  commands.at(-1),
  { pan: 2, tilt: 18 },
  'Avatar inversion leaves camera pan intact',
);
face(3210, 10, 0);
face(3260, 10, 0);
await tick(3260);
assert.deepEqual(commands.at(-1), { pan: 12, tilt: 18 }, 'Use the current position again');
const fartherFace = face(3650, 14, 0);
await tick(3650);
assert.deepEqual(commands.at(-1), { pan: 26, tilt: 18 }, 'A visible face keeps steering the motor');
assert.deepEqual(offsets.at(-1), {
  pan: 16,
  tilt: 6,
  faceYaw: fartherFace.faceYaw,
  facePitch: 0,
  motorControlled: true,
});
assert.equal(relativeRotation.textContent, 'Pan +30° · Tilt +6°');
assert.equal(el('cameraPixyStatus').textContent, 'Mika is controlling PIXY.');

change('cameraPixyInvertY', true);
face(4100, 6, 6);
await tick(4100);
assert.deepEqual(
  commands.at(-1),
  { pan: 32, tilt: 24 },
  'Avatar inversion leaves camera tilt intact',
);

change('cameraPixyTracking', false);
await tick(4200);
assert.equal(releases, 1);
assert.deepEqual(commands.at(-1), { tracking: false });
assert.equal(offsets.at(-1), null);
assert.equal(el('cameraPixyCenter').disabled, true);
assert.equal(rotationReading.textContent, '—');
assert.equal(timers.size, 0);

device.mode = 'tracking';
device.motorControl = false;
const commandsBeforeOldServer = commands.length;
change('cameraPixyTracking', true);
await tick(4300);
assert.equal(device.mode, 'tracking', 'An old server keeps the existing camera mode');
assert.equal(
  commands.slice(commandsBeforeOldServer).some((command) => 'tracking' in command),
  false,
);
assert.equal(el('cameraPixyStatus').textContent, 'Restart Mika to enable PIXY motor control.');

Object.assign(device, { motorControl: true, mode: 'manual', pan: 0, tilt: 0 });
change('cameraPixyTracking', true);
await tick(4400);
const emptyFrame = (at) =>
  window.dispatchEvent(
    new window.CustomEvent('hlas:camera-pixy-face', { detail: { at, missing: true } }),
  );
const moves = () => commands.filter((command) => 'pan' in command);
const movesBeforeFace = moves().length;
emptyFrame(4450);
emptyFrame(4800);
await tick(4800);
assert.equal(
  moves().length,
  movesBeforeFace,
  'An empty preview at startup does not start a search',
);

face(4850, 10, 0);
face(4900, 10, 0);
await tick(4900);
assert.deepEqual(moves().at(-1), { pan: 10, tilt: 0 });
face(5250, 7, 0);
await tick(5250);
assert.deepEqual(moves().at(-1), { pan: 17, tilt: 0 });

face(5490, 12, 0);
emptyFrame(5540);
emptyFrame(5800);
await tick(5800);
assert.deepEqual(moves().at(-1), { pan: 17, tilt: 0 }, 'A brief miss does not move the camera');
const viewBeforeSearch = offsets.at(-1);
emptyFrame(5880);
await tick(5880);
assert.deepEqual(moves().at(-1), { pan: 23, tilt: 0 }, 'Continue in the last observed direction');
assert.equal(el('cameraPixyStatus').textContent, 'PIXY is looking for the face.');
assert.equal(offsets.at(-1), viewBeforeSearch, 'Search moves keep the last settled view');

const movesBeforeRecovery = moves().length;
face(6140, 1, 0);
await tick(6140);
assert.equal(moves().length, movesBeforeRecovery, 'A visible face immediately stops the sweep');
assert.equal(el('cameraPixyStatus').textContent, 'Mika is controlling PIXY.');
face(6200, -6, 0);
await tick(6200);
assert.deepEqual(
  moves().at(-1),
  { pan: 17, tilt: 0 },
  'Tracking can steer again after reacquiring',
);

face(6460, 0, 0);
await tick(6460);
emptyFrame(6520);
for (let time = 6820; time <= 10180; time += 280) {
  emptyFrame(time);
  await tick(time);
}
assert.deepEqual(moves().at(-1), { pan: -4, tilt: 12 }, 'Search returns toward the saved zero');
const movesAfterSearch = moves().length;
emptyFrame(10500);
await tick(10500);
assert.equal(moves().length, movesAfterSearch, 'An empty room does not trigger a second sweep');
assert.equal(el('cameraPixyStatus').textContent, 'PIXY is waiting for the face to return.');

face(10600, 0, 0);
emptyFrame(10700);
face(10800, null);
emptyFrame(11200);
emptyFrame(11600);
await tick(11600);
assert.equal(moves().length, movesAfterSearch, 'An interrupted video stream discards the search');

device.mode = null;
cameraPanel.open = true;
face(14000, 10, 0);
const viewBeforeModeGap = offsets.at(-1);
await tick(14000);
assert.equal(el('cameraPixyStatus').textContent, 'PIXY tracking state is unavailable.');
assert.equal(offsets.at(-1), viewBeforeModeGap, 'An unknown mode holds the managed view');
assert.equal(moves().length, movesAfterSearch, 'An unknown mode pauses motor commands');
device.mode = 'privacy';
await tick(16100);
cameraPanel.open = false;
assert.equal(offsets.at(-1), null, 'A confirmed exit from manual mode releases the managed view');

change('cameraPixyTracking', false);
await tick(16200);
device.mode = 'tracking';
const find = el('cameraPixyFind');
const save = el('cameraPixyCenter');
const status = el('cameraPixyStatus');
const findStates = [];
window.addEventListener('hlas:camera-pixy-find', ({ detail }) => findStates.push(detail));
const commandsBeforeFind = commands.length;
find.click();
await tick(16300);
assert.deepEqual(findStates, [true], 'Find mode starts with continuous tracking off');
assert.deepEqual(
  commands.slice(commandsBeforeFind),
  [{ tracking: false }, { zoom: 118 }],
  'Find takes over firmware tracking and restores zoom',
);
assert.equal(save.disabled, true);
emptyFrame(16510);
emptyFrame(16840);
await tick(16840);
assert.deepEqual(moves().at(-1), { pan: 2, tilt: 16 }, 'Find can scan without a prior face');
face(17100, 6, 6);
await tick(17100);
assert.deepEqual(moves().at(-1), { pan: 8, tilt: 22 }, 'Find centers both axes');
face(17200, 0, 0);
await tick(17200);
assert.equal(save.disabled, true, 'A frame captured during a move cannot finish Find');
face(17410, 0.5, 0.5);
face(17480, 0.5, 0.5);
await tick(17480);
assert.equal(save.disabled, true, 'A single evaluated centered frame does not finish Find');
face(17550, 0.5, 0.5);
await tick(17550);
assert.equal(status.textContent, 'The face is centered.');
assert.equal(save.disabled, false);
assert.deepEqual(savedCenter, { pan: -4, tilt: 12 }, 'Finding never changes the saved zero');
const movesWhenCentered = moves().length;
face(17900, 8, 8);
await tick(17900);
assert.equal(moves().length, movesWhenCentered, 'Find stops moving once it has centered a face');

saveError = true;
const originalWarn = window.console.warn;
window.console.warn = () => {};
save.click();
await tick(17950);
window.console.warn = originalWarn;
assert.equal(status.textContent, 'Could not save camera rotation.');
assert.deepEqual(savedCenter, { pan: -4, tilt: 12 }, 'A failed save preserves the old zero');
assert.equal(save.disabled, false, 'A failed save can be retried');
saveError = false;
save.click();
await tick(18000);
assert.deepEqual(savedCenter, { pan: 8, tilt: 22 });
assert.equal(status.textContent, 'Camera rotation saved as zero.');
assert.deepEqual(findStates, [true, false]);
assert.equal(el('cameraPixyTracking').checked, false);
assert.equal(timers.size, 0, 'Saving releases the one-shot camera lease');

find.click();
await tick(18100);
await tick(30100);
assert.equal(status.textContent, 'PIXY could not center a face.');
assert.deepEqual(savedCenter, { pan: 8, tilt: 22 });
assert.equal(moves().length, movesWhenCentered, 'Find never moves on stale or untrusted video');
assert.deepEqual(findStates, [true, false, true, false]);
assert.equal(timers.size, 0);

change('cameraPixyTracking', true);
await tick(30200);
find.click();
assert.equal(el('cameraPixyTracking').checked, false, 'Find pauses continuous tracking');
readError = true;
await tick(30300);
assert.equal(status.textContent, 'Device query failed.');
assert.equal(find.disabled, false, 'Find can be retried after a read error');
assert.equal(timers.size, 0);

readError = false;
let time = 31000;
for (const direction of [1, -1]) {
  Object.assign(device, savedCenter);
  change('cameraPixyTracking', true);
  await tick(time);
  time += 250;
  await tick(time);
  const firstMove = moves().length;
  time += 500;
  face(time, direction * 18.4, direction * 14.6);
  await tick(time);
  time += 500;
  face(time, direction * 0.4, direction * 0.4);
  await tick(time);
  assert.deepEqual(
    moves().slice(firstMove),
    [{ pan: savedCenter.pan + direction * 18, tilt: savedCenter.tilt + direction * 15 }],
    'A large move uses a single target rounded to device precision',
  );
  assert.equal(status.textContent, 'Mika is controlling PIXY.');
  change('cameraPixyTracking', false);
  await tick((time += 100));
}

for (const label of ['EMEET PIXY', 'EMEET STUDIO Virtual Camera']) {
  cameraLabel = label;
  change('cameraPixyTracking', true);
  await tick((time += 100));
  await tick((time += 250));
  assert.equal(device.mode, label === 'EMEET PIXY' ? 'manual' : 'tracking');
  reads.length = 0;
  const commandsBeforeIdle = commands.length;
  const idleUntil = time + 20000;
  while (time < idleUntil) {
    const { delay } = timers.values().next().value;
    assert.equal(delay, 85, 'Local tracking keeps its fast cadence');
    time += delay;
    if (device.mode === 'manual') face(time, 0, 0);
    await tick(time);
  }
  assert.equal(commands.length, commandsBeforeIdle, 'A centered face needs no commands');
  assert.deepEqual(reads, [], label);
  if (device.mode === 'manual') {
    device.pan = 20;
    face(time, 6, 0);
    await tick((time += 85));
    assert.deepEqual(reads, ['/api/camera/pixy?mode=1'], 'Refresh before moving after idle');
    assert.equal(commands.at(-1).pan, 26, 'Move from the actual motor position');
  }
  assert.ok(offsets.at(-1), 'Tracking keeps supplying the avatar with angles');
  change('cameraPixyTracking', false);
  await tick((time += 100));
}

notifyStream(true);
await tick((time += 100));
reads.length = 0;
for (let step = 0; step < 4; step++) await tick((time += 600));
assert.deepEqual(reads, [], 'A hidden preview needs no frequent readings');
await tick((time += 60000));
assert.deepEqual(reads, ['/api/camera/pixy?mode=1'], 'Recover external changes after a minute');
dom.window.close();
console.log(
  'OK: PIXY zoom restoration, tracking recovery, relative pan and tilt, and recentering.',
);
