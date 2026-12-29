import assert from 'node:assert/strict';
import { AnimationClicks } from '../web/avatar-clicks.mjs';
const item = (id, parts, enabled = true) => ({
  id,
  rules: { clickEnabled: enabled, clickParts: parts },
});
const any = item('system-any', ['any']),
  outside = item('outside', ['outside']),
  head = item('head', ['head']),
  torso = item('body', ['torso']);
let items = [any, outside, item('disabled', ['any', 'outside'], false)];
const clicks = new AnimationClicks({ items: () => items, random: () => 0 });
assert.equal(clicks.match('outside').id, 'outside', 'Anywhere excludes background');
assert.equal(clicks.match('face').id, 'system-any', 'Background assignment excludes model');
assert.equal(clicks.match('highFive'), null);
assert.equal(clicks.match('headStroke'), null);
items = [item('stroke', ['headStroke']), item('slap', ['highFive'])];
assert.equal(clicks.match('highFive').id, 'slap');
assert.equal(clicks.match('headStroke').id, 'stroke');
assert.equal(clicks.match('head'), null);
items = [head, torso];
assert.equal(clicks.match('hair').id, 'head');
assert.equal(clicks.match('face').id, 'head');
assert.equal(clicks.match('back').id, 'body');
assert.equal(clicks.match('buttocks').id, 'body');
assert.equal(clicks.match('tail'), null);
items = [item('a', ['face']), item('b', ['face', 'outside'])];
assert.equal(clicks.match('face').id, 'a');
assert.equal(clicks.match('face').id, 'b');
assert.equal(clicks.match('outside').id, 'b');
items = [item('both', ['any', 'outside'])];
assert.equal(clicks.match('chest').id, 'both');
assert.equal(clicks.match('outside').id, 'both');
assert.equal(clicks.match(null), null);
items = [item('empty', [])];
assert.equal(clicks.match('head'), null);
console.log(
  'OK: multiple click areas, head/torso groups, strict model/background separation, enable flag and random no-repeat selection.',
);
