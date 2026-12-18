import assert from 'node:assert/strict';
import { MusicAnimations } from '../web/music-animations.mjs';

const settle = async () => {
  for (let i = 0; i < 4; i++) await new Promise((resolve) => setImmediate(resolve));
};
const clip = (id, bpm = 120, rules = {}) => ({
  id,
  rules: { danceEnabled: true, danceBpm: bpm, cooldown: 0, ...rules },
});
{
  const scheduler = new MusicAnimations({});
  for (const [tolerance, bpm, expected] of [
    [undefined, 132, true],
    [undefined, 132.1, false],
    [0, 120, true],
    [0, 120.01, false],
    [5, 126, true],
    [5, 126.01, false],
    [20, 96, true],
    [20, 144, true],
    [20, 144.1, false],
    [50, 60, true],
    [50, 180, true],
    [50, 180.1, false],
    [-1, 133, false],
    [51, 133, false],
  ]) {
    assert.equal(
      scheduler.matches(clip('test'), { bpm, tolerance }),
      expected,
      `${tolerance}% tolerance at ${bpm} BPM`,
    );
  }
}
function fixture() {
  const state = {
    enabled: true,
    blocked: false,
    quiet: false,
    bpm: 126,
    confidence: 0.9,
    phase: 0.2,
    playing: false,
    min: 5,
    max: 5,
  };
  const items = [
    clip('first'),
    clip('second'),
    clip('wrong', 180),
    clip('off', 120, { danceEnabled: false }),
    { ...clip('system'), system: true },
  ];
  const played = [],
    lastPlayed = new Map();
  let stops = 0;
  const scheduler = new MusicAnimations({
    items: () => items,
    state: () => state,
    random: () => 0,
    lastPlayed,
    play: async (item, options) => {
      assert.ok(options.valid());
      played.push({ item, options });
      state.playing = true;
      return true;
    },
    stop: () => {
      if (state.playing) {
        state.playing = false;
        stops++;
      }
    },
  });
  return {
    state,
    items,
    played,
    lastPlayed,
    scheduler,
    get stops() {
      return stops;
    },
  };
}
{
  const f = fixture(),
    s = f.scheduler;
  s.tick(0);
  s.tick(4.9);
  await settle();
  assert.equal(f.played.length, 0, 'Respect the configured idle interval before the first clip');
  s.tick(5);
  await settle();
  assert.equal(f.played[0].item.id, 'first');
  assert.equal(f.played[0].options.origin, 'music');
  s.tick(100);
  assert.equal(f.played.length, 1, 'A running clip cannot overlap another clip');
  f.state.playing = false;
  s.tick(101);
  assert.equal(s.nextAt, 106, 'The pause starts after the previous clip ends');
  s.tick(106);
  await settle();
  assert.equal(
    f.played[1].item.id,
    'second',
    'Avoid immediate repeats when another matching clip exists',
  );
  assert.equal(f.lastPlayed.get('second'), 106, 'Reuse the shared per-animation cooldown history');
  f.state.blocked = true;
  s.tick(107);
  assert.equal(f.stops, 1, 'A priority interaction stops the music-owned clip');
  assert.equal(s.current, null);
  f.state.blocked = false;
  s.tick(108);
  assert.equal(s.nextAt, 113);
  f.state.enabled = false;
  s.tick(109);
  assert.equal(s.nextAt, null, 'Disabling dancing cancels the pending interval');
}
for (const patch of [
  { quiet: true },
  { confidence: 0.5 },
  { phase: null },
  { enabled: false },
  { blocked: true },
  { bpm: 180 },
]) {
  const f = fixture();
  f.items.splice(1);
  f.scheduler.tick(0);
  Object.assign(f.state, patch);
  f.scheduler.tick(5);
  await settle();
  assert.equal(f.played.length, 0, JSON.stringify(patch));
}
{
  const f = fixture();
  f.items.splice(1);
  f.items[0].rules.cooldown = 40;
  f.lastPlayed.set('first', 0);
  f.scheduler.tick(0);
  f.scheduler.tick(5);
  await settle();
  assert.equal(f.played.length, 0, 'A recent manual/idle play also enforces cooldown');
  f.scheduler.tick(40);
  await settle();
  assert.equal(f.played.length, 1);
  f.state.bpm = 160;
  f.scheduler.tick(41);
  assert.equal(f.stops, 1, 'A significant song/tempo change releases the old dance clip');
}
{
  const f = fixture();
  let release, valid;
  f.scheduler.play = async (item, options) => {
    valid = options.valid;
    await new Promise((resolve) => {
      release = resolve;
    });
    return options.valid();
  };
  f.scheduler.tick(0);
  f.scheduler.tick(5);
  await settle();
  f.state.enabled = false;
  f.scheduler.tick(5.1);
  assert.equal(valid(), false, 'Stopping music invalidates a clip still loading');
  release();
  await settle();
  assert.equal(f.scheduler.current, null);
  assert.equal(f.scheduler.pending, false);
}
{
  const f = fixture();
  f.state.min = 90;
  f.state.max = 30;
  f.scheduler.random = () => 0.5;
  f.scheduler.tick(0);
  assert.equal(f.scheduler.nextAt, 60, 'Reversed idle interval bounds remain usable');
  f.state.min = 5;
  f.state.max = 5;
  f.scheduler.tick(1);
  assert.equal(f.scheduler.nextAt, 6, 'Changed shared timing applies to the next interval');
}
console.log(
  'OK: BPM matching, shared idle timing/cooldown, random alternatives, lifecycle, priorities and late-load cancellation.',
);
