import assert from 'node:assert/strict';
import { MusicDance } from '../web/avatar-music.mjs';

const features = {
  energy: 0.6,
  rms: 0.15,
  silent: false,
  bands: { bass: 0.6, mid: 0.3, treble: 0.1 },
  bpm: 120,
  phase: 0,
  onset: false,
};
// Measure body amplitude separately from the capped elbow and wrist turns.
const magnitude = (pose) =>
  Math.max(
    0,
    ...Object.entries(pose.rotations || {})
      .filter(([name]) => ['spine', 'chest', 'head'].includes(name))
      .flatMap(([, rotation]) => rotation.map(Math.abs)),
  );
function trajectory(confidence, { fps = 60, bpm = 120, intensity = 2, seconds = 10 } = {}) {
  const dance = new MusicDance();
  dance.configure({ running: true, dance: true, intensity, rhythm: 'half' });
  const frames = [];
  for (let i = 0; i < seconds * fps; i++) {
    const time = i / fps;
    dance.receive(
      {
        ...features,
        bpm,
        confidence,
        phase: bpm === null ? null : ((time * bpm) / 60) % 1,
        onset: i % Math.round(fps * 0.5) === 0,
      },
      time,
    );
    frames.push(dance.sample(time));
  }
  return { dance, frames };
}
const range = (values) => Math.max(...values) - Math.min(...values);
const strength = (frames) =>
  Math.sqrt(frames.reduce((sum, frame) => sum + magnitude(frame) ** 2, 0) / frames.length);
const series = [0, 0.3, 0.6, 1].map((confidence) => trajectory(confidence).frames.slice(-240));
for (let i = 1; i < series.length; i++) {
  assert.ok(
    strength(series[i]) > strength(series[i - 1]) * 1.3,
    'Increasing confidence visibly increases upper-body motion',
  );
  assert.ok(
    range(series[i].map((frame) => frame.lowerBody.sway)) >=
      range(series[i - 1].map((frame) => frame.lowerBody.sway)),
    'Hip sway follows confidence until it reaches its movement limit',
  );
  assert.ok(
    series[i].at(-1).lowerBody.stance > series[i - 1].at(-1).lowerBody.stance,
    'The stance also softens at low confidence',
  );
}
assert.ok(
  strength(series[0]) < strength(series[3]) * 0.12,
  'Uncertain tempo leaves only a small residual movement',
);
const missingTempo = trajectory(1, { bpm: null }).frames.slice(-240);
assert.ok(
  strength(missingTempo) < strength(series[3]) * 0.12,
  'A missing BPM cannot authorize strong movement',
);

const { dance } = trajectory(1);
let diminished;
for (let i = 0; i < 26 * 60; i++) {
  const time = 10 + i / 60;
  dance.receive({ ...features, confidence: 0, phase: (time * 2) % 1 }, time);
  diminished = dance.sample(time);
}
assert.ok(
  magnitude(diminished) < strength(series[3]) * 0.15,
  'A prolonged loss of confidence fades movement after the hold',
);
assert.ok(
  diminished.lowerBody.drop < Math.max(...series[3].map((frame) => frame.lowerBody.drop)) * 0.2,
  'Knee dips also shrink substantially when confidence is lost',
);
const low = magnitude(diminished);
dance.receive({ ...features, confidence: 1, phase: 0 }, 36);
assert.ok(
  magnitude(dance.sample(36)) - low < strength(series[3]) * 0.15,
  'Fast recovery still avoids a full-amplitude first-frame snap',
);

const depths = [];
for (const fps of [30, 60, 120]) {
  const frames = trajectory(1, { fps }).frames.slice(-4 * fps);
  const drops = frames.map((frame) => frame.lowerBody.drop),
    min = Math.min(...drops),
    depth = range(drops);
  depths.push(depth);
  assert.ok(depth > 0.008, 'The smoother squat must retain a visible vertical excursion');
  const lowTime = drops.filter((value) => value > min + depth * 0.85).length / fps;
  assert.ok(
    lowTime > 1,
    'The pelvis spends at least a quarter of each cycle near the broad bottom',
  );
  let peaks = 0;
  for (let i = 1; i < drops.length - 1; i++)
    if (drops[i] > drops[i - 1] && drops[i] >= drops[i + 1]) peaks++;
  assert.ok(
    peaks >= 3 && peaks <= 5,
    'A slow dip spans two beats rather than bouncing on every onset',
  );
  for (let i = 1; i < drops.length; i++)
    assert.ok(
      Math.abs(drops[i] - drops[i - 1]) < (depth * 6) / fps,
      'The saturated fivefold squat remains continuous between frames',
    );
}
assert.ok(
  Math.max(...depths) / Math.min(...depths) < 1.03,
  'Squat depth must remain consistent across frame rates',
);
const levels = [0.5, 1, 1.5, 2].map((intensity) => trajectory(1, { intensity }).frames.slice(-240));
for (let i = 1; i < levels.length; i++)
  assert.ok(
    strength(levels[i]) > strength(levels[i - 1]),
    'All four intensity levels progressively increase movement',
  );
for (const [index, gain] of [1, 1.5, 3, 5].entries())
  assert.ok(
    Math.abs(strength(levels[index]) / strength(levels[0]) - gain) < 0.01,
    'Dance presets apply gains of 1, 1.5, 3 and 5',
  );
const checked = new MusicDance();
checked.configure({ running: true, dance: true, intensity: 2 });
assert.equal(checked.intensity, 2);
checked.configure({ running: true, dance: true, intensity: 100 });
assert.equal(checked.intensity, 2);
for (const confidence of [0.6, 0.8, 1]) {
  const frames = trajectory(confidence).frames;
  assert.ok(
    frames[30].lowerBody.stance > frames.at(-1).lowerBody.stance * 0.8,
    'A reliable beat reaches most of its movement range within 0.5 seconds',
  );
  assert.ok(
    frames[1].lowerBody.stance < frames.at(-1).lowerBody.stance * 0.15,
    'Fast startup still fades in without a first-frame snap',
  );
}
const jittered = new MusicDance();
jittered.configure({ running: true, dance: true, intensity: 2 });
const jitteredFrames = [];
for (let i = 0; i < 6 * 60; i++) {
  const time = i / 60;
  jittered.receive(
    { ...features, confidence: 0.8 + Math.sin(i) * 0.01, phase: (time * 2) % 1 },
    time,
  );
  jitteredFrames.push(jittered.sample(time));
}
assert.ok(
  jitteredFrames[30].lowerBody.stance > jitteredFrames.at(-1).lowerBody.stance * 0.8,
  'Small high-confidence fluctuations must not disable the fast startup',
);
console.log(
  'OK: broad smooth squat bottoms, frame-rate independence, confidence-scaled motion and very lively intensity.',
);
