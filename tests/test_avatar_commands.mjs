import assert from 'node:assert/strict';
import {AnimationCommands,commandText} from '../web/avatar-commands.mjs';
import {systemAnimations} from '../web/avatar-system.mjs';
const system=systemAnimations();
const own={id:'uploaded',rules:{commands:['ukloň se','pozdrav mě']}};
const commands=new AnimationCommands({items:()=>[...system,own],random:()=>0});
assert.equal(commandText('  UKLOŇ SE! '),'uklon se');
assert.equal(commands.match('Ukloň se.').kind,'bow');
assert.equal(commands.match('uklon se').id,'uploaded','Shared command picks another eligible animation');
assert.equal(commands.match('UKLOŇ SE!').kind,'bow');
assert.equal(commands.match('Proč jsi řekla ukloň se?'),null);
assert.equal(commands.match('ukloň se a zamávej'),null);
assert.equal(commands.match(''),null);assert.equal(commands.match('!!!'),null);
assert.equal(commands.match('zamavej obema rukama').kind,'waveBoth');
const none=new AnimationCommands({items:()=>systemAnimations({bow:{commands:[]}})});
assert.equal(none.match('ukloň se'),null,'Empty commands disable voice activation');
console.log('OK: whole-phrase matching, accents/punctuation, shared commands, no immediate repeats and disabling commands.');

assert.equal(commands.match('ukloní se.').kind,'bow','Known Czech STT substitution still matches the bow command');
assert.equal(commands.match('neukloní se'),null,'Negated utterance must not trigger a command');
assert.equal(commands.match('proč se ukloní'),null,'A longer sentence is not a command');

const fuzzy=new AnimationCommands({items:()=>systemAnimations(),random:()=>0});
assert.equal(fuzzy.match('přikivni'),null,'Bare unaddressed text never uses approximate matching');
assert.equal(fuzzy.match('přikivni',{allowSimilar:true}).kind,'nod');
assert.equal(fuzzy.match('ukloně se',{allowSimilar:true}).kind,'bow');
assert.equal(fuzzy.match('neuklon se',{allowSimilar:true}),null);
assert.equal(fuzzy.match('proč ukloň se',{allowSimilar:true}),null);
assert.equal(fuzzy.match('ukloně se prosím',{allowSimilar:true}),null,'Do not ignore extra words');
const ambiguous=new AnimationCommands({items:()=>[{id:'a',rules:{commands:['zamavej']}},{id:'b',rules:{commands:['zamacej']}}]});
assert.equal(ambiguous.match('zamagej',{allowSimilar:true}),null,'Equally close distinct commands are rejected');
assert.equal(ambiguous.match('zamavej',{allowSimilar:true}).id,'a','Exact match takes priority over similar alternatives');
console.log('OK: explicitly addressed approximate command, exact priority, ambiguity and negation protection.');

const lastBeforeProbe=commands.lastId;
commands.match('ukloň se',{peek:true});assert.equal(commands.lastId,lastBeforeProbe,'Checking the typed draft must not change random selection history');
