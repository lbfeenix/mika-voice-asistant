import assert from 'node:assert/strict';
import { BeatTempo } from '../web/music-tempo.mjs';
import { MusicAnalysis } from '../web/music-analysis.mjs';

for (const bpm of [90, 120, 180]) {
  const period = 60 / bpm,
    events = [];
  for (let k = 0; k < Math.floor(24 / period); k++) {
    if (![7, 15, 23, 30].includes(k))
      events.push({ time: 0.3 + k * period + Math.sin(k * 7) * 0.012, weight: 1 });
    if (k % 5 === 2) events.push({ time: 0.3 + k * period + 0.2, weight: 0.2 });
  }
  events.sort((a, b) => a.time - b.time);
  const tracker = new BeatTempo();
  let index = 0;
  for (let frame = 0; frame < 24 * 60; frame++) {
    const now = frame / 60;
    while (index < events.length && events[index].time <= now) {
      tracker.observe(events[index].time, events[index].weight);
      index++;
    }
    const state = tracker.read(now);
    if (now > 5) {
      assert.notEqual(state.bpm, null, `${bpm} BPM must not disappear on missing or extra beats`);
      assert.ok(Math.abs(state.bpm - bpm) < 4, 'Avoid half/double-tempo switching');
      assert.ok(state.confidence > 0.35);
      assert.ok(state.phase >= 0 && state.phase < 1);
    }
  }
  assert.equal(tracker.read(27).bpm, null, 'No extrapolation through a prolonged missing rhythm');
}
{
  const tracker = new BeatTempo();
  for (let i = 0; i < 24; i++) tracker.observe(i * 0.5);
  for (let i = 0; i < 24; i++) tracker.observe(12 + i * 0.4);
  assert.ok(
    Math.abs(tracker.read(21.3).bpm - 150) < 3,
    'A sustained real tempo change replaces the old grid',
  );
  tracker.observe(30);
  assert.equal(tracker.read(30).bpm, null, 'A long gap requires fresh evidence');
}
{
  const analysis = new MusicAnalysis(),
    spectrum = new Float32Array(1024);
  let locked = 0,
    coasting = 0;
  for (let i = 0; i < 20 * 60; i++) {
    const time = i / 60,
      beat = Math.floor(time / 0.5),
      age = time - beat * 0.5;
    if (time > 8.1 && time < 8.45) continue;
    spectrum.fill(-90);
    if (age < 0.07 && ![13, 23, 31].includes(beat)) spectrum.fill(-12, 2, 12);
    if (beat % 5 === 2 && age >= 0.2 && age < 0.26) spectrum.fill(-20, 400, 800);
    const state = analysis.updateFeatures(0.15, spectrum, 48000, time);
    if (time > 5) {
      assert.notEqual(
        state.bpm,
        null,
        'The full spectral analyzer retains BPM through realistic irregular onsets',
      );
      assert.ok(
        Math.abs(state.bpm - 120) < 5,
        `Expected 120 BPM at ${time}s: ${JSON.stringify(state)}`,
      );
      locked++;
    }
    if (state.tempoState === 'coasting') coasting++;
  }
  assert.ok(locked > 600);
  assert.ok(coasting > 0, 'Diagnostics distinguish confirmation from a missing estimate');
  const resumed = analysis.updateFeatures(0.15, spectrum, 48000, 22);
  assert.ok(Math.abs(resumed.bpm - 120) < 5, 'A capture gap briefly retains the last cadence');
  assert.equal(resumed.tempoState, 'coasting');
  assert.equal(resumed.phase, null, 'Fresh evidence is required to confirm the beat phase');
}
for (const offset of [0, 0.05, 0.1, 0.15, 0.2]) {
  const analysis = new MusicAnalysis(),
    spectrum = new Float32Array(1024);
  for (let frame = 0; frame < 12 * 60; frame++) {
    const time = frame / 60;
    spectrum.fill(-100);
    if (time % 0.5 < 0.07) spectrum.fill(-16, 2, 10);
    if (time >= offset && (time - offset) % (60 / 192) < 0.05) spectrum.fill(-8, 300, 900);
    const state = analysis.updateFeatures(0.15, spectrum, 48000, time);
    if (time > 6)
      assert.ok(
        Math.abs(state.bpm - 120) < 3,
        `Main 120 BPM must beat competing 192 BPM treble: ${state.bpm}`,
      );
  }
}
for (const bpm of [60, 90, 180, 200]) {
  const analysis = new MusicAnalysis(),
    spectrum = new Float32Array(1024);
  for (let frame = 0; frame < 12 * 60; frame++) {
    const time = frame / 60;
    spectrum.fill(-100);
    if (time % (60 / bpm) < 0.07) spectrum.fill(-16, 2, 10);
    const state = analysis.updateFeatures(0.15, spectrum, 48000, time);
    if (time > 6)
      assert.ok(
        Math.abs(state.bpm - bpm) < 4,
        `A real ${bpm} BPM pulse must remain valid: ${state.bpm}`,
      );
  }
}
console.log(
  'OK: stable tempo, missing/extra beats, competing treble, 60–200 BPM, jitter, gaps and real tempo changes.',
);
