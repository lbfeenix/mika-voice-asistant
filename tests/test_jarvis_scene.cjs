const assert = require('node:assert/strict');
const {
  JarvisScene,
  JarvisGlow,
  angularNoise,
  ringWave,
  rotationMatrix,
  transform,
  project,
  occlusionRadius,
} = require('../web/jarvis-scene.js');

let seed = 42;
const scene = new JarvisScene(() => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
});
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const profile = (blend) =>
  Array.from({ length: 2048 }, (_, index) => ringWave((index / 2048) * Math.PI * 2, 0.8, 0, blend));
const peaks = (values) =>
  values.filter(
    (value, index) =>
      value > values[(index + values.length - 1) % values.length] &&
      value > values[(index + 1) % values.length],
  ).length;
assert.ok(
  peaks(profile(1)) > peaks(profile(0)) * 6,
  'Speech creates many short waves around the circumference',
);
assert.ok(
  [...profile(0), ...profile(1)].every((value) => Math.abs(value) <= 0.96),
  'Higher spatial frequency preserves the amplitude bound',
);
near(angularNoise(0, 0.3, 42), angularNoise(Math.PI * 2, 0.3, 42));
assert.equal(
  angularNoise(0.7, 0.3, 42),
  angularNoise(0.7, 0.3, 42),
  'Noise is stable within a frame',
);
const noiseSamples = Array.from({ length: 120 }, (_, index) =>
  angularNoise((index / 120) * Math.PI * 2, 0.3, 42),
);
assert.ok(noiseSamples.every((value) => Number.isFinite(value) && Math.abs(value) <= 1));
assert.notDeepEqual(
  noiseSamples,
  noiseSamples.map((_, index) => angularNoise((index / 120) * Math.PI * 2, 0.5, 42)),
  'Local shocks evolve over time',
);
const glow = new JarvisGlow(() => 0);
const quiet = Array.from({ length: 420 }, () => glow.sample(1 / 60, 0));
assert.ok(quiet.every((value) => value >= 0.9 && value <= 1.1));
assert.ok(quiet.at(-1) < quiet[0] - 0.09, 'Quiet glow drifts subtly over several seconds');
assert.ok(
  quiet.slice(1).every((value, index) => Math.abs(value - quiet[index]) < 0.001),
  'Idle glow changes smoothly without flashes',
);
const frozen = glow.sample(1 / 60, 0, true);
assert.equal(glow.sample(1, 0, true), frozen, 'Reduced motion freezes random idle glow');
const bright = glow.sample(0.5, 1, true);
assert.ok(bright > frozen + 2, 'Voice causes a much stronger change than idle motion');
const fading = glow.sample(0.1, 0, true);
assert.ok(
  fading < bright && fading > frozen,
  'Voice glow fades after speech instead of switching off',
);
for (let index = 0; index < 60; index++) glow.sample(0.1, 0, true);
assert.ok(Math.abs(glow.sample(0.1, 0, true) - frozen) < 0.001);
glow.sample(0.3, 1, true);
glow.reset();
assert.equal(glow.sample(0, 0, true), frozen, 'Switching avatars clears the previous voice glow');
assert.deepEqual(transform(rotationMatrix(0, 0, 0), [1, 2, 3]), [1, 2, 3]);
near(Math.hypot(...transform(rotationMatrix(0.7, 1.4, -0.3), [1, 2, 3])), Math.sqrt(14));
const { geographicPoint, defaultPlanetMatrix } = globalThis.JarvisMath;
const equator = transform(defaultPlanetMatrix, geographicPoint(14.42076, 0));
equator.forEach((value, index) => near(value, [0, 0, 1][index]));
assert.ok(
  project([0.2, 0, 0.3])[0] > project([0.2, 0, -0.3])[0],
  'Perspective enlarges nearby geometry',
);
assert.equal(occlusionRadius(0.2), 0, 'Geometry in front of the planet is not masked');
const radius = 0.155 * 0.75;
near(occlusionRadius(-0.3), radius / Math.sqrt(1 - (radius / 2.4) ** 2));
assert.equal(occlusionRadius(radius), 0);
assert.ok(
  occlusionRadius(0.1) < occlusionRadius(0),
  'The planet mask shrinks toward its front surface',
);

const segments = (frame, color) =>
  frame.buckets.flatMap((bucket) =>
    [...bucket.lines.values()]
      .filter((group) => group.color === color)
      .flatMap((group) => group.segments),
  );
const signature = (frame, color) =>
  segments(frame, color)
    .flat(2)
    .sort((a, b) => a - b);
const extent = (points, axis) =>
  Math.max(...points.map((p) => p[axis])) - Math.min(...points.map((p) => p[axis]));
const front = scene.buildFrame({ phase: 0.8 });
const guides = segments(front, '105,214,245');
assert.ok(guides.length > 600, 'Thin technical rings include full and interrupted circles');
for (const scale of [240, 960]) {
  const scaled = scene.buildFrame({ pixelScale: scale });
  for (const bucket of scaled.buckets)
    for (const group of bucket.lines.values())
      if (group.color === '105,214,245') near(group.width * scale, 1);
}
for (let index = 1; index < front.buckets.length; index++)
  assert.ok(
    front.buckets[index].depth > front.buckets[index - 1].depth,
    'Depth buckets render from back to front',
  );
const outer = segments(front, '24,200,230').flat();
const inner = segments(front, '52,219,244').flat();
assert.ok(extent(outer, 2) > 0.45, 'The outer wave sweeps through depth around the planet');
assert.ok(extent(inner, 2) > 0.38, 'The inner wave has its own tilt around the planet');
assert.ok(extent(guides.flat(), 2) > 0.65, 'Technical rings also cross the depth of the scene');
const dots = front.buckets.flatMap((bucket) => bucket.dots);
assert.equal(dots.length, 2600);
assert.ok(
  extent(
    dots.map((dot) => dot.point),
    2,
  ) > 0.2,
  'Particles occupy a volume instead of a plane',
);
for (const bucket of front.buckets) {
  for (const group of bucket.lines.values()) {
    assert.ok(group.alpha > 0 && group.alpha <= 1);
    assert.ok(group.segments.flat(2).every(Number.isFinite));
  }
}
const microphone = scene.buildFrame({ phase: 0.8, inputLevel: 1 });
assert.ok(
  segments(microphone, '24,200,230').length / scene.speechAngles.length <
    segments(front, '24,200,230').length / scene.angles.length,
  'Strong microphone activity breaks up some of the outer ribbon mesh',
);
assert.notDeepEqual(signature(front, '24,200,230'), signature(microphone, '24,200,230'));
assert.deepEqual(
  signature(front, '52,219,244'),
  signature(microphone, '52,219,244'),
  'The microphone does not deform the inner mesh',
);
const speech = scene.buildFrame({ phase: 0.8, outputLevel: 1 });
assert.ok(
  segments(speech, '52,219,244').length / scene.speechAngles.length <
    segments(front, '52,219,244').length / scene.angles.length,
  'Strong speech playback breaks up some of the inner ribbon mesh',
);
assert.notDeepEqual(signature(front, '52,219,244'), signature(speech, '52,219,244'));
assert.deepEqual(
  signature(front, '24,200,230'),
  signature(speech, '24,200,230'),
  'TTS does not deform the outer mesh',
);

const side = scene.buildFrame({ rotation: { x: -0.66, y: Math.PI / 2, z: 0 } });
const sidePoints = segments(side, '24,200,230').flat();
assert.ok(extent(sidePoints, 0) > 0.025, 'The wave remains volumetric when viewed exactly edge-on');
assert.ok(extent(sidePoints, 0) < 0.13);
assert.ok(
  extent(segments(side, '52,219,244').flat(), 0) > 0.35,
  'The inner ring keeps a different angle when the outer ring is edge-on',
);
const faces = side.buckets.flatMap((bucket) => bucket.faces);
assert.ok(faces.length >= 96);
assert.ok(
  faces.some((face) => extent(face.points, 2) > 0.005),
  'Cube faces have depth and distinct side walls',
);
assert.equal(scene.hitTest(0, 0), true);
assert.equal(
  scene.hitTest(0.405, 0),
  false,
  'Desktop click-through follows the rotated silhouette',
);
const point = sidePoints.find((p) => Math.hypot(p[0], p[1]) > 0.2);
assert.equal(scene.hitTest(point[0], point[1]), true);

const clips = [];
const painter = new Proxy(
  {},
  { get: (_, key) => (key === 'clip' ? (rule) => clips.push(rule) : () => {}) },
);
scene.render(painter, { rotation: { x: 0.4, y: 0.9, z: 0.2 } });
assert.ok(clips.length > 0);
assert.ok(
  clips.every((rule) => rule === 'evenodd'),
  'Depth slices exclude the planet silhouette without opaque rectangles',
);
console.log(
  'OK: volumetric wave meshes, cube faces, perspective, depth masks, sound separation and rotated hit testing.',
);
