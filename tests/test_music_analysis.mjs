import assert from 'node:assert/strict';
import { MusicAnalysis } from '../web/music-analysis.mjs';

const samples = new Float32Array(2048),
  spectrum = new Float32Array(1024);
function frame(analysis, time, { loud = false, hz = null } = {}) {
  samples.fill(loud ? 0.15 : 0);
  spectrum.fill(-Infinity);
  if (loud) {
    if (hz === null) spectrum.fill(-12);
    else spectrum[Math.round((hz * 2048) / 48000)] = -12;
  }
  return analysis.update(samples, spectrum, 48000, time);
}
const analysis = new MusicAnalysis();
assert.equal(frame(analysis, 0).bpm, null);
assert.equal(frame(analysis, 1 / 60).silent, true);
assert.equal(frame(analysis, 2 / 60, { loud: true }).onset, true);
assert.equal(
  frame(analysis, 3 / 60, { loud: true }).onset,
  false,
  'A held tone is not a repeated onset',
);
for (const [hz, band] of [
  [100, 'bass'],
  [1000, 'mid'],
  [5000, 'treble'],
]) {
  analysis.reset();
  const state = frame(analysis, 0, { loud: true, hz });
  assert.equal(state.bands[band], 1);
  assert.equal(
    Object.values(state.bands).reduce((a, b) => a + b),
    1,
  );
}
for (const fps of [30, 60, 120])
  for (const bpm of [90, 120, 180]) {
    analysis.reset();
    let state,
      onsets = 0;
    for (let i = 0; i < fps * 10; i++) {
      const time = i / fps,
        period = 60 / bpm;
      state = frame(analysis, time, { loud: time >= 0.5 && (time - 0.5) % period < 0.08 });
      if (state.onset) onsets++;
    }
    assert.ok(Math.abs(state.bpm - bpm) < 7, `${bpm} BPM at ${fps} FPS: ${state.bpm}`);
    assert.ok(state.confidence > 0.65);
    assert.ok(state.phase >= 0 && state.phase < 1);
    assert.ok(onsets > 10 && onsets < 31, 'One onset per pulse');
    for (let i = 0; i < fps * 3; i++) state = frame(analysis, 10 + i / fps);
    assert.equal(state.bpm, null);
    assert.equal(state.confidence, 0);
    assert.equal(state.phase, null);
    assert.ok(state.energy < 0.001, 'Movement intensity settles in silence');
  }
analysis.reset();
let narrow;
for (let i = 0; i < 600; i++)
  narrow = frame(analysis, i / 60, { loud: (i / 60) % 0.5 < 0.08, hz: 100 });
assert.ok(Math.abs(narrow.bpm - 120) < 2, 'Narrow-band bass pulses also provide onset candidates');
for (let i = 600; i < 840; i++) narrow = frame(analysis, i / 60, { loud: true, hz: 100 });
assert.equal(narrow.bpm, null, 'A sustained tone expires the previous tempo even without silence');
analysis.reset();
for (let i = 0; i < 600; i++) {
  const state = frame(analysis, i / 60, { loud: true });
  assert.equal(state.bpm, null, 'Steady energy does not imply a tempo');
}
assert.equal(frame(analysis, 20, { loud: true }).bpm, null, 'Long sampling gaps reset timing');
assert.throws(() => frame(analysis, 20), /increase/);
assert.throws(() => analysis.update([], spectrum, 48000, 21), /Invalid/);
assert.throws(() => analysis.update(samples, spectrum, 0, 21), /Invalid/);
console.log(
  'OK: local music features, frequency bands, pulse tempos, silence, held tones and sampling gaps.',
);
