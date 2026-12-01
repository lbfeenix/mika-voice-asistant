const readPageHtml = require('./page-fixture.cjs');
// The editable library previews originals/conversions and uses delete-only file controls.
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  { JSDOM } = require('jsdom');
const dom = new JSDOM(readPageHtml(), {
  url: 'http://127.0.0.1:8765',
  runScripts: 'outside-only',
});
const w = dom.window,
  d = w.document,
  el = (id) => d.getElementById(id);
el('speechVoice').replaceChildren(new w.Option('Voice A', 'a'));
el('speechVoice').value = 'a';
const previews = [],
  requests = [];
let prepare = 0,
  stops = 0,
  changes = 0,
  renameGate = null;
w.HlasSettings = { csrf: 'token', beforeSend: async () => {} };
w.HlasSpeech = {
  busy: false,
  previewVocalReaction: (clip) => {
    previews.push(clip);
    return true;
  },
  stopRemark: () => stops++,
};
w.HlasVocalReactions = { prepare: () => prepare++ };
w.addEventListener('hlas:vocal-library-changed', () => changes++);
let groups = [
  {
    id: 'laughter',
    labels: { en: 'Laughter', cs: 'Smích' },
    files: [
      { id: 'female', name: 'female.wav', gender: 'feminine', converted: true, eligible: true },
      { id: 'male', name: 'male.wav', gender: 'masculine', converted: false, eligible: false },
    ],
  },
];
w.fetch = async (url, options = {}) => {
  const path = new URL(url, w.location);
  requests.push({ path, options });
  if (!options.method)
    return {
      ok: true,
      json: async () =>
        structuredClone({
          voice: el('speechVoice').value,
          csrf: 'token',
          gender: 'feminine',
          groups,
        }),
    };
  assert.equal(options.headers['X-Local-Token'], 'token');
  if (path.pathname.endsWith('/upload')) {
    groups[0].files.push({
      id: 'uploaded-' + groups[0].files.length,
      name: path.searchParams.get('name'),
      gender: path.searchParams.get('gender'),
      converted: false,
      eligible: false,
    });
  } else {
    const body = JSON.parse(options.body);
    if (path.pathname.endsWith('/create'))
      groups.push({ id: 'new-group', labels: { en: body.name, cs: body.name }, files: [] });
    if (path.pathname.endsWith('/rename')) {
      if (renameGate) await renameGate;
      groups.find((g) => g.id === body.id).labels = { en: body.name, cs: body.name };
    }
    if (path.pathname.endsWith('/delete')) {
      if (body.file)
        groups.find((g) => g.id === body.id).files = groups
          .find((g) => g.id === body.id)
          .files.filter((f) => f.id !== body.file);
      else groups = groups.filter((g) => g.id !== body.id);
    }
  }
  return {
    ok: true,
    json: async () => ({ id: path.pathname.endsWith('/create') ? 'new-group' : 'ok' }),
  };
};
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
};
const find = (text, root = d) =>
  [...root.querySelectorAll('button')].find((b) => b.textContent === text);
const action = (text, root = d) =>
  [...root.querySelectorAll('button')].find((b) => b.title === text || b.textContent === text);
w.HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
w.HTMLDialogElement.prototype.close = function (value) {
  this.returnValue = value;
  this.open = false;
  this.dispatchEvent(new w.Event('close'));
};
(async () => {
  w.sortLibraryItems = (await import('../web/library-order.mjs')).sortLibraryItems;
  w.eval(
    fs.readFileSync('web/confirm-deletion.mjs', 'utf8').replace('export function', 'function'),
  );
  w.eval(fs.readFileSync('web/vocal-library.js', 'utf8').replace(/^import .*;\r?\n/gm, ''));
  await settle();
  assert.equal(el('vocalReactionItems'), null, 'No duplicate playback button list');
  assert.equal(w.HlasVocalLibrary.groups()[0].id, 'laughter');
  const female = el('vocalLibraryGroups').querySelector('[data-file="female"]');
  assert.equal(female.parentElement.tagName, 'DIV');
  assert.ok(female.parentElement.classList.contains('vocal-library-files'));
  assert.equal(female.querySelector('details'), null);
  assert.equal(female.querySelectorAll('.vrma-item-heading .vrma-icon').length, 3);
  action('Play original', female).click();
  assert.equal(previews.at(-1).originalPreview, true);
  action('Play converted', female).click();
  assert.equal(previews.at(-1).originalPreview, false);
  assert.equal(previews.at(-1).libraryPreview, true);
  assert.equal(previews.at(-1).voice, 'a');
  assert.equal(
    action('Play converted', el('vocalLibraryGroups').querySelector('[data-file="male"]')).disabled,
    true,
  );
  w.HlasSpeech.busy = true;
  w.dispatchEvent(new w.Event('hlas:speech-state'));
  assert.equal(action('Play original', female).disabled, true);
  w.HlasSpeech.busy = false;
  w.dispatchEvent(new w.Event('hlas:speech-state'));
  let group = el('vocalLibraryGroups').querySelector('[data-group="laughter"]');
  assert.equal(find('Save name', group), undefined);
  assert.equal(find('Upload recordings', group), undefined);
  const name = group.querySelector('input');
  name.focus();
  name.value = 'Renamed laughter';
  name.dispatchEvent(new w.Event('input'));
  await new Promise((resolve) => setTimeout(resolve, 500));
  await settle();
  assert.equal(d.activeElement, name, 'Autosaving keeps the name editor focused');
  assert.equal(w.HlasVocalLibrary.groups()[0].id, 'laughter');
  assert.equal(w.HlasVocalLibrary.groups()[0].labels.en, 'Renamed laughter');
  let releaseRename;
  renameGate = new Promise((resolve) => {
    releaseRename = resolve;
  });
  name.value = 'Intermediate name';
  name.dispatchEvent(new w.Event('change'));
  await settle();
  assert.equal(name.disabled, false, 'Typing remains available during a save');
  name.value = 'Renamed laughter';
  name.dispatchEvent(new w.Event('input'));
  await new Promise((resolve) => setTimeout(resolve, 500));
  renameGate = null;
  releaseRename();
  await settle();
  assert.equal(
    groups[0].labels.en,
    'Renamed laughter',
    'A newer edit is queued while the previous save is pending',
  );
  group = el('vocalLibraryGroups').querySelector('[data-group="laughter"]');
  const files = group.querySelector('input[type="file"]');
  Object.defineProperty(files, 'files', {
    value: [new w.File(['wav'], 'new male.wav'), new w.File(['wav'], 'another.wav')],
  });
  group.querySelector('select').value = 'masculine';
  files.dispatchEvent(new w.Event('change'));
  await settle();
  const uploads = requests.filter((r) => r.path.pathname.endsWith('/upload'));
  assert.equal(uploads.length, 2);
  assert.equal(uploads[0].path.searchParams.get('gender'), 'masculine');
  assert.equal(uploads[0].path.searchParams.get('name'), 'new male.wav');
  const male = el('vocalLibraryGroups').querySelector('[data-file="male"]');
  action('Delete recording', male).click();
  await settle();
  assert.equal(d.querySelector('.delete-confirmation p').textContent, 'male.wav');
  assert.equal(
    requests.filter((r) => r.path.pathname.endsWith('/delete')).length,
    0,
    'Opening the dialog does not delete a recording',
  );
  find('No', d.querySelector('.delete-confirmation')).click();
  await settle();
  assert.ok(male.isConnected);
  assert.equal(stops, 0, 'Cancellation leaves playback untouched');
  action('Delete recording', male).click();
  await settle();
  find('Yes', d.querySelector('.delete-confirmation')).click();
  await settle();
  assert.ok(!el('vocalLibraryGroups').querySelector('[data-file="male"]'));
  assert.equal(stops, 1);
  assert.ok(
    !el('vocalLibraryGroups').querySelector('input[type="checkbox"]'),
    'No per-file enable/disable controls',
  );
  el('vocalLibraryName').value = 'Sigh';
  el('vocalLibraryAdd').click();
  await settle();
  assert.equal(w.HlasVocalLibrary.groups().length, 2);
  assert.equal(el('vocalLibraryGroups').lastElementChild.dataset.group, 'new-group');
  assert.equal(el('vocalLibraryGroups').lastElementChild.querySelector('details').open, true);
  el('vocalLibraryPrepare').click();
  assert.equal(prepare, 1);
  group = el('vocalLibraryGroups').querySelector('[data-group="laughter"]');
  action('Delete reaction', group).click();
  await settle();
  assert.equal(w.HlasVocalLibrary.groups().length, 2);
  assert.equal(d.querySelector('.delete-confirmation p').textContent, 'Renamed laughter');
  find('No', d.querySelector('.delete-confirmation')).click();
  await settle();
  assert.equal(w.HlasVocalLibrary.groups().length, 2);
  assert.equal(stops, 1);
  action('Delete reaction', group).click();
  await settle();
  find('Yes', d.querySelector('.delete-confirmation')).click();
  await settle();
  assert.equal(w.HlasVocalLibrary.groups().length, 1);
  assert.equal(stops, 2);
  assert.ok(changes >= 5);
  groups.push({
    id: 'builtin-reaction',
    labels: { en: 'Bundled reaction' },
    builtin: true,
    files: [
      {
        id: 'builtin-sound',
        name: 'Sample',
        gender: 'feminine',
        eligible: true,
        converted: false,
        builtin: true,
      },
    ],
  });
  w.dispatchEvent(new w.Event('hlas:vocal-reactions'));
  await settle();
  const bundledGroup = d.querySelector('[data-group="builtin-reaction"]');
  assert.equal(bundledGroup.querySelector('[data-autosave]').disabled, true);
  assert.equal(bundledGroup.querySelector('input[type="file"]'), null);
  assert.equal(bundledGroup.querySelector(':scope > .vrma-item-heading'), null);
  assert.equal(
    bundledGroup.querySelector('.vocal-library-file .vrma-item-heading').querySelectorAll('button')
      .length,
    2,
  );
  assert.equal(bundledGroup.querySelector('[data-preview="original"]').disabled, false);
  w.dispatchEvent(new w.Event('hlas:speech-state'));
  assert.equal(bundledGroup.querySelector('[data-autosave]').disabled, true);
  dom.window.close();
  console.log(
    'OK: grouped library, source/converted previews, missing-conversion state, rename, multi-upload, deletion, shared preparation and playback ownership.',
  );
})().catch((error) => {
  console.error(error);
  dom.window.close();
  process.exitCode = 1;
});
