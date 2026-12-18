import assert from 'node:assert/strict';
import { MusicAnalysis } from '../web/music-analysis.mjs';
import { MusicDance } from '../web/avatar-music.mjs';

function fixture(bpm) {
  const analysis = new MusicAnalysis();
  const spectrum = new Float32Array(1024);
  const frame = (time, loud) => {
    spectrum.fill(loud ? -12 : -Infinity);
    return analysis.updateFeatures(loud ? 0.15 : 0, spectrum, 48000, time);
  };
  for (let i = 0; i < 600; i++) frame(i / 60, (i / 60) % (60 / bpm) < 0.08);
  return { analysis, frame };
}

for (const bpm of [90, 120, 180]) {
  const { analysis, frame } = fixture(bpm);
  const dance = new MusicDance({ choreography: { motifs: [] } });
  dance.configure({ running: true, dance: true });
  let resumed = frame(130, true);
  assert.ok(Math.abs(resumed.bpm - bpm) < 3, 'The first returning frame retains the cadence');
  assert.equal(resumed.tempoState, 'coasting');
  assert.equal(resumed.phase, null, 'Unobserved beats must not invent a confirmed phase');
  assert.equal(resumed.onset, false, 'The sampling gap must not create an attack');
  dance.receive(resumed, 130);
  dance.sample(130);
  assert.ok(Math.abs(dance.tempoMemory.read(130).bpm - bpm) < 3);

  resumed = frame(250, true);
  assert.ok(Math.abs(resumed.bpm - bpm) < 3, 'Repeated background throttling retains cadence');
  for (let i = 1; i <= 360; i++) resumed = frame(250 + i / 60, true);
  assert.equal(resumed.bpm, null, 'A held tone cannot renew the resumed tempo forever');

  analysis.reset();
  assert.equal(frame(300, true).bpm, null, 'An explicit reset clears the saved cadence');
}

{
  const { frame } = fixture(180);
  frame(130, true);
  let state;
  for (let i = 1; i <= 120; i++) state = frame(130 + i / 60, false);
  assert.equal(state.bpm, null, 'Observed silence clears the retained tempo');
}

{
  const { frame } = fixture(180);
  frame(130, true);
  let state;
  for (let i = 1; i <= 600; i++) {
    const elapsed = i / 60;
    state = frame(130 + elapsed, elapsed % (60 / 90) < 0.08);
  }
  assert.ok(Math.abs(state.bpm - 90) < 3, 'Fresh evidence replaces the pre-pause tempo');
  assert.equal(state.tempoState, 'tracking');
}

console.log('OK: sampling gaps retain cadence, reacquire tempo and respect silence and reset.');
