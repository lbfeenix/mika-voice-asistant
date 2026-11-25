import assert from 'node:assert/strict';
import { MusicDanceRhythm } from '../web/music-dance-rhythm.mjs';
import { MusicDance } from '../web/avatar-music.mjs';

for (const fps of [30, 60, 120]) {
  function simulate(energyAt, random, duration = 100, clearBeatAt = () => true) {
    const rhythm = new MusicDanceRhythm(random);
    const transitions = [];
    let halfFrames = 0;
    for (let i = 0; i < duration * fps; i++) {
      const before = rhythm.rhythm;
      rhythm.sample(1 / fps, (Math.PI * 4) / fps, energyAt(i / fps), true, null, {
        clearBeat: clearBeatAt(i / fps),
      });
      if (rhythm.rhythm === 'half') halfFrames++;
      if (before !== rhythm.rhythm)
        transitions.push({ time: i / fps, rhythm: rhythm.rhythm, beat: rhythm.beats });
    }
    return { rhythm, transitions, halfFrames };
  }

  const constant = simulate(
    () => 0.6,
    () => 0.2,
  );
  assert.equal(constant.halfFrames, 0, 'Steady music usually stays on every beat');
  const quiet = simulate(
    (t) => (t < 12 ? 0.6 : 0.16),
    () => 0.2,
  );
  const quieterRecording = simulate(
    (t) => (t < 12 ? 0.15 : 0.04),
    () => 0.2,
  );
  assert.ok(quiet.halfFrames > 0, 'A sustained energy drop can select half time');
  assert.deepEqual(quiet.transitions, quieterRecording.transitions, 'Recording gain is relative');
  assert.ok(quiet.halfFrames < (fps * 100) / 3, 'Every beat remains dominant');
  for (let i = 0; i < quiet.transitions.length; i++) {
    const transition = quiet.transitions[i];
    assert.ok(transition.beat % 1 < 2.1 / fps, 'Changes land at beat boundaries');
    if (i > 0) {
      const held = transition.time - quiet.transitions[i - 1].time;
      assert.ok(held >= (transition.rhythm === 'every' ? 4 : 8) - 1 / fps - 1e-8);
    }
  }
  const never = simulate(
    (t) => (t < 12 ? 0.6 : 0.16),
    () => 0.99,
  );
  assert.equal(never.halfFrames, 0, 'Quiet passages do not force half time');
  const brief = simulate(
    (t) => (t > 15 && t < 15.25 ? 0.16 : 0.6),
    () => 0.2,
  );
  assert.equal(brief.halfFrames, 0, 'A brief dip does not select a slower phrase');
  const rising = simulate(
    (t) => (t < 12 || t >= 17 ? 0.6 : 0.16),
    () => 0.2,
    25,
  );
  assert.equal(rising.transitions[0].rhythm, 'half');
  assert.equal(rising.transitions[1].rhythm, 'every');
  assert.ok(
    rising.transitions[1].time - rising.transitions[0].time < 3.5,
    'Returning energy brings every-beat dancing back before the full eight beats',
  );
  const variation = simulate(
    () => 0.6,
    () => 0,
  );
  assert.equal(variation.halfFrames, 0, 'Randomness never slows steady energetic beats');
  const beatless = simulate(
    () => 0.16,
    () => 0.2,
    100,
    () => false,
  );
  assert.ok(beatless.halfFrames > fps * 40, 'Calm beatless music uses half time more often');
  assert.deepEqual(
    beatless.transitions.map((item) => item.rhythm),
    ['half'],
    'One long calm passage keeps half time without periodic full-time interruptions',
  );
  const fluctuating = simulate(
    (t) => (t > 40 && t < 40.3 ? 0.65 : 0.16 + 0.02 * Math.sin(t * 0.8)),
    () => 0.2,
    180,
    () => false,
  );
  assert.deepEqual(
    fluctuating.transitions.map((item) => item.rhythm),
    ['half'],
    'Small fluctuations and a short swell do not interrupt a three-minute calm passage',
  );
  const changedPassage = simulate(
    (t) => (t < 40 ? 0.16 : 0.4),
    () => 0.2,
    50,
    () => false,
  );
  assert.deepEqual(
    changedPassage.transitions.map((item) => item.rhythm),
    ['half', 'every'],
    'A sustained significant energy change ends the held beatless phrase',
  );
  assert.ok(
    changedPassage.transitions[1].time > 41.5 && changedPassage.transitions[1].time < 44,
    'Energy changes must persist before they release the held rhythm',
  );
  const returningBeat = simulate(
    () => 0.16,
    () => 0.2,
    20,
    (t) => t >= 6.25,
  );
  assert.equal(returningBeat.transitions[0].rhythm, 'half');
  assert.equal(returningBeat.transitions[1].rhythm, 'every');
  assert.ok(
    Math.abs(returningBeat.transitions[1].time - 6.25) <= 1 / fps,
    'A returning strong beat immediately ends half time, even mid-phrase',
  );

  const rhythm = quiet.rhythm;
  const snapshot = JSON.stringify(rhythm);
  for (let i = 0; i < fps * 10; i++) rhythm.sample(1 / fps, 1, 0.8, false);
  assert.equal(JSON.stringify(rhythm), snapshot, 'Suspended input cannot select or age phrases');
  rhythm.reset();
  assert.equal(rhythm.rhythm, 'every');

  const aligned = new MusicDanceRhythm(() => 0);
  for (let i = 0; i < fps * 30; i++) {
    const time = i / fps;
    const phase = (0.37 + time * 2) % 1;
    const before = aligned.rhythm;
    aligned.sample(
      1 / fps,
      (Math.PI * 4) / fps,
      time < 8 ? 0.6 : 0.16,
      time < 4 || time > 5.3,
      phase,
    );
    if (before !== aligned.rhythm)
      assert.ok(phase < 2.1 / fps, 'Resuming decisions preserves source beat alignment');
  }

  // Exercise real phase integration, cadence changes, and pose continuity together.
  const dance = new MusicDance({ choreography: { motifs: [] }, random: () => 0.2 });
  dance.configure({ running: true, dance: true, rhythm: 'auto' });
  let previous = null;
  let changes = 0;
  let lastRate = 2;
  for (let i = 0; i < fps * 40; i++) {
    const time = i / fps;
    dance.receive(
      {
        energy: time < 12 || time > 20 ? 0.6 : 0.16,
        silent: false,
        bpm: 120,
        confidence: 1,
        phase: (time * 2) % 1,
        bands: { bass: 0.6, mid: 0.3, treble: 0.1 },
      },
      time,
    );
    const frame = dance.sample(time);
    if (frame.rate !== lastRate && frame.rotations && previous?.rotations) {
      changes++;
      for (const bone of Object.keys(frame.rotations))
        for (let axis = 0; axis < 3; axis++)
          assert.ok(
            Math.abs(frame.rotations[bone][axis] - previous.rotations[bone][axis]) < 0.18,
            'Automatic transitions preserve continuous poses',
          );
    }
    lastRate = frame.rate;
    previous = frame;
  }
  assert.ok(changes >= 2, 'Automatic dance enters and leaves a half-time phrase');
  assert.equal(dance.rhythm, 'auto', 'The saved preference stays automatic');
  assert.ok(Math.abs(dance.frequency - 2) < 0.001, 'Source BPM remains unchanged');
  dance.configure({ running: true, dance: true, rhythm: 'half' });
  assert.equal(dance.effectiveRhythm, 'half');
  dance.configure({ running: true, dance: true, rhythm: 'auto' });
  assert.equal(dance.effectiveRhythm, 'every');
  dance.configure();
  assert.equal(dance.automaticRhythm.beats, 0);

  const breakDance = new MusicDance({ choreography: { motifs: [] }, random: () => 0.2 });
  breakDance.configure({ running: true, dance: true, rhythm: 'auto' });
  let beatlessHalfFrames = 0;
  for (let i = 0; i < fps * 100; i++) {
    const time = i / fps;
    const hasBeat = time < 12 || time >= 94;
    breakDance.receive(
      {
        energy: hasBeat ? 0.6 : 0.16,
        silent: false,
        bpm: hasBeat ? 160 : null,
        confidence: hasBeat ? 1 : 0,
        phase: hasBeat ? ((time * 160) / 60) % 1 : null,
        bands: { bass: 0.4, mid: 0.4, treble: 0.2 },
      },
      time,
    );
    const frame = breakDance.sample(time);
    if (!hasBeat) {
      if (beatlessHalfFrames > 0)
        assert.equal(
          frame.rate,
          1,
          'The real adapter holds half time throughout a long beatless break',
        );
      if (frame.rate === 1) beatlessHalfFrames++;
    }
    if (hasBeat) assert.equal(frame.rate, 2, 'Intense beats never use half-time movement');
  }
  assert.ok(
    beatlessHalfFrames > fps * 4,
    'The real dance adapter selects half time while tempo is only remembered',
  );
  for (let i = 0; i < fps * 3; i++) breakDance.sample(101 + i / fps);
  assert.equal(
    breakDance.automaticRhythm.beats,
    0,
    'A capture and sampling gap resets automatic phrases',
  );
}

console.log(
  'OK: full-time energetic beats, calm and beatless half time without repeated switching, immediate beat recovery and continuous poses at 30/60/120 FPS.',
);
