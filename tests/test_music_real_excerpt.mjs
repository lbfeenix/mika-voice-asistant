import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BeatTempo } from '../web/music-tempo.mjs';

// Only derived attack envelopes are stored, never the recording or PCM samples.
const fixture = JSON.parse(
  fs.readFileSync(new URL('./fixtures/live-music-alok-0040-0107.json', import.meta.url)),
);
const tracker = new BeatTempo();
let checked = 0,
  target = null;
for (const [time, bass, kick, full, weight, channel] of fixture.frames) {
  tracker.frame(time, [bass, kick, full]);
  if (weight !== null) tracker.observe(time, weight, channel);
  const state = tracker.read(time);
  if (time >= 8) {
    assert.notEqual(
      state.bpm,
      null,
      `Missing estimate at source time ${time + fixture.sourceStartSeconds}`,
    );
    assert.ok(
      state.bpm >= fixture.expectedBpmRange[0] && state.bpm <= fixture.expectedBpmRange[1],
      `Unexpected ${state.bpm} BPM at ${time + fixture.sourceStartSeconds}`,
    );
    checked++;
  }
  if (Math.abs(time + fixture.sourceStartSeconds - fixture.targetSeconds) < 0.03) target = state;
}
assert.ok(checked > 400);
assert.ok(target?.confidence > 0.6);
assert.equal(target.tempoBasis, 'multiband');
console.log(
  `OK: real excerpt at ${fixture.targetSeconds}s stays near ${target.bpm.toFixed(1)} BPM instead of 192 BPM (${checked} frames).`,
);
