import readPageHtml from './page-fixture.cjs';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { AvatarLibraryUI } from '../web/avatar-library.mjs';
import { AvatarTest } from '../web/avatar-test.mjs';
import { AvatarGestures } from '../web/avatar-gestures.mjs';

const dom = new JSDOM(readPageHtml());
const document = dom.window.document,
  el = (id) => document.getElementById(id);
const base = { id: 'builtin', name: 'Záložní', version: '1.0', url: '/builtin', builtin: true };
let items = [base],
  selected = 'builtin',
  selectedAvatar = 'builtin',
  badUrl = null,
  failSave = false,
  number = 0;
const loaded = [],
  calls = [];
const fetch = async function (path, options = {}) {
  assert.equal(
    this,
    dom.window,
    'Browser fetch must be called with its Window receiver, never the library instance',
  );
  calls.push({ path, options });
  let payload;
  if (path === '/api/avatars') payload = { items, selected, selectedAvatar, csrf: 'test' };
  else {
    assert.equal(options.headers['X-Local-Token'], 'test');
    if (path.startsWith('/api/avatars/upload?')) {
      const name = decodeURIComponent(path.split('name=')[1]);
      const id = 'model-' + ++number;
      items = [
        ...items,
        { id, name, url: '/model/' + id, version: '1.0', author: 'Autor', size: 100 },
      ];
      payload = { id };
    } else if (path === '/api/avatars/select') {
      if (failSave) return { ok: false, json: async () => ({ error: 'disk full' }) };
      const { id, keepVisualization } = JSON.parse(options.body);
      if (!keepVisualization) selected = id;
      if (id !== 'builtin-jarvis') selectedAvatar = id;
      payload = { items, selected, selectedAvatar };
    } else if (path === '/api/avatars/delete') {
      const id = JSON.parse(options.body).id;
      items = items.filter((item) => item.id !== id);
      if (selected === id) selected = 'builtin';
      if (selectedAvatar === id) selectedAvatar = 'builtin';
      payload = { items, selected, selectedAvatar };
    } else throw Error(path);
  }
  return { ok: true, json: async () => payload };
};
const ui = new AvatarLibraryUI({
  document,
  fetch,
  loadModel: async (url) => {
    loaded.push(url);
    if (url === badUrl) throw Error('Bad model');
  },
});
await ui.start();
assert.equal(loaded.at(-1), '/builtin');
const second = { ...base, id: 'builtin-second', name: 'Second sample', url: '/builtin-second' };
items.push(second);
await ui.refresh();
await ui.choose(second.id);
assert.equal(el('avatarDelete').disabled, true);
const beforeDelete = calls.length;
await ui.remove();
assert.equal(calls.length, beforeDelete, 'Bundled models cannot be deleted through the UI');
await ui.choose('builtin');
items = items.filter((item) => item.id !== second.id);
await ui.refresh();
assert.equal(el('avatarDelete').disabled, true);
Object.defineProperty(el('avatarUpload'), 'files', {
  configurable: true,
  value: [1, 2, 3].map((i) => ({ name: `Postava ${i}.vrm`, size: 100 })),
});
await ui.upload();
const picker = el('avatarModel'),
  options = el('avatarOptions');
assert.equal(picker.getAttribute('popovertarget'), options.id);
assert.equal(options.children.length, 4);
assert.equal(picker.querySelectorAll('#avatarModelName span').length, 1);
assert.equal(options.querySelectorAll('img').length, 0);
const preview = options.querySelector('button[value="model-2"] span');
assert.equal(
  preview.style.getPropertyValue('--avatar-thumbnail'),
  'url("/api/avatars/thumbnail?id=model-2")',
);
assert.equal(selected, 'builtin');
assert.equal(calls.filter((call) => call.path.startsWith('/api/avatars/upload?')).length, 3);
const current = options.querySelector('[aria-selected="true"]');
current.focus();
current.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
assert.equal(document.activeElement, current.nextElementSibling);
let closed = false;
options.hidePopover = () => {
  closed = true;
};
await options.onclick({ target: preview });
assert.ok(closed);
assert.equal(picker.querySelector('#avatarModelName span').style.cssText, preview.style.cssText);
assert.equal(selected, 'model-2');
assert.equal(loaded.at(-1), '/model/model-2');
assert.equal(el('avatarDelete').disabled, false);
badUrl = '/model/model-3';
await ui.choose('model-3');
assert.equal(selected, 'model-2');
assert.equal(el('avatarModel').value, 'model-2');
assert.ok(el('avatarLibraryStatus').textContent.includes('Bad model'));
badUrl = null;
failSave = true;
await ui.choose('model-1');
assert.equal(
  loaded.at(-1),
  '/model/model-2',
  'Restore visible model if persisting selection fails',
);
failSave = false;
await ui.remove();
assert.equal(selected, 'builtin');
assert.equal(loaded.at(-1), '/builtin');
assert.equal(options.children.length, 3);
assert.equal(el('avatarDelete').disabled, true);
ui.items.find((item) => item.id === 'builtin').repairs = ['Enabled expression eye tracking'];
ui.render();
assert.ok(el('avatarModelInfo').textContent.includes('Automatic facial repairs applied.'));
// A persisted broken model is recovered to the built-in model on startup.
selected = selectedAvatar = 'model-1';
badUrl = '/model/model-1';
await ui.start();
assert.equal(selected, 'builtin');
assert.equal(loaded.at(-1), '/builtin');
items.push({
  id: 'builtin-jarvis',
  name: 'Jarvis',
  renderer: 'jarvis',
  system: true,
  builtin: true,
  url: '',
});
await ui.refresh();
await ui.choose('model-3');
const mode = el('visualizationMode');
assert.equal(mode.disabled, false);
assert.equal(mode.value, 'avatar');
assert.equal(options.querySelector('[value="builtin-jarvis"]'), null);
mode.value = 'jarvis';
await mode.onchange();
assert.equal(selected, 'builtin-jarvis');
assert.equal(loaded.at(-1), '');
assert.equal(el('avatarModel').disabled, false);
assert.equal(el('avatarDelete').disabled, false);
const jarvisLoads = loaded.length;
await ui.choose('model-1');
assert.equal(selected, 'builtin-jarvis');
assert.equal(selectedAvatar, 'model-1');
assert.equal(loaded.length, jarvisLoads);
failSave = true;
await ui.choose('model-3');
assert.equal(picker.value, 'model-1');
failSave = false;
await ui.remove();
assert.equal(selected, 'builtin-jarvis');
assert.equal(selectedAvatar, 'builtin');
assert.equal(loaded.length, jarvisLoads);
assert.equal(el('avatarDelete').disabled, true);
await ui.choose('model-3');
assert.equal(el('avatarModelWarning').hidden, true);
await ui.start();
assert.equal(mode.value, 'jarvis');
assert.equal(el('avatarModel').value, 'model-3');
failSave = true;
mode.value = 'avatar';
await mode.onchange();
assert.equal(mode.value, 'jarvis');
assert.equal(loaded.at(-1), '');
assert.equal(el('visualizationStatus').textContent, 'Could not switch visualization.');
failSave = false;
mode.value = 'avatar';
await mode.onchange();
assert.equal(selected, 'model-3');
assert.equal(loaded.at(-1), '/model/model-3');
assert.equal(el('avatarModel').disabled, false);
mode.value = 'jarvis';
await mode.onchange();
badUrl = '/model/model-3';
mode.value = 'avatar';
await mode.onchange();
assert.equal(selected, 'builtin');
assert.equal(loaded.at(-1), '/builtin');
assert.match(el('visualizationStatus').textContent, /fallback avatar was loaded/);
const demo = new AvatarTest(),
  gestures = new AvatarGestures();
demo.start(10, gestures);
assert.equal(gestures.sample(10.5).face, 'smile');
demo.update(12.81, gestures);
assert.equal(gestures.sample(12.81).side, 'left');
demo.update(15.61, gestures);
assert.equal(gestures.sample(15.61).kind, 'nod');
assert.equal(demo.update(16.81, gestures), true);
assert.equal(gestures.sample(16.81), null);
dom.window.close();
console.log(
  'OK: multi-upload, selection persistence, failed-load/save recovery, deletion/fallback and ordered avatar animation test.',
);
