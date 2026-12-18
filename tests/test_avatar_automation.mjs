import assert from 'node:assert/strict';
import { AnimationAutomation } from '../web/avatar-automation.mjs';
const flush = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
let state = {
  enabled: true,
  active: true,
  occupied: false,
  manual: false,
  thinking: false,
  speaking: false,
  speechBusy: false,
  microphone: false,
  uiBusy: false,
  editing: false,
  idleEnabled: true,
  min: 30,
  max: 90,
};
const items = [
  { id: 'a', rules: { idleEnabled: true, events: ['wake', 'speaking', 'thinking'], cooldown: 0 } },
  { id: 'b', rules: { idleEnabled: true, events: ['wake'], cooldown: 0 } },
  { id: 'c', rules: { idleEnabled: false, events: [], cooldown: 0 } },
];
let played = [],
  stopped = 0,
  fallbacks = 0;
const scheduler = new AnimationAutomation({
  items: () => items,
  state: () => state,
  random: () => 0,
  play: async (item, options) => {
    if (!options.valid()) return false;
    played.push([item.id, options.origin]);
    return true;
  },
  stop: () => stopped++,
  fallback: () => fallbacks++,
});
scheduler.tick(0);
assert.equal(scheduler.nextAt, 30);
scheduler.tick(29);
await flush();
assert.equal(played.length, 0);
scheduler.tick(30);
await flush();
assert.deepEqual(played.at(-1), ['a', 'idle']);
scheduler.tick(31);
scheduler.tick(61);
await flush();
assert.deepEqual(
  played.at(-1),
  ['b', 'idle'],
  'Avoid immediate repeat when another animation is available',
);
state.microphone = true;
scheduler.activity();
scheduler.tick(70);
assert.equal(scheduler.nextAt, null);
assert.ok(stopped > 0);
state.microphone = false;
scheduler.tick(100);
assert.equal(scheduler.nextAt, 130, 'Activity restarts the full timer');
for (const flag of [
  'dancing',
  'musicAnalyzing',
  'thinking',
  'speaking',
  'speechBusy',
  'microphone',
  'uiBusy',
  'editing',
  'manual',
  'occupied',
]) {
  state[flag] = true;
  assert.equal(scheduler.allowed('idle'), false, flag);
  state[flag] = false;
}
{
  let finish;
  const loading = new AnimationAutomation({
    items: () => items,
    state: () => state,
    stop: () => {},
    play: async (item, options) => {
      await new Promise((resolve) => (finish = resolve));
      assert.equal(options.valid(), false, 'Starting analysis invalidates a loading idle clip');
      return false;
    },
  });
  assert.equal(loading.trigger('idle', 100), true);
  await flush();
  state.musicAnalyzing = true;
  loading.activity();
  finish();
  await flush();
  assert.equal(loading.pending, false);
  assert.equal(loading.nextAt, null);
  state.musicAnalyzing = false;
}
state.active = false;
scheduler.tick(1000);
assert.equal(scheduler.nextAt, null);
state.active = true;
scheduler.tick(1001);
assert.equal(scheduler.nextAt, 1031, 'No catch-up burst after hidden tab');
scheduler.cancel();
assert.equal(scheduler.trigger('wake', 1100), true);
await flush();
assert.equal(played.at(-1)[1], 'wake');
items[0].rules.cooldown = 60;
scheduler.notePlayed(items[0], 1200);
assert.equal(scheduler.eligible('thinking', 1220), null);
assert.equal(scheduler.eligible('thinking', 1261).id, 'a');
state.speaking = true;
scheduler.tick(1300);
await flush();
const count = played.length;
scheduler.tick(1301);
await flush();
assert.equal(played.length, count, 'One gesture per continuous speaking state');
state.speaking = false;
let release;
const waiting = new AnimationAutomation({
  items: () => items,
  state: () => state,
  stop: () => {},
  play: async (item, options) => {
    await new Promise((resolve) => (release = resolve));
    if (options.valid()) played.push(['late']);
    return options.valid();
  },
});
assert.equal(waiting.trigger('wake', 1500), true);
await flush();
waiting.cancel();
state.manual = true;
release();
await flush();
assert.notEqual(played.at(-1)[0], 'late', 'A late file load must not replace manual animation');
state.manual = false;
const failed = new AnimationAutomation({
  items: () => items,
  state: () => state,
  stop: () => {},
  play: async () => false,
  fallback: () => fallbacks++,
});
failed.trigger('wake', 1600);
await flush();
assert.equal(fallbacks, 1);
console.log(
  'OK: random intervals, explicit pools, no immediate repeats, cooldowns, activity gates, event selection, stale-load cancellation and fallback.',
);

const { systemAnimations } = await import('../web/avatar-system.mjs');
const builtins = systemAnimations();
assert.deepEqual(builtins.find((item) => item.kind === 'think').rules.events, undefined);
assert.deepEqual(systemAnimations().find((item) => item.kind === 'think').rules.events, undefined);
const disabled = systemAnimations({ wake: { name: 'Disabled greeting' } });
const combined = new AnimationAutomation({
  items: () => [...disabled, ...items],
  state: () => state,
  stop: () => {},
  play: () => true,
  random: () => 0,
});
assert.equal(
  combined.eligible('wake', 9999).id,
  'a',
  'Disabled built-in is excluded from the mixed pool',
);
const pool = [{ ...builtins[0], rules: { events: ['wake'], cooldown: 0 } }, items[1]];
combined.items = () => pool;
assert.equal(combined.eligible('wake', 10000).system, true);
combined.notePlayed(pool[0], 10000);
assert.equal(
  combined.eligible('wake', 10001).id,
  'b',
  'Built-in and uploaded animations share no-repeat selection',
);
console.log('OK: event-owned assignments and mixed built-in/uploaded selection.');

const { systemGestureIntensity } = await import('../web/avatar-system.mjs');
const strengths = systemAnimations({ bow: { intensity: 2 }, 'question-end': { intensity: 0.5 } });
assert.equal(systemGestureIntensity(strengths, { kind: 'bow' }), 2);
assert.equal(
  systemGestureIntensity(strengths, { kind: 'nod' }),
  1,
  'Unedited gestures use distribution intensity',
);
assert.equal(systemGestureIntensity(strengths, { kind: 'wave', side: 'left' }), 0.5);
assert.equal(systemGestureIntensity(strengths, { kind: 'wave', side: 'right' }), 1);
assert.equal(strengths.find((item) => item.kind === 'bow').defaults.intensity, 1);
console.log('OK: per-system intensity, distribution defaults and left/right wave mapping.');

state.enabled = false;
for (const event of ['idle', 'wake', 'question-input-completed', 'stop', 'thinking', 'speaking']) {
  assert.equal(scheduler.allowed(event), false, event + ' must obey the master switch');
  assert.equal(scheduler.trigger(event, 11000), false);
}
const oldStops = stopped;
scheduler.origin = 'speaking';
scheduler.tick(11001);
assert.equal(stopped, oldStops + 1, 'Disabling stops a running automatic animation');
scheduler.tick(11002);
assert.equal(stopped, oldStops + 1, 'Manual playback is not stopped when automation is disabled');
assert.equal(scheduler.nextAt, null);
assert.equal(scheduler.pending, false);
state.enabled = true;
state.speaking = false;
state.thinking = false;
scheduler.tick(11003);
assert.equal(scheduler.nextAt, 11033, 'Re-enabling starts a fresh inactivity interval');
let unlock;
const pending = new AnimationAutomation({
  items: () => items,
  state: () => state,
  stop: () => {},
  play: async (item, options) => {
    await new Promise((resolve) => (unlock = resolve));
    assert.equal(options.valid(), false, 'Disabled switch invalidates a pending load');
    return false;
  },
});
pending.trigger('wake', 12000);
await flush();
state.enabled = false;
pending.suspend();
unlock();
await flush();
assert.equal(pending.pending, false);
console.log(
  'OK: master switch gates every event, stops automatic motion, preserves manual playback and invalidates pending loads.',
);

const expanded = systemAnimations({
  explain: { name: 'Vysvětlování' },
  waveBoth: { intensity: 2 },
});
assert.equal(
  expanded.find((item) => item.kind === 'explain').name,
  'System - Explaining with right hand',
);
assert.equal(expanded.find((item) => item.kind === 'explainLeft').duration, 4.4);
assert.equal(systemGestureIntensity(expanded, { kind: 'wave', side: 'both' }), 2);
assert.deepEqual(expanded.find((item) => item.kind === 'waveBoth').rules.events, undefined);
assert.deepEqual(expanded.find((item) => item.kind === 'explainLeft').rules.events, undefined);

{
  const conditions = {
    enabled: true,
    active: true,
    manual: false,
    uiBusy: false,
    editing: false,
    microphone: false,
    occupied: false,
    min: 30,
    max: 90,
  };
  let playing = false,
    stops = 0;
  const idle = new AnimationAutomation({
    items: () => [{ id: 'idle', rules: { idleEnabled: true, cooldown: 0 } }],
    state: () => ({ ...conditions, occupied: playing }),
    play: async () => {
      playing = true;
      return true;
    },
    stop: () => {
      playing = false;
      stops++;
    },
  });
  idle.trigger('idle', 0);
  await flush();
  assert.equal(playing, true);
  conditions.microphone = true;
  idle.activity({ interrupt: false });
  idle.tick(1);
  assert.equal(
    playing,
    true,
    'Unconfirmed sound/cough does not stop an already playing idle animation',
  );
  assert.equal(stops, 0);
  conditions.microphone = false;
  idle.activity();
  assert.equal(playing, false, 'Confirmed interaction still stops idle animation');
  assert.equal(stops, 1);
  let finish;
  const loading = new AnimationAutomation({
    items: () => [{ id: 'idle', rules: { idleEnabled: true } }],
    state: () => conditions,
    play: async (item, options) => {
      await new Promise((resolve) => (finish = resolve));
      assert.equal(options.valid(), false);
      return false;
    },
    stop: () => {
      throw Error('A pending load should not stop unrelated animation');
    },
  });
  loading.trigger('idle', 5);
  await flush();
  conditions.microphone = true;
  loading.activity({ interrupt: false });
  finish();
  await flush();
  assert.equal(loading.pending, false);
}
console.log(
  'OK: unconfirmed microphone sound preserves active idle motion but cancels a not-yet-started random animation.',
);
