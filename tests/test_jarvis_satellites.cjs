const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const start = Date.UTC(2026, 11, 7);
const elements = [
  // Circular LEO, MEO and GEO examples, followed by a crossing orbit.
  ['1', '2026-12-07T00:00:00', 15.5, 0, 51.6, 0, 0, 0, 0, 0, 0],
  ['2', '2026-12-07T00:00:00', 2, 0, 55, 0, 0, 45, 0, 0, 0],
  ['3', '2026-12-07T00:00:00', 1.0027, 0, 0, 0, 0, 90, 0, 0, 0],
  ['4', '2026-12-07T00:00:00', 3, 0.65, 65, 0, 0, 0, 0, 0, 0],
];
const fields = [
  'NORAD_CAT_ID',
  'EPOCH',
  'MEAN_MOTION',
  'ECCENTRICITY',
  'INCLINATION',
  'RA_OF_ASC_NODE',
  'ARG_OF_PERICENTER',
  'MEAN_ANOMALY',
  'MEAN_MOTION_DOT',
  'MEAN_MOTION_DDOT',
  'BSTAR',
];
let answer,
  requests = 0;
const context = vm.createContext({
  console,
  importScripts(...urls) {
    for (const url of urls) vm.runInContext(fs.readFileSync('web' + url, 'utf8'), context);
  },
  async fetch(url, { headers }) {
    assert.equal(url, '/api/jarvis/satellites');
    assert.equal(headers['X-Local-Token'], 'test');
    requests++;
    return { ok: true, json: async () => ({ fields, elements, fetchedAt: start / 1000 }) };
  },
  postMessage(data, transfer) {
    assert.equal(transfer[0], data.frame.points.buffer);
    answer = structuredClone(data, { transfer });
  },
});
vm.runInContext(fs.readFileSync('web/jarvis-satellites.js', 'utf8'), context);
vm.runInContext(fs.readFileSync('web/jarvis-webgl.js', 'utf8'), context);

(async () => {
  const sample = async (timestamp, ...selected) => {
    await context.onmessage({ data: { timestamp, selected, csrf: 'test' } });
    return answer.frame;
  };
  const geo = await sample(start, 'Geo');
  const leo = await sample(start, 'Leo');
  const meo = await sample(start, 'Meo');
  const combined = await sample(start, 'Geo', 'Leo', 'Meo');
  assert.equal(requests, 1, 'Selections share the same catalog');
  assert.equal(combined.points.length, 18, 'The crossing orbit is outside the three bands');
  const opacity = 0.65 / 3;

  const fills = [];
  let arcs = 0;
  context.JarvisSatellites.paintSatellites(
    {
      beginPath() {},
      moveTo() {},
      arc() {
        arcs++;
      },
      fill() {
        fills.push(this.fillStyle);
      },
    },
    { ...combined, blend: 0.5 },
    context.JarvisMath.rotationMatrix(0, 0, 0),
    600,
    false,
  );
  assert.equal(arcs, 3);
  assert.deepEqual(fills, [`rgba(170,236,255,${opacity})`]);

  context.JarvisWebGL.prototype.setSatellites.call(
    {
      setBatch(key, points, fill) {
        assert.equal(key, 'satellites');
        assert.equal(points, combined.points);
        const values = fill();
        assert.deepEqual([values[9], values[25], values[41]], Array(3).fill(Math.fround(opacity)));
      },
    },
    combined.points,
  );
  assert.ok(!Object.hasOwn(combined, 'zoom'));
  const earthRadius = context.JarvisMath.planetRadius;
  assert.ok(Math.abs(Math.hypot(...geo.points.slice(0, 3)) / earthRadius - 6.62) < 0.02);
  assert.ok(Math.abs(Math.hypot(...leo.points.slice(0, 3)) / earthRadius - 1.07) < 0.02);
  assert.ok(Math.abs(Math.hypot(...meo.points.slice(0, 3)) / earthRadius - 4.17) < 0.02);
  const motion = ({ points: [x, y, z, nextX, nextY, nextZ] }) =>
    Math.hypot(x - nextX, y - nextY, z - nextZ);
  assert.ok(motion(leo) > 0.0001);
  assert.ok(motion(geo) < motion(leo) / 100, 'GEO stays almost still relative to Earth');
  const next = await sample(start + 2000, 'Geo', 'Leo', 'Meo');
  assert.equal(next.start, start + 2000);
  assert.deepEqual(combined.points.slice(3, 6), next.points.slice(0, 3));
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
