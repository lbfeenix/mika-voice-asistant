const assert = require('node:assert/strict');
const SpeechChunks = require('../web/speech-chunks.js');
const fs = require('node:fs');
assert.deepEqual(
  new SpeechChunks().push('**-10** °C. Later +5 °C and −2 °C.', true).join(' '),
  '-10 °C. Later +5 °C and −2 °C.',
  'Preserve numeric signs for language-specific TTS preparation on the server',
);
const shortChunks = new SpeechChunks(80);
const longChunks = new SpeechChunks(500);
const longText = 'word '.repeat(40);
assert.ok(
  shortChunks.push(longText).length > 0,
  'Custom shorter segments emit before sentence punctuation',
);
assert.equal(
  longChunks.push(longText).length,
  0,
  'Custom longer segments keep the same text pending',
);
let chunks = new SpeechChunks();
assert.deepEqual(chunks.push('První věta.'), []);
assert.deepEqual(chunks.push('První věta. Dru'), ['První věta.']);
assert.deepEqual(chunks.push('První věta. Dru'), []);
assert.deepEqual(chunks.push('První věta. Druhá věta.'), []);
assert.deepEqual(chunks.push('První věta. Druhá věta.', true), ['Druhá věta.']);
assert.deepEqual(chunks.push('První věta. Druhá věta.', true), []);
chunks = new SpeechChunks();
assert.deepEqual(chunks.push('Hodnota je 3.'), []);
assert.deepEqual(chunks.push('Hodnota je 3.14 a např. pět metrů. Další'), [
  'Hodnota je 3.14 a např. pět metrů.',
]);
assert.deepEqual(chunks.push('Hodnota je 3.14 a např. pět metrů. Další', true), ['Další']);
chunks = new SpeechChunks();
const code =
  'Zde je kód:\n```js\nprint("Nečti tuto větu.");\nprint("Ani tuto.");\n```\nPotom pokračuj. Ještě něco.';
const pieces = chunks.push(code, true);
assert.equal(pieces.join(' '), 'Zde je kód: Potom pokračuj. Ještě něco.');
for (const marker of ['```', '````', '~~~']) {
  const command = 'git restore cesta/k/souboru';
  const block = `${marker}sh\r\n${command}\r\n${marker[0]}${marker}`;
  const answer = `Příkaz.\n${block}\r\nHotovo.`;
  const parser = new SpeechChunks(20);
  const parts = [];
  for (let i = 1; i <= answer.length; i++)
    parts.push(...parser.push(answer.slice(0, i), i === answer.length));
  assert.equal(SpeechChunks.clean(block), command);
  assert.equal(
    parts.map((part) => SpeechChunks.clean(part)).join(' '),
    `Příkaz. ${command} Hotovo.`,
  );
  assert.ok(
    parts.some((part) => part.includes(block)),
    'Preserve the complete command for synthesis',
  );
}
chunks = new SpeechChunks();
assert.deepEqual(chunks.push('Před kódem.\n```js\nneukončený kód\ndruhý řádek', true), [
  'Před kódem.',
]);
chunks = new SpeechChunks();
assert.deepEqual(chunks.push('```sh\necho $FILE_NAME\n'), []);
assert.deepEqual(chunks.push('```sh\necho $FILE_NAME\n', true), ['```sh\necho $FILE_NAME']);
chunks = new SpeechChunks();
const long = 'slovo '.repeat(150).trim();
const bounded = chunks.push(long, true);
assert.ok(bounded.length > 1);
assert.equal(bounded.join(' '), long);
chunks = new SpeechChunks();
chunks.push('Ahoj světe. Dál');
assert.deepEqual(chunks.push('Ahoj'), []);
assert.throws(() => chunks.push('Jiný text'));
console.log(
  'OK: incremental sentences, no repeats, decimals, Czech abbreviations, code exclusion, bounded long sentences and final flush.',
);
chunks = new SpeechChunks();
const weather =
  'Pro jaké město nebo obec? Jen upozorňuji, že nemám přístup k aktuální předpovědi počasí v reálném čase.';
const weatherParts = [];
for (let i = 1; i <= weather.length; i++)
  weatherParts.push(...chunks.push(weather.slice(0, i), i === weather.length));
assert.deepEqual(weatherParts, [
  'Pro jaké město nebo obec?',
  'Jen upozorňuji, že nemám přístup k aktuální předpovědi počasí v reálném čase.',
]);
chunks = new SpeechChunks();
assert.deepEqual(
  chunks.push(
    'Tady je soubor.\n````file:readme.md\n# Popis\n```python\nprint("Toto se nesmí číst.")\n```\n````\nHotovo.',
    true,
  ),
  ['Tady je soubor.', 'Hotovo.'],
);

chunks = new SpeechChunks();
assert.deepEqual(chunks.push('Dr. Smith met Mr. Brown. They left.', true), [
  'Dr. Smith met Mr. Brown.',
  'They left.',
]);

function checkBoundaries(text, expected, minClauseChars = 0) {
  assert.deepEqual(new SpeechChunks(320, minClauseChars).push(text, true), expected, text);
  const parser = new SpeechChunks(320, minClauseChars),
    incremental = [];
  for (let i = 1; i <= text.length; i++)
    incremental.push(...parser.push(text.slice(0, i), i === text.length));
  assert.deepEqual(incremental, expected, 'Character-by-character streaming: ' + text);
  assert.deepEqual(parser.push(text, true), [], 'Final snapshots must not repeat audio');
}
checkBoundaries('Temperature -10 - -5 °C, wind 10 - 20 km/h.', [
  'Temperature -10 - -5 °C,',
  'wind 10 - 20 km/h.',
]);
checkBoundaries('5 kg - 2 kg = 3 kg. Next sentence.', ['5 kg - 2 kg = 3 kg.', 'Next sentence.']);
checkBoundaries('5 * -2 = -10; ≥10 and <3, > 2.', ['5 × -2 = -10;', '≥10 and <3,', '> 2.']);
checkBoundaries('>=10; <=20.', ['>=10;', '<=20.']);
checkBoundaries('Kolem 10.–11. hodiny, potom **21.–22. listopadu**.', [
  'Kolem 10.–11. hodiny,',
  'potom 21.–22. listopadu.',
]);
checkBoundaries('Kolem 10. - 11. hodiny, potom 21. – 22. listopadu.', [
  'Kolem 10. - 11. hodiny,',
  'potom 21. – 22. listopadu.',
]);
checkBoundaries('První část, druhá část; další část: závěr.', [
  'První část,',
  'druhá část;',
  'další část:',
  'závěr.',
]);
checkBoundaries('Řekl: „Ahoj, světe!“ Potom odešel.', [
  'Řekl:',
  '„Ahoj,',
  'světe!“',
  'Potom odešel.',
]);
checkBoundaries('Před závorkou (malá odbočka) pokračujeme dál.', [
  'Před závorkou',
  '(malá odbočka)',
  'pokračujeme dál.',
]);
checkBoundaries('Vnější (první „vnitřní“ druhá) závěr.', [
  'Vnější',
  '(první',
  '„vnitřní“',
  'druhá)',
  'závěr.',
]);
checkBoundaries("He said \"don't stop\" and left. It's James' coat.", [
  'He said',
  '"don\'t stop"',
  'and left.',
  "It's James' coat.",
]);
checkBoundaries("He said ‘don’t stop’ and left. Use 'one' or «two».", [
  'He said',
  '‘don’t stop’',
  'and left.',
  'Use',
  "'one'",
  'or',
  '«two».',
]);
checkBoundaries('Počkej.. Zkusím to... Hotovo… Dál.', [
  'Počkej..',
  'Zkusím to...',
  'Hotovo…',
  'Dál.',
]);
checkBoundaries('Nejdřív začátek — potom pokračování – nakonec konec - hotovo.', [
  'Nejdřív začátek —',
  'potom pokračování –',
  'nakonec konec -',
  'hotovo.',
]);
checkBoundaries('Rozsah 10–20, hodnota 3,14, čas 12:30 a well-known pojem.', [
  'Rozsah 10–20,',
  'hodnota 3,14,',
  'čas 12:30 a well-known pojem.',
]);
checkBoundaries('Např. 3. května přijde Ing. Novák. Další věta.', [
  'Např. 3. května přijde Ing. Novák.',
  'Další věta.',
]);
checkBoundaries(
  'Krátce, ale tato část už je dostatečně dlouhá, potom závěr.',
  ['Krátce, ale tato část už je dostatečně dlouhá,', 'potom závěr.'],
  24,
);
checkBoundaries('Před (vsuvka) po.', ['Před', '(vsuvka)', 'po.'], 100);
checkBoundaries('See [the "link", please](https://example.com/a(b):c), then continue.', [
  'See the "link", please,',
  'then continue.',
]);
checkBoundaries('Text <span title="not a clause, or sentence.">inside</span>, then outside.', [
  'Text inside ,',
  'then outside.',
]);
checkBoundaries('Before `"a, b: c"` after, then finish.', [
  'Before "a, b: c" after,',
  'then finish.',
]);
checkBoundaries('Řekl ‚ano‘ a odešel.', ['Řekl', '‚ano‘', 'a odešel.']);
const quotedLong = 'Before "' + 'word '.repeat(45) + 'a clause, then the end" after.';
const quotedExpected = new SpeechChunks(80, 0).push(quotedLong, true);
const quotedParser = new SpeechChunks(80, 0),
  quotedIncremental = [];
for (let i = 1; i <= quotedLong.length; i++)
  quotedIncremental.push(...quotedParser.push(quotedLong.slice(0, i), i === quotedLong.length));
assert.deepEqual(quotedIncremental, quotedExpected, 'Keep quote context across word-limit splits');
assert.equal(quotedIncremental.join(' '), quotedLong);
console.log(
  'OK: clause punctuation, quote/parenthesis scopes, apostrophes, ellipses, ranges and identical incremental boundaries.',
);
const sentencesOnly = 'He said: "one clause, another clause" (an aside) and left. Next sentence.';
assert.deepEqual(new SpeechChunks(320, 0, false).push(sentencesOnly, true), [
  'He said: "one clause, another clause" (an aside) and left.',
  'Next sentence.',
]);
const sentenceParser = new SpeechChunks(320, 0, false),
  sentenceParts = [];
for (let i = 1; i <= sentencesOnly.length; i++)
  sentenceParts.push(...sentenceParser.push(sentencesOnly.slice(0, i), i === sentencesOnly.length));
assert.deepEqual(sentenceParts, [
  'He said: "one clause, another clause" (an aside) and left.',
  'Next sentence.',
]);
const linkCases = JSON.parse(fs.readFileSync('tests/fixtures/speech-links.json', 'utf8'));
const words = (text) => text.match(/[\p{L}\p{N}]+/gu) || [];
for (const example of linkCases) {
  assert.equal(
    SpeechChunks.clean(example.text),
    example.clean,
    'URL/Markdown cleanup: ' + example.text,
  );
  for (const split of [false, true]) {
    const parser = new SpeechChunks(80, 0, split),
      parts = [];
    for (let i = 1; i <= example.text.length; i++)
      parts.push(...parser.push(example.text.slice(0, i), i === example.text.length));
    assert.deepEqual(
      words(parts.map((part) => SpeechChunks.clean(part)).join(' ')),
      words(example.clean),
      'No spoken URL fragments during incremental parsing: ' + example.text,
    );
    assert.deepEqual(
      words(
        new SpeechChunks(80, 0, split)
          .push(example.text, true)
          .map((part) => SpeechChunks.clean(part))
          .join(' '),
      ),
      words(example.clean),
      'Saved-answer URL cleanup: ' + example.text,
    );
  }
}
const longAddress =
  'Read https://example.org/' + 'part.name/'.repeat(60) + '?q=one.two, then continue.';
const longAddressParser = new SpeechChunks(80, 0),
  longAddressParts = [];
for (let i = 1; i <= longAddress.length; i++)
  longAddressParts.push(
    ...longAddressParser.push(longAddress.slice(0, i), i === longAddress.length),
  );
assert.deepEqual(
  words(longAddressParts.map((part) => SpeechChunks.clean(part)).join(' ')),
  ['Read', 'example', 'org', 'then', 'continue'],
  'The length limit must never split a URL',
);
assert.equal(
  SpeechChunks.clean('[https://example.md/path](https://other.example/target)', true),
  'https://example.md',
);
console.log(
  'OK: protocols, bare domains, www, URL punctuation/parentheses, nested Markdown links and no partial URLs in incremental speech.',
);
