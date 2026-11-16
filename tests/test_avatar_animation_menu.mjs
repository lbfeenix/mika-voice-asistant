import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { setupAnimationMenu } from '../web/avatar-animation-menu.mjs';
const dom = new JSDOM(fs.readFileSync('web/index.html', 'utf8'), { pretendToBeVisual: true });
const w = dom.window,
  d = w.document,
  button = d.getElementById('avatarAnimationMenuButton'),
  menu = d.getElementById('avatarAnimationMenu');
setupAnimationMenu(d);
button.click();
assert.equal(menu.hidden, true, 'Cannot open before model is ready');
button.disabled = false;
for (const item of menu.querySelectorAll('button')) item.disabled = false;
let calls = 0;
d.getElementById('avatarBow').onclick = () => calls++;
button.click();
assert.equal(menu.hidden, false);
assert.equal(button.getAttribute('aria-expanded'), 'true');
assert.equal(d.activeElement.id, 'avatarWave');
d.getElementById('avatarBow').click();
assert.equal(calls, 1);
assert.equal(menu.hidden, true);
assert.equal(d.activeElement, button);
let exports = 0;
w.addEventListener('hlas:export-animation', (event) => {
  exports++;
  assert.equal(event.detail.kind, 'bow');
});
button.click();
menu.querySelector('[data-export-animation="bow"]').click();
assert.equal(exports, 1);
assert.equal(calls, 1, 'Download must not play the animation');
assert.equal(menu.hidden, true);
button.click();
d.body.click();
assert.equal(menu.hidden, true, 'Outside click dismisses menu');
const key = (target, key) =>
  target.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
key(button, 'ArrowUp');
assert.equal(d.activeElement.dataset.exportAnimation, 'test');
key(menu, 'ArrowDown');
assert.equal(d.activeElement.id, 'avatarWave');
key(menu, 'End');
assert.equal(d.activeElement.dataset.exportAnimation, 'test');
key(menu, 'Home');
assert.equal(d.activeElement.id, 'avatarWave');
let escaped = 0;
d.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') escaped++;
});
key(menu, 'Escape');
assert.equal(menu.hidden, true);
assert.equal(escaped, 0, 'Escape dismisses menu before dialog');
button.click();
key(menu, 'Tab');
assert.equal(menu.hidden, true);
button.click();
d.getElementById('avatarView').focus();
assert.equal(menu.hidden, true);
button.getBoundingClientRect = () => ({ top: w.innerHeight - 100, bottom: w.innerHeight - 60 });
button.click();
assert.equal(menu.style.top, 'auto', 'Menu opens upwards near bottom');
w.dispatchEvent(new w.Event('resize'));
assert.equal(menu.hidden, true);
dom.window.close();
console.log(
  'OK: animation menu selection, single action, outside click, keyboard, focus, disabled state and upward positioning.',
);
