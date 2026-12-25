import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM(readFileSync(new URL('../web/index.html', import.meta.url), 'utf8'));
globalThis.window = dom.window;
globalThis.document = window.document;
globalThis.CustomEvent = window.CustomEvent;
globalThis.ResizeObserver = class {
  observe() {}
};
window.matchMedia = () => ({ matches: true });
window.HlasSettings = {
  get: () => ({ x: 0, y: 1 }),
  saveWorkspaceAvatarPosition: async () => {},
};
window.innerHeight = 800;
const stage = document.getElementById('avatarStage');
const handle = document.getElementById('workspaceAvatarHandle');
Object.defineProperty(stage, 'offsetHeight', { value: 200 });
stage.getBoundingClientRect = () => ({
  left: 0,
  top:
    (window.innerHeight - stage.offsetHeight) *
    Number(stage.style.getPropertyValue('--workspace-y')),
});
handle.setPointerCapture = () => {};

await import('../web/visual-workspace.mjs');
window.HlasWorkspace.register('test', {
  label: 'Test',
  create: () => ({ element: document.createElement('div') }),
});
const framing = [];
window.addEventListener('hlas:workspace-layout', (event) => framing.push(event.detail.fullBody));
await window.HlasWorkspace.open('test');

function dragAvatar(top) {
  handle.dispatchEvent(
    new window.MouseEvent('pointerdown', { clientY: stage.getBoundingClientRect().top }),
  );
  handle.dispatchEvent(new window.MouseEvent('pointermove', { clientY: top }));
  handle.dispatchEvent(new window.Event('lostpointercapture'));
}

assert.equal(framing.at(-1), false);
dragAvatar(596);
assert.equal(framing.at(-1), false);
dragAvatar(595);
assert.equal(framing.at(-1), true);
window.innerHeight = 700;
window.dispatchEvent(new window.Event('resize'));
assert.equal(framing.at(-1), false);
window.innerHeight = 800;
window.dispatchEvent(new window.Event('resize'));
assert.equal(framing.at(-1), true);
dragAvatar(600);
assert.equal(framing.at(-1), false);
dom.window.close();
console.log('Workspace avatar framing threshold OK');
