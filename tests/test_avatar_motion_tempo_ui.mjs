import readPageHtml from './page-fixture.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { VRMAUI } from '../web/avatar-vrma-ui.mjs';

const dom = new JSDOM(readPageHtml(), {
  url: 'http://localhost:8765',
  runScripts: 'outside-only',
});
const w = dom.window,
  d = w.document;
const catalogs = Object.fromEntries(
  ['cs', 'en'].map((lang) => [
    lang,
    JSON.parse(fs.readFileSync(`web/locales/${lang}.json`, 'utf8')),
  ]),
);
let items = [
  {
    id: 'dance',
    name: 'Dance',
    url: '/dance.vrma',
    duration: 12,
    rules: { danceBpm: 126.5, description: '', repeatCount: 1, heightOffsetCm: null },
  },
];
let loaded = 0,
  estimates = 0,
  writes = 0;
const fetch = async (path, options = {}) => {
  if (path === '/dance.vrma') return { ok: true, arrayBuffer: async () => new ArrayBuffer(32) };
  if (path === '/api/animations/update') {
    writes++;
    const { id, name, ...rules } = JSON.parse(options.body);
    items = [{ id, name, url: '/dance.vrma', duration: 12, rules }];
  }
  return {
    ok: true,
    json: async () => {
      if (path.startsWith('/locales/')) return catalogs[path.includes('/cs.') ? 'cs' : 'en'];
      if (path === '/api/settings')
        return { values: { systemAnimationRules: {}, uiLanguage: 'cs' } };
      return { items };
    },
  };
};
w.fetch = fetch;
w.eval(fs.readFileSync('web/i18n.js', 'utf8'));
await w.HlasI18n.ready;
w.HlasSettings = { csrf: 'test' };
const ui = new VRMAUI({
  document: d,
  fetch,
  loadAnimation: async () => {
    loaded++;
    return { duration: 12 };
  },
  estimateBpm: async () => {
    estimates++;
    return {
      bpm: 120,
      confidence: 'high',
      candidates: [120, 60, 240],
    };
  },
});
await ui.start();
ui.setReady(true);
const row = () => d.querySelector('[data-animation-id="dance"]');
const button = () => row().querySelector('[data-estimate-bpm]');
const bpm = () => row().querySelector('[name="danceBpm"]');
assert.equal(d.querySelector('[data-animation-id="system-bow"] [data-estimate-bpm]'), null);
row().querySelector('details').open = true;
await button().onclick();
await new Promise((resolve) => setImmediate(resolve));
assert.equal(loaded, 1);
assert.equal(estimates, 1);
assert.equal(bpm().value, '126.5', 'An estimate never overwrites an existing BPM');
assert.equal(writes, 0, 'Analyzing a clip does not write its properties');
assert.ok(row().textContent.includes('Odhad z pohybu: 120 BPM.'));
assert.equal(row().querySelector('[data-use-bpm="60"]').textContent, 'Použít 60 BPM');
row().querySelector('[data-use-bpm="60"]').click();
await ui.flush();
assert.equal(items[0].rules.danceBpm, 60);
assert.equal(row().querySelector('.animation-bpm-beat').style.animationDuration, '1s');
assert.ok(row().querySelector('details').open);
bpm().value = '';
bpm().dispatchEvent(new w.Event('change', { bubbles: true }));
await ui.flush();
assert.equal(items[0].rules.danceBpm, null, 'Explicitly clearing BPM remains supported');

let finish;
ui.estimateBpm = () =>
  new Promise((resolve) => {
    finish = resolve;
  });
const pending = button().onclick();
assert.equal(button().disabled, true);
ui.render();
assert.equal(button().disabled, true, 'Unrelated renders cannot restart an analysis');
bpm().value = '135';
bpm().dispatchEvent(new w.Event('change', { bubbles: true }));
await ui.flush();
finish({ bpm: null, candidates: [] });
await pending;
await new Promise((resolve) => setImmediate(resolve));
assert.equal(bpm().value, '135', 'Changes made during analysis are preserved');
assert.equal(row().querySelectorAll('[data-use-bpm]').length, 0);
assert.ok(row().textContent.includes('Nepodařilo se najít spolehlivý opakující se rytmus.'));
assert.equal(loaded, 1, 'Analysis reuses the loaded clip');
ui.estimateBpm = async () => {
  throw Error('Broken animation');
};
await button().onclick();
assert.equal(button().disabled, false, 'Failed analysis can be retried');
assert.equal(bpm().value, '135');
ui.estimateBpm = async () => ({
  bpm: 162,
  confidence: 'low',
  method: 'windowed',
  candidates: [162, 81],
});
await button().onclick();
await new Promise((resolve) => setImmediate(resolve));
assert.ok(row().textContent.includes('Předběžný rytmus z krátkých úseků pohybu.'));
assert.equal(bpm().value, '135', 'A local-window suggestion still requires explicit application');
ui.estimateBpm = () =>
  new Promise((resolve) => {
    finish = resolve;
  });
const deleted = button().onclick();
items = [];
ui.items = [];
ui.render();
finish({ bpm: 120, confidence: 'high', candidates: [120] });
await deleted;
assert.equal(row(), null, 'Late analysis cannot recreate a deleted animation');
dom.window.close();
console.log(
  'OK: localized BPM suggestions, explicit application, autosave, drafts, errors and deletion.',
);
