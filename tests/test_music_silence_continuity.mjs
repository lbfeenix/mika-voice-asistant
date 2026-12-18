import assert from 'node:assert/strict';
import { MusicDance } from '../web/avatar-music.mjs';
import { TempoMemory } from '../web/music-tempo-memory.mjs';

const good = {
  energy: 0.6,
  rms: 0.15,
  silent: false,
  bpm: 120,
  confidence: 1,
  bands: { bass: 0.6, mid: 0.3, treble: 0.1 },
};
const silent = {
  ...good,
  energy: 0,
  rms: 0,
  silent: true,
  bpm: null,
  confidence: 0,
  phase: null,
  bands: { bass: 0, mid: 0, treble: 0 },
};

for (const fps of [30, 60, 120]) {
  const dance = new MusicDance();
  dance.configure({ running: true, dance: true, timing: { hold: 2, fade: 0.3, release: 0.2 } });
  let pose;
  for (let i = 0; i < 2 * fps; i++) {
    const now = i / fps;
    dance.receive({ ...good, phase: (now * 2) % 1 }, now);
    pose = dance.sample(now);
  }
  const stance = pose.lowerBody.stance;
  // Alternating capture blocks reproduce the waiting label flicker and pose
  // pumping even though the music never has a sustained silent passage.
  for (let i = 0; i < 4 * fps; i++) {
    const now = 2 + i / fps,
      gap = Math.floor(i / (fps / 10)) % 2 === 1;
    dance.receive(gap ? silent : { ...good, phase: (now * 2) % 1 }, now);
    pose = dance.sample(now);
    assert.notEqual(
      pose.reason,
      'Music movement is waiting for audible music.',
      'Short capture gaps must not flicker the waiting status',
    );
    assert.ok(dance.weight > 0.99, 'Brief silence must not alternate dance and idle');
    assert.ok(
      pose.lowerBody.stance >= stance * 0.99,
      'Brief silence must not pump confidence or dance strength',
    );
  }
  for (let i = 0; i < 2 * fps; i++) {
    const now = 6 + i / fps;
    dance.receive(silent, now);
    pose = dance.sample(now);
  }
  assert.equal(pose.reason, 'Moving to the remembered tempo.');
  assert.ok(dance.weight > 0.99, 'A musical break respects the configured hold');
  assert.ok(pose.lowerBody.stance > stance * 0.5);
  for (let i = 0; i < 3 * fps; i++) {
    const now = 8 + i / fps;
    dance.receive(silent, now);
    pose = dance.sample(now);
  }
  assert.equal(pose.rotations, null, 'Sustained silence ultimately stops the dance');
  dance.receive(good, 11);
  dance.sample(11);
  pose = dance.sample(12);
  assert.equal(
    pose.reason,
    'Music movement is waiting for audible music.',
    'The grace period must not conceal stale input',
  );
  dance.configure({ running: false });
  dance.configure({ running: true, dance: true });
  dance.receive(silent, 12.01);
  assert.equal(
    dance.sample(12.01).reason,
    'Music movement is waiting for audible music.',
    'Restarting cannot reuse a previous audible frame',
  );
}

const initialSilence = new MusicDance();
initialSilence.configure({ running: true, dance: true });
initialSilence.receive(silent, 0);
assert.equal(initialSilence.sample(0).rotations, null, 'Silence cannot start a dance');
const memory = new TempoMemory();
memory.update(good, 0);
memory.update(silent, 0.05);
assert.equal(
  memory.read(0.05).confidence,
  1,
  'A silent frame must not discard the remembered beat',
);
memory.update(silent, 0.2);
assert.equal(memory.read(0.2).quiet, false);
memory.update(silent, 0.35);
assert.equal(memory.read(0.35).quiet, true, 'Confirmed silence is reported separately');
assert.equal(memory.read(0.35).confidence, 1, 'Confirmed silence retains the configured hold');
console.log(
  'OK: brief silent capture blocks preserve dance strength at 30/60/120 FPS; sustained silence, stale input and restarts still stop movement.',
);
