const assert = require('node:assert/strict');
const faces = require('../web/expressions.js');
for (const text of ['👋', '👋🏽', '🤷', '🤷🏽‍♀️', '🤷‍♂️']) {
  const cues = faces.parse(text).cues;
  assert.equal(cues.length, 1);
  assert.equal(cues[0].animation, text.startsWith('👋') ? 'system-wake' : 'system-shrug');
}
globalThis.HlasSettings = { get: () => [] };
assert.deepEqual(faces.parse('😊 👋').cues, [], 'Explicit empty mappings disable all cues');
globalThis.HlasSettings = {
  get: () => [{ tokens: ['👍'], emotion: null, animation: 'system-nod', enabled: true }],
};
assert.equal(faces.parse('Yes 👍🏽').cues[0].animation, 'system-nod');
globalThis.HlasSettings.get = () => [
  { tokens: ['👍'], emotion: null, animation: 'system-nod', enabled: false },
];
assert.deepEqual(faces.parse('👍').cues, []);
delete globalThis.HlasSettings;
console.log('OK: configurable emoji animations, variants, disabled and empty mappings.');
