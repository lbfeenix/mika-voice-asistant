import readPageHtml from './page-fixture.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { mountReactions } from '../web/reactions.mjs';

const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings;
const dom = new JSDOM(readPageHtml(), { runScripts: 'outside-only' });
const w = dom.window;
const d = w.document;
const values = structuredClone(defaults);
values.jarvisMotionRepliesCs = ' First reply \r\n\n Second reply \n';
values.jarvisMotionRepliesEn = 'English reply';
const custom = values.eventReactions.find((item) => item.event === 'custom');
custom.cooldown = 0;
custom.text = { cs: ['Original reply'], en: ['Original English reply'] };
custom.vocalReaction = 'amused';
let callback;
const spoken = [];
let vocalSounds = 0;
w.HlasSettings = { get: (key) => values[key] };
w.eval(fs.readFileSync('web/message-format.js', 'utf8'));
w.HlasSpeech = {
  previewRemark(options) {
    callback = options;
    spoken.push(options.text);
    return true;
  },
  previewVocalReactionKind() {
    vocalSounds++;
    return false;
  },
  stopRemark() {},
};
w.HlasAvatarReactions = { items: () => [], playList: () => true, stop() {} };
const api = mountReactions(d, w);
const stage = d.getElementById('avatarStage');
stage.dataset.avatarRenderer = 'jarvis';
d.getElementById('communicationLanguage').value = 'cs';
async function run(definition, speak = true) {
  const count = spoken.length;
  const ticket = api.request(definition.event, { definition });
  if (speak) {
    assert.equal(spoken.length, count + 1);
    callback.onPlay();
    callback.onEnd();
  } else assert.equal(spoken.length, count);
  assert.equal(await ticket.done, true);
  return spoken.at(-1);
}
const definition = structuredClone(custom);
const first = await run(definition);
assert.ok(['First reply', 'Second reply'].includes(first));
const second = await run(definition);
assert.ok(['First reply', 'Second reply'].includes(second));
assert.notEqual(first, second, 'Multiple variants avoid immediate repetition');
assert.equal(vocalSounds, 0, 'Jarvis replaces the original vocal sound as well as text');
assert.deepEqual(api.library.find((item) => item.id === custom.id).text, custom.text);
assert.deepEqual(definition.text, custom.text, 'The original definition is never modified');
d.getElementById('communicationLanguage').value = 'en';
assert.equal(await run(definition), 'English reply');
values.jarvisMotionRepliesEn = ' \n\n';
await run(definition, false);
assert.equal(vocalSounds, 0, 'An empty language stays silent without a fallback');
values.jarvisMotionRepliesCs = 'Updated reply';
d.getElementById('communicationLanguage').value = 'cs';
assert.equal(await run(definition), 'Updated reply', 'Changes apply to the next request');
values.assistantGender = 'feminine';
values.jarvisMotionRepliesCs =
  '{assistantGender, select, female {Ready as a woman.} male {Ready as a man.} other {Ready.}}';
assert.equal(await run(definition), 'Ready as a woman.');
const completion = new w.CustomEvent('hlas:local-event-completed', {
  detail: { event: 'custom', id: custom.id, text: 'An already formatted response.' },
});
w.dispatchEvent(completion);
assert.equal(
  callback.text,
  'Ready as a woman.',
  'Jarvis overrides always evaluate their own templates',
);
callback.onPlay();
callback.onEnd();
await completion.detail.processed;
assert.equal(
  await run({ ...definition, animations: [], vocalReaction: '' }),
  'Original reply',
  'Custom events without animations retain their text',
);
assert.equal(
  await run({ ...definition, event: 'wake', vocalReaction: '' }),
  'Original reply',
  'System events with animations retain their text',
);
stage.dataset.avatarRenderer = 'vrm';
assert.equal(await run(definition), 'Original reply', 'VRM keeps the original reaction');
assert.equal(vocalSounds, 1);
dom.window.close();
console.log('OK: Jarvis custom motion replies, languages, silence and normal reaction isolation.');
