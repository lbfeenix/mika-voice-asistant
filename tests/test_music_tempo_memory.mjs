import assert from 'node:assert/strict';
import { TempoMemory } from '../web/music-tempo-memory.mjs';
import { MusicDance } from '../web/avatar-music.mjs';

const good = {
  energy: 0.6,
  rms: 0.15,
  silent: false,
  bpm: 120,
  confidence: 1,
  phase: 0,
  bands: { bass: 0.6, mid: 0.3, treble: 0.1 },
  onset: false,
};
const lost = { ...good, bpm: null, confidence: 0, phase: null };

// A lower but still reliable estimate must renew the hold. An earlier confidence
// peak must not consume the grace period before the music actually loses tempo.
for (const fps of [30, 60, 120]) {
  const model = new MusicDance({ choreography: { motifs: [] } });
  model.configure({ running: true, dance: true, timing: { hold: 10, fade: 10 } });
  let baseline;
  for (let frame = 0; frame < 23 * fps; frame++) {
    const time = frame / fps;
    const features = time < 3 ? good : time < 13 ? { ...good, confidence: 0.55 } : lost;
    model.receive(features, time);
    const pose = model.sample(time);
    if (frame === 13 * fps - 1) baseline = pose.lowerBody.stance;
    if (time >= 13) {
      assert.ok(
        pose.lowerBody.stance >= baseline * 0.99,
        'The full hold begins at the last reliable frame, not the earlier confidence peak',
      );
      assert.ok(Math.abs(model.frequency * 60 - 120) < 0.01);
    }
  }
}

const memory = new TempoMemory();
for (let i = 0; i <= 120; i++) memory.update({ ...good, phase: (i / 30) % 1 }, i / 60);
for (let i = 1; i <= 180; i++) memory.update(lost, 2 + i / 60);
assert.equal(memory.read(5).bpm, 120);
assert.equal(memory.read(5).confidence, 1);
assert.equal(memory.read(5).held, true);
assert.equal(memory.read(5).phase, null, 'Extrapolation must not use uncertain beat phases');
for (let i = 181; i <= 540; i++) memory.update(lost, 2 + i / 60);
assert.equal(
  memory.read(11).confidence,
  1,
  'Nine seconds of uncertainty retain the full recent estimate',
);
for (let i = 541; i <= 1200; i++) memory.update(lost, 2 + i / 60);
assert.ok(
  Math.abs(memory.read(22).confidence - 0.5) < 1e-10,
  'Confidence fades gradually after the longer grace period',
);
for (let i = 1201; i <= 2100; i++) memory.update(lost, 2 + i / 60);
assert.equal(memory.read(37).bpm, null, 'Old tempo eventually expires without new confirmation');

memory.reset();
memory.update(good, 0);
for (let i = 1; i <= 180; i++) memory.update({ ...good, confidence: 0.6 }, i / 60);
assert.equal(
  memory.read(3).confidence,
  1,
  'A partial confidence drop also keeps the stronger recent estimate',
);
memory.reset();
memory.update(good, 0);
for (let i = 1; i <= 30; i++) memory.update({ ...lost, energy: 0.1, rms: 0.025 }, i / 60);
assert.equal(memory.read(0.5).confidence, 1, 'An audible large level drop respects the tempo hold');
for (let i = 31; i <= 150; i++) memory.update({ ...lost, energy: 0, rms: 0, silent: true }, i / 60);
memory.update(lost, 2.6);
assert.equal(memory.read(2.6).bpm, 120, 'A musical pause respects the configured tempo hold');
memory.update(good, 3);
assert.equal(memory.read(3).bpm, 120);
assert.equal(memory.read(4).bpm, null, 'Stale input is not a music continuation');

// A quieter but still audible passage must use the same timing as beat loss.
for (const fps of [30, 60, 120]) {
  for (const timing of [
    { hold: 0, fade: 0.5 },
    { hold: 2, fade: 3 },
    { hold: 10, fade: 10 },
  ]) {
    const model = new MusicDance({ choreography: { motifs: [] } });
    model.configure({ running: true, dance: true, timing });
    const end = 3 + timing.hold + timing.fade * 3;
    for (let frame = 0; frame <= Math.ceil(end * fps); frame++) {
      const time = frame / fps;
      const locked = time <= 3;
      model.receive(locked ? good : { ...lost, energy: 0.1, rms: 0.025 }, time);
      const pose = model.sample(time);
      if (locked) continue;
      const age = time - 3;
      const progress = Math.max(0, Math.min(1, (age - timing.hold) / (timing.fade * (20 / 6))));
      const expectedDecay = 1 - progress * progress * (3 - 2 * progress);
      const remembered = model.tempoMemory.read(time);
      assert.equal(remembered.quiet, false, 'Audible music does not trigger the silence bypass');
      assert.equal(remembered.bpm, 120, 'Quieter music retains the remembered tempo');
      assert.ok(Math.abs(remembered.confidence - expectedDecay) < 1e-10);
      if (age <= timing.hold) {
        assert.ok(Math.abs(model.frequency * 60 - 120) < 0.01);
        assert.ok(pose.lowerBody.stance > 0.044, 'The hold preserves dance stance');
      }
    }
    assert.ok(model.frequency * 60 < 60, 'Movement slows after the configured hold and fade');
    assert.ok(model.confidence < 0.3, 'Dance strength fades with the configured timing');
  }
}

const dance = new MusicDance();
dance.configure({ running: true, dance: true, intensity: 2 });
let pose;
for (let i = 0; i < 10 * 60; i++) {
  const time = i / 60;
  dance.receive({ ...good, phase: (time * 2) % 1 }, time);
  pose = dance.sample(time);
}
const before = pose.lowerBody.stance;
for (let i = 0; i < 9 * 60; i++) {
  const time = 10 + i / 60;
  dance.receive(lost, time);
  pose = dance.sample(time);
}
assert.ok(
  pose.lowerBody.stance > before * 0.98,
  'A short confidence dropout keeps movement strength',
);
assert.ok(
  Math.abs(dance.frequency - 2) < 0.01,
  'A dropout retains the discovered tempo instead of switching to fallback speed',
);
assert.equal(pose.reason, 'Moving to the remembered tempo.');
for (let i = 0; i < 60; i++) {
  const time = 19 + i / 60;
  dance.receive({ ...lost, energy: 0.1, rms: 0.025 }, time);
  pose = dance.sample(time);
}
assert.ok(
  pose.lowerBody.stance > before * 0.98,
  'An audible quiet passage retains the remembered beat during the hold',
);
dance.configure({ running: false, dance: true });
assert.equal(dance.tempoMemory.bpm, null, 'Stopping clears the tempo memory');

// Compare matching phases two beats apart, including deliberately one-sided
// onsets and alternating energy. One cycle samples shared left/right parameters.
// Check the underlying paired rhythm independently of choreography changes.
const symmetric = new MusicDance({ choreography: { motifs: [] } });
symmetric.configure({ running: true, dance: true, intensity: 1.5, rhythm: 'half' });
const frames = [];
for (let i = 0; i < 18 * 60; i++) {
  const time = i / 60;
  symmetric.receive(
    { ...good, energy: time % 2 < 1 ? 0.6 : 0.4, phase: (time * 2) % 1, onset: i % 120 === 0 },
    time,
  );
  frames.push(symmetric.sample(time));
}
let comparisons = 0;
for (let i = 14 * 60; i < 17 * 60; i++) {
  const a = frames[i],
    b = frames[i + 60];
  // Avoid pair boundaries: a new musical phrase may choose a new shared strength.
  if (Math.floor((i + 1) / 120) !== Math.floor((i + 61) / 120)) continue;
  for (const name of ['spine', 'chest', 'head']) {
    assert.ok(
      Math.abs(a.rotations[name][0] - b.rotations[name][0]) < 0.0002,
      `${name} forward accents repeat on both sides`,
    );
    for (const axis of [1, 2])
      assert.ok(
        Math.abs(a.rotations[name][axis] + b.rotations[name][axis]) < 0.0002,
        `${name} lateral/twist offsets mirror`,
      );
  }
  for (const side of ['left', 'right']) {
    const other = side === 'left' ? 'right' : 'left';
    for (const part of ['Shoulder', 'UpperArm', 'LowerArm']) {
      assert.ok(Math.abs(a.rotations[side + part][0] - b.rotations[other + part][0]) < 0.0002);
      for (const axis of [1, 2])
        assert.ok(
          Math.abs(a.rotations[side + part][axis] + b.rotations[other + part][axis]) < 0.0002,
          `${part} mirrors between arms`,
        );
    }
  }
  assert.ok(Math.abs(a.lowerBody.sway + b.lowerBody.sway) < 0.0002);
  assert.ok(Math.abs(a.lowerBody.twist + b.lowerBody.twist) < 0.0002);
  assert.ok(Math.abs(a.lowerBody.roll + b.lowerBody.roll) < 0.0002);
  assert.ok(
    Math.abs(a.lowerBody.drop - b.lowerBody.drop) < 0.001,
    'Left/right squat depths match after damping',
  );
  comparisons++;
}
assert.ok(comparisons > 50, 'Compare a substantial part of paired cycles');
console.log(
  'OK: tempo hold/decay, quiet and pause reset, remembered frequency, mirrored body/arms and equal squat depths.',
);
