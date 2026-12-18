import assert from 'node:assert/strict';
import { MusicDanceStyle } from '../web/music-dance-style.mjs';
import { MusicDance } from '../web/avatar-music.mjs';
import catalog from '../web/dance-motifs.json' with { type: 'json' };

for (const fps of [30, 60, 120]) {
  const style = new MusicDanceStyle(catalog.styles, () => 0);
  let previous = style.read();
  for (let frame = 0; frame < fps * 190; frame++) {
    const now = frame / fps;
    const current = style.update(now, { audible: true });
    assert.equal(current.id, 'balanced', 'Continuous music never triggers a style change');
    for (const name of ['arms', 'shoulders', 'torso'])
      assert.ok(Math.abs(current[name] - previous[name]) <= 0.2 / fps);
    previous = current;
  }
  assert.equal(previous.arms, 1);
  for (let frame = 0; frame < fps * 3; frame++) style.update(190 + frame / fps, { audible: false });
  assert.equal(style.update(193, { audible: true }).id, 'balanced', 'Short gaps keep the style');
  for (let frame = 0; frame < fps * 7; frame++) style.update(194 + frame / fps, { audible: false });
  assert.equal(style.read().id, 'balanced', 'Silence does not repeatedly select new styles');
  assert.equal(style.update(201, { audible: true }).id, 'arm-led');
  for (let frame = 0; frame < fps * 10; frame++) style.update(201 + frame / fps, { audible: true });
  assert.equal(style.read().arms, 1.35);
  for (let frame = 0; frame < fps * 7; frame++) style.update(211 + frame / fps, { audible: false });
  assert.equal(
    style.update(218, { audible: true }).id,
    'arm-led',
    'Early long gaps keep the style',
  );
  const elapsed = style.elapsed;
  for (let frame = 0; frame < fps * 200; frame++)
    style.update(219 + frame / fps, { audible: false, allowed: false });
  assert.equal(style.elapsed, elapsed, 'Priority actions freeze the style timer');
  assert.equal(style.update(419, { audible: true }).id, 'arm-led');
  for (let frame = 0; frame < fps * 180; frame++)
    style.update(419 + frame / fps, { audible: true });
  assert.equal(style.read().id, 'arm-led', 'An early pause is not queued for later');
  for (let frame = 0; frame < fps * 7; frame++) style.update(599 + frame / fps, { audible: false });
  assert.equal(style.update(606, { audible: true }).id, 'shoulder-led');
  style.suspend();
  assert.equal(style.update(1000, { audible: true }).id, 'shoulder-led');
  style.reset();
  assert.equal(style.read().id, 'balanced');
}

for (const settings of [{}, { profiles: [] }, { profiles: [{ id: 'only', arms: 0 }] }]) {
  const style = new MusicDanceStyle(settings);
  for (let frame = 0; frame < 2000; frame++)
    assert.ok(Number.isFinite(style.update(frame / 10, { audible: true }).arms));
}

const good = {
  energy: 0.6,
  rms: 0.15,
  silent: false,
  bpm: 120,
  confidence: 1,
  bands: { bass: 0.6, treble: 0.1 },
};
const dance = new MusicDance();
const baseline = new MusicDance({ choreography: { ...catalog, styles: {} } });
dance.style.random = () => 0;
for (const instance of [dance, baseline]) instance.configure({ running: true, dance: true });
let difference = 0;
let pose;
for (let frame = 0; frame < 207 * 30; frame++) {
  const time = frame / 30;
  const features = time >= 190 && time < 197 ? { ...good, silent: true, energy: 0, rms: 0 } : good;
  for (const instance of [dance, baseline])
    instance.receive({ ...features, phase: (time * 2) % 1 }, time);
  pose = dance.sample(time);
  const original = baseline.sample(time);
  assert.deepEqual(
    pose.lowerBody,
    original.lowerBody,
    'Styles preserve feet, hips and knee timing',
  );
  assert.deepEqual(pose.rotations.head, original.rotations.head);
  if (time < 197) assert.equal(pose.style, 'balanced');
  if (time >= 203)
    difference = Math.max(
      difference,
      Math.abs(pose.rotations.leftUpperArm[0] - original.rotations.leftUpperArm[0]),
    );
}
assert.equal(pose.style, 'arm-led');
assert.ok(difference > 0.005, 'New styles visibly change upper-body movement');
for (let frame = 0; frame < 15 * 30; frame++) {
  const time = 207 + frame / 30;
  dance.receive({ ...good, silent: true, energy: 0, rms: 0 }, time);
  dance.sample(time);
}
dance.receive({ ...good, phase: 0 }, 222);
assert.equal(
  dance.sample(222).style,
  'arm-led',
  'An early pause preserves style through pose resets',
);
dance.configure({ running: false });
assert.equal(dance.style.read().id, 'balanced', 'Explicit stop resets the session');
console.log(
  'OK: minimum style age plus long pause, no timer-only changes, smooth transitions and leg isolation.',
);
