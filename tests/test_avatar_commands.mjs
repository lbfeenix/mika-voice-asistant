import assert from 'node:assert/strict';
import { AnimationCommands, commandText } from '../web/avatar-commands.mjs';
import defaults from '../config.defaults.json' with { type: 'json' };
const system = defaults.settings.eventReactions
  .filter((item) => item.event === 'custom')
  .map((item) => ({
    ...item,
    kind: item.animations[0]?.replace('system-', ''),
    rules: { commands: item.phrases.cs },
  }));
const own = { id: 'uploaded', rules: { commands: ['ukloň se', 'pozdrav mě'] } };
const commands = new AnimationCommands({ items: () => [...system, own], random: () => 0 });
assert.equal(commandText('  UKLOŇ SE! '), 'uklon se');
assert.equal(commands.match('Ukloň se.').kind, 'bow');
assert.equal(
  commands.match('uklon se').id,
  'uploaded',
  'Shared command picks another eligible animation',
);
assert.equal(commands.match('UKLOŇ SE!').kind, 'bow');
assert.equal(commands.match('Proč jsi řekla ukloň se?'), null);
assert.equal(commands.match('ukloň se a zamávej'), null);
assert.equal(commands.match(''), null);
assert.equal(commands.match('!!!'), null);
assert.equal(commands.match('zamavej obema rukama').kind, 'waveBoth');
const none = new AnimationCommands({
  items: () =>
    system.map((item) => ({
      ...item,
      rules: { commands: item.kind === 'bow' ? [] : item.rules.commands },
    })),
});
assert.equal(none.match('ukloň se'), null, 'Empty commands disable voice activation');
console.log(
  'OK: whole-phrase matching, accents/punctuation, shared commands, no immediate repeats and disabling commands.',
);

assert.equal(
  commands.match('ukloní se.').kind,
  'bow',
  'Known Czech STT substitution still matches the bow command',
);
assert.equal(commands.match('neukloní se'), null, 'Negated utterance must not trigger a command');
assert.equal(commands.match('proč se ukloní'), null, 'A longer sentence is not a command');

const fuzzy = new AnimationCommands({ items: () => system, random: () => 0 });
assert.equal(
  fuzzy.match('přikivni'),
  null,
  'Bare unaddressed text never uses approximate matching',
);
assert.equal(fuzzy.match('přikivni', { allowSimilar: true }).kind, 'nod');
assert.equal(fuzzy.match('ukloně se', { allowSimilar: true }).kind, 'bow');
assert.equal(fuzzy.match('neuklon se', { allowSimilar: true }), null);
assert.equal(fuzzy.match('proč ukloň se', { allowSimilar: true }), null);
assert.equal(
  fuzzy.match('ukloně se prosím', { allowSimilar: true }),
  null,
  'Do not ignore extra words',
);
const ambiguous = new AnimationCommands({
  items: () => [
    { id: 'a', rules: { commands: ['zamavej'] } },
    { id: 'b', rules: { commands: ['zamacej'] } },
  ],
});
assert.equal(
  ambiguous.match('zamagej', { allowSimilar: true }),
  null,
  'Equally close distinct commands are rejected',
);
assert.equal(
  ambiguous.match('zamavej', { allowSimilar: true }).id,
  'a',
  'Exact match takes priority over similar alternatives',
);
console.log(
  'OK: explicitly addressed approximate command, exact priority, ambiguity and negation protection.',
);

const lastBeforeProbe = commands.lastId;
commands.match('ukloň se', { peek: true });
assert.equal(
  commands.lastId,
  lastBeforeProbe,
  'Checking the typed draft must not change random selection history',
);

const spokenVariants = new AnimationCommands({
  items: () => [
    { id: 'repeat', rules: { commands: ['zopakuj to'] } },
    { id: 'remember', rules: { commands: ['zapamatuj si to'] } },
    { id: 'wave', rules: { commands: ['zamávej'] } },
    { id: 'other-wave', rules: { commands: ['zamávej'] } },
    { id: 'long', rules: { commands: ['ukaž všechny animace uložené v knihovně'] } },
  ],
});
assert.equal(spokenVariants.matchWithoutCzechPronouns('Zopakuj, MI to!').id, 'repeat');
assert.equal(spokenVariants.matchWithoutCzechPronouns('zopakuj si to').id, 'repeat');
assert.equal(spokenVariants.matchWithoutCzechPronouns('zapamatuj mi to'), null);
assert.equal(spokenVariants.matchWithoutCzechPronouns('zapamatuj to'), null);
assert.equal(spokenVariants.match('zapamatuj si to').id, 'remember');
assert.equal(spokenVariants.matchWithoutCzechPronouns('zopakuj mě to'), null);
assert.equal(spokenVariants.matchWithoutCzechPronouns('zopakuj mí to'), null);
assert.equal(spokenVariants.matchWithoutCzechPronouns('zopakuj MÍ'.normalize('NFD') + ' to'), null);
assert.equal(spokenVariants.matchWithoutCzechPronouns('zopakuj mikrofon to'), null);
assert.equal(
  spokenVariants.matchWithoutCzechPronouns('ukaž mi všechny animace uložené v knihovně'),
  null,
);
assert.equal(spokenVariants.matchWithoutCzechPronouns('zamávej mi'), null);
assert.equal(spokenVariants.matchWithoutCzechPronouns('si mi'), null);
