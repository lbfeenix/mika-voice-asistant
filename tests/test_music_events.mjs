import readPageHtml from './page-fixture.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { mountMusicPanel } from '../web/music-ui.mjs';
import { mountReactions } from '../web/reactions.mjs';
const dom = new JSDOM(readPageHtml(), {
  url: 'http://localhost:8765',
  runScripts: 'outside-only',
});
const w = dom.window,
  d = w.document,
  el = (id) => d.getElementById(id);
Object.defineProperty(d, 'hidden', { value: false, configurable: true });
w.requestAnimationFrame = () => 1;
w.cancelAnimationFrame = () => {};
const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings;
const library = structuredClone(defaults.eventReactions);
for (const item of library) {
  item.text = { cs: [], en: [] };
  item.animations = [];
}
const errors = [];
w.HlasSettings = {
  get: (key) => (key === 'eventReactions' ? library : defaults[key]),
  notify: (error) => errors.push(error),
};
const events = mountReactions(d, w),
  requests = [],
  request = events.request;
events.request = (...args) => {
  requests.push(args[0]);
  return request(...args);
};
const input = {
  running: false,
  starts: 0,
  async start() {
    this.starts++;
    this.running = true;
    return true;
  },
  stop() {
    this.running = false;
  },
  sample: () => null,
};
const dispose = mountMusicPanel(d, w, input),
  settle = async () => {
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
  };
const command = async (text) => {
  const event = new w.CustomEvent('hlas:music-command', { cancelable: true, detail: { text } });
  w.dispatchEvent(event);
  assert.equal(event.defaultPrevented, true);
  await settle();
};
el('musicAnalysis').click();
await settle();
assert.equal(input.running, true);
assert.deepEqual(requests, ['music-start']);
await command('poslouchej hudbu');
assert.equal(input.starts, 1, 'A repeated event reuses capture');
await command('tanči podle hudby');
assert.equal(el('musicDance').checked, true);
assert.equal(input.starts, 1);
await command('přestaň tančit');
assert.equal(input.running, true);
assert.equal(el('musicDance').checked, false);
await command('neposlouchej hudbu');
assert.equal(input.running, false);
const before = requests.length;
await command('tanči podle hudby');
assert.deepEqual(requests.slice(before), ['dance-start'], 'Implicit capture has one event owner');
assert.equal(input.starts, 2);
assert.equal(el('musicDance').checked, true);
w.dispatchEvent(new w.Event('hlas:stop-all'));
assert.equal(input.running, false);
input.start = async () => {
  throw Object.assign(Error('Capture denied'), { name: 'NotAllowedError' });
};
await command('poslouchej hudbu');
assert.equal(input.running, false);
assert.match(el('musicStatus').textContent, /denied/);
dispose();
dom.window.close();
console.log(
  'OK: real event controller owns music commands, shared capture, dance operations, stop-all and capture errors.',
);
