const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const readPageHtml = require('./page-fixture.cjs');

const dom = new JSDOM(readPageHtml(), { runScripts: 'outside-only' });
const w = dom.window;
const day = 86_400_000;
let now = Date.parse('2026-01-31T12:00:00Z');
let frame = 5000;
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);

try {
  w.Date.now = () => now;
  w.performance.now = () => frame;
  const motionPreference = { matches: false };
  w.matchMedia = () => motionPreference;
  const canvas = w.document.getElementById('projectOrbitCanvas');
  const fillOpacities = [];
  const curves = [];
  const dashes = [];
  let pathStart;
  const context = {
    arc() {},
    beginPath() {},
    bezierCurveTo(...points) {
      curves.push({ start: pathStart, points });
    },
    clearRect() {},
    clip() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    fill() {
      fillOpacities.push(this.globalAlpha);
    },
    lineTo() {},
    moveTo(...points) {
      pathStart = points;
    },
    restore() {},
    save() {},
    setLineDash(dash) {
      if (dash.length) dashes.push(dash);
    },
    setTransform() {},
    stroke() {},
  };
  canvas.getContext = () => context;
  for (const name of ['jarvis-scene', 'project-orbit'])
    w.eval(fs.readFileSync(`web/${name}.js`, 'utf8'));
  const orbit = w.HlasProjectOrbit;
  const entries = Array.from({ length: 6 }, (_, index) => ({
    topic: String(index),
    kind: 'project',
    label: `Project ${index}`,
    updatedAt: new Date(index ? now : now - 30 * day).toISOString(),
  }));
  const setItems = () => orbit.setItems(entries, () => {});
  const buttons = w.document.getElementById('projectOrbitControls').children;
  const scale = 500;
  function paint() {
    const points = [];
    orbit.paint('jarvis', 600, 600, 0, (point) => {
      points.push(point);
      return { x: 300 + point[0] * scale, y: 300 + point[1] * scale, depth: point[2], scale };
    });
    return points.slice(1, entries.length + 1);
  }
  const radius = () => parseFloat(buttons[0].style.width) / (2 * scale);
  setItems();
  orbit.enable(true);
  const original = paint();
  const oldRadius = radius();
  near(oldRadius, 0.076 * 0.62);
  assert.equal(parseFloat(buttons[1].style.width), 2 * scale * 0.076);
  const depths = original.map(([x, y, z]) => z / Math.hypot(x, y, z));
  assert.ok(Math.max(...depths) > 0.55 && Math.min(...depths) < -0.55);
  assert.ok(fillOpacities[0] < fillOpacities.at(-1), 'Rear bubbles have a fainter fill');
  for (const button of buttons) {
    const fillOpacity = fillOpacities[Number(button.style.zIndex) - 1];
    near(
      Number(button.lastElementChild.style.getPropertyValue('--orb-depth-opacity')),
      fillOpacity / 0.86,
    );
    assert.equal(button.style.opacity, '', 'Bubble icons keep full opacity');
  }
  const [a, b, c, d] = original;
  const [u, v, p] = [b, c, d].map((point) => point.map((value, axis) => value - a[axis]));
  const volume =
    u[0] * (v[1] * p[2] - v[2] * p[1]) +
    u[1] * (v[2] * p[0] - v[0] * p[2]) +
    u[2] * (v[0] * p[1] - v[1] * p[0]);
  assert.ok(Math.abs(volume) > 0.01, 'The first four bubbles span a volume');

  entries[0].updatedAt = new Date(now).toISOString();
  setItems();
  assert.deepEqual(paint(), original, 'An update starts at the displayed position');
  near(radius(), oldRadius);
  frame += 1200;
  const midway = paint();
  near(radius(), 0.076 * 0.81);
  frame += 1200;
  const final = paint();
  near(radius(), 0.076);
  near(Math.hypot(...original[0]), Math.hypot(...final[0]) * 0.72);
  near(Math.hypot(...midway[0]), Math.hypot(...final[0]) * 0.86);
  assert.ok(Math.hypot(...final[0]) <= 0.5025);
  assert.deepEqual(final.slice(1), original.slice(1), 'Other bubbles keep their positions');

  now += 15 * day;
  const jarvisPositions = paint();
  near(radius(), 0.076 * 0.81);

  assert.ok(dashes.length > 0, 'Jarvis keeps straight dashed links');
  assert.equal(curves.length, 0);
  const head = { layout: 1, offset: [0, 0, 0] };
  const avatarProject = ([x, y, z]) => ({
    x: 300 + x * scale,
    y: 300 + y * scale,
    depth: z,
    scale,
  });
  const paintAvatar = () => {
    frame += 16;
    curves.length = 0;
    dashes.length = 0;
    orbit.paint('avatar', 600, 600, 0, avatarProject, head);
  };
  const buttonX = () => parseFloat(buttons[0].style.left);
  paintAvatar();
  const startX = buttonX();
  assert.ok(curves.length > 0);
  assert.equal(dashes.length, 0);
  head.offset[0] = 0.12;
  paintAvatar();
  assert.ok(Math.abs(buttonX() - startX) < 3, 'The balloon lags behind the head');
  const curve = curves[0];
  const [controlX, controlY, , , endX, endY] = curve.points;
  const [linkX, linkY] = curve.start;
  near((linkX - 360) * (endY - linkY) - (linkY - 300) * (endX - linkX), 0);
  assert.ok(
    Math.abs((controlX - linkX) * (endY - linkY) - (controlY - linkY) * (endX - linkX)) > 1,
    'The link bends away from the straight line between its endpoints',
  );
  const positions = [];
  for (let index = 0; index < 120; index++) {
    paintAvatar();
    positions.push(buttonX());
  }
  assert.ok(Math.max(...positions) > startX + 61, 'The balloon swings past its resting position');
  near(buttonX(), startX + 60);
  motionPreference.matches = true;
  head.offset[0] = 0.06;
  paintAvatar();
  near(buttonX(), startX + 30);
  curves.length = 0;
  assert.deepEqual(paint(), jarvisPositions, 'Avatar movement does not affect the Jarvis layout');
  near(buttonX(), startX);
  assert.equal(curves.length, 0);

  head.offset = [0, 0, 0];
  paintAvatar();
  const portraitWidth = buttons[0].style.width;
  const portraitX = buttonX();
  const portraitY = parseFloat(buttons[0].style.top);
  orbit.paint(
    'avatar',
    600,
    600,
    1,
    ([x, y, z]) => ({
      x: 320 + x * (scale / 2),
      y: 280 + y * (scale / 2),
      depth: z,
      scale: scale / 2,
      bubbleScale: scale,
    }),
    head,
  );
  assert.equal(buttons[0].style.width, portraitWidth, 'Camera zoom does not shrink the bubbles');
  near(buttonX() - 320, portraitX - 300);
  near(parseFloat(buttons[0].style.top) - 280, portraitY - 300);

  orbit.setItems([entries[0]], () => {});
  const projectOffscreen = ([x, y, z]) => ({
    x: 300 + x * 5000,
    y: 300 + y * scale,
    depth: z,
    scale,
  });
  const visibleFills = fillOpacities.length;
  curves.length = 0;
  orbit.paint('avatar', 600, 600, 2, projectOffscreen, head);
  assert.equal(buttons[0].hidden, true);
  assert.equal(fillOpacities.length, visibleFills, 'The offscreen bubble is not painted');
  assert.equal(curves.length, 1, 'The offscreen bubble still has a curved link');
  assert.ok(
    curves[0].start[0] > 0 && curves[0].points[4] < 0,
    'The link crosses the viewport edge',
  );

  dashes.length = 0;
  orbit.paint('jarvis', 600, 600, 2, projectOffscreen);
  assert.equal(buttons[0].hidden, true);
  assert.equal(fillOpacities.length, visibleFills);
  assert.equal(dashes.length, 1, 'Jarvis keeps the dashed link to the offscreen bubble');
} finally {
  w.close();
}
