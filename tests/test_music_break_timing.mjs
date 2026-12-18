import assert from 'node:assert/strict';
import { MusicAnalysis } from '../web/music-analysis.mjs';
import { MusicDance } from '../web/avatar-music.mjs';

// Exercise the real analyzer: its silence flag and energy decay must not bypass
// motion continuity when a song loses its beat or enters a silent break.
for (const fps of [30, 60, 120]) {
  for (const timing of [
    { hold: 2, fade: 1, release: 1 },
    { hold: 10, fade: 10, release: 5 },
  ]) {
    const analysis = new MusicAnalysis();
    const dance = new MusicDance();
    dance.configure({ running: true, dance: true, timing });
    const spectrum = new Float32Array(1024);
    let baseline;
    let baselineStance;
    let held;
    let faded;
    let final;
    const end = 10 + timing.hold + timing.fade * (20 / 6) + timing.release * 8;
    for (let frame = 0; frame <= Math.ceil(end * fps); frame++) {
      const time = frame / fps;
      const pulse = time < 10 && time % 0.5 < 0.08;
      spectrum.fill(pulse ? -12 : -Infinity);
      const features = analysis.updateFeatures(pulse ? 0.15 : 0, spectrum, 48000, time);
      dance.receive(features, time);
      const pose = dance.sample(time);
      const strength =
        dance.weight * Math.sqrt(dance.energy) * (0.08 + 0.92 * dance.confidence ** 2);
      if (frame === 10 * fps - 1) {
        baseline = strength;
        baselineStance = pose.lowerBody.stance;
      }
      if (frame === (10 + timing.hold / 2) * fps) {
        held = strength;
        assert.equal(features.silent, true, 'The real analyzer classifies the break as silence');
        assert.ok(features.energy < 0.01, 'Measured energy decays independently');
        assert.ok(Math.abs(dance.frequency * 60 - 120) < 2, 'The break retains dance speed');
        assert.ok(pose.lowerBody.stance > baselineStance * 0.95, 'The rendered stance stays open');
        assert.equal(pose.reason, 'Moving to the remembered tempo.');
      }
      if (frame === (10 + timing.hold + timing.fade * 2) * fps) faded = strength;
      final = pose;
    }
    assert.ok(baseline > 0.1, 'The real analyzer establishes a visible dance');
    assert.ok(held > baseline * 0.95, 'A silent break retains motion during the configured hold');
    assert.ok(faded < held * 0.3, 'Motion then weakens with the configured fade');
    assert.equal(final.rotations, null, 'A prolonged break eventually stops movement');
  }
}

console.log(
  'OK: real audio analysis respects dance hold/fade through silent breaks at 30/60/120 FPS.',
);
