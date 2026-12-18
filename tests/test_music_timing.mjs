import assert from 'node:assert/strict';
import { MUSIC_TIMING_DEFAULTS, musicTiming } from '../web/music-timing.mjs';
import { TempoMemory } from '../web/music-tempo-memory.mjs';
import { MusicDance } from '../web/avatar-music.mjs';

assert.equal(MUSIC_TIMING_DEFAULTS.attack, 0.5);
assert.equal(MUSIC_TIMING_DEFAULTS.release, 1);
assert.equal(musicTiming({ release: 10 }).release, 10, 'Ten-second stop times remain valid');
assert.equal(
  musicTiming({ attack: 0.3, release: 0.5 }).release,
  0.5,
  'Explicit saved timing remains unchanged',
);

const good = {
  energy: 0.6,
  rms: 0.15,
  silent: false,
  bpm: 120,
  confidence: 1,
  phase: 0,
  bands: { bass: 0.6, mid: 0.3, treble: 0.1 },
};
const lost = { ...good, bpm: null, confidence: 0, phase: null };
assert.deepEqual(
  musicTiming({ hold: -1, fade: 0, attack: NaN, release: Infinity }),
  MUSIC_TIMING_DEFAULTS,
);
const memory = new TempoMemory({ hold: 2, fade: 1 });
memory.update(good, 0);
for (let i = 1; i <= 120; i++) memory.update(lost, i / 60);
assert.equal(memory.read(2).confidence, 1, 'Configured hold retains full confidence');
for (let i = 121; i <= 180; i++) memory.update(lost, i / 60);
assert.ok(
  Math.abs(memory.read(3).confidence - 0.784) < 1e-8,
  'Configured fade controls attenuation after the hold',
);
memory.configure({ hold: 8, fade: 2 });
assert.equal(memory.read(3).bpm, 120, 'Live changes preserve the found tempo');
assert.equal(memory.read(3).confidence, 1, 'Extending the hold takes effect immediately');
memory.reset();
assert.equal(memory.holdSeconds, 8, 'Resetting a song retains the timing configuration');
memory.configure({ hold: 60, fade: 30 });
memory.update(good, 0);
for (let i = 1; i <= 80 * 60; i++) memory.update(lost, i / 60);
assert.ok(
  memory.read(80).confidence > 0.5,
  'Long holds are not cut off by the old fixed thirty-second expiry',
);
for (let i = 1; i <= 2 * 60; i++)
  memory.update({ ...lost, silent: true, rms: 0, energy: 0 }, 80 + i / 60);
assert.equal(memory.read(82).bpm, 120, 'Silence respects the configured tempo lifetime');
assert.ok(Math.abs(memory.read(82).confidence - 0.876096) < 1e-8);
memory.configure({ hold: 0, fade: 0.5 });
memory.update(good, 83);
for (let i = 1; i <= 120; i++) memory.update(lost, 83 + i / 60);
assert.equal(memory.read(85).bpm, null, 'Expiry scales with the selected hold and fade');

function start(attack) {
  const dance = new MusicDance();
  dance.configure({ running: true, dance: true, timing: { attack } });
  let pose;
  for (let i = 0; i < 18; i++) {
    const now = i / 60;
    dance.receive({ ...good, phase: (now * 2) % 1 }, now);
    pose = dance.sample(now);
  }
  return pose.lowerBody.stance;
}
assert.ok(start(0.1) > start(2) * 10, 'Configured onset time changes the actual pose ramp');
function loss(hold, fade) {
  const dance = new MusicDance();
  dance.configure({ running: true, dance: true, timing: { hold, fade } });
  let pose;
  for (let i = 0; i < 120; i++) {
    const now = i / 60;
    dance.receive({ ...good, phase: (now * 2) % 1 }, now);
    dance.sample(now);
  }
  for (let i = 0; i < 240; i++) {
    const now = 2 + i / 60;
    dance.receive(lost, now);
    pose = dance.sample(now);
  }
  return pose.lowerBody.stance;
}
assert.ok(
  loss(0, 0.5) < loss(10, 6) * 0.15,
  'Configured tempo memory controls the actual dance amplitude after loss',
);
function stop(release) {
  const dance = new MusicDance();
  dance.configure({ running: true, dance: true, timing: { release } });
  let pose;
  for (let i = 0; i < 360; i++) {
    const now = i / 60;
    dance.receive({ ...good, phase: (now * 2) % 1 }, now);
    pose = dance.sample(now);
  }
  dance.configure({ running: false, dance: true, timing: { release } });
  for (let i = 0; i < 30; i++) pose = dance.sample(6 + i / 60);
  return pose.lowerBody?.stance || 0;
}
assert.ok(
  stop(3) > stop(0.2) * 10,
  'Configured stop time changes the actual fade rather than only its label',
);
console.log(
  'OK: configurable tempo hold/fade, scaled expiry, silent breaks, motion onset/stop and preserved defaults.',
);
