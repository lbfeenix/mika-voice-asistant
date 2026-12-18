const assert = require('node:assert/strict');
const VoiceRouting = require('../web/voice-routing.js');
const router = new VoiceRouting({ timeoutMs: 1000 });
assert.equal(router.route('Jak se máš?', 0).kind, 'ignore');
assert.equal(router.route('Řekl jsem ahoj Miko a odešel.', 1).kind, 'ignore');
assert.deepEqual(router.route('Miko, jaké bude počasí?', 2), {
  kind: 'question',
  text: 'jaké bude počasí?',
});
assert.equal(router.deadline, 0, 'Addressed phrase alone cannot open a conversation');
assert.equal(router.route('Ahoj Miko.', 10).kind, 'wake');
assert.deepEqual(router.route('Jaké je počasí?', 11), {
  kind: 'question',
  text: 'Jaké je počasí?',
});
assert.deepEqual(router.route('Míko, jaké je počasí?', 12), {
  kind: 'question',
  text: 'jaké je počasí?',
});
const deadline = router.deadline;
assert.equal(router.route('Petře, řekni Miko, ať zamává.', 900).kind, 'question');
assert.ok(router.deadline > deadline, 'Every accepted utterance renews the open conversation');
assert.deepEqual(router.route('Miko a co zítra?', 1000), { kind: 'question', text: 'a co zítra?' });
assert.equal(router.route('Konec Miko', 1001).kind, 'stop');
assert.deepEqual(router.route('Miko ukloň se', 1002), {
  kind: 'question',
  text: 'ukloň se',
});
assert.equal(router.route('ukloň se', 1003).kind, 'ignore');
assert.equal(router.route('Ahoj Miko první otázka', 2000).kind, 'question');
assert.equal(router.route('Miko druhá otázka', 2001).kind, 'question');
assert.equal(
  router.route('Miko pozdější otázka', 3001).kind,
  'question',
  'Timeout still permits addressed questions',
);
const unlimited = new VoiceRouting({ timeoutMs: 0 });
assert.equal(
  unlimited.route('Miko question', 0).kind,
  'question',
  'An addressed question does not require a start phrase',
);
assert.equal(unlimited.route('Ahoj Miko', 1).kind, 'wake');
assert.equal(unlimited.expire(10 ** 12), false, 'Never disables inactivity expiration');
unlimited.pause(10 ** 12);
unlimited.resume(2 * 10 ** 12);
assert.equal(unlimited.route('Miko question', 3 * 10 ** 12).kind, 'question');
assert.equal(
  unlimited.route('Konec Miko', 3 * 10 ** 12 + 1).kind,
  'stop',
  'Explicit stop still closes an unlimited session',
);
assert.equal(unlimited.deadline, 0);
assert.equal(unlimited.route('Unaddressed question', 3 * 10 ** 12 + 2).kind, 'ignore');
assert.equal(unlimited.route('Miko question', 3 * 10 ** 12 + 2).kind, 'question');
const paused = new VoiceRouting({ timeoutMs: 1000, followup: true });
paused.route('Ahoj Miko', 0);
paused.pause(500);
assert.equal(paused.expire(10000), false);
paused.resume(10000);
assert.equal(
  paused.route('Neoslovená otázka', 10100).kind,
  'question',
  'Open conversations accept questions without an address',
);
assert.equal(paused.route('Miko další otázka', 10100).kind, 'question');
const changed = new VoiceRouting({ wake: 'Čau', stop: 'Dost', address: 'Anno' });
assert.equal(changed.route('Čau Anno', 0).kind, 'wake');
assert.deepEqual(changed.route('Anno přikývni', 1), { kind: 'question', text: 'přikývni' });
assert.equal(changed.route('Dost Anno', 2).kind, 'stop');
assert.equal(changed.route('Ahoj Miko', 3).kind, 'ignore');
assert.equal(changed.route('Přikývni', 4).kind, 'ignore');
assert.throws(() => new VoiceRouting({ address: '' }));
assert.throws(() => new VoiceRouting({ wake: 'Ahoj', stop: 'Ahoj' }));
const disabledStart = new VoiceRouting({ wake: '', stop: 'konec' });
assert.equal(
  disabledStart.route('Ahoj Miko', 0).kind,
  'ignore',
  'An empty event phrase list disables voice activation',
);
for (const config of [
  { address: 'Miko', wake: 'Ahoj', stop: 'Konec' },
  { address: 'Mika', wake: 'Hello', stop: 'Goodbye' },
  { address: 'Dear Anna', wake: 'Good morning', stop: 'That is all' },
]) {
  const both = new VoiceRouting(config);
  for (const start of [`${config.wake} ${config.address}`, `${config.address} ${config.wake}`]) {
    for (const end of [`${config.stop} ${config.address}`, `${config.address} ${config.stop}`]) {
      assert.equal(both.route(start, 10).kind, 'wake');
      assert.deepEqual(both.route(`${start}, what time is it?`, 11), {
        kind: 'question',
        text: 'what time is it?',
      });
      assert.equal(both.route(end, 12).kind, 'stop');
      assert.equal(
        both.deadline,
        0,
        'Both stop orders close the session before address-only routing',
      );
    }
  }
  assert.equal(both.route(`They said ${config.address} ${config.wake}`, 13).kind, 'ignore');
  assert.equal(both.route(`They said ${config.address} ${config.stop}`, 14).kind, 'ignore');
  assert.equal(both.route(`${config.address}Extra ${config.stop}`, 15).kind, 'ignore');
}
const accented = new VoiceRouting();
assert.equal(accented.route('MÍKO, AHOJ!', 1).kind, 'wake');
assert.equal(accented.route('MÍKO, KONEC!', 2).kind, 'stop');
assert.throws(
  () => new VoiceRouting({ wake: 'Hello', stop: 'Mika Hello', address: 'Mika' }),
  'Reject cross-order prefix conflicts',
);
const alternatives = new VoiceRouting({
  address: 'Mika',
  wake: 'Hello\r\n\nHi\nHi there',
  stop: 'Goodbye\nStop now',
});
for (const start of ['Hello Mika', 'Mika Hi', 'Hi there Mika', 'Mika Hi there']) {
  assert.deepEqual(alternatives.route(`${start}, what time is it?`, 1), {
    kind: 'question',
    text: 'what time is it?',
  });
  assert.equal(alternatives.route('Mika Stop now', 2).kind, 'stop');
}
assert.equal(alternatives.route('Goodbye Mika', 3).kind, 'stop');
assert.equal(alternatives.route('Someone said Hi Mika', 4).kind, 'ignore');
assert.ok(alternatives.wakePhrases.includes('Hi there Mika'));
assert.ok(alternatives.stopPhrases.includes('Mika Stop now'));
assert.throws(
  () => new VoiceRouting({ wake: 'Hello\nStop', stop: 'Goodbye\nStop now' }),
  'Check conflicts between every alternative',
);
assert.equal(
  new VoiceRouting({ wake: '\n \n' }).wakePhrases.length,
  0,
  'Blank alternatives disable the start trigger',
);
assert.throws(() => new VoiceRouting({ wake: 'x'.repeat(81) }));
assert.throws(
  () => new VoiceRouting({ wake: Array.from({ length: 11 }, (_, i) => `Hello ${i}`).join('\n') }),
);

const idle = new VoiceRouting({ timeoutMs: 1000 });
assert.equal(idle.route('Miko, single question', 10).kind, 'question');
assert.equal(idle.deadline, 0, 'Single questions leave standby active');
assert.equal(idle.route('Follow-up without a greeting', 11).kind, 'ignore');
idle.route('Ahoj Miko', 20);
assert.equal(idle.route('   ', 21).kind, 'ignore');
assert.equal(idle.route('Miko', 22).kind, 'ignore');
assert.equal(idle.deadline, 1020);
assert.equal(idle.route('Follow-up', 1000).kind, 'question');
assert.equal(idle.deadline, 2000, 'Each follow-up resets the full timeout');
assert.equal(idle.route('Too late', 2000).kind, 'ignore');
assert.equal(idle.route('Miko, still listening', 2001).kind, 'question');
assert.equal(idle.deadline, 0);
assert.equal(new VoiceRouting().route('MikoExtra question', 1).kind, 'ignore');
console.log(
  'OK: single addressed questions, open follow-ups, standby filtering, stop, timeout and paused deadlines.',
);
