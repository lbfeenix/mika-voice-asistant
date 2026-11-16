const assert = require('node:assert/strict'),
  RemarkScheduler = require('../web/remarks-scheduler.js');
const scheduler = new RemarkScheduler(() => 0.5),
  items = [{ id: 'a' }, { id: 'b' }];
const settings = { enabled: true, allowed: true, minMinutes: 1, maxMinutes: 3, repeatMinutes: 120 };
assert.equal(scheduler.tick(0, settings, items), null);
assert.equal(scheduler.nextAt, 120000);
assert.equal(scheduler.tick(119999, settings, items), null);
const first = scheduler.tick(120000, settings, items);
assert.ok(first);
scheduler.mark(first.id, 120000);
scheduler.tick(120001, settings, items);
const second = scheduler.tick(240001, settings, items);
assert.notEqual(second.id, first.id);
scheduler.mark(second.id, 240001);
scheduler.tick(240002, settings, items);
assert.equal(
  scheduler.tick(360002, settings, items),
  null,
  'Do not repeat a line before its cooldown',
);
scheduler.tick(400000, { ...settings, allowed: false }, items);
assert.equal(scheduler.nextAt, null);
scheduler.tick(900000, settings, items);
assert.equal(scheduler.nextAt, 1020000, 'Resume with a fresh interval');
scheduler.tick(900001, { ...settings, enabled: false }, items);
assert.equal(scheduler.nextAt, null);
scheduler.tick(900002, { ...settings, quiet: true }, items);
assert.equal(scheduler.nextAt, null);
scheduler.tick(900003, settings, []);
assert.equal(scheduler.nextAt, null);
assert.equal(RemarkScheduler.quiet(23 * 60, 22 * 60, 8 * 60), true);
assert.equal(RemarkScheduler.quiet(7 * 60, 22 * 60, 8 * 60), true);
assert.equal(RemarkScheduler.quiet(8 * 60, 22 * 60, 8 * 60), false);
assert.equal(RemarkScheduler.quiet(13 * 60, 12 * 60, 14 * 60), true);
assert.equal(RemarkScheduler.quiet(14 * 60, 12 * 60, 14 * 60), false);
assert.equal(RemarkScheduler.quiet(0, 60, 60), true, 'Equal boundaries mean full-day silence');
console.log(
  'OK: randomized idle intervals, no catch-up, eligibility/cooldowns, alternatives and midnight quiet hours.',
);

const short = new RemarkScheduler(() => 0);
const shortSettings = { ...settings, minMinutes: 0.5, maxMinutes: 0.5, repeatMinutes: 0.5 };
short.tick(0, shortSettings, items);
assert.equal(short.nextAt, 30000);
assert.ok(short.tick(30000, shortSettings, items));
