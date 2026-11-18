import assert from 'node:assert/strict';
import { MusicDance } from '../web/avatar-music.mjs';

const good = {
  energy: 0.6,
  rms: 0.15,
  silent: false,
  bpm: 120,
  confidence: 1,
  bands: { bass: 0.6, mid: 0.3, treble: 0.1 },
  onset: false,
};
function motion(rhythm, fps = 60) {
  // Isolate cadence and bilateral symmetry from deliberate motif transitions.
  const dance = new MusicDance({ choreography: { motifs: [] } });
  dance.configure({ running: true, dance: true, intensity: 1.5, ...(rhythm ? { rhythm } : {}) });
  const frames = [];
  for (let i = 0; i < 12 * fps; i++) {
    const time = i / fps;
    dance.receive({ ...good, phase: (time * 2) % 1 }, time);
    frames.push(dance.sample(time));
  }
  return { dance, frames };
}
function peaks(values) {
  return values.slice(1, -1).filter((value, i) => value > values[i] && value >= values[i + 2])
    .length;
}
const original = motion(),
  slow = motion('half'),
  fast = motion('every');
for (const i of [1, 30, 120, 600])
  assert.deepEqual(original.frames[i], fast.frames[i], 'Every beat is the default style');
assert.ok(
  Math.abs(slow.dance.frequency - 2) < 0.001 && Math.abs(fast.dance.frequency - 2) < 0.001,
  'The source BPM remains unchanged for both styles',
);
for (const fps of [30, 60, 120]) {
  const half = motion('half', fps).frames.slice(4 * fps),
    every = motion('every', fps).frames.slice(4 * fps);
  const halfDips = peaks(half.map((frame) => frame.lowerBody.drop)),
    everyDips = peaks(every.map((frame) => frame.lowerBody.drop));
  const halfSwings = peaks(half.map((frame) => frame.lowerBody.sway)),
    everySwings = peaks(every.map((frame) => frame.lowerBody.sway));
  assert.ok(Math.abs(everyDips - halfDips * 2) <= 1, 'Every-beat mode doubles the squat cadence');
  assert.ok(
    Math.abs(everySwings - halfSwings * 2) <= 1,
    'Every-beat mode also doubles the lateral cadence',
  );
  const depth = (frames) =>
    Math.max(...frames.map((frame) => frame.lowerBody.drop)) -
    Math.min(...frames.map((frame) => frame.lowerBody.drop));
  assert.ok(
    Math.abs(depth(every) / depth(half) - 1) < 0.07,
    'Damping preserves the squat range at the faster cadence',
  );
  for (const [frames, offset] of [
    [half, fps],
    [every, fps / 2],
  ]) {
    // Compare opposite halves at a matching phase. Frame rates are all even.
    for (let i = fps; i < frames.length - offset; i++) {
      const a = frames[i],
        b = frames[i + offset];
      assert.ok(
        Math.abs(a.lowerBody.sway + b.lowerBody.sway) < 0.0002,
        'Both cadences preserve left/right sway symmetry',
      );
      assert.ok(Math.abs(a.lowerBody.twist + b.lowerBody.twist) < 0.0002);
      assert.ok(
        Math.abs(a.lowerBody.drop - b.lowerBody.drop) < 0.001,
        'Both cadences preserve matching squat depths',
      );
    }
  }
}
const live = slow.dance;
live.receive({ ...good, phase: 0 }, 12);
const before = live.sample(12);
live.configure({ running: true, dance: true, intensity: 1.5, rhythm: 'every' });
const after = live.sample(12);
assert.equal(after.rate, 2);
for (const bone of Object.keys(before.rotations))
  for (let axis = 0; axis < 3; axis++) {
    assert.ok(
      Math.abs(before.rotations[bone][axis] - after.rotations[bone][axis]) < 1e-10,
      'Changing style must not jump to another pose',
    );
  }
assert.ok(Math.abs(before.lowerBody.drop - after.lowerBody.drop) < 1e-10);
live.configure({ running: true, dance: true, rhythm: 'unknown' });
assert.equal(live.rhythm, 'every');
const switched = new MusicDance();
switched.configure({ running: true, dance: true, intensity: 1.5, rhythm: 'half' });
for (let i = 0; i < 15 * 60; i++) {
  const time = i / 60;
  if (i === 199)
    switched.configure({ running: true, dance: true, intensity: 1.5, rhythm: 'every' });
  switched.receive({ ...good, phase: (time * 2) % 1 }, time);
  switched.sample(time);
}
const gridError = Math.atan2(
  Math.sin((switched.cycle * 2 - switched.motionCycle) / 4),
  Math.cos((switched.cycle * 2 - switched.motionCycle) / 4),
);
assert.ok(
  Math.abs(gridError) < 0.001,
  'A mid-beat style change gradually returns to the source grid',
);
console.log(
  'OK: default every-beat style, double cadence, unchanged BPM, live switching, depth and symmetry at 30/60/120 FPS.',
);
