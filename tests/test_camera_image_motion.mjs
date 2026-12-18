import assert from 'node:assert/strict';
import { CameraImageMotion } from '../web/camera-image-motion.mjs';

const width = 96;
const height = 54;
const box = { x: 48, y: 27, width: 15, height: 17 };
function image(dx = 0, dy = 0, brightness = 0, salt = 0) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x - dx;
      const v = y - dy;
      const hash = Math.imul(u + 37, 4256249) ^ Math.imul(v + salt + 11, 877739);
      const luminance = 48 + ((Math.imul(hash ^ (hash >>> 13), 1274126177) >>> 21) % 160);
      const person = Math.abs(x - box.x) < 14 && y > box.y - 5;
      const value = person ? 75 + salt : luminance + brightness;
      const pixel = (y * width + x) * 4;
      data.set([value, value, value, 255], pixel);
    }
  }
  return { data, width, height };
}

const motion = new CameraImageMotion();
const zero = { yaw: 0, pitch: 0 };
assert.deepEqual(motion.observe(image(), box), zero);
assert.equal(motion.observe(image(0, 0, 0, 37), box), null);
motion.reset();
assert.deepEqual(motion.observe(image(13, -5, 15), box), zero);
motion.reset();
assert.equal(
  motion.observe({ data: new Uint8ClampedArray(width * height * 4), width, height }, box),
  null,
);
assert.equal(
  motion.observe(image(), box),
  null,
  'A low-texture calibration does not move the center',
);
motion.reset();
assert.deepEqual(
  motion.observe(image(), box),
  zero,
  'Explicit calibration accepts a new reference',
);

function backgroundValue(u, v, texture = [0.19, 0.4]) {
  return (
    105 +
    32 * Math.sin(u * texture[0] + v * 0.13) +
    35 * Math.cos(u * texture[1] - v * 0.32) +
    22 * Math.sin(u * 0.55 + v * 0.65) +
    24 * Math.sin(u * 0.07 + v * 0.53)
  );
}

function rotatedBackground(pan, tilt = 0, exposure = 0, movingFrom = 0, texture) {
  const yaw = (pan * Math.PI) / 180;
  const pitch = (tilt * Math.PI) / 180;
  const focal = width / 1.32;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offsetX = (x - width / 2) / focal;
      const offsetY = (y - height / 2) / focal;
      const localYaw = x >= movingFrom ? yaw : 0;
      const unpitchedDepth = offsetY * Math.sin(pitch) + Math.cos(pitch);
      const depth = offsetX * Math.sin(localYaw) + unpitchedDepth * Math.cos(localYaw);
      const u =
        ((offsetX * Math.cos(localYaw) - unpitchedDepth * Math.sin(localYaw)) / depth) * focal +
        width / 2;
      const v = ((offsetY * Math.cos(pitch) - Math.sin(pitch)) / depth) * focal + height / 2;
      const value = backgroundValue(u, v, texture) + exposure;
      data.set([value, value, value, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}
for (const [pan, tilt, exposure] of [
  [11, 5, 15],
  [-13, -6, -12],
]) {
  motion.reset();
  motion.observe(rotatedBackground(0), box);
  assert.equal(motion.observe(rotatedBackground(pan, tilt, exposure), box), null);
  const cameraTurn = motion.observe(rotatedBackground(pan, tilt, exposure), box);
  assert.ok(cameraTurn);
  assert.ok(Math.abs(cameraTurn.yaw - (pan * Math.PI) / 180) < 0.03);
  assert.ok(Math.abs(cameraTurn.pitch - (tilt * Math.PI) / 180) < 0.03);
}

function panorama(pan) {
  const yaw = (pan * Math.PI) / 180;
  const focal = width / 1.32;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const xRay = (x - width / 2) / focal;
      const yRay = (y - height / 2) / focal;
      const u = (Math.atan(xRay) - yaw) * focal;
      const v = Math.atan2(yRay, Math.hypot(xRay, 1)) * focal;
      const value = backgroundValue(u, v);
      data.set([value, value, value, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

motion.reset();
for (const pan of [0, 5, 10, 15, 20, 25, 30, 35, 40, 35, 30, 21, 12, 4, 0, -6, -12, -18, -24]) {
  const cameraTurn = motion.observe(rotatedBackground(pan), box);
  assert.ok(cameraTurn && Math.abs(cameraTurn.yaw - (pan * Math.PI) / 180) < 0.06, `Pan ${pan}`);
}
assert.ok(Math.abs(motion.observe(rotatedBackground(-24), box).yaw) > Math.PI / 12);
assert.equal(motion.observe(image(0, 0, 0, 37), box), null);
assert.deepEqual(
  motion.observe(rotatedBackground(0), box),
  zero,
  'A direct return still finds center',
);
motion.reset();
assert.deepEqual(motion.observe(rotatedBackground(-24), box), zero);

for (const direction of [-1, 1]) {
  motion.reset();
  for (const step of [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 50, 45, 40, 35, 30]) {
    const pan = step * direction;
    const estimate = motion.observe(panorama(pan), box);
    assert.ok(
      estimate && Math.abs(estimate.yaw - (pan * Math.PI) / 180) < 0.06,
      `Keep following through loss and recovery of the original reference at ${pan} degrees`,
    );
  }
}

for (const [texture, edge, shift] of [
  [[0.19, 0.4], 60, 6],
  [[0.19, 0.33], 48, 16],
]) {
  motion.reset();
  motion.observe(rotatedBackground(0, 0, 0, 0, texture), box);
  for (const pan of [shift, shift, shift, -shift, -shift, -shift]) {
    const estimate = motion.observe(rotatedBackground(pan, 0, 0, edge, texture), box);
    assert.ok(
      !estimate || (Math.abs(estimate.yaw) < 0.03 && Math.abs(estimate.pitch) < 0.03),
      'Motion on one side must not turn the view',
    );
  }
  assert.deepEqual(motion.observe(rotatedBackground(0, 0, 0, 0, texture), box), zero);
}

const repeatedTexture = [0.145, 0.27];
motion.reset();
motion.observe(rotatedBackground(0, 0, 0, 0, repeatedTexture), box);
for (const pan of [4, 8, 12, 16, 12, 8, 4]) {
  const estimate = motion.observe(rotatedBackground(pan, 0, 0, 60, repeatedTexture), box);
  assert.ok(
    !estimate || Math.abs(estimate.yaw) < 0.04,
    'A partial match must not reverse the view',
  );
}
assert.deepEqual(motion.observe(rotatedBackground(0, 0, 0, 0, repeatedTexture), box), zero);
for (const pan of [5, 10, 15, 20, 15, 10, 5, 0, -5, -10, -15, -20]) {
  const estimate = motion.observe(rotatedBackground(pan, 0, 0, 0, repeatedTexture), box);
  assert.ok(
    estimate && Math.abs(estimate.yaw - (pan * Math.PI) / 180) < 0.04,
    `Full-image pan ${pan}`,
  );
}
console.log('OK: absolute background tracking, outlier screening and return to the same center.');
