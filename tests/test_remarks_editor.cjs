const readPageHtml = require('./page-fixture.cjs');
// Real settings persistence and remarks UI; synthetic local HTTP only.
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  { JSDOM } = require('jsdom');
const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8'));
let config = { values: {} },
  fail = false,
  hold = false,
  release = null;
const writes = [];
async function page() {
  const dom = new JSDOM(readPageHtml(), {
      url: 'http://localhost:8765',
      runScripts: 'outside-only',
    }),
    w = dom.window;
  w.HlasSpeech = { busy: false, stopRemark() {} };
  w.fetch = async (path, options = {}) => {
    if (options.method) {
      assert.equal(options.headers['X-Local-Token'], 'test');
      const patch = JSON.parse(options.body).values;
      writes.push(patch);
      if (hold)
        await new Promise((resolve) => {
          release = resolve;
        });
      if (fail) return { ok: false, json: async () => ({ error: 'Test disk failure' }) };
      config.values = { ...config.values, ...patch };
    }
    return {
      ok: true,
      json: async () => ({
        ...structuredClone(config),
        defaults: structuredClone(defaults.settings),
        deviceDefaults: defaults.device,
        csrf: 'test',
      }),
    };
  };
  w.eval(fs.readFileSync('web/settings.js', 'utf8'));
  await w.HlasSettings.ready;
  w.eval(fs.readFileSync('web/remarks-scheduler.js', 'utf8'));
  w.eval(fs.readFileSync('web/remarks.js', 'utf8'));
  return dom;
}
const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((resolve) => setImmediate(resolve));
};
(async () => {
  let dom = await page(),
    w = dom.window,
    el = (id) => w.document.getElementById(id);
  assert.equal(el('remarksEnabled'), null);
  assert.equal(
    el('addRemark').disabled,
    false,
    'Library editing is independent of speech enablement',
  );
  const before = writes.length;
  await el('addRemark').onclick();
  assert.equal(writes.length, before, 'Both translations are required');
  el('newRemarkCs').value = 'Moje vlastní průpovídka.';
  el('newRemarkEn').value = 'My custom remark.';
  el('newRemarkMood').value = 'Playful';
  el('newRemarkEmotion').value = 'wink';
  el('newRemarkGesture').value = 'curious';
  await el('addRemark').onclick();
  let custom = config.values.remarkLibrary.at(-1);
  assert.equal(config.values.remarkLibrary.length, 19);
  assert.match(custom.id, /^remark-/);
  assert.equal(custom.text.en, 'My custom remark.');
  assert.equal(custom.gesture, 'curious');
  assert.equal(el('remarkChoice').value, custom.id);
  assert.equal(el('remarkText').textContent, custom.text.cs);
  assert.equal(el('newRemarkCs').value, '');
  assert.equal(w.HlasSettings.get('remarkLibrary').length, 19);
  assert.equal(
    defaults.settings.remarkLibrary.length,
    18,
    'Saving must not mutate distribution defaults',
  );
  dom.window.close();
  dom = await page();
  w = dom.window;
  el = (id) => w.document.getElementById(id);
  assert.equal(w.HlasRemarks.library.length, 19, 'Saved additions survive reload');
  el('remarkChoice').value = custom.id;
  el('remarkChoice').dispatchEvent(new w.Event('change'));
  el('editRemark').click();
  assert.equal(el('newRemarkEn').value, 'My custom remark.');
  el('newRemarkEn').value = 'My edited remark.';
  fail = true;
  await el('addRemark').onclick();
  assert.equal(el('newRemarkEn').value, 'My edited remark.');
  assert.equal(
    w.HlasRemarks.library.find((item) => item.id === custom.id).text.en,
    'My custom remark.',
  );
  fail = false;
  await el('addRemark').onclick();
  assert.equal(w.HlasRemarks.library.length, 19);
  assert.equal(el('remarkChoice').value, custom.id);
  assert.equal(
    config.values.remarkLibrary.find((item) => item.id === custom.id).text.en,
    'My edited remark.',
  );
  fail = true;
  await el('removeRemark').onclick();
  assert.equal(w.HlasRemarks.library.length, 19);
  assert.equal(el('remarkChoice').value, custom.id);
  assert.equal(el('remarkStatus').textContent, 'Test disk failure');
  await w.HlasSettings.beforeSend();
  el('newRemarkCs').value = 'Další hláška.';
  el('newRemarkEn').value = 'Another remark.';
  await el('addRemark').onclick();
  assert.equal(el('newRemarkEn').value, 'Another remark.', 'Failed additions preserve the draft');
  assert.equal(w.HlasRemarks.library.length, 19);
  fail = false;
  hold = true;
  const pending = el('addRemark').onclick();
  await settle();
  assert.equal(el('addRemark').disabled, true);
  assert.equal(el('removeRemark').disabled, true);
  const pendingWrites = writes.length;
  await el('addRemark').onclick();
  assert.equal(writes.length, pendingWrites, 'Prevent duplicate saves');
  hold = false;
  release();
  await pending;
  assert.equal(w.HlasRemarks.library.length, 20);
  assert.equal(el('newRemarkEn').value, '');
  while (w.HlasRemarks.library.length) {
    el('remarkMood').value = '';
    el('remarkMood').dispatchEvent(new w.Event('change'));
    await el('removeRemark').onclick();
  }
  assert.deepEqual(config.values.remarkLibrary, []);
  assert.equal(el('removeRemark').disabled, true);
  assert.equal(el('previewRemark').disabled, true);
  dom.window.close();
  dom = await page();
  w = dom.window;
  el = (id) => w.document.getElementById(id);
  assert.equal(w.HlasRemarks.library.length, 0, 'Deleting the last line must not restore defaults');
  el('newRemarkCs').value = 'Nový začátek.';
  el('newRemarkEn').value = 'A fresh start.';
  await el('addRemark').onclick();
  assert.equal(w.HlasRemarks.library.length, 1, 'An empty library can be populated again');
  dom.window.close();
  console.log(
    'OK: settings add/remove, bilingual validation, reload persistence, error/draft recovery, save locking and empty-library replacement.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
