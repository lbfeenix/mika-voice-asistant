import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { sortLibraryItems } from '../web/library-order.mjs';
import { mountReactions } from '../web/reactions.mjs';

const items = [
  { id: 'user10', name: 'Animation 10' },
  { id: 'system-z', name: 'Zulu', system: true },
  { id: 'user2', name: 'Animation 2' },
  { id: 'builtin-a', name: 'Alpha', builtin: true },
];
const original = structuredClone(items);
const expected = ['builtin-a', 'system-z', 'user2', 'user10'];
assert.deepEqual(
  sortLibraryItems(items, 'cs').map((item) => item.id),
  expected,
);
assert.deepEqual(items, original, 'Rendering must not mutate the source catalog');
assert.deepEqual(
  sortLibraryItems(
    [
      { id: 'c', name: 'Čaj' },
      { id: 'b', name: 'Cukr' },
    ],
    'cs',
  ).map((item) => item.id),
  ['b', 'c'],
);

const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings;
const dom = new JSDOM(fs.readFileSync('web/index.html', 'utf8'));
const w = dom.window;
const d = w.document;
d.getElementById('uiLanguage').value = 'en';
let stored = structuredClone(defaults.eventReactions);
stored.find((item) => item.event === 'wake').animations = ['user10', 'system-z'];
w.HlasSettings = {
  get: (key) => (key === 'eventReactions' ? structuredClone(stored) : defaults[key]),
  async saveEventReactions(value) {
    stored = structuredClone(value);
    return structuredClone(value);
  },
};
w.HlasAvatarReactions = { items: () => items, stop() {} };
mountReactions(d, w);
const greeting = stored.find((item) => item.event === 'wake');
const row = d.querySelector(`[data-event-id="${greeting.id}"]`);
const inputs = () => [...row.querySelectorAll('[data-animation]')];
assert.deepEqual(
  inputs().map((input) => input.value),
  expected,
);
assert.equal(
  row.querySelector('[data-animation=user10]').nextElementSibling.textContent,
  '1. Animation 10',
);
assert.equal(
  row.querySelector('[data-animation=system-z]').nextElementSibling.textContent,
  '2. Zulu',
);

const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
};
row.querySelector('[data-field=cooldown]').dispatchEvent(new w.Event('change', { bubbles: true }));
await settle();
assert.deepEqual(stored.find((item) => item.id === greeting.id).animations, ['user10', 'system-z']);
row.querySelector('[data-animation=system-z]').parentElement.querySelector('button').click();
await settle();
assert.deepEqual(stored.find((item) => item.id === greeting.id).animations, ['system-z', 'user10']);
assert.deepEqual(
  inputs().map((input) => input.value),
  expected,
  'Sequence changes keep alphabetical display order',
);
row.querySelector('[data-animation=user2]').click();
await settle();
assert.deepEqual(stored.find((item) => item.id === greeting.id).animations, [
  'system-z',
  'user10',
  'user2',
]);
row.querySelector('[data-animation=user10]').click();
await settle();
assert.deepEqual(stored.find((item) => item.id === greeting.id).animations, ['system-z', 'user2']);
w.dispatchEvent(new w.Event('hlas:ui-language'));
assert.deepEqual(
  inputs().map((input) => input.value),
  expected,
);
assert.equal(row.querySelector('[data-animation=user2]').checked, true);
dom.window.close();
console.log('OK: system-first localized catalog sorting preserves editable playback sequences.');
