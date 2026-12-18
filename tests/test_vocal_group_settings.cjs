const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const distribution = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8'));
let saved = { waitingVocalGroup: 'first', monologueVocalGroup: '' };
const pages = [];
async function page() {
  const dom = new JSDOM(readPageHtml(), {
    url: 'http://localhost',
    runScripts: 'outside-only',
  });
  pages.push(dom);
  const w = dom.window;
  w.fetch = async (_path, options = {}) => {
    if (options.method) Object.assign(saved, JSON.parse(options.body).values);
    return {
      ok: true,
      json: async () => ({
        values: saved,
        defaults: distribution.settings,
        deviceDefaults: distribution.device,
        csrf: 'fixture',
      }),
    };
  };
  w.eval(fs.readFileSync('web/settings.js', 'utf8'));
  await w.HlasSettings.ready;
  w.HlasVocalLibrary = {
    groups: () => [
      { id: 'first', labels: { en: 'First', cs: 'První' } },
      { id: 'second', labels: { en: 'Second', cs: 'Druhá' } },
    ],
  };
  w.eval(fs.readFileSync('web/conversation-vocals.js', 'utf8'));
  return w;
}
const checked = (w, id) =>
  Array.from(w.document.querySelectorAll(`#${id} input:checked`), (input) => input.value);
async function change(w, id, value, enabled) {
  const input = w.document.querySelector(`#${id} input[value=${value}]`);
  input.checked = enabled;
  input.dispatchEvent(new w.Event('change', { bubbles: true }));
  await w.HlasSettings.beforeSend();
}
(async () => {
  let w = await page();
  assert.deepEqual(checked(w, 'waitingVocalGroup'), ['first'], 'Restore a legacy single selection');
  assert.deepEqual(checked(w, 'monologueVocalGroup'), [], 'Restore legacy silence');
  await change(w, 'waitingVocalGroup', 'second', true);
  assert.deepEqual([...saved.waitingVocalGroup].sort(), ['first', 'second']);
  await change(w, 'monologueVocalGroup', 'second', true);
  w = await page();
  assert.deepEqual(
    checked(w, 'waitingVocalGroup').sort(),
    ['first', 'second'],
    'Multiple groups survive reloading',
  );
  assert.deepEqual(
    checked(w, 'monologueVocalGroup'),
    ['second'],
    'The two selections save independently',
  );
  await change(w, 'waitingVocalGroup', 'first', false);
  await change(w, 'waitingVocalGroup', 'second', false);
  w.dispatchEvent(new w.Event('hlas:vocal-library'));
  assert.deepEqual(checked(w, 'waitingVocalGroup'), []);
  w = await page();
  assert.deepEqual(
    checked(w, 'waitingVocalGroup'),
    [],
    'Clearing every group persists across reloads',
  );
  assert.deepEqual(checked(w, 'monologueVocalGroup'), ['second']);
  console.log(
    'OK: checkbox group saving, legacy selections, independent lists, reload and explicit silence.',
  );
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    for (const dom of pages) dom.window.close();
  });
