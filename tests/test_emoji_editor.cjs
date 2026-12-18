const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  { JSDOM } = require('jsdom');
(async () => {
  const dom = new JSDOM(readPageHtml(), { runScripts: 'outside-only' }),
    w = dom.window;
  let saved,
    saves = 0,
    played;
  const { confirmDeletion } = await import('../web/confirm-deletion.mjs');
  w.sortLibraryItems = (await import('../web/library-order.mjs')).sortLibraryItems;
  w.confirmDeletion = confirmDeletion;
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function (value) {
    this.returnValue = value;
    this.open = false;
    this.dispatchEvent(new w.Event('close'));
  };
  const wait = () => new Promise((resolve) => setTimeout(resolve, 450));
  w.HlasSettings = {
    get: () => [],
    saveEmojiMappings: async (value) => {
      saved = JSON.parse(JSON.stringify(value));
      saves++;
    },
  };
  w.HlasAvatarReactions = {
    play: async (id) => {
      played = id;
    },
    items: () => [
      { id: 'system-wake', name: 'Wave', system: true },
      { id: 'a'.repeat(32), name: 'My animation' },
    ],
  };
  w.eval(fs.readFileSync('web/emoji-editor.js', 'utf8').replace(/^import .*;\r?\n/gm, ''));
  assert.equal(w.document.getElementById('emojiMappingSave'), null);
  assert.ok(
    w.document.getElementById('emojiMappingEditor').classList.contains('settings-disclosure'),
  );
  w.document.getElementById('emojiMappingAdd').click();
  const row = w.document.querySelector('.emoji-mapping-row');
  assert.deepEqual(
    [...row.querySelector('select[aria-label=Animation]').options].map((option) => option.value),
    ['', 'system-wake', 'a'.repeat(32)],
  );
  const play = row.querySelector('.emoji-mapping-play');
  assert.equal(play.disabled, true);
  const input = row.querySelector('input:not([type=checkbox])');
  input.value = '👋 👋🏽';
  input.dispatchEvent(new w.Event('input'));
  const selects = row.querySelectorAll('select');
  selects[0].value = 'happy';
  selects[0].dispatchEvent(new w.Event('change'));
  selects[1].value = 'a'.repeat(32);
  selects[1].dispatchEvent(new w.Event('change'));
  assert.equal(play.disabled, false);
  play.click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(played, 'a'.repeat(32));
  assert.equal(play.nextElementSibling.className, 'emoji-mapping-delete');
  await wait();
  assert.equal(saves, 1, 'Rapid edits are coalesced into one automatic save');
  assert.deepEqual(saved, [
    { tokens: ['👋', '👋🏽'], emotion: 'happy', animation: 'a'.repeat(32), enabled: true },
  ]);
  const remove = row.querySelector('.emoji-mapping-delete');
  assert.equal(remove.textContent.trim(), '');
  assert.ok(remove.querySelector('.ph-light.ph-trash[aria-hidden="true"]'));
  assert.equal(row.lastElementChild, remove);
  remove.click();
  await new Promise((resolve) => setImmediate(resolve));
  w.document.querySelector('dialog.delete-confirmation button.secondary').click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(saves, 1, 'Cancelled deletion does not save');
  assert.ok(row.isConnected);
  remove.click();
  await new Promise((resolve) => setImmediate(resolve));
  w.document.querySelector('dialog.delete-confirmation button:not(.secondary)').click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(saved, []);
  w.document.getElementById('emojiMappingAdd').click();
  const firstInput = w.document.querySelector('.emoji-mapping-row input:not([type=checkbox])');
  firstInput.value = 'Existing draft';
  firstInput.dispatchEvent(new w.Event('input'));
  w.document.getElementById('emojiMappingAdd').click();
  const inputs = w.document.querySelectorAll('.emoji-mapping-row input:not([type=checkbox])');
  assert.equal(inputs[0].value, '', 'New mappings appear above existing drafts');
  assert.equal(inputs[1].value, 'Existing draft');
  assert.equal(w.document.activeElement, inputs[0]);
  dom.window.close();
  console.log(
    'OK: emoji editor adds, selects uploaded clips, autosaves, confirms deletion and preserves empty deletion.',
  );
})();
