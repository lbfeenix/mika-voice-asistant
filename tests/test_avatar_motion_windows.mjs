import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { estimateMotionTempo } from '../web/avatar-motion-tempo.mjs';

// These features reproduce detection failures, not verified original music tempos.
const fixture = JSON.parse(
  gunzipSync(fs.readFileSync('tests/fixtures/dance-motion-features.json.gz')),
);
assert.equal(fixture.clips.length, 8);
for (const clip of fixture.clips) {
  const estimate = estimateMotionTempo(clip.signals, fixture.fps);
  assert.equal(estimate.bpm !== null, clip.expectEstimate, clip.name);
  if (!clip.expectEstimate) continue;
  assert.equal(estimate.confidence, 'low', 'Changing choreography produces tentative suggestions');
  assert.ok(estimate.candidates.includes(estimate.bpm));
  assert.ok(estimate.candidates.every((bpm) => bpm >= 30 && bpm <= 300));
}

// Smooth stochastic trajectories must not get a tempo just because they move slowly.
let seed = 9824;
const random = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
for (const smoothing of [0, 0.7, 0.95, 0.99]) {
  for (let trial = 0; trial < 12; trial++) {
    const signals = Array.from({ length: 5 }, (_, joint) => {
      const values = () => {
        let previous = 0;
        return Array.from({ length: 1800 }, () => {
          previous = previous * smoothing + (random() - 0.5) * (1 - smoothing);
          return previous;
        });
      };
      return { weight: joint < 3 ? 2 : 1, values: values(), axes: [values(), values(), values()] };
    });
    assert.equal(
      estimateMotionTempo(signals).bpm,
      null,
      `${smoothing} stochastic motion, ${trial}`,
    );
  }
}
console.log('OK: eight real dance regressions, tentative suggestions and 48 stochastic controls.');
