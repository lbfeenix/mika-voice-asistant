const readPageHtml = require('./page-fixture.cjs');
// Text generation replaces the previous sound, with playback available after a voice switch.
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
const voice = 'elevenlabs:cs:voice-a';
el('speechVoice').replaceChildren(new w.Option('Loading voices', ''));
el('elevenLabsTtsModel').value = 'eleven_v4';
const previews = [],
  requests = [];
let stops = 0,
  generationFailure = false,
  changes = 0,
  renameGate = null;
w.HlasSettings = {
  csrf: 'token',
  beforeSend: async () => {},
  speechSelection: () => ({ voice, engine: 'elevenlabs' }),
};
w.HlasSpeech = {
  busy: false,
  previewVocalReaction: (clip) => {
    previews.push(clip);
    return true;
  },
  stopRemark: () => stops++,
};
w.addEventListener('hlas:vocal-library-changed', () => changes++);
let groups = [
  {
    id: 'laughter',
    labels: { en: 'Laughter', cs: 'Smích' },
    files: [
      { id: 'initial-sound', name: 'laugh.wav', eligible: true, generated: { prompt: '[laughs]' } },
      {
        id: 'second-sound',
        name: 'chuckle.wav',
        eligible: true,
        generated: { prompt: '[chuckles]' },
      },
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
          voice: path.searchParams.get('voice'),
          csrf: 'token',
          generationError:
            path.searchParams.get('voice') !== voice
              ? 'Select an ElevenLabs voice to generate vocal reactions.'
              : '',
          groups: groups.map((group) => ({
            ...group,
            files: group.files.map((file) => ({
              ...file,
              outdated: file.generated && path.searchParams.get('voice') !== voice,
            })),
          })),
        }),
    };
  assert.equal(options.headers['X-Local-Token'], 'token');
  const body = JSON.parse(options.body);
  if (path.pathname.endsWith('/generate')) {
    if (generationFailure)
      return { ok: false, json: async () => ({ error: 'ElevenLabs credits are exhausted.' }) };
    groups.find((g) => g.id === body.id).files = [
      {
        id: 'new-sound',
        name: 'vocal-reaction.wav',
        eligible: true,
        generated: { prompt: body.prompt },
      },
    ];
  }
  if (path.pathname.endsWith('/create'))
    groups.push({ id: 'new-group', labels: { en: body.name, cs: body.name }, files: [] });
  if (path.pathname.endsWith('/rename')) {
    if (renameGate) await renameGate;
    groups.find((g) => g.id === body.id).labels = { en: body.name, cs: body.name };
  }
  if (path.pathname.endsWith('/delete')) groups = groups.filter((g) => g.id !== body.id);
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
  [...root.querySelectorAll('button')].find(
    (b) => b.title === text || b.textContent.trim() === text,
  );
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
  let group = el('vocalLibraryGroups').querySelector('[data-group="laughter"]');
  assert.equal(group.querySelector('textarea').value, '[laughs]\n[chuckles]');
  assert.equal(
    requests[0].path.searchParams.get('voice'),
    voice,
    'Use the saved voice before the list loads',
  );
  assert.equal(action('Generate vocal reaction', group).disabled, false);
  assert.doesNotMatch(group.textContent, /different voice or model|\[chuckles\]/);
  assert.equal(
    action('Play vocal reaction', group).nextElementSibling,
    action('Delete reaction', group),
  );
  el('speechVoice').replaceChildren(new w.Option('Voice A', voice), new w.Option('Piper', 'local'));
  el('speechVoice').value = voice;
  w.dispatchEvent(new w.Event('hlas:voice-list'));
  await settle();
  group = el('vocalLibraryGroups').querySelector('[data-group="laughter"]');
  assert.equal(group.querySelector('input[type="file"]'), null);
  assert.match(el('vocalLibrary').querySelector('a').href, /elevenlabs-audio-tags-list/);
  action('Play vocal reaction', group).click();
  assert.equal(previews.at(-1).libraryPreview, true);
  assert.equal(previews.at(-1).voice, voice);
  assert.equal(previews.at(-1).id, 'initial-sound');
  group.querySelector('select').value = 'second-sound';
  group.querySelector('select').dispatchEvent(new w.Event('change'));
  action('Play vocal reaction', group).click();
  assert.equal(previews.at(-1).id, 'second-sound');
  w.HlasSpeech.busy = true;
  w.dispatchEvent(new w.Event('hlas:speech-state'));
  assert.equal(action('Play vocal reaction', group).disabled, true);
  w.HlasSpeech.busy = false;
  w.dispatchEvent(new w.Event('hlas:speech-state'));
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
  const prompt = group.querySelector('textarea');
  prompt.value = '[thoughtful] Hmm…';
  prompt.dispatchEvent(new w.Event('input'));
  action('Generate vocal reaction', group).click();
  await settle();
  const generated = requests.find((entry) => entry.path.pathname.endsWith('/generate'));
  assert.deepEqual(JSON.parse(generated.options.body), {
    id: 'laughter',
    prompt: prompt.value,
    voice,
    model: 'eleven_v4',
  });
  group = el('vocalLibraryGroups').querySelector('[data-group="laughter"]');
  action('Play vocal reaction', group).click();
  assert.equal(previews.at(-1).id, 'new-sound');
  generationFailure = true;
  action('Generate vocal reaction', group).click();
  await settle();
  assert.match(el('vocalLibraryStatus').textContent, /credits/);
  action('Play vocal reaction', group).click();
  assert.equal(previews.at(-1).id, 'new-sound');
  el('speechVoice').value = 'local';
  el('speechVoice').dispatchEvent(new w.Event('change'));
  await settle();
  group = el('vocalLibraryGroups').querySelector('[data-group="laughter"]');
  assert.equal(action('Generate vocal reaction', group).disabled, true);
  assert.match(
    action('Generate vocal reaction', group).nextElementSibling.textContent,
    /different voice or model/,
  );
  action('Play vocal reaction', group).click();
  assert.equal(previews.at(-1).id, 'new-sound');
  el('vocalLibraryName').value = 'Sigh';
  el('vocalLibraryAdd').click();
  await settle();
  assert.equal(w.HlasVocalLibrary.groups().length, 2);
  assert.equal(el('vocalLibraryGroups').lastElementChild.dataset.group, 'new-group');
  assert.equal(el('vocalLibraryGroups').lastElementChild.querySelector('details').open, true);
  group = el('vocalLibraryGroups').querySelector('[data-group="laughter"]');
  action('Delete reaction', group).click();
  await settle();
  assert.equal(w.HlasVocalLibrary.groups().length, 2);
  assert.equal(d.querySelector('.delete-confirmation p').textContent, 'Renamed laughter');
  find('No', d.querySelector('.delete-confirmation')).click();
  await settle();
  assert.equal(w.HlasVocalLibrary.groups().length, 2);
  assert.equal(stops, 0);
  action('Delete reaction', group).click();
  await settle();
  find('Yes', d.querySelector('.delete-confirmation')).click();
  await settle();
  assert.equal(w.HlasVocalLibrary.groups().length, 1);
  assert.equal(stops, 1);
  assert.ok(changes >= 4);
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
  w.dispatchEvent(new w.Event('hlas:elevenlabs-key'));
  await settle();
  const bundledGroup = d.querySelector('[data-group="builtin-reaction"]');
  assert.equal(bundledGroup.querySelector('[data-autosave]').disabled, true);
  assert.equal(bundledGroup.querySelector('input[type="file"]'), null);
  assert.equal(bundledGroup.querySelector(':scope > .vrma-item-heading').childElementCount, 2);
  const bundledRemove = action('Delete reaction', bundledGroup);
  assert.equal(bundledRemove.disabled, true);
  assert.ok(bundledRemove.querySelector('.ph-trash'));
  assert.equal(bundledGroup.querySelector('textarea'), null);
  assert.equal(bundledGroup.querySelector('[data-preview]').disabled, false);
  w.dispatchEvent(new w.Event('hlas:speech-state'));
  assert.equal(bundledGroup.querySelector('[data-autosave]').disabled, true);
  assert.equal(bundledRemove.disabled, true);
  dom.window.close();
  console.log('OK: generated library, replacement, errors, offline preview, rename and deletion.');
})().catch((error) => {
  console.error(error);
  dom.window.close();
  process.exitCode = 1;
});
