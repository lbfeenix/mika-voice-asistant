import assert from 'node:assert/strict';
import { MusicDance } from '../web/avatar-music.mjs';
import { MusicDanceTurn } from '../web/music-dance-turn.mjs';

function random() {
  let seed = 71;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

const limit = Math.PI / 6;
const endpoints = [];
for (const fps of [30, 60, 120]) {
  const turn = new MusicDanceTurn(random());
  const targets = new Set();
  const holds = new Set();
  let previous = 0;
  let minimum = 0;
  let maximum = 0;
  for (let frame = 0; frame < fps * 360; frame++) {
    const angle = turn.sample(1 / fps, true);
    assert.ok(Math.abs(angle) <= limit, 'The heading stays within 30 degrees');
    assert.ok(Math.abs(angle - previous) * fps < 0.2, 'Turning remains slow without jumps');
    assert.ok(turn.hold >= 1 && turn.hold <= 5);
    assert.ok(turn.duration >= 10 && turn.duration <= 18);
    if (!targets.has(turn.target)) {
      const last = [...targets].at(-1);
      if (last !== undefined) assert.ok(last * turn.target < 0, 'Turning points alternate sides');
      targets.add(turn.target);
      holds.add(turn.hold);
    }
    minimum = Math.min(minimum, angle);
    maximum = Math.max(maximum, angle);
    previous = angle;
  }
  assert.ok(minimum < -0.2 && maximum > 0.2, 'Both sides are visited');
  assert.ok(targets.size > 10 && holds.size > 10, 'Turning points and holds vary');
  endpoints.push(previous);
  for (let frame = 0; frame < fps * 8; frame++) {
    const angle = turn.sample(1 / fps, false);
    assert.ok(Math.abs(angle) <= Math.abs(previous), 'Disabling returns toward the front');
    assert.ok(Math.abs(angle - previous) * fps < 1.1, 'Returning does not jump');
    previous = angle;
  }
  assert.equal(previous, 0);
  turn.sample(1 / fps, true);
  assert.ok(Math.abs(turn.angle) < 0.001, 'Re-enabling starts from the current heading');
  turn.reset();
  assert.equal(turn.angle, 0);
}
assert.ok(Math.max(...endpoints) - Math.min(...endpoints) < 0.04, 'FPS changes preserve timing');

const features = {
  energy: 0.6,
  silent: false,
  bands: { bass: 0.5, mid: 0.3, treble: 0.2 },
  bpm: 120,
  confidence: 0.9,
  phase: 0,
};
for (const fps of [30, 60, 120]) {
  const dance = new MusicDance();
  dance.turn = new MusicDanceTurn(random());
  dance.configure({ running: true, dance: true, randomTurning: true });
  let heldHeading;
  let resumedChange = 0;
  for (let frame = 0; frame < fps * 50; frame++) {
    const now = frame / fps;
    dance.receive({ ...features, energy: now < 10 || now >= 22 ? 0.6 : 0.025 }, now);
    const pose = dance.sample(now);
    if (frame === fps * 16) heldHeading = pose.heading;
    if (now >= 16 && now < 22) {
      assert.equal(pose.heading, heldHeading, 'Calm passages hold the heading without sliding');
      assert.ok(pose.rotations, 'Quiet dancing continues while turning is paused');
    }
    if (now >= 22) resumedChange = Math.max(resumedChange, Math.abs(pose.heading - heldHeading));
  }
  assert.ok(Math.abs(heldHeading) > 0.05, 'The calm passage preserves an existing turn');
  assert.ok(resumedChange > 0.02, 'Stronger dancing resumes turning');

  const slow = new MusicDance();
  slow.configure({ running: true, dance: true, randomTurning: true });
  for (let frame = 0; frame < fps * 20; frame++) {
    const now = frame / fps;
    slow.receive({ ...features, bpm: 45 }, now);
    assert.equal(slow.sample(now).heading, 0, 'Slow passages do not start a turn');
  }
}

const pausedTurn = new MusicDanceTurn(random());
for (let frame = 0; frame < 480; frame++) pausedTurn.sample(1 / 60, true);
const heldAngle = pausedTurn.angle;
const heldTime = pausedTurn.elapsed;
for (let frame = 0; frame < 600; frame++) pausedTurn.sample(1 / 60, true, 0);
assert.equal(pausedTurn.angle, heldAngle, 'Pausing also freezes the smoothing tail');
assert.equal(pausedTurn.elapsed, heldTime, 'Calm passages do not consume the random path');

for (const interruption of ['blocked', 'disabled', 'stale', 'turning-off']) {
  const dance = new MusicDance();
  dance.turn = new MusicDanceTurn(random());
  const settings = { running: true, dance: true, randomTurning: true };
  dance.configure(settings);
  for (let frame = 0; frame < 480; frame++) {
    const now = frame / 60;
    dance.receive(features, now);
    dance.sample(now);
  }
  const before = dance.turn.angle;
  assert.ok(Math.abs(before) > 0.05);
  if (interruption === 'disabled') dance.configure({ ...settings, dance: false });
  if (interruption === 'turning-off') dance.configure({ ...settings, randomTurning: false });
  for (let frame = 480; frame < 1080; frame++) {
    const now = frame / 60;
    if (interruption !== 'stale') dance.receive(features, now);
    const pose = dance.sample(now, { blocked: interruption === 'blocked' });
    assert.ok(Number.isFinite(pose.heading));
    if (frame === 480) assert.ok(Math.abs(pose.heading - before) < 0.02);
  }
  assert.equal(dance.turn.angle, 0, `${interruption} releases the heading`);
  dance.pause();
  assert.equal(dance.turn.angle, 0);
}

const defaultDance = new MusicDance();
defaultDance.configure({ running: true, dance: true });
for (let frame = 0; frame < 600; frame++) {
  defaultDance.receive(features, frame / 60);
  assert.equal(defaultDance.sample(frame / 60).heading, 0, 'Turning requires opt-in');
}
console.log('Music dance turning tests passed.');
