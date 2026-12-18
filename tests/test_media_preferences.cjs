const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const distribution = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8'));
let config = { values: {} };
let rejectSave = false;

async function page(legacy) {
  const dom = new JSDOM(readPageHtml(), {
    url: 'http://localhost:8765',
    runScripts: 'outside-only',
  });
  const w = dom.window;
  if (legacy !== undefined)
    w.localStorage.setItem('hlas.device.v1', JSON.stringify({ values: { microphone: legacy } }));
  w.fetch = async (path, options = {}) => {
    if (options.method) {
      if (rejectSave) return { ok: false, json: async () => ({ error: 'disk full' }) };
      Object.assign(config.values, JSON.parse(options.body).values);
    }
    return {
      ok: true,
      json: async () => ({
        ...structuredClone(config),
        defaults: distribution.settings,
        deviceDefaults: distribution.device,
        speechRecognition: distribution.speechRecognition,
        csrf: 'test',
      }),
    };
  };
  w.eval(fs.readFileSync('web/settings.js', 'utf8'));
  await w.HlasSettings.ready;
  return dom;
}

function devices(w, id, entries) {
  const select = w.document.getElementById(id);
  select.replaceChildren(new w.Option('System default', ''));
  for (const [value, label] of entries) {
    const option = new w.Option(label || 'Unnamed device', value);
    option.dataset.deviceLabel = label;
    select.add(option);
  }
  w.HlasSettings.restoreSelect(id);
  return select;
}

(async () => {
  let dom = await page('old-microphone');
  assert.equal(config.values.microphone, 'old-microphone');
  assert.equal(
    JSON.parse(dom.window.localStorage.getItem('hlas.device.v1')).values.microphone,
    undefined,
  );
  for (const id of ['microphone', 'cameraDevice']) {
    const select = devices(dom.window, id, [['original-id', 'USB device']]);
    select.value = 'original-id';
    select.dispatchEvent(new dom.window.Event('change'));
    await dom.window.HlasSettings.flush();
    assert.equal(config.values[id], 'original-id');
    assert.equal(config.values[id + 'Label'], 'USB device');
  }
  dom.window.close();

  dom = await page('outdated-browser-choice');
  const w = dom.window;
  for (const id of ['microphone', 'cameraDevice']) {
    const select = devices(w, id, [['other-browser-id', 'USB device']]);
    assert.equal(select.value, 'other-browser-id');
    assert.equal(w.HlasSettings.get(id), 'other-browser-id');
    assert.equal(config.values[id], 'original-id', 'Resolving must preserve the shared choice');
    devices(w, id, [['unrelated', 'Different device']]);
    assert.equal(w.HlasSettings.get(id), '', 'Missing device falls back to the system default');
    devices(w, id, [
      ['one', 'USB device'],
      ['two', 'USB device'],
    ]);
    assert.equal(w.HlasSettings.get(id), '', 'Ambiguous names must not select an arbitrary device');
    devices(w, id, [['hidden', '']]);
    assert.equal(w.HlasSettings.get(id), '');
    devices(w, id, [['visible', 'USB device']]);
    assert.equal(w.HlasSettings.get(id), 'visible', 'Permission makes saved names resolvable');
    select.value = '';
    select.dispatchEvent(new w.Event('change'));
    await w.HlasSettings.flush();
    assert.equal(config.values[id], '');
    assert.equal(config.values[id + 'Label'], '');
  }
  w.close();
  dom = await page('stale-selection');
  assert.equal(config.values.microphone, '', 'An explicit default overrides a legacy selection');
  dom.window.close();

  config = { values: {} };
  rejectSave = true;
  dom = await page('retry-microphone');
  assert.equal(
    JSON.parse(dom.window.localStorage.getItem('hlas.device.v1')).values.microphone,
    'retry-microphone',
  );
  rejectSave = false;
  await dom.window.HlasSettings.flush();
  assert.equal(config.values.microphone, 'retry-microphone');
  dom.window.close();
  console.log(
    'OK: shared media preferences, migration, browser ID changes and default selections.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
