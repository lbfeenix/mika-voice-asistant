import assert from 'node:assert/strict';
import { MusicDance } from '../web/avatar-music.mjs';
import catalog from '../web/dance-motifs.json' with { type: 'json' };

const features = {
  energy: 0.6,
  rms: 0.15,
  silent: false,
  bpm: 120,
  confidence: 1,
  bands: { bass: 0.6, treble: 0.1 },
};

for (const fps of [30, 60, 120]) {
  for (const rhythm of ['half', 'every']) {
    const dance = new MusicDance();
    let seed = 1234;
    dance.choreography.mood.random = () => {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    const baseline = new MusicDance({ choreography: { ...catalog, expression: {} } });
    for (const instance of [dance, baseline])
      instance.configure({ running: true, dance: true, rhythm });
    const seen = new Set();
    let previous;
    let armDifference = 0;
    let counterTurns = 0;
    let forwardFrames = 0;
    let viewerFrames = 0;
    for (let frame = 0; frame < fps * 120; frame++) {
      const time = frame / fps;
      for (const instance of [dance, baseline])
        instance.receive({ ...features, phase: (time * 2) % 1 }, time);
      const pose = dance.sample(time);
      const original = baseline.sample(time);
      assert.deepEqual(pose.lowerBody, original.lowerBody, 'Expression preserves leg motion');
      assert.equal(pose.rotations.head[2], original.rotations.head[2], 'No added head tilt');
      assert.ok(pose.gaze.weight >= 0 && pose.gaze.weight <= 0.7);
      assert.ok(pose.gaze.forward >= 0 && pose.gaze.forward <= 1);
      if (frame > fps * 4) {
        if (pose.gaze.weight > 0.4) seen.add(pose.gaze.side);
        if (pose.gaze.weight < 0.01) seen.add('viewer');
        if (pose.gaze.forward > 0.95) forwardFrames++;
        if (pose.gaze.forward < 0.01 && pose.gaze.weight < 0.01) viewerFrames++;
        armDifference = Math.max(
          armDifference,
          Math.abs(pose.rotations.leftUpperArm[0] - original.rotations.leftUpperArm[0]),
        );
        if (pose.rotations.chest[1] * pose.lowerBody.twist < 0) counterTurns++;
      }
      if (previous) {
        for (const [name, rotation] of Object.entries(pose.rotations))
          for (let axis = 0; axis < 3; axis++)
            assert.ok(
              Math.abs(rotation[axis] - previous.rotations[name][axis]) < 3 / fps,
              `Expression remains smooth: ${fps} FPS, ${rhythm}, frame ${frame}, ${name}[${axis}]`,
            );
      }
      previous = pose;
    }
    assert.deepEqual(seen, new Set(['left', 'viewer', 'right']));
    assert.ok(forwardFrames > fps / 2, 'Dance holds occasional straight-ahead glances');
    assert.ok(viewerFrames > fps / 2, 'Viewer glances remain between hand glances');
    assert.ok(armDifference > 0.005, 'Arm leadership visibly changes the arm motion');
    assert.ok(counterTurns > fps * 10, 'Chest turns against the pelvis for most of the dance');
    assert.equal(dance.sample(120, { blocked: true }).gaze, undefined);
    for (let frame = 0; frame < fps * 5; frame++) {
      const time = 121 + frame / fps;
      dance.receive({ ...features, silent: true, energy: 0, rms: 0 }, time);
      previous = dance.sample(time);
    }
    assert.equal(previous.rotations, null, 'Silence releases the expression and gaze');
  }
}

console.log(
  'OK: alternating arm leadership, hand/viewer glances, counter-turn, fade and leg isolation.',
);
