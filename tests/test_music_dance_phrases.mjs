import assert from 'node:assert/strict';
import { MusicDance } from '../web/avatar-music.mjs';
import { MusicChoreography } from '../web/music-choreography.mjs';
import catalog from '../web/dance-motifs.json' with { type: 'json' };

const footSize = (feet) =>
  Math.max(0, ...Object.values(feet).flatMap((foot) => Object.values(foot).map(Math.abs)));
const maximum = (values) => Math.max(0, ...values);
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const stepping = { id: 'steps', lateral: 0.055, lift: 0.035, arms: 0.14, shoulders: 0.04 };

for (const fps of [30, 60, 120])
  for (const volume of [1, 0.35]) {
    const choreography = new MusicChoreography({ ...catalog, motifs: [stepping] });
    const windows = { lively: [], calm: [], recovered: [] };
    let previous = null;
    for (let frame = 0; frame < fps * 24; frame++) {
      const time = frame / fps;
      const energy = (time >= 8 && time < 16 ? 0.32 : 0.6) * volume;
      const pose = choreography.sample(
        1 / fps,
        frame > 0 && frame % fps === 0,
        ((frame % fps) / fps) * Math.PI * 2,
        0.8,
        1,
        { energy, active: true },
      );
      const window =
        time >= 4 && time < 8
          ? 'lively'
          : time >= 12 && time < 16
            ? 'calm'
            : time >= 20
              ? 'recovered'
              : null;
      if (window)
        windows[window].push({ feet: footSize(pose.feet), arms: pose.arms, passage: pose.passage });
      if (previous && time > 2) {
        assert.ok(
          Math.abs(pose.arms - previous.arms) < 0.2 / fps,
          'Passage changes ease the arm expression',
        );
        assert.ok(
          Math.abs(pose.supportWeight - previous.supportWeight) < 4.1 / fps,
          'Weight transfer changes gradually',
        );
      }
      previous = pose;
    }
    const activity = (window) => maximum(windows[window].map((pose) => pose.feet));
    const arms = (window) => mean(windows[window].map((pose) => pose.arms));
    assert.ok(
      activity('calm') < activity('lively') * 0.2,
      'A calm passage strongly reduces steps at either recording volume',
    );
    assert.ok(
      arms('calm') > arms('lively') * 0.5,
      'Calm movement retains gentle upper-body expression',
    );
    assert.ok(arms('calm') < arms('lively') * 0.75, 'Calm arms are softer than energetic arms');
    assert.ok(
      activity('recovered') > activity('lively') * 0.95,
      'Energetic music restores the full step range',
    );
  }

for (const fps of [30, 60, 120]) {
  const choreography = new MusicChoreography({ ...catalog, motifs: [stepping] });
  let minimumPassage = 1;
  for (let frame = 0; frame < fps * 12; frame++) {
    const time = frame / fps;
    const pose = choreography.sample(
      1 / fps,
      frame > 0 && frame % fps === 0,
      ((frame % fps) / fps) * Math.PI * 2,
      0.8,
      1,
      { energy: 0.6 + 0.06 * Math.sin(time * Math.PI * 4), active: true },
    );
    minimumPassage = Math.min(minimumPassage, pose.passage);
  }
  assert.ok(
    minimumPassage > 0.95,
    'Ordinary beat-level energy changes do not pump the passage style',
  );
}

for (const rhythm of ['every', 'half'])
  for (const fps of [30, 60, 120]) {
    const dance = new MusicDance({
      choreography: {
        ...catalog,
        motifs: [
          {
            ...stepping,
            patterns: [
              [1, 0, 1, 0],
              [1, 1, 0, 1],
            ],
          },
        ],
      },
    });
    dance.configure({ running: true, dance: true, rhythm });
    let moving = 0;
    let inPlace = 0;
    let lastPair = 0;
    let previousMovement = null;
    let previous = null;
    for (let frame = 0; frame < 30 * fps; frame++) {
      const time = frame / fps;
      dance.receive(
        {
          energy: 0.6,
          rms: 0.15,
          silent: false,
          bpm: 120,
          confidence: 1,
          phase: (time * 2) % 1,
          bands: { bass: 0.6, mid: 0.3, treble: 0.1 },
        },
        time,
      );
      const pose = dance.sample(time);
      const size = footSize(pose.lowerBody.feet);
      if (time > 4) {
        assert.ok(Math.abs(dance.frequency - 2) < 0.001, 'Sequence changes preserve source tempo');
        if (size === 0) {
          inPlace++;
          assert.ok(
            Math.abs(pose.rotations.leftLowerArm[1]) > 0.5,
            'In-place sections retain the dance arm pose',
          );
        } else moving++;
      }
      const pair = dance.choreography.totalPairs;
      const pattern = dance.choreography.motifs[0].patterns[dance.choreography.round % 2];
      const movement = pattern[dance.choreography.pairs];
      if (previousMovement !== null && previousMovement !== movement)
        assert.ok(
          pair !== lastPair,
          'A phrase can change only at a complete left/right pair boundary',
        );
      if (movement === 0) assert.equal(size, 0, 'In-place sections keep both feet planted');
      if (previous)
        for (const side of ['left', 'right'])
          for (const axis of ['lateral', 'lift', 'forward', 'heel'])
            assert.ok(
              Math.abs(pose.lowerBody.feet[side][axis] - previous.lowerBody.feet[side][axis]) <
                0.7 / fps,
              'Phrase boundaries preserve smooth foot trajectories',
            );
      previous = pose;
      previousMovement = movement;
      lastPair = pair;
    }
    assert.ok(
      moving > fps * 5 && inPlace > fps * 5,
      'Longer sequences contain both actual steps and substantial in-place sections',
    );
  }

const emptyPatterns = new MusicChoreography({ motifs: [{ ...stepping, patterns: [] }] });
assert.equal(
  footSize(emptyPatterns.sample(1, false, Math.PI / 2, 1, 1).feet),
  0,
  'Explicitly empty patterns disable steps without restoring defaults',
);
const disabled = new MusicChoreography({ ...catalog, passages: null, motifs: [stepping] });
assert.equal(
  disabled.sample(1, false, 0, 0.8, 1, { energy: 0.1 }).passage,
  1,
  'An explicit empty passage setting preserves the original energy response',
);
for (const fps of [30, 60, 120]) {
  const dance = new MusicDance({ choreography: { ...catalog, motifs: [stepping] } });
  dance.configure({ running: true, dance: true });
  const depths = { lively: [], calm: [], recovered: [] };
  for (let frame = 0; frame < fps * 24; frame++) {
    const time = frame / fps;
    const energy = time >= 8 && time < 16 ? 0.32 : 0.6;
    dance.receive(
      {
        energy,
        rms: energy / 4,
        silent: false,
        bpm: 120,
        confidence: 1,
        phase: (time * 2) % 1,
        bands: { bass: 0.6, mid: 0.3, treble: 0.1 },
      },
      time,
    );
    const pose = dance.sample(time);
    const window =
      time >= 4 && time < 8
        ? 'lively'
        : time >= 12 && time < 16
          ? 'calm'
          : time >= 20
            ? 'recovered'
            : null;
    if (window) depths[window].push(pose.lowerBody.drop);
    if (time > 4)
      assert.ok(
        Math.abs(dance.frequency - 2) < 0.001,
        'Calm passages retain tempo while reducing the knee movement',
      );
  }
  assert.ok(
    maximum(depths.calm) < maximum(depths.lively) * 0.65,
    'Calm passages reduce actual knee dips as well as step size',
  );
  assert.ok(
    maximum(depths.recovered) > maximum(depths.lively) * 0.95,
    'Actual knee dips recover when the energy returns',
  );
}
console.log(
  'OK: relative-volume passage changes, gentle calm arms, energetic recovery, no beat pumping, paired step/in-place phrases, tempo continuity and explicit empty data at 30/60/120 FPS.',
);
