import readPageHtml from './page-fixture.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { createNameComparator, sortLibraryItems } from '../web/library-order.mjs';
import { mountReactions } from '../web/reactions.mjs';
import { mountStates } from '../web/states.mjs';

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
  ['Ab', 'A10', 'a2', 'A_1', 'A__0', 'Chata', 'Citron', 'Čaj', '10', '2', '™', '_mix'].sort(
    createNameComparator('cs'),
  ),
  ['_mix', '™', '2', '10', 'A__0', 'A_1', 'a2', 'A10', 'Ab', 'Citron', 'Čaj', 'Chata'],
);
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
const dom = new JSDOM(readPageHtml());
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

const state = {
  id: 'state',
  name: 'State',
  startEvents: ['custom-a', 'system-z', 'missing'],
  endEvents: ['system-a', 'custom-z'],
};
const events = [
  { id: 'custom-z', event: 'custom', name: 'Zulu' },
  { id: 'system-z', event: 'wake', name: 'Zulu' },
  { id: 'custom-a', event: 'custom', name: 'Alpha' },
  { id: 'system-a', event: 'stop', name: 'Alpha' },
];
w.HlasSettings.get = () => [structuredClone(state)];
Object.defineProperty(w, 'HlasReactions', {
  configurable: true,
  value: {
    library: events,
    label: (item) =>
      d.getElementById('uiLanguage').value === 'cs'
        ? { Alpha: 'Žába', Zulu: 'Čaj' }[item.name]
        : item.name,
  },
});
mountStates(d, w);
const assertStateChoices = (expectedEvents) => {
  for (const field of ['startEvents', 'endEvents']) {
    const choices = [...d.querySelectorAll(`#stateItems [data-field="${field}"]`)];
    assert.deepEqual(
      choices.map((input) => input.value),
      expectedEvents.filter((id) => field === 'startEvents' || id !== 'missing'),
      `${field} lists system events first, then custom events, by localized name`,
    );
    assert.deepEqual(
      choices
        .filter((input) => input.checked)
        .map((input) => input.value)
        .sort(),
      [...state[field]].sort(),
      'Sorting preserves checked and unavailable events',
    );
  }
  for (const select of d.querySelectorAll('#stateItems select')) {
    assert.deepEqual(
      [...select.options].slice(1).map((option) => option.value),
      expected,
      'State animation choices also list system items first',
    );
  }
};
assertStateChoices(['system-a', 'system-z', 'custom-a', 'missing', 'custom-z']);
d.getElementById('uiLanguage').value = 'cs';
w.dispatchEvent(new w.Event('hlas:ui-language'));
assertStateChoices(['system-z', 'system-a', 'custom-z', 'missing', 'custom-a']);
dom.window.close();
console.log('OK: system-first localized catalog sorting preserves editable playback sequences.');
