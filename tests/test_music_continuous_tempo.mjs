import assert from 'node:assert/strict';
import { MusicAnalysis } from '../web/music-analysis.mjs';
import { ContinuousTempo } from '../web/music-continuous-tempo.mjs';

for (const fps of [30, 60, 120])
  for (const bpm of [60, 90, 120, 150, 180, 200]) {
    const analysis = new MusicAnalysis();
    const spectrum = new Float32Array(1024);
    let onsets = 0;
    let checked = 0;
    for (let frame = 0; frame < 10 * fps; frame++) {
      const time = frame / fps;
      const pulse = Math.cos((2 * Math.PI * time * bpm) / 60);
      spectrum.fill(-100);
      spectrum.fill(20 * Math.log10(0.015 + 0.003 * pulse), 2, 12);
      const state = analysis.updateFeatures(0.08 + 0.02 * pulse, spectrum, 48000, time);
      if (state.onset) onsets++;
      if (time < 6) continue;
      assert.ok(Math.abs(state.bpm - bpm) < 4, `Smooth ${bpm} BPM at ${fps} FPS: ${state.bpm}`);
      assert.ok(state.confidence > 0.5, 'Ongoing modulation supports usable tempo confidence');
      assert.equal(state.phase, null, 'Energy maxima do not establish musical beat phase');
      assert.equal(state.phaseConfidence, 0);
      checked++;
    }
    assert.equal(onsets, 0, 'Tempo acquisition does not depend on discrete attack detection');
    assert.ok(checked > fps * 3);
    let stopped;
    spectrum.fill(-100);
    spectrum.fill(20 * Math.log10(0.015), 2, 12);
    for (let frame = 0; frame < 4 * fps; frame++)
      stopped = analysis.updateFeatures(0.08, spectrum, 48000, 10 + frame / fps);
    assert.equal(stopped.bpm, null, 'A held sound expires modulation evidence without silence');
  }

for (const type of ['constant', 'swell', 'noise']) {
  const tracker = new ContinuousTempo();
  let seed = 12345;
  for (let frame = 0; frame < 12 * 60; frame++) {
    const time = frame / 60;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const level =
      type === 'constant'
        ? 0.1
        : type === 'swell'
          ? 0.03 + time * 0.01
          : 0.03 + (seed / 2 ** 32) * 0.1;
    tracker.add(time, [level, level, level]);
    assert.equal(tracker.read(time), null, `${type} does not establish a rhythm`);
  }
}
const tracker = new ContinuousTempo();
for (let frame = 0; frame < 22 * 60; frame++) {
  const time = frame / 60;
  const bpm = time < 10 ? 120 : 150;
  const level = 0.1 + 0.03 * Math.cos((2 * Math.PI * time * bpm) / 60);
  tracker.add(time, [level, level, level]);
  const state = tracker.read(time);
  if (time > 19)
    assert.ok(
      Math.abs(state?.bpm - 150) < 4,
      'A sustained tempo change replaces the previous modulation',
    );
}
assert.equal(tracker.read(23), null, 'Stale capture cannot perpetuate tempo');
console.log(
  'OK: smooth onset-free 60–200 BPM at 30/60/120 FPS, held tones, noise, swells, stale input and tempo changes.',
);
