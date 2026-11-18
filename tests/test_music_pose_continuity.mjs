import assert from 'node:assert/strict';
import { MusicDance } from '../web/avatar-music.mjs';

const TAU = Math.PI * 2;
const good = {
  energy: 0.6,
  rms: 0.15,
  silent: false,
  bpm: 120,
  confidence: 1,
  bands: { bass: 0.5, treble: 0.3 },
  onset: false,
};

// A beat tracker can move its grid onto an offbeat. The dancer must converge
// without stopping, reversing, or abruptly doubling its speed to catch up.
for (const fps of [30, 60, 120])
  for (const shift of [0.45, 0.55]) {
    const dance = new MusicDance();
    dance.configure({ running: true, dance: true });
    let previousSpeed = null;
    for (let i = 0; i < 12 * fps; i++) {
      const now = i / fps;
      dance.receive({ ...good, bpm: 60, phase: (now + (now >= 3 ? shift : 0)) % 1 }, now);
      const previous = dance.cycle;
      dance.sample(now);
      if (now < 3) continue;
      const speed =
        Math.atan2(Math.sin(dance.cycle - previous), Math.cos(dance.cycle - previous)) * fps;
      assert.ok(
        speed > TAU * 0.65 && speed < TAU * 1.35,
        'Beat realignment must keep the dance moving forward near its source tempo',
      );
      if (previousSpeed !== null)
        assert.ok(
          Math.abs(speed - previousSpeed) < (TAU * 2) / fps,
          'Beat corrections must change speed gradually',
        );
      previousSpeed = speed;
    }
    const expected = TAU * ((12 - 1 / fps + shift) % 1);
    const error = Math.atan2(Math.sin(expected - dance.cycle), Math.cos(expected - dance.cycle));
    assert.ok(
      Math.abs(error) < 0.08,
      'Bounded realignment must eventually reach the new beat grid',
    );
  }

// Upper-body nods follow the same beat cadence as the lower-body dance. Extra
// offbeat nods become conspicuous head shaking at ordinary music tempos.
for (const fps of [30, 60, 120])
  for (const rhythm of ['half', 'every']) {
    const dance = new MusicDance();
    dance.configure({ running: true, dance: true, rhythm });
    const heads = [],
      hips = [];
    for (let i = 0; i < 12 * fps; i++) {
      const now = i / fps;
      dance.receive({ ...good, phase: (now * 2) % 1 }, now);
      const pose = dance.sample(now);
      if (now >= 4) {
        heads.push(pose.rotations.head[0]);
        hips.push(pose.lowerBody.drop);
      }
    }
    const peaks = (values) =>
      values.slice(1, -1).filter((value, i) => value > values[i] && value >= values[i + 2]).length;
    assert.ok(
      Math.abs(peaks(heads) - peaks(hips)) <= 1,
      'Head nods must follow the chosen beat cadence without extra offbeat twitches',
    );
  }

// Smooth input must not become a stair-step amplitude when a new left/right
// pair captures its parameters. Recover head amplitude independently of its nod.
for (const fps of [30, 60, 120]) {
  const dance = new MusicDance();
  dance.configure({ running: true, dance: true, intensity: 2 });
  let previous = null,
    changes = 0;
  for (let i = 0; i < 20 * fps; i++) {
    const now = i / fps;
    dance.receive({ ...good, energy: 0.5 + 0.35 * Math.sin(now * 0.8), phase: (now * 2) % 1 }, now);
    const pose = dance.sample(now),
      pulse = (0.5 + 0.5 * Math.cos(dance.motionCycle / 2)) ** 2;
    const amplitude = pulse > 0.25 ? pose.rotations?.head[0] / pulse / 5 : null;
    if (now > 3 && amplitude !== null && previous !== null) {
      assert.ok(
        Math.abs(amplitude - previous) < 0.1 / fps,
        'A new music pair must not snap head amplitude',
      );
      changes++;
    }
    previous = amplitude;
  }
  assert.ok(changes > fps, 'Check amplitude continuity throughout many beat cycles');
}
console.log(
  'OK: beat-grid shifts preserve forward motion and gradual speed; head nods match the beat and changing music energy preserves pose continuity at 30/60/120 FPS.',
);
