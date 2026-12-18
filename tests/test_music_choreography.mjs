import assert from 'node:assert/strict';
import { MusicDance } from '../web/avatar-music.mjs';
import { MusicChoreography } from '../web/music-choreography.mjs';
import catalog from '../web/dance-motifs.json' with { type: 'json' };

const good = {
  energy: 0.6,
  rms: 0.15,
  silent: false,
  bands: { bass: 0.6, mid: 0.3, treble: 0.1 },
  bpm: 120,
  confidence: 1,
  onset: false,
};
const lift = (pose) =>
  Math.max(...Object.values(pose.lowerBody?.feet || {}).map((foot) => foot.lift), 0);

for (const fps of [30, 60, 120])
  for (const rhythm of ['half', 'every']) {
    const dance = new MusicDance();
    dance.configure({ running: true, dance: true, rhythm });
    const motifs = new Set();
    const maxima = {};
    const totals = { left: 0, right: 0 };
    let previous = null;
    let changes = 0;
    for (let frame = 0; frame < 40 * fps; frame++) {
      const time = frame / fps;
      dance.receive({ ...good, phase: (time * 2) % 1 }, time);
      const pose = dance.sample(time);
      motifs.add(pose.motif);
      maxima[pose.motif] = Math.max(
        maxima[pose.motif] || 0,
        ...Object.values(pose.lowerBody.feet).map((foot) => foot.heel),
      );
      const feet = pose.lowerBody.feet;
      assert.ok(feet.left.lift === 0 || feet.right.lift === 0, 'At least one foot stays planted');
      for (const [side, foot] of Object.entries(feet)) {
        // Compare settled heel pairs after the motif's smooth entry.
        if (pose.motif === 'heel-raise' && dance.choreography.pairs > 0)
          totals[side] += foot.heel / fps;
        assert.equal(foot.lift, 0, 'The default in-place dance never lifts the whole foot');
        assert.equal(Math.abs(foot.lateral), 0, 'The default dance does not step sideways');
        assert.equal(foot.forward, 0, 'The default dance does not step forward');
        assert.ok(foot.lift >= 0 && foot.lift <= 0.07, 'Steps have bounded nonnegative clearance');
        assert.ok(
          Math.abs(foot.lateral) <= 0.105 && foot.forward <= 0.09,
          'Steps stay near the rest stance',
        );
        if (previous) {
          for (const axis of ['lift', 'lateral', 'forward'])
            assert.ok(
              Math.abs(foot[axis] - previous.lowerBody.feet[side][axis]) < 0.7 / fps,
              'Foot trajectories and motif changes remain smooth',
            );
        }
      }
      if (previous) {
        if (previous.motif !== pose.motif) {
          changes++;
          assert.ok(
            Math.abs(Math.sin(dance.motionCycle / 4)) < 0.25,
            'Motifs change at complete pair boundaries',
          );
        }
        for (const [bone, rotation] of Object.entries(pose.rotations))
          for (let axis = 0; axis < 3; axis++)
            assert.ok(
              Math.abs(rotation[axis] - previous.rotations[bone][axis]) < 3 / fps,
              'Arm and body transitions avoid sudden pose jumps',
            );
      }
      previous = pose;
    }
    assert.equal(
      motifs.size,
      catalog.motifs.length,
      'The default dance visits every configured motif',
    );
    assert.ok(changes >= 4, 'Motifs continue cycling during a longer track');
    assert.ok(
      maxima['heel-raise'] > 0.1,
      'Heel raises remain visible while full-foot lifts are disabled',
    );
    assert.ok(
      Math.abs(totals.left - totals.right) / Math.max(totals.left, totals.right) < 0.15,
      'Settled heel sequences do not favor one leg',
    );

    dance.configure({ running: true, dance: true, rhythm, timing: { hold: 0, fade: 0.1 } });
    let quiet;
    for (let frame = 0; frame < fps * 3; frame++) {
      const time = 40 + frame / fps;
      dance.receive(
        { ...good, silent: true, energy: 0, rms: 0, bpm: null, confidence: 0, phase: null },
        time,
      );
      quiet = dance.sample(time);
    }
    assert.ok(lift(quiet) < 0.0001, 'Silence lands the feet and fades the steps');
    assert.ok(
      Math.max(0, ...Object.values(quiet.lowerBody?.feet || {}).map((foot) => foot.heel)) < 0.0001,
      'Silence also fades heel raises',
    );
    assert.equal(
      dance.sample(43, { blocked: true }).rotations,
      null,
      'Priority actions receive no choreography offsets',
    );
  }

const empty = new MusicChoreography({ motifs: [] });
assert.deepEqual(
  empty.sample(1, true, Math.PI / 2, 1, 1).feet.left,
  { lateral: 0, forward: 0, lift: 0, heel: 0 },
  'An explicit empty catalog preserves the planted groove',
);
const custom = new MusicChoreography({
  pairsPerMotif: 2,
  motifs: [
    { id: 'custom', lift: 0.03 },
    { id: 'second', forward: 0.02 },
  ],
});
assert.equal(custom.sample(1, false, 0, 1, 1).id, 'custom');
custom.sample(1, true, 0, 1, 1);
assert.equal(
  custom.sample(1, true, 0, 1, 1).id,
  'second',
  'Data changes define the sequence without editing application code',
);
custom.reset();
assert.equal(custom.index, 0);

// Known speed without known beat phase must still permit a stable dance.
const unphased = new MusicDance();
unphased.configure({ running: true, dance: true });
let pose;
let unphasedHeel = 0;
for (let frame = 0; frame < 24 * 60; frame++) {
  const time = frame / 60;
  unphased.receive({ ...good, bpm: 90, confidence: 0.8, phase: null, phaseConfidence: 0 }, time);
  pose = unphased.sample(time);
  unphasedHeel = Math.max(
    unphasedHeel,
    ...Object.values(pose.lowerBody.feet).map((foot) => foot.heel),
  );
}
assert.ok(
  Math.abs(unphased.frequency - 1.5) < 0.01,
  'Tempo drives speed without inventing beat alignment',
);
assert.ok(
  unphasedHeel > 0.05,
  'Continuous tempo enables heel raises without lifting or moving the whole foot',
);
console.log(
  'OK: planted default feet, preserved alternating heels, data-driven motifs, smooth transitions, bilateral balance, silence and unphased tempo at 30/60/120 FPS.',
);
