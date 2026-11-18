import assert from 'node:assert/strict';
import { MusicDance } from '../web/avatar-music.mjs';
import { MusicDancePhrasing } from '../web/music-dance-phrasing.mjs';
import catalog from '../web/dance-motifs.json' with { type: 'json' };

const good = {
  energy: 0.6,
  rms: 0.15,
  silent: false,
  bpm: 120,
  confidence: 1,
  bands: { bass: 0.6, treble: 0.1 },
};

for (const fps of [30, 60, 120]) {
  for (const rhythm of ['every', 'half']) {
    const dance = new MusicDance();
    const baseline = new MusicDance({ choreography: { ...catalog, phrasing: {} } });
    for (const instance of [dance, baseline]) {
      let seed = 1234;
      instance.choreography.mood.random = () => {
        seed = (1664525 * seed + 1013904223) >>> 0;
        return seed / 2 ** 32;
      };
      instance.configure({ running: true, dance: true, rhythm });
    }
    const responseSides = new Set();
    let previous;
    let holdRuns = 0;
    let holdFrames = 0;
    let heldMotion = 0;
    let originalMotion = 0;
    let observedResponse = 0;
    for (let frame = 0; frame < fps * 48; frame++) {
      const time = frame / fps;
      for (const instance of [dance, baseline])
        instance.receive({ ...good, phase: (time * 2) % 1 }, time);
      const pose = dance.sample(time);
      const original = baseline.sample(time);
      const phrase = pose.phrasing;
      assert.deepEqual(pose.lowerBody, original.lowerBody, 'Feet, hips and knees keep dancing');
      assert.deepEqual(
        pose.rotations.head,
        original.rotations.head,
        'Phrases do not add head motion',
      );
      assert.deepEqual(pose.gaze, original.gaze, 'Gaze remains independent');
      if (phrase.responsePulse > 0.03) {
        responseSides.add(phrase.responseSide);
        observedResponse = Math.max(
          observedResponse,
          Math.abs(
            pose.rotations[phrase.responseSide + 'Shoulder'][0] -
              original.rotations[phrase.responseSide + 'Shoulder'][0],
          ),
        );
      }
      if (phrase.holdWeight > 0.001) {
        if (!holdFrames) holdRuns++;
        holdFrames++;
      } else if (holdFrames) {
        assert.ok(holdFrames <= fps * 0.5 + 2, 'A hold lasts at most one beat at 120 BPM');
        holdFrames = 0;
      }
      if (previous) {
        for (const [name, rotation] of Object.entries(pose.rotations))
          for (let axis = 0; axis < 3; axis++)
            assert.ok(
              Math.abs(rotation[axis] - previous.pose.rotations[name][axis]) < 3 / fps,
              `Smooth phrase entry and release: ${fps}, ${rhythm}, ${frame}, ${name}[${axis}]`,
            );
        if (phrase.holdWeight > 0.999 && previous.pose.phrasing.holdWeight > 0.999) {
          heldMotion += Math.abs(pose.rotations.spine[2] - previous.pose.rotations.spine[2]);
          originalMotion += Math.abs(
            original.rotations.spine[2] - previous.original.rotations.spine[2],
          );
        }
      }
      previous = { pose, original };
    }
    assert.deepEqual(responseSides, new Set(['right', 'left']), 'Both sides call and answer');
    assert.ok(observedResponse > 0.02, 'Responses add a visible shoulder accent');
    assert.ok(holdRuns >= 1, 'Occasional holds occur in both rhythm modes');
    assert.ok(
      originalMotion > 0.01 && heldMotion < originalMotion * 0.15,
      'Trunk settles during holds',
    );
    assert.equal(dance.sample(48, { blocked: true }).rotations, null);
    assert.equal(dance.phrasing.held, null, 'Priority actions release captured poses');
    dance.pause();
    assert.deepEqual(dance.phrasing.offsets, {}, 'Pause clears phrase corrections');
  }
}

for (const features of [
  { ...good, energy: 0.02 },
  { ...good, confidence: 0.4 },
]) {
  const dance = new MusicDance();
  dance.configure({ running: true, dance: true });
  for (let frame = 0; frame < 24 * 60; frame++) {
    const time = frame / 60;
    dance.receive({ ...features, phase: (time * 2) % 1 }, time);
    const pose = dance.sample(time);
    assert.equal(pose.phrasing.responsePulse, 0, 'Weak or uncertain music keeps the base groove');
    assert.equal(pose.phrasing.holdWeight, 0, 'Weak or uncertain music starts no holds');
  }
}

// Isolate scheduling from musical analysis: the answer repeats the same double
// accent on the opposite side with the catalog's chosen amplitude change.
const phrasing = new MusicDancePhrasing();
const sample = (pairs, active = true) => {
  const rotations = {
    spine: [0, 0, 0],
    chest: [0, 0, 0],
    leftShoulder: [0, 0, 0],
    rightShoulder: [0, 0, 0],
    leftUpperArm: [0, 0, 0],
    rightUpperArm: [0, 0, 0],
  };
  return phrasing.apply(rotations, {
    phase: pairs * Math.PI * 2,
    amount: 1,
    active,
    beatsPerPair: 2,
    dt: 1 / 60,
  });
};
for (let frame = 0; frame < 180; frame++) sample(0);
const call = sample(4.25);
const answer = sample(5.25);
assert.equal(call.responseSide, 'right');
assert.equal(answer.responseSide, 'left');
assert.ok(Math.abs(answer.responsePulse / call.responsePulse - 1.15) < 0.001);
assert.equal(sample(6.25).responsePulse, 0, 'The phrase leaves room for ordinary dancing');
phrasing.reset();
assert.equal(sample(4.25, false).responsePulse, 0, 'Weak or uncertain music adds no response');
assert.equal(sample(10.25, false).holdWeight, 0, 'Weak or uncertain music starts no hold');

for (const settings of [{}, null, { response: { everyPairs: 0 }, hold: { everyPairs: 0 } }]) {
  const disabled = new MusicDancePhrasing(settings);
  const rotations = { chest: [0.1, 0.2, 0.3] };
  const original = structuredClone(rotations);
  const result = disabled.apply(rotations, {
    phase: Math.PI * 2 * 10.25,
    amount: 1,
    active: true,
    beatsPerPair: 2,
    dt: 1 / 60,
  });
  assert.deepEqual(rotations, original, 'Empty settings preserve the original dance');
  assert.equal(result.holdWeight, 0);
  assert.equal(result.responsePulse, 0);
}

console.log(
  'OK: mirrored call/answer, one-beat upper-body holds, continuing legs, smooth release and opt-out.',
);
