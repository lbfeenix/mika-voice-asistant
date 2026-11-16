const assert = require('node:assert/strict');
const faces = require('../web/expressions.js');
const SpeechChunks = require('../web/speech-chunks.js');
for (const [token, emotion] of [
  ['😊', 'happy'],
  ['😉', 'wink'],
  ['😢', 'sad'],
  ['😡', 'angry'],
  ['😲', 'surprised'],
  ['😌', 'relaxed'],
  [':)', 'happy'],
  [':-(', 'sad'],
  [';-)', 'wink'],
  [':O', 'surprised'],
  ['❤️', 'happy'],
]) {
  const parsed = faces.parse(`Česká odpověď ${token} pokračuje.`);
  assert.equal(parsed.text, 'Česká odpověď pokračuje.');
  assert.equal(parsed.cues[0].emotion, emotion);
}
assert.equal(faces.parse('Mám headset 🎧 a 👍🏽, 🇨🇿, 1️⃣.').text, 'Mám headset a , , .');
assert.deepEqual(faces.parse('Rozhovor v 8:30, disk C:/Data, teplota 23 °C.').cues, []);
const cues = faces.parse('Ahoj 😊 Potom 😢').cues;
assert.equal(faces.sample(cues, 1.6, 4, true).emotion, 'happy');
assert.equal(faces.sample(cues, 3.5, 4, true).emotion, 'sad');
assert.equal(faces.sample(cues, 3.5, 4, false), null, 'Pause/stop closes the expression');
assert.equal(faces.sample([], 3.5, 4, true), null, 'A new clip without emoji must be neutral');
assert.equal(faces.sample(faces.parse('😊').cues, 0.5, 1.6, true).emotion, 'happy');
assert.deepEqual(
  new SpeechChunks().push('😊', true),
  ['😊'],
  'Emoji-only answer must reach playback',
);
assert.deepEqual(new SpeechChunks().push('Ahoj. 😊', true), ['Ahoj.', '😊']);
console.log(
  'OK: emoji/ASCII mapping, Czech text preservation, playback timing, pause/reset and emoji-only streaming.',
);
