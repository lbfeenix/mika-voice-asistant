import assert from 'node:assert/strict';
import { MusicDance } from '../web/avatar-music.mjs';

const good = {
  energy: 0.6,
  rms: 0.15,
  silent: false,
  bpm: 120,
  confidence: 0.8,
  bands: { bass: 0.6, treble: 0.1 },
};

// Compare equal portions of the actual rendered dance response. The beginning
// and end must lose less speed and strength than the middle, for both beat loss
// and a silent break, independently of the animation frame rate.
for (const fps of [30, 60, 120]) {
  for (const silent of [false, true]) {
    const dance = new MusicDance({ choreography: { motifs: [] } });
    dance.configure({ running: true, dance: true, timing: { hold: 2, fade: 3 } });
    const samples = new Map();
    for (let frame = 0; frame <= 17 * fps; frame++) {
      const time = frame / fps;
      dance.receive(
        time <= 5
          ? good
          : { ...good, bpm: null, confidence: 0, silent, energy: silent ? 0 : good.energy },
        time,
      );
      dance.sample(time);
      for (const point of [0, 0.1, 0.45, 0.55, 0.9, 1]) {
        if (Math.abs(time - (7 + point * 10)) < 0.5 / fps) {
          samples.set(point, {
            speed: dance.frequency * 60,
            strength:
              dance.weight * Math.sqrt(dance.energy) * (0.08 + 0.92 * dance.confidence ** 2),
          });
        }
      }
    }
    for (const metric of ['speed', 'strength']) {
      const earlyLoss = samples.get(0)[metric] - samples.get(0.1)[metric];
      const middleLoss = samples.get(0.45)[metric] - samples.get(0.55)[metric];
      const lateLoss = samples.get(0.9)[metric] - samples.get(1)[metric];
      assert.ok(earlyLoss >= 0 && lateLoss >= 0, `${metric} fades monotonically`);
      assert.ok(middleLoss > earlyLoss * 2, `${metric} starts gently`);
      assert.ok(middleLoss > lateLoss * 2, `${metric} finishes gently`);
    }
  }
}

for (const fps of [30, 60, 120]) {
  for (const rhythm of ['half', 'every']) {
    for (const timing of [
      { hold: 10, fade: 6 },
      { hold: 2, fade: 1 },
    ]) {
      const dance = new MusicDance();
      dance.configure({ running: true, dance: true, rhythm, timing });
      let previous;
      let heldSpeed;
      let fadedSpeed;
      let heldStance;
      let fadedStance;
      const end = 5 + timing.hold + timing.fade * 4 + 2;
      for (let frame = 0; frame <= Math.ceil(end * fps); frame++) {
        const time = frame / fps;
        const locked = time < 5;
        const features = locked
          ? { ...good, phase: (time * 2) % 1 }
          : { ...good, bpm: 180, confidence: 0.4, phase: 0.9 };
        dance.receive(features, time);
        const pose = dance.sample(time);
        const speed = dance.frequency * 60;
        if (time >= 5 && previous) {
          assert.ok(speed <= previous.speed + 0.001, 'Uncertain tempo never accelerates the dance');
          assert.ok(speed >= 40 - 0.001, 'Movement approaches the 40 BPM floor');
          for (const [name, rotation] of Object.entries(pose.rotations))
            for (let axis = 0; axis < 3; axis++)
              assert.ok(
                Math.abs(rotation[axis] - previous.pose.rotations[name][axis]) < 3 / fps,
                'Slowing preserves continuous poses',
              );
        }
        if (Math.abs(time - (5 + timing.hold / 2)) < 0.5 / fps) {
          heldSpeed = speed;
          heldStance = pose.lowerBody.stance;
        }
        if (Math.abs(time - (5 + timing.hold + timing.fade * 2)) < 0.5 / fps) {
          fadedSpeed = speed;
          fadedStance = pose.lowerBody.stance;
        }
        assert.equal(features.bpm, locked ? 120 : 180, 'Measured BPM is unchanged');
        previous = { speed, pose };
      }
      assert.ok(Math.abs(heldSpeed - 120) < 0.01, 'Hold retains the original dance speed');
      assert.ok(fadedSpeed > 67 && fadedSpeed < 76, 'Speed follows the configured fade');
      assert.ok(fadedStance < heldStance / 3, 'Amplitude fades alongside speed');
      assert.ok(Math.abs(previous.speed - 40) < 0.1, 'Expired memory stays slow');
      const speedBeforeRecovery = previous.speed;
      for (let frame = 1; frame <= fps * 3; frame++) {
        const time = end + frame / fps;
        dance.receive({ ...good, bpm: 150, phase: ((time - end) * 2.5) % 1 }, time);
        const pose = dance.sample(time);
        const speed = dance.frequency * 60;
        if (frame === 1) {
          assert.ok(speed > speedBeforeRecovery && speed < 70, 'Recovery accelerates gradually');
          for (const [name, rotation] of Object.entries(pose.rotations))
            for (let axis = 0; axis < 3; axis++)
              assert.ok(Math.abs(rotation[axis] - previous.pose.rotations[name][axis]) < 3 / fps);
        }
        previous = { speed, pose };
      }
      assert.ok(Math.abs(previous.speed - 150) < 0.1, 'Confirmed tempo is restored');
      dance.configure({
        running: true,
        dance: true,
        rhythm,
        timing: { hold: 0, fade: 0.1 },
      });
      for (let frame = 1; frame <= fps * 4; frame++) {
        const time = end + 3 + frame / fps;
        dance.receive({ ...good, energy: 0, rms: 0, silent: true }, time);
        previous = { pose: dance.sample(time) };
      }
      assert.equal(previous.pose.rotations, null, 'Silence still stops movement');
    }
  }
}

console.log(
  'OK: tempo hold, gradual slowdown, 40 BPM expiry, smooth recovery and silence at 30/60/120 FPS.',
);
