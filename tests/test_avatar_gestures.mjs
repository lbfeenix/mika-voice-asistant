import assert from 'node:assert/strict';
import { AvatarGestures, AutomaticGestures, gestureDuration } from '../web/avatar-gestures.mjs';
const gestures = new AvatarGestures();
gestures.request('wake', 10);
assert.equal(gestures.sample(10.5).side, 'right');
assert.equal(gestures.sample(10.5).face, 'smile');
assert.equal(gestures.sample(10.5).weight, 1);
gestures.request('question-end', 10.5);
gestures.request('nod', 10.6);
assert.equal(
  gestures.sample(11).side,
  'right',
  'Answer completion must not replace acknowledgement wave',
);
assert.equal(gestures.sample(12.7).side, 'left');
assert.equal(gestures.sample(12.7).face, 'neutral', 'End acknowledgement suppresses a smile');
assert.equal(gestures.sample(15.3), null);
gestures.request('wake', 20);
gestures.request('question-end', 20);
assert.equal(
  gestures.sample(20.5).face,
  'smile',
  'Same-transcript wake/question must show the greeting',
);
assert.equal(gestures.sample(23).face, 'neutral');
gestures.request('wake', 30);
gestures.request('stop', 30.1);
assert.equal(gestures.sample(30.2).side, 'left');
assert.equal(gestures.sample(30.2).face, 'neutral');
gestures.clear();
assert.equal(gestures.sample(30.3), null);
gestures.request('wake', 40);
gestures.request('question-end', 40);
assert.equal(gestures.sample(60), null, 'Hidden/offscreen avatars must not replay stale gestures');
console.log(
  'OK: greeting smile, queued neutral left wave, priority over nods, stop/reset and expired gestures.',
);

for (const kind of [
  'nod',
  'shake',
  'think',
  'explain',
  'shrug',
  'explainBoth',
  'bow',
  'welcome',
  'amused',
  'curious',
]) {
  gestures.clear();
  gestures.request(kind, 100);
  assert.equal(gestures.sample(100).weight, 0);
  assert.equal(gestures.sample(100.5).kind, kind);
  assert.equal(gestures.sample(100 + gestureDuration(kind) + 0.001), null);
}
const automatic = new AutomaticGestures();
const state = { enabled: true, thinking: true, playing: false, busy: false };
gestures.clear();
automatic.update(0, state, gestures);
automatic.update(0.5, state, gestures);
assert.equal(gestures.sample(0.5), null, 'Do not gesture on every short request');
automatic.update(0.8, state, gestures);
assert.equal(gestures.sample(0.8).kind, 'think');
gestures.clear();
automatic.update(1, { ...state, playing: true }, gestures);
automatic.update(2.5, { ...state, playing: true }, gestures);
assert.equal(gestures.sample(2.5).kind, 'explain');
gestures.clear();
automatic.update(20, { ...state, enabled: false }, gestures);
assert.equal(gestures.sample(20), null, 'Automatic gestures are opt-in');
automatic.reset();
automatic.update(30, state, gestures);
gestures.request('wake', 30.5);
automatic.update(31, state, gestures);
assert.equal(gestures.sample(31).face, 'smile', 'Automatic gesture must not replace greeting');
gestures.clear();
automatic.update(100, { ...state, busy: true }, gestures);
assert.equal(gestures.sample(100), null, 'Manual tests have priority');
console.log(
  'OK: new gesture envelopes, opt-in automatic timing, manual priority and listening cues.',
);

const mirrored = new AvatarGestures();
mirrored.request('think', 0);
const firstDirection = mirrored.sample(0.4).direction;
assert.ok(mirrored.sample(0.4).weight < 0.36, 'Thinking must ease in slowly');
assert.equal(mirrored.sample(1.4).weight, 1);
assert.equal(mirrored.sample(1.8).weight, 1);
assert.ok(mirrored.sample(2.3).weight < 1, 'Thinking must fade during its final second');
assert.ok(mirrored.sample(2.8).weight < 0.36, 'Thinking must ease out slowly');
mirrored.clear();
mirrored.request('think', 4);
assert.equal(
  mirrored.sample(4.4).direction,
  -firstDirection,
  'Repeated manual tests must alternate sides',
);
console.log('OK: slow thinking transitions, short hold and alternating directions.');

const reactions = new AvatarGestures();
for (const kind of ['welcome', 'amused']) {
  reactions.clear();
  reactions.request(kind, 0);
  assert.equal(reactions.sample(1).face, 'smile');
  assert.equal(reactions.sample(1).kind, kind);
}
reactions.clear();
reactions.request('curious', 10);
const curiousDirection = reactions.sample(11).direction;
reactions.clear();
reactions.request('curious', 20);
assert.equal(reactions.sample(21).direction, -curiousDirection);
assert.equal(
  reactions.sample(21).face,
  undefined,
  'Curiosity does not override speech expressions',
);
console.log('OK: welcome/amusement smile and curiosity alternates sides.');

{
  const repeated = new AvatarGestures(),
    duration = gestureDuration('bow');
  repeated.request('bow', 0, 3);
  assert.equal(repeated.sample(duration + 0.2).kind, 'bow');
  assert.ok(Math.abs(repeated.sample(duration + 0.2).age - 0.2) < 1e-6);
  assert.equal(repeated.sample(duration * 2 + 0.2).remaining, 1);
  assert.equal(repeated.sample(duration * 3), null);
  repeated.request('wake', 20, 2);
  repeated.request('question-end', 20.1);
  assert.equal(
    repeated.sample(20 + gestureDuration('wave') + 0.1).side,
    'right',
    'Queued acknowledgement must wait for all greeting cycles',
  );
  assert.equal(repeated.sample(20 + gestureDuration('wave') * 2 + 0.1).side, 'left');
  repeated.clear();
  assert.equal(repeated.sample(100), null);
  console.log(
    'OK: built-in cycles run consecutively, retain queued cues and cancel as one sequence.',
  );
}

{
  const corrected = new AvatarGestures();
  corrected.request('bow', 0, 2, 10.4);
  assert.equal(corrected.sample(1).heightOffsetCm, 10.4);
  assert.equal(corrected.sample(gestureDuration('bow') + 1).heightOffsetCm, 10.4);
  corrected.clear();
  corrected.request('wake', 10, 1, -5);
  assert.equal(corrected.sample(11).heightOffsetCm, -5);
  corrected.clear();
  corrected.request('nod', 20);
  assert.equal(corrected.sample(20.5).heightOffsetCm, 0, 'Unconfigured gestures remain unchanged');
}
