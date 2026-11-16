import assert from 'node:assert/strict';
import { AvatarRenderLoop } from '../web/avatar-render-loop.mjs';
import vm from 'node:vm';
import fs from 'node:fs';

// Browser scheduling APIs require their Window receiver, unlike Node timers.
const browser = vm.createContext({ assert });
vm.runInContext(
  `
  let callback,timer,active=false,updates=0;
  globalThis.requestAnimationFrame=function(fn){assert.equal(this,globalThis);callback=fn;return 1;};
  globalThis.cancelAnimationFrame=function(){assert.equal(this,globalThis);callback=null;};
  globalThis.setTimeout=function(fn){assert.equal(this,globalThis);timer=fn;return 2;};
  globalThis.clearTimeout=function(){assert.equal(this,globalThis);timer=null;};
  ${fs.readFileSync(new URL('../web/avatar-render-loop.mjs', import.meta.url), 'utf8').replace('export class', 'class')}
  const loop=new AvatarRenderLoop({active:()=>active,frame:()=>updates++});
  loop.start();callback(0);
  assert.equal(typeof timer,'function');
  active=true;timer();callback(250);
  assert.equal(updates,2);
  loop.wake();loop.stop();
  active=false;loop.start();callback(500);loop.stop();
  assert.equal(timer,null);
`,
  browser,
);

function harness() {
  let id = 0,
    active = true,
    limited = true;
  const frames = new Map(),
    timers = new Map(),
    updates = [];
  const loop = new AvatarRenderLoop({
    active: () => active,
    limited: () => limited,
    frame: (now, dt) => updates.push({ now, dt }),
    requestFrame: (callback) => {
      frames.set(++id, callback);
      return id;
    },
    cancelFrame: (id) => frames.delete(id),
    delay: (callback, ms) => {
      timers.set(++id, { callback, ms });
      return id;
    },
    cancelDelay: (id) => timers.delete(id),
  });
  return {
    loop,
    frames,
    timers,
    updates,
    setActive: (value) => {
      active = value;
    },
    setLimited: (value) => {
      limited = value;
    },
    step(now) {
      const callbacks = [...frames.values()];
      frames.clear();
      callbacks.forEach((callback) => callback(now));
    },
  };
}
for (const hz of [60, 120, 144, 240]) {
  const h = harness();
  h.loop.start();
  h.loop.start();
  for (let i = 0; i < hz * 10; i++) h.step((i * 1000) / hz);
  assert.ok(
    h.updates.length >= 299 && h.updates.length <= 301,
    `${hz} Hz: ${h.updates.length} updates`,
  );
  const elapsed = h.updates.reduce((sum, frame) => sum + frame.dt, 0);
  assert.ok(Math.abs(elapsed - h.updates.at(-1).now / 1000) < 1e-6);
  assert.equal(h.frames.size, 1);
  h.loop.stop();
  assert.equal(h.frames.size, 0);
}
const h = harness();
h.loop.start();
h.step(0);
h.setActive(false);
h.step(16);
assert.equal(h.frames.size, 0);
assert.equal(h.timers.size, 1);
assert.equal([...h.timers.values()][0].ms, 250);
// Visibility changes resume immediately, without integrating the hidden time.
h.setActive(true);
h.loop.wake();
assert.equal(h.timers.size, 0);
h.step(10000);
assert.deepEqual(h.updates.at(-1), { now: 10000, dt: 0 });
h.step(11000);
assert.equal(h.updates.at(-1).dt, 0.05);
h.setActive(false);
h.step(11020);
h.loop.stop();
assert.equal(h.timers.size, 0);
assert.equal(h.frames.size, 0);
// Switching the limit takes effect without recreating the renderer or model.
const toggle = harness();
toggle.loop.start();
for (let i = 0; i < 120; i++) toggle.step((i * 1000) / 120);
assert.equal(toggle.updates.length, 30);
toggle.setLimited(false);
toggle.loop.wake();
toggle.updates.length = 0;
for (let i = 120; i < 240; i++) toggle.step((i * 1000) / 120);
assert.equal(toggle.updates.length, 120);
toggle.setLimited(true);
toggle.loop.wake();
toggle.updates.length = 0;
for (let i = 240; i < 360; i++) toggle.step((i * 1000) / 120);
assert.equal(toggle.updates.length, 30);
toggle.setLimited(false);
toggle.setActive(false);
toggle.step(3000);
assert.equal(toggle.frames.size, 0);
assert.equal(toggle.timers.size, 1);
toggle.loop.stop();
console.log(
  'OK: avatar rendering stays at 30 fps, suspends hidden work and resumes without a time jump.',
);
