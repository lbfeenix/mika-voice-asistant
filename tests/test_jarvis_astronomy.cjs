const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const { readTemplates } = require('./page-fixture.cjs');

const catalog = require('../web/assets/jarvis/bright-stars.json');
const engine = require('../web/vendor/astronomy.browser.min.js');
require('../web/jarvis-scene.js');
const {
  JarvisAstronomy,
  bodyRadius,
  bodyVisible,
  earthRotation,
  minBodyRadius,
  paintAstronomy,
  projectBody,
} = require('../web/jarvis-astronomy.js');
const model = new JarvisAstronomy(engine, catalog.stars);
const time = Date.UTC(2026, 11, 7);
const first = model.at(time);
assert.equal(first.stars.length, 512);
assert.equal(first.orbits.length, 9);
assert.deepEqual(first.bodies.map(({ name }) => name).sort(), [
  'Earth',
  'Jupiter',
  'Mars',
  'Mercury',
  'Moon',
  'Neptune',
  'Saturn',
  'Sun',
  'Uranus',
  'Venus',
]);
const body = (name) => first.bodies.find((entry) => entry.name === name).point;
assert.deepEqual(body('Sun'), [0, 0, 0]);
const separation = Math.hypot(...body('Earth').map((value, i) => value - body('Moon')[i]));
assert.ok(separation > 0.002 && separation < 0.003);
const lunarOrbit = first.orbits.find((path) => path.includes(body('Moon')));
function checkLunarOrbit(view, path) {
  const earth = view.bodies.find(({ name }) => name === 'Earth').point;
  const moon = view.bodies.find(({ name }) => name === 'Moon').point;
  const distance = (a, b) => Math.hypot(...a.map((value, i) => value - b[i]));

  assert.equal(path.length, 129);
  const moonIndex = path.indexOf(moon);
  assert.ok(moonIndex > 0 && moonIndex < path.length - 1);
  for (const point of path) {
    const radius = distance(point, earth);
    assert.ok(radius > 0.002 && radius < 0.003, 'The path stays at lunar distance from Earth');
  }
  for (const neighbor of [path[moonIndex - 1], path[moonIndex + 1]]) {
    assert.ok(distance(neighbor, moon) < 0.00025, 'The lunar path connects to its marker');
  }
  assert.ok(distance(path[0], path.at(-1)) < 0.0005, 'The path covers one lunar revolution');
  assert.ok(distance(path[0], path[moonIndex]) > 0.004);
}
checkLunarOrbit(first, lunarOrbit);
assert.ok(Math.hypot(...body('Earth')) < Math.hypot(...body('Jupiter')));
// NASA JPL Horizons, ecliptic J2000, JD 2461381.5 TDB, positions in AU.
const horizonsEarth = [0.2632381387, 0.9495013146, -0.0000579456];
const horizonsJupiter = [-3.8614553359, 3.670616777, 0.0711473625];
const horizonsMoon = [-0.001644121811, -0.002100514599, -0.000234433885];
for (const [name, [x, y, z]] of [
  ['Earth', horizonsEarth],
  ['Jupiter', horizonsJupiter],
  ['Mars', [-0.7442208225, 1.4479967883, 0.0485927316]],
  ['Mercury', [-0.3798578634, -0.1920493802, 0.0191439955]],
  ['Neptune', [29.8253636436, 1.5912759184, -0.7200900619]],
  ['Saturn', [9.1610589445, 2.1313992755, -0.4017856211]],
  ['Uranus', [8.6935305506, 17.375568072, -0.0481889119]],
  ['Venus', [-0.1359794192, 0.7059412334, 0.0175476061]],
]) {
  const error = Math.hypot(...body(name).map((value, i) => value - [x, -y, z][i]));
  assert.ok(error / Math.hypot(x, y, z) < 0.0001, name);
}
assert.ok(
  Math.hypot(
    ...body('Moon').map((value, i) => value - body('Earth')[i] - horizonsMoon[i] * [1, -1, 1][i]),
  ) < 0.000001,
);
assert.equal(model.at(time + 59_999), first);
const earthOrbit = first.orbits.find((path) => path.includes(body('Earth')));
const earthIndex = earthOrbit.indexOf(body('Earth'));
for (const point of [earthOrbit[earthIndex - 1], earthOrbit[earthIndex + 1]]) {
  const distance = Math.hypot(...point.map((value, i) => value - body('Earth')[i]));
  assert.ok(distance > 0 && distance < 0.0005, 'The path resolves both sides of the Earth');
}
const globe = earthRotation(engine, new Date(time));
// NASA JPL Horizons, airless azimuth and altitude at 0° longitude and 0° latitude.
for (const [name, expectedAzimuth, expectedAltitude] of [
  ['Jupiter', 76.162606, 15.864189],
  ['Moon', 133.112207, -55.311057],
  ['Sun', 174.740183, -67.319697],
]) {
  const relative = body(name).map((value, i) => value - body('Earth')[i]);
  const along = (i) => relative.reduce((sum, value, j) => sum + value * globe[j * 3 + i], 0);
  const [east, south] = [along(0), along(1)];
  const up = along(2) - 6378.137 / 149_597_870.7;
  const azimuth = ((Math.atan2(east, -south) * 180) / Math.PI + 360) % 360;
  const altitude = (Math.atan2(up, Math.hypot(east, south)) * 180) / Math.PI;
  assert.ok(Math.abs(azimuth - expectedAzimuth) < 0.02, name);
  assert.ok(Math.abs(altitude - expectedAltitude) < 0.02, name);
}
const earthView = model.at(time, false);
assert.equal(earthView.stars, first.stars);
assert.equal(earthView.orbits, first.orbits);
assert.equal(earthView.bodies, first.bodies);
assert.equal(earthView.sunCentered, false);
assert.equal(earthView.markers.length, 9);
assert.ok(!earthView.markers.some(({ name }) => name === 'Earth'));
assert.equal(earthView.origin, body('Earth'));
const rotation = globalThis.JarvisMath.rotationMatrix(0.52, 0, 0);
assert.deepEqual(projectBody(body('Earth'), rotation, 470, earthView), [0, 0, 0]);
assert.equal(projectBody(body('Sun'), rotation, 470, earthView), null);
const aimed = globalThis.JarvisMath.rotationMatrix(-1.48, -0.15, 0);
const [sunX, sunY, sunZ] = projectBody(body('Sun'), aimed, 470, earthView);
assert.ok(Math.abs(sunX) < 200 && Math.abs(sunY) < 150 && sunZ < -2000);
const marker = (name) => earthView.markers.find((entry) => entry.name === name);
const solarRadius = bodyRadius(marker('Sun'), 470, sunZ, false);
assert.ok(solarRadius > 5 && solarRadius < 6);
assert.equal(bodyRadius(marker('Neptune'), 470, -30000, false), minBodyRadius);
assert.equal(marker('Moon').point, body('Moon'), 'The Moon uses its physical position');
assert.equal(bodyVisible(0, 0, -1, 470, true), false);
assert.equal(bodyVisible(0, 0, 1, 470, true), true);
assert.equal(model.at(time + 59_999, false), earthView);
const next = model.at(time + 60_000);
assert.equal(next.stars, first.stars);
for (const [i, path] of first.orbits.entries()) {
  if (path === earthOrbit) {
    assert.ok(next.orbits[i].includes(next.bodies.find(({ name }) => name === 'Earth').point));
  } else if (path === lunarOrbit) {
    assert.notEqual(next.orbits[i], path);
    checkLunarOrbit(next, next.orbits[i]);
  } else assert.equal(next.orbits[i], path);
}
assert.notDeepEqual(next.bodies, first.bodies);
assert.equal(model.at(time + 60_000, false).bodies, next.bodies);
for (const timestamp of [time + 86_340_000, time + 86_400_000]) {
  const view = model.at(timestamp, false);
  checkLunarOrbit(view, view.orbits.at(-1));
}
assert.throws(() => new JarvisAstronomy(engine, [[0, 100, 1]]), /Invalid Jarvis star catalog/);

let circles = 0;
let lines = 0;
const painter = {
  setTransform() {},
  clearRect() {},
  beginPath() {},
  fill() {},
  translate() {},
  moveTo() {},
  lineTo(x, y) {
    assert.ok(Number.isFinite(x) && Number.isFinite(y));
    lines++;
  },
  stroke() {},
  save() {},
  restore() {},
  rect() {},
  clip(rule) {
    assert.equal(rule, 'evenodd');
  },
  arc(x, y, radius) {
    assert.ok([x, y, radius].every(Number.isFinite));
    circles++;
  },
};
paintAstronomy(painter, {
  astronomy: first,
  width: 500,
  height: 600,
  ratio: 1,
  viewMatrix: globalThis.JarvisMath.rotationMatrix(0, 0, 0),
  size: 470,
  pan: { x: 0, y: 0 },
});
assert.equal(circles, Math.ceil(512 / 3) + 10);
const earthPaintOptions = {
  astronomy: earthView,
  width: 500,
  height: 600,
  ratio: 1,
  viewMatrix: rotation,
  size: 470,
  pan: { x: 0, y: 0 },
  showEarth: true,
};
lines = 0;
paintAstronomy(painter, earthPaintOptions);
const fullLineCount = lines;
lines = 0;
paintAstronomy(painter, {
  ...earthPaintOptions,
  astronomy: { ...earthView, orbits: earthView.orbits.filter((path) => path !== lunarOrbit) },
});
assert.ok(lines < fullLineCount, 'Canvas 2D draws the lunar path in the Earth-centered view');

async function checkController(useWebGL) {
  const { window } = new JSDOM(
    '<div id="avatarStage"></div><audio id="speechPlayer"></audio>' +
      '<input id="jarvisShowSolarSystem" type="checkbox">' +
      '<input id="jarvisShowEffects" type="checkbox" checked>' +
      '<input id="jarvisSunCentered" type="checkbox">' +
      readTemplates('jarvisDisplayTemplate'),
    { runScripts: 'outside-only', pretendToBeVisual: true },
  );
  const { document } = window;
  const setting = document.getElementById('jarvisShowSolarSystem');
  const effects = document.getElementById('jarvisShowEffects');
  const sunSetting = document.getElementById('jarvisSunCentered');
  const stage = document.getElementById('avatarStage');
  Object.defineProperties(stage, { clientWidth: { value: 500 }, clientHeight: { value: 600 } });
  let frame;
  const renders = [];
  const requests = [];
  let sky,
    glowPaints = 0;
  let selectedBands = [];
  window.JarvisSatellites = {
    bands: ['LEO'],
    Layer: class {
      at(_timestamp, selected) {
        selectedBands = selected;
      }
      status() {
        return '';
      }
      dispose() {}
    },
  };
  window.requestAnimationFrame = (callback) => {
    frame = callback;
    return 1;
  };
  window.cancelAnimationFrame = () => (frame = null);
  if (useWebGL)
    window.JarvisWebGL = {
      create: () => ({
        gl: { getExtension: () => null },
        setCoastlines() {},
        setMagneticLines() {},
        render: (options) => renders.push(options),
        dispose() {},
      }),
    };
  let wallTime = time;
  window.Date.now = () => wallTime;
  window.eval(fs.readFileSync('web/vendor/astronomy.browser.min.js', 'utf8'));
  window.fetch = async (url) => {
    requests.push(url);
    return {
      ok: true,
      json: async () =>
        url.endsWith('bright-stars.json')
          ? catalog
          : url.endsWith('earth-magnetic-field.json')
            ? JSON.parse(fs.readFileSync('web' + url, 'utf8'))
            : {
                type: 'MultiLineString',
                coordinates: [],
              },
    };
  };
  for (const script of ['jarvis-scene', 'jarvis-astronomy', 'jarvis']) {
    window.eval(fs.readFileSync(`web/${script}.js`, 'utf8'));
  }
  if (!useWebGL) {
    const painter = new Proxy(
      {},
      {
        get: (target, key) => target[key] ?? (() => {}),
      },
    );
    painter.createRadialGradient = () => {
      glowPaints++;
      return { addColorStop() {} };
    };
    window.HTMLCanvasElement.prototype.getContext = () => painter;
    const { paintAstronomy: paintSky } = window.JarvisAstronomy;
    window.JarvisAstronomy.paintAstronomy = (context, options) => {
      paintSky(context, options);
      sky = options;
    };
    const scene = window.JarvisScene.prototype;
    const { render } = scene;
    scene.render = function (context, options) {
      render.call(this, context, options);
      renders.push({ ...options, size: options.pixelScale, astronomy: sky?.astronomy });
      sky = undefined;
    };
  }
  const tick = (time) => frame(window.performance.now() + time);
  const toggle = (input, checked) => {
    input.checked = checked;
    input.dispatchEvent(new window.Event('change'));
  };
  const labels = document.getElementById('jarvisAstronomyLabels');
  const catalogRequests = () => requests.filter((url) => url.endsWith('bright-stars.json')).length;
  window.HlasJarvis.setActive(true);
  tick(1000);
  assert.equal(catalogRequests(), 0);
  assert.equal(renders.at(-1).showEarth, false);
  assert.equal(sunSetting.disabled, false);

  const canvas = document.getElementById('jarvisAvatar');
  canvas.dispatchEvent(new window.KeyboardEvent('keydown', { key: '+' }));
  toggle(setting, true);
  tick(1100);
  await new Promise((resolve) => setImmediate(resolve));
  tick(1200);
  assert.equal(catalogRequests(), 1);
  assert.equal(sunSetting.disabled, false);
  assert.equal(renders.at(-1).astronomy.markers.length, 9);
  assert.equal(renders.at(-1).showEarth, true);
  assert.equal(renders.at(-1).showEffects, true);
  assert.ok(Math.abs(renders.at(-1).size - 517) < 0.01);
  assert.equal(labels.hidden, false);
  assert.match(labels.textContent, /Moon/);
  const orientation = renders.at(-1).planetMatrix;
  tick(1300);
  assert.equal(renders.at(-1).planetMatrix, orientation);
  wallTime += 1000;
  tick(1350);
  const expected = window.JarvisMath.multiplyMatrices(
    window.JarvisMath.rotationMatrix(0.52, 0, 0),
    earthRotation(engine, new Date(wallTime)),
  );
  assert.notDeepEqual(Array.from(renders.at(-1).planetMatrix), Array.from(orientation));
  assert.deepEqual(Array.from(renders.at(-1).planetMatrix), Array.from(expected));

  toggle(sunSetting, true);
  tick(1400);
  assert.equal(renders.at(-1).astronomy.sunCentered, true);
  assert.equal(renders.at(-1).astronomy.markers.length, 10);
  assert.equal(renders.at(-1).size, 470);
  assert.equal(renders.at(-1).showEarth, false);
  assert.equal(renders.at(-1).showEffects, true);
  const phase = renders.at(-1).phase;
  const glows = glowPaints;
  tick(1450);
  assert.ok(renders.at(-1).phase > phase, 'Effects animate in the Sun-centered view');
  if (!useWebGL) assert.ok(glowPaints > glows, 'Canvas draws the glow over the sky');

  toggle(effects, false);
  const lastGlow = glowPaints;
  tick(1500);
  assert.equal(renders.at(-1).showEffects, false);
  assert.equal(glowPaints, lastGlow);
  const count = renders.length;
  tick(1540);
  assert.equal(renders.length, count, 'An unchanged solar system view does not redraw');
  toggle(setting, false);
  tick(1580);
  assert.equal(labels.hidden, false);
  assert.equal(renders.at(-1).astronomy.sunCentered, true);
  assert.equal(sunSetting.disabled, false);
  assert.equal(sunSetting.checked, true);
  toggle(effects, true);
  tick(1620);
  assert.equal(renders.at(-1).astronomy.sunCentered, true);
  assert.equal(renders.at(-1).showEffects, true);
  assert.equal(renders.at(-1).size, 470);

  toggle(sunSetting, false);
  tick(1660);
  assert.equal(renders.at(-1).astronomy, undefined);
  assert.equal(renders.at(-1).showEarth, false);
  assert.equal(labels.hidden, true);
  toggle(setting, true);
  tick(1700);
  assert.equal(renders.at(-1).astronomy.sunCentered, false);
  assert.ok(Math.abs(renders.at(-1).size - 517) < 0.01);
  toggle(setting, false);
  tick(1750);
  assert.equal(renders.at(-1).showEarth, false);
  assert.equal(renders.at(-1).magneticOpacity, 0);
  assert.equal(renders.at(-1).astronomy, undefined);
  assert.equal(labels.hidden, true);
  toggle(setting, true);
  tick(1800);
  assert.equal(catalogRequests(), 1);
  for (let i = 0; i < 50; i++) {
    canvas.dispatchEvent(new window.KeyboardEvent('keydown', { key: '-' }));
  }
  tick(1900);
  assert.equal(renders.at(-1).size, 47, 'The Earth-centered view can zoom out to 10%');
  toggle(setting, false);
  tick(2000);
  assert.equal(renders.at(-1).size, 47, 'Hiding the solar system preserves the Earth view scale');
  toggle(sunSetting, true);
  canvas.dispatchEvent(
    new window.WheelEvent('wheel', { deltaY: 8000, clientX: 250, clientY: 300 }),
  );
  tick(2100);
  assert.equal(renders.at(-1).astronomy.sunCentered, true);
  assert.equal(renders.at(-1).size, 47, 'The Sun-centered view can zoom out to 10%');
  window.HlasJarvis.mount(stage, 'earth', { magnetic: true, satellites: true, solarSystem: false });
  window.HlasJarvis.reset();
  tick(2200);
  assert.equal(renders.at(-1).showEarth, true);
  assert.equal(renders.at(-1).astronomy, undefined);
  assert.equal(renders.at(-1).magneticOpacity, 1);
  assert.deepEqual(selectedBands, ['LEO']);
  assert.equal(labels.hidden, true);
  window.HlasJarvis.setMode('solar', { magnetic: true, satellites: true, solarSystem: false });
  tick(2300);
  assert.equal(renders.at(-1).astronomy.sunCentered, true);
  assert.equal(renders.at(-1).showEarth, false);
  assert.equal(renders.at(-1).magneticOpacity, 0);
  assert.equal(selectedBands.length, 0);
  window.HlasJarvis.setMode('earth', { magnetic: false, satellites: true, solarSystem: true });
  tick(2400);
  assert.equal(renders.at(-1).showEarth, true);
  assert.equal(renders.at(-1).astronomy.sunCentered, false);
  assert.equal(renders.at(-1).magneticOpacity, 0);
  assert.deepEqual(selectedBands, ['LEO']);
  window.HlasJarvis.setActive(false);
  assert.equal(labels.hidden, true);
  assert.equal(frame, null);
  window.close();
}

checkController(true)
  .then(() => checkController(false))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
