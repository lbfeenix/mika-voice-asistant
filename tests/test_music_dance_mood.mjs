import assert from 'node:assert/strict';
import { MusicDanceMood } from '../web/music-dance-mood.mjs';
import catalog from '../web/dance-motifs.json' with { type: 'json' };

const traces = [];
for (const fps of [30, 60, 120]) {
  let seed = 1234;
  const random = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const mood = new MusicDanceMood(catalog.expression.mood, random);
  const durations = [];
  const targets = new Set();
  const trace = [];
  let previous = { hand: 0, forward: 0, smile: 0, eyes: 0 };
  let previousTarget = null;
  let smiling = 0;
  let squinting = 0;
  let closedFrames = 0;
  let closedRuns = 0;
  for (let frame = 0; frame < fps * 180; frame++) {
    const result = mood.sample(1 / fps);
    if (mood.targetId !== previousTarget) {
      targets.add(mood.targetId);
      const duration = mood.gazeDuration - mood.transition;
      const [minimum, maximum] = mood.targetId.hand === 0 ? [4, 12] : [2, 6];
      assert.ok(duration >= minimum && duration <= maximum, 'Gaze uses target-specific holds');
      durations.push(duration);
      previousTarget = mood.targetId;
    }
    for (const key of ['hand', 'forward', 'smile', 'eyes'])
      assert.ok(Math.abs(result[key] - previous[key]) < 3 / fps, `${key} blends smoothly`);
    assert.ok(result.smile >= 0 && result.smile <= 0.38);
    assert.ok(mood.faceDuration >= 4 && mood.faceDuration <= 12);
    assert.ok(result.eyes >= 0 && result.eyes <= 1);
    if (result.eyes === 1) {
      closedFrames++;
    } else if (closedFrames) {
      assert.ok(closedFrames / fps >= 2 - 1 / fps && closedFrames / fps <= 6 + 1 / fps);
      closedRuns++;
      closedFrames = 0;
    }
    if (result.smile > 0.1) smiling++;
    if (result.eyes > 0.1) squinting++;
    if (frame % fps === 0) trace.push(result);
    previous = result;
  }
  assert.equal(targets.size, 4, 'All gaze directions remain available');
  assert.ok(new Set(durations.map((duration) => duration.toFixed(1))).size > 6);
  assert.ok(smiling > fps * 5 && squinting > fps * 5, 'Facial accents recur occasionally');
  assert.ok(smiling < fps * 90, 'Smiles leave long neutral intervals');
  assert.ok(closedRuns >= 3, 'Eyes occasionally close fully for two to six seconds');
  const clock = mood.gazeTime;
  const paused = mood.sample(1, false);
  assert.equal(mood.gazeTime, clock, 'Inactive music does not advance mood clocks');
  assert.equal(paused.smile, 0);
  assert.equal(paused.eyes, 0);
  mood.reset();
  assert.deepEqual(mood.gaze, { hand: 0, forward: 0 });
  traces.push(trace);
}
for (const trace of traces.slice(1))
  for (let index = 0; index < trace.length; index++)
    for (const key of ['hand', 'forward', 'smile', 'eyes'])
      assert.ok(Math.abs(trace[index][key] - traces[0][index][key]) < 0.25);

for (const settings of [{}, { gaze: { targets: [] }, face: {}, closedEyes: {} }]) {
  const mood = new MusicDanceMood(settings);
  for (let frame = 0; frame < 1000; frame++)
    assert.deepEqual(mood.sample(0.05), { hand: 0, forward: 0, smile: 0, eyes: 0 });
}
console.log('OK: irregular held gaze, smooth facial accents, frame rates and explicit opt-out.');
