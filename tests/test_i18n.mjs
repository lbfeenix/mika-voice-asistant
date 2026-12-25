import readPageHtml from './page-fixture.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { VRMAUI } from '../web/avatar-vrma-ui.mjs';
import { systemAnimations } from '../web/avatar-system.mjs';
import { createNameComparator } from '../web/library-order.mjs';
const en = JSON.parse(fs.readFileSync('web/locales/en.json', 'utf8'));
const cs = JSON.parse(fs.readFileSync('web/locales/cs.json', 'utf8'));
assert.deepEqual(Object.keys(en).sort(), Object.keys(cs).sort());
assert.equal(Object.hasOwn(en, 'Jazyky'), false, 'Catalog keys must not use the Czech source text');
assert.equal(en.Languages, 'Languages');
assert.equal(cs.Languages, 'Jazyky');
assert.equal(cs['Thinking'], 'Přemýšlí');
assert.equal(cs['Thinking (animation)'], 'Zamyšlení');

for (const [key, value] of Object.entries(en))
  assert.deepEqual(
    (key.match(/\{\d+\}/g) || []).sort(),
    (value.match(/\{\d+\}/g) || []).sort(),
    key,
  );
const distributionDefaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8'));
let config = {
  values: {
    assistantAddress: 'Anno',
    speechVoice: 'cs_CZ-kasandra-medium',
    uiLanguage: 'cs',
    communicationLanguage: 'cs',
  },
};
async function page() {
  const dom = new JSDOM(readPageHtml(), {
      url: 'http://127.0.0.1:8765',
      runScripts: 'outside-only',
    }),
    w = dom.window;
  w.HlasNameOrder = createNameComparator;
  w.fetch = async (path, options = {}) => {
    if (path === '/locales/en.json') return { ok: true, json: async () => en };
    if (path === '/locales/cs.json') return { ok: true, json: async () => cs };
    assert.equal(path, '/api/settings');
    if (options.method)
      config = { ...config, values: { ...config.values, ...JSON.parse(options.body).values } };
    return {
      ok: true,
      json: async () => ({
        ...config,
        defaults: distributionDefaults.settings,
        deviceDefaults: distributionDefaults.device,
        csrf: 'token',
      }),
    };
  };
  w.eval(fs.readFileSync('web/i18n.js', 'utf8'));
  await w.HlasI18n.ready;
  w.eval(fs.readFileSync('web/theme.js', 'utf8'));
  w.eval(fs.readFileSync('web/settings.js', 'utf8'));
  await w.HlasSettings.ready;
  return dom;
}
const dom = await page(),
  w = dom.window,
  d = w.document,
  el = (id) => d.getElementById(id),
  settle = () => new Promise((r) => setImmediate(r));
const change = async (id, value) => {
  el(id).value = value;
  el(id).dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  await settle();
};
const optionLabels = (id) => [...el(id).options].map((option) => option.label);
const customOptions = d.createElement('select');
customOptions.id = 'customOptions';
customOptions.dataset.i18nSort = '';
customOptions.append(...['A', '10', '2', '™', '_Custom'].map((name) => new w.Option(name)));
d.body.append(customOptions);
await settle();
assert.deepEqual(optionLabels('customOptions'), ['_Custom', '™', '2', '10', 'A']);
assert.deepEqual(optionLabels('llmProvider'), ['ChatGPT', 'Ollama']);
assert.deepEqual(optionLabels('themeColor'), [
  'Fialová',
  'Jantarová',
  'Modrá',
  'Růžová',
  'Šedá',
  'Tyrkysová',
  'Zelená',
]);
assert.equal(el('themeColor').querySelector('[value="turquoise"]').label, 'Tyrkysová');
await change('themeColor', 'turquoise');
assert.equal(d.documentElement.dataset.color, 'turquoise');
assert.equal(config.values.themeColor, 'turquoise');
await change('themeColor', 'gray');
assert.equal(d.documentElement.dataset.color, 'gray');
delete d.documentElement.dataset.color;
w.eval(fs.readFileSync('web/theme.js', 'utf8'));
assert.equal(d.documentElement.dataset.color, 'gray', 'The first-paint theme cache restores gray');
w.eval(fs.readFileSync('web/app.js', 'utf8'));
assert.equal(el('sampleText').textContent, cs['Speech recognition sample']);

assert.equal(
  el('musicDanceRandomTurning').parentElement.textContent.trim(),
  'Náhodné otáčení při tanci',
);
assert.equal(
  el('musicDanceRandomTurning').parentElement.nextElementSibling.textContent.trim(),
  cs['Random turns and pauses, up to 30° to either side.'],
);
assert.equal(el('vrmaUpload').accept, '.fbx,.vroidpose,.vrma');
assert.equal(d.querySelector('label[for="vrmaUpload"]').textContent.trim(), 'Nahrát animace');
assert.equal(
  el('vrmaUpload').nextElementSibling.textContent.trim(),
  'Soubory Mixamo FBX do 32 MiB se převedou na VRMA přímo v aplikaci.',
);
el('speechVoice').replaceChildren(
  new w.Option('Kasandra', 'cs_CZ-kasandra-medium'),
  new w.Option('Amy', 'en_US-amy-medium'),
);
w.HlasSettings.restoreSelect('speechVoice');
assert.equal(w.HlasI18n.t('Languages'), 'Jazyky');
assert.equal(el('savedMemoriesHeading').textContent.trim(), 'Paměti');
assert.equal(w.HlasI18n.t('Memories'), 'Paměti');
assert.match(el('ollamaToolsWarning').textContent, /Tento model nepodporuje volání nástrojů/);
assert.match(el('ollamaToolsWarning').textContent, /Ovládání Home Assistantu a volně formulované/);
for (const [selector, title] of [
  ['#assistantSettings', 'Profil asistenta'],
  ['#cameraSettings', 'Kamera'],
  ['#componentPanel', 'Hlasové komponenty'],
  ['#connectionSettings', 'AI model a chat (LLM)'],
  ['#conversationMemory', 'Souhrny a paměť'],
  ['#profileSettings', 'Můj profil'],
  ['#recognitionSettings', 'Přepis řeči na text (STT)'],
  ['#resourceSettings', 'Úspora prostředků'],
  ['#speechSettings', 'Hlas odpovědi (TTS)'],
  ['#vocalReactionSettings', 'Hlasové projevy'],
]) {
  assert.ok(
    d
      .querySelector(selector + '>summary')
      .textContent.trimStart()
      .startsWith(title),
  );
}

assert.equal(
  w.HlasI18n.t('Waiting for a question beginning with “Mika”.'),
  'Čekám na otázku začínající oslovením „Mika“.',
);
assert.equal(
  w.HlasI18n.t('Conversation ended. Waiting for a question beginning with “Anna”.'),
  'Rozhovor ukončen. Čekám na otázku začínající oslovením „Anna“.',
);
assert.equal(
  el('listenTimeout').previousElementSibling.textContent,
  'Ukončit rozhovor bez oslovení po nečinnosti',
);
assert.equal(w.HlasI18n.t('Unknown future key'), 'Unknown future key');
assert.equal(
  w.HlasI18n.t('The attachment is corrupt or was modified outside the app.'),
  'Příloha je poškozená nebo byla změněna mimo aplikaci.',
);
assert.equal(w.HlasI18n.t('Animation not found.'), 'Animace nebyla nalezena.');
assert.equal(
  w.HlasI18n.t('Not saved: Invalid animation assignment.'),
  'Neuloženo: Neplatné přiřazení animace.',
);
assert.equal(
  w.HlasI18n.t('Playing: Settings.'),
  'Přehrávám: Settings.',
  'Animation names inside placeholders must stay unchanged',
);
assert.equal(w.HlasI18n.t('4 messages'), '4 zpráv');
const settingsLabels = [
  [
    'homeEnabled',
    'Enable Home Assistant tools in conversations',
    'Povolit nástroje Home Assistanta v rozhovorech',
  ],
  ['recognitionEnabled', 'Enable speech recognition', 'Zapnout přepis řeči'],
  ['splitSpeechClauses', 'Split sentences into smaller clauses', 'Rozdělovat souvětí po částech'],
].map(([id, english, czech]) => [el(id).parentElement, english, czech]);
settingsLabels.push(
  [el('chatLogin'), 'Continue with ChatGPT', 'Pokračovat s ChatGPT'],
  [el('exportConversationJson'), 'Export JSON', 'Exportovat JSON'],
  [el('uiLanguage').options[1], 'English', 'Angličtina'],
);
for (const [node, , czech] of settingsLabels) assert.equal(node.textContent.trim(), czech);
assert.match(w.HlasI18n.sourceText(el('splitSpeechClauses').parentElement), /smaller\s+clauses/);
assert.equal(
  w.HlasI18n.t('Split sentences into smaller\n    clauses'),
  'Rozdělovat souvětí po částech',
);
assert.match(el('avatarAnimationLibrary').textContent, /Přehrává se první klip do 300 sekund/);
assert.equal(w.HlasI18n.t('Unlisted\n    text'), 'Unlisted\n    text');
const knowledgeLabels = [
  ['#knowledgePinsTab', 'Favorites', 'Oblíbené'],
  ['#knowledgeHistoryTab', 'Messages', 'Zprávy'],
];
for (const [selector, , czech] of knowledgeLabels)
  assert.equal(d.querySelector(selector).textContent.trim(), czech);
assert.equal(w.HlasI18n.t('Bubble'), 'Bublina');
await change('uiLanguage', 'en');
for (const [selector, english] of knowledgeLabels)
  assert.equal(d.querySelector(selector).textContent.trim(), english);
assert.deepEqual(optionLabels('llmProvider'), ['ChatGPT', 'Ollama']);
assert.deepEqual(optionLabels('themeColor'), [
  'Amber',
  'Blue',
  'Gray',
  'Green',
  'Purple',
  'Rose',
  'Turquoise',
]);
assert.equal(el('themeColor').value, 'gray');
assert.equal(el('sampleText').textContent, cs['Speech recognition sample']);
assert.equal(w.HlasI18n.t('Načtení / stažení:'), 'Loading / download:');
assert.equal(d.documentElement.lang, 'en');
assert.equal(el('languageHeading').textContent, 'Languages');
for (const [node, english] of settingsLabels) assert.equal(node.textContent.trim(), english);
assert.match(el('ollamaToolsWarning').textContent, /This model does not support tool calling/);
assert.match(el('ollamaToolsWarning').textContent, /Home Assistant control and flexible Mika/);
for (const [selector, title] of [
  ['#recognitionSettings', 'Speech to text (STT)'],
  ['#connectionSettings', 'AI model and chat (LLM)'],
  ['#speechSettings', 'Response voice (TTS)'],
]) {
  assert.ok(
    d
      .querySelector(selector + '>summary')
      .textContent.trimStart()
      .startsWith(title),
  );
}
assert.equal(el('assistantAddress').value, 'Anno');
assert.equal(el('communicationLanguage').value, 'cs');
assert.equal(
  w.HlasI18n.t('Čekám na otázku začínající oslovením „Ahoj [Mika]“.'),
  'Waiting for a question beginning with “Ahoj [Mika]”.',
);
assert.equal(w.HlasI18n.t('Mikrofon: -42 dBFS'), 'Microphone: -42 dBFS');
assert.equal(
  w.HlasI18n.t('Waiting for a question beginning with “Mika”.'),
  'Waiting for a question beginning with “Mika”.',
);
assert.equal(w.HlasI18n.english('Zamyšlení'), 'Thinking');

el('listenStatus').textContent = 'Zachycena řeč — čekám na pauzu…';
await settle();
assert.equal(el('listenStatus').textContent, 'Speech detected — waiting for a pause…');
assert.equal(w.HlasI18n.sourceText(el('listenStatus')), 'Zachycena řeč — čekám na pauzu…');
const raw = d.createElement('div');
raw.className = 'chat-content';
raw.textContent = 'Nastavení';
el('chatMessages').append(raw);
const transcript = d.createElement('p');
transcript.className = 'transcript';
transcript.textContent = 'Připraveno';
d.body.append(transcript);
const source = d.createElement('div');
source.className = 'source-links';
source.innerHTML = '<a href="https://example.com">Nastavení</a>';
d.body.append(source);
el('question').value = 'Nastavení';
await settle();
assert.equal(raw.textContent, 'Nastavení');
assert.equal(transcript.textContent, 'Připraveno');
assert.equal(source.textContent, 'Nastavení');
assert.equal(el('question').value, 'Nastavení');
assert.equal(
  el('question').placeholder,
  en['Type a question or insert the latest voice transcript.'],
);
await change('communicationLanguage', 'en');
assert.equal(el('sampleText').textContent, en['Speech recognition sample']);
el('useSample').click();
assert.equal(el('reference').value, en['Speech recognition sample']);
assert.equal(el('speechVoice').value, 'en_US-amy-medium');
assert.equal(config.values.languageProfiles.cs.assistantAddress, 'Anno');
await change('assistantAddress', 'Amy');
await change('communicationLanguage', 'cs');
assert.equal(el('assistantAddress').value, 'Anno');
assert.equal(el('speechVoice').value, 'cs_CZ-kasandra-medium');
await change('communicationLanguage', 'en');
assert.equal(el('assistantAddress').value, 'Amy');
for (const profile of Object.values(config.values.languageProfiles)) {
  assert.equal(Object.hasOwn(profile, 'wakePhrase'), false);
  assert.equal(Object.hasOwn(profile, 'stopPhrase'), false);
}
// Default labels follow UI language and custom animation properties survive.
globalThis.window = w;
let items = [
  {
    id: 'custom',
    name: 'Nastavení',
    duration: 2,
    rules: {
      commands: ['otoč se'],
      commandsByLanguage: { cs: ['otoč se'], en: ['turn around'] },
      events: [],
    },
  },
];
let systemRules = { bow: { name: 'Úklona', description: '' } };
const ui = new VRMAUI({
  document: d,
  fetch: async (path, options = {}) => {
    if (path === '/api/settings') {
      if (options.method) systemRules = JSON.parse(options.body).values.systemAnimationRules;
      return { ok: true, json: async () => ({ values: { systemAnimationRules: systemRules } }) };
    }
    if (path === '/api/animations/update') {
      const body = JSON.parse(options.body);
      items = [{ ...items[0], name: body.name, rules: body }];
    }
    return { ok: true, json: async () => ({ items }) };
  },
  exportGesture: () => {},
  loadAnimation: () => {},
  playAnimation: () => {},
  stopAnimation: () => {},
  playSystem: () => {},
});
await ui.start();
await settle();
assert.equal(ui.systemItems.find((item) => item.kind === 'bow').name, 'System - Bow');
assert.equal(ui.systemItems.find((item) => item.kind === 'bow').rules.commands, undefined);
assert.equal(
  d.querySelector('[data-animation-id="custom"] summary').textContent,
  'Nastavení · 2 s',
);
assert.equal(
  d.querySelector('[data-animation-id="custom"] [name=commands]'),
  null,
  'Phrases have moved to events',
);
let editor = d.querySelector('[data-animation-id="system-bow"] details');
editor.open = true;
editor.querySelector('[name=description]').value = 'Reference';
editor.querySelector('[name=description]').dispatchEvent(new w.Event('change', { bubbles: true }));
await ui.flush();
await settle();
await change('uiLanguage', 'cs');
await settle();
assert.equal(el('themeColor').options[0].label, 'Fialová');
assert.equal(el('themeColor').value, 'gray');
assert.equal(el('sampleText').textContent, en['Speech recognition sample']);
assert.equal(el('languageHeading').textContent, 'Jazyky');
for (const [node, , czech] of settingsLabels) assert.equal(node.textContent.trim(), czech);
assert.equal(w.HlasI18n.sourceText(el('listenStatus')), 'Zachycena řeč — čekám na pauzu…');
assert.equal(ui.systemItems.find((item) => item.kind === 'bow').name, 'System - Úklona');
assert.equal(editor.open, true);
assert.equal(
  editor.querySelector('.animation-save-status').textContent,
  w.HlasI18n.t('Animation settings saved.'),
);
await change('communicationLanguage', 'cs');
assert.equal(ui.systemItems.find((item) => item.kind === 'bow').rules.commands, undefined);
assert.equal(systemAnimations().find((item) => item.kind === 'bow').rules.commands, undefined);
// English voice routing accepts follow-ups only while a conversation is open.
w.eval(fs.readFileSync('web/voice-routing.js', 'utf8') + ';window.TestRouting=VoiceRouting;');
const routing = new w.TestRouting({ wake: 'Hello', stop: 'Goodbye', address: 'Mika' });
assert.equal(routing.route('Hello Mika', 100).kind, 'wake');
assert.equal(routing.route('What is the weather?', 200).kind, 'question');
assert.equal(routing.route('Mika what is the weather?', 300).kind, 'question');
assert.equal(routing.route('Goodbye Mika', 400).kind, 'stop');
assert.equal(routing.route('Mika bow', 500).kind, 'question');
assert.equal(routing.route('What about tomorrow?', 600).kind, 'ignore');
for (const [id, checked] of [
  ['splitSpeechClauses', false],
  ['xttsAudioStreaming', true],
]) {
  el(id).checked = checked;
  el(id).dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values[id], checked, 'Persist the TTS switch independently: ' + id);
}
const reload = await page();
assert.equal(reload.window.document.getElementById('assistantAddress').value, 'Anno');
assert.equal(reload.window.document.getElementById('splitSpeechClauses').checked, false);
assert.equal(reload.window.document.getElementById('xttsAudioStreaming').checked, true);
assert.equal(cs['Split sentences into smaller clauses'], 'Rozdělovat souvětí po částech');
assert.equal(
  cs['Stream XTTS audio while it is generated'],
  'Streamovat zvuk XTTS během generování',
);
reload.window.close();
dom.window.close();
delete globalThis.window;
console.log(
  'OK: independent UI/conversation languages, roundtrip persistence, English commands, catalogs and unchanged user content.',
);
