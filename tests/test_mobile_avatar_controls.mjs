import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { PerspectiveCamera } from 'three';
import { bindMobileAvatar } from '../web/mobile-avatar-controls.mjs';

const { window } = new JSDOM('<canvas></canvas>');
const canvas = window.document.querySelector('canvas');
Object.defineProperty(canvas, 'clientHeight', { value: 500 });
canvas.setPointerCapture = () => {};
canvas.releasePointerCapture = () => {};
const camera = new PerspectiveCamera(29, 1, 0.01, 30);
camera.position.z = 4;
const taps = [];
const controls = bindMobileAvatar(canvas, camera, (x, y) => taps.push([x, y]));

function touch(type, id, x, y, time = 0) {
  const event = new window.MouseEvent('pointer' + type, { bubbles: true, clientX: x, clientY: y });
  Object.defineProperties(event, {
    pointerType: { value: 'touch' },
    pointerId: { value: id },
    timeStamp: { value: time },
  });
  canvas.dispatchEvent(event);
}

touch('down', 1, 50, 50);
touch('move', 1, 53, 51);
touch('up', 1, 53, 51, 100);
assert.deepEqual(taps, [[53, 51]]);
assert.equal(camera.position.x, 0);

touch('down', 2, 50, 50);
touch('move', 2, 90, 85);
assert.ok(Math.abs(camera.position.x) > 0.1);
assert.ok(Math.abs(camera.position.y) > 0.1);
touch('move', 2, 50, 50);
touch('up', 2, 50, 50);

touch('down', 3, 100, 100);
touch('down', 4, 200, 100);
const target = controls.target.clone();
touch('move', 3, 120, 110);
touch('move', 4, 220, 110);
assert.ok(controls.target.distanceTo(target) > 0.01);
assert.ok(Math.abs(controls.getDistance() - 4) < 0.001);
touch('move', 4, 320, 110);
assert.ok(controls.getDistance() < 3);
touch('move', 4, 220, 110);
assert.ok(Math.abs(controls.getDistance() - 4) < 0.001);
touch('up', 4, 220, 110);
touch('up', 3, 120, 110);

touch('down', 5, 50, 50);
touch('down', 6, 70, 50);
touch('up', 5, 50, 50);
touch('up', 6, 70, 50);
touch('down', 7, 50, 50);
touch('cancel', 7, 50, 50);
touch('down', 8, 50, 50);
touch('up', 8, 50, 50, 600);
assert.equal(taps.length, 1);
touch('down', 9, 20, 20);
touch('up', 9, 20, 20);
assert.deepEqual(taps[1], [20, 20]);
