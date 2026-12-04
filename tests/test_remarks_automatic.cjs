const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  { JSDOM } = require('jsdom');
const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8'));
const dom = new JSDOM(readPageHtml(), {
  url: 'http://localhost:8765',
  runScripts: 'outside-only',
});
const w = dom.window,
  el = (id) => w.document.getElementById(id),
  plays = [],
  patches = [];
let now = +new w.Date(2026, 0, 1, 12),
  current = null,
  focused = true,
  hidden = false;
w.Date.now = () => now;
w.setInterval = () => 1;
w.clearInterval = () => {};
Object.defineProperty(w.document, 'hidden', { get: () => hidden });
w.document.hasFocus = () => focused;
w.HlasAvatarRemarks = {
  busy: false,
  initiativeBusy: false,
  prepare: () => true,
  play() {},
  stop() {},
};
w.HlasListener = { occupied: false };
w.HlasSpeech = {
  get busy() {
    return !!current;
  },
  previewRemark(options) {
    current = options;
    plays.push(options);
    return true;
  },
  stopRemark() {
    const old = current;
    current = null;
    old?.onEnd();
  },
};
const config = {
  values: {
    remarksAutomatic: true,
    remarkIntervalMin: 1,
    remarkIntervalMax: 1,
    remarkQuietHours: false,
  },
};
w.fetch = async (path, options = {}) => {
  if (options.method) {
    const patch = JSON.parse(options.body).values;
    patches.push(patch);
    Object.assign(config.values, patch);
  }
  return {
    ok: true,
    json: async () => ({
      ...structuredClone(config),
      defaults: defaults.settings,
      deviceDefaults: defaults.device,
      csrf: 'test',
    }),
  };
};
const fire = (type, detail) =>
  w.dispatchEvent(new w.CustomEvent(type, { detail, cancelable: true }));
const change = (id, value) => {
  const node = el(id);
  if (node.type === 'checkbox') node.checked = value;
  else node.value = String(value);
  node.dispatchEvent(new w.Event('change', { bubbles: true }));
};
const advance = (ms) => {
  for (let delta = 0; delta < ms; delta += 500) {
    now += Math.min(500, ms - delta);
    w.HlasRemarks.tick();
  }
};
const start = () => {
  assert.ok(current);
  assert.equal(current.canPlay(), true);
  current.onPlay();
};
const finish = () => w.HlasSpeech.stopRemark();
(async () => {
  w.eval(fs.readFileSync('web/settings.js', 'utf8'));
  await w.HlasSettings.ready;
  w.eval(fs.readFileSync('web/remarks-scheduler.js', 'utf8'));
  w.eval(fs.readFileSync('web/remarks.js', 'utf8'));
  el('speechVoice').add(new w.Option('Test', 'test'));
  el('speechVoice').value = 'test';
  w.HlasRemarks.tick();
  advance(59500);
  assert.equal(plays.length, 0);
  advance(500);
  assert.equal(plays.length, 1);
  assert.equal(plays[0].cacheAudio, true);
  start();
  const first = plays.at(-1).text;
  finish();
  advance(60500);
  assert.equal(plays.length, 2);
  start();
  assert.notEqual(plays.at(-1).text, first);
  finish();
  assert.ok(
    w.localStorage.getItem('hlas.remarks.recent.v1'),
    'Persist cooldown metadata without audio',
  );
  w.HlasListener.occupied = true;
  advance(120000);
  assert.equal(plays.length, 2);
  w.HlasListener.occupied = false;
  advance(60000);
  assert.equal(plays.length, 2);
  advance(500);
  assert.equal(plays.length, 3);
  // Interaction, drafts, dialogs and background tabs preserve the original deadline.
  focused = false;
  hidden = true;
  fire('blur');
  w.document.dispatchEvent(new w.Event('visibilitychange'));
  assert.equal(current.canPlay(), true);
  start();
  finish();
  w.HlasRemarks.tick();
  advance(30000);
  el('conversationSettings')?.setAttribute('open', '');
  el('question').value = 'A typed draft';
  for (const type of ['pointerdown', 'keydown', 'input'])
    el('question').dispatchEvent(new w.Event(type, { bubbles: true }));
  advance(30000);
  assert.equal(plays.length, 4, 'Background interaction preserves the deadline');
  start();
  focused = true;
  hidden = false;
  fire('focus');
  w.document.dispatchEvent(new w.Event('visibilitychange'));
  assert.equal(current.canPlay(), true);
  finish();
  el('conversationSettings')?.removeAttribute('open');
  el('question').value = '';
  change('remarkQuietHours', true);
  change('remarkQuietStart', '00:00');
  change('remarkQuietEnd', '23:59');
  advance(120000);
  assert.equal(plays.length, 4);
  change('remarkQuietHours', false);
  // Throttled background timers deliver at most one due remark, without a burst.
  w.HlasRemarks.tick();
  now += 3600000;
  w.HlasRemarks.tick();
  assert.equal(plays.length, 5);
  w.HlasRemarks.tick();
  assert.equal(plays.length, 5);
  start();
  fire('hlas:music-state', { running: true });
  assert.equal(current, null);
  advance(120000);
  assert.equal(plays.length, 5);
  fire('hlas:music-state', { running: false });
  advance(60500);
  assert.equal(plays.length, 6);
  change('remarksAutomatic', false);
  assert.equal(current, null, 'Turning automatic playback off cancels pending synthesis');
  advance(120000);
  assert.equal(plays.length, 6);
  change('remarkQuietHours', true);
  change('remarkQuietStart', '00:00');
  change('remarkQuietEnd', '23:59');
  el('previewRemark').onclick();
  assert.equal(plays.length, 7, 'Quiet hours do not prevent an explicit manual preview');
  start();
  finish();
  for (const id of ['doNotDisturb', 'snoozeRemarks', 'resumeRemarks'])
    assert.equal(el(id), null, 'Pause controls have been removed');
  change('remarkQuietHours', false);
  change('remarksAutomatic', true);
  advance(60500);
  assert.equal(plays.length, 8);
  fire('hlas:stop-all');
  assert.equal(current, null);
  advance(60500);
  assert.equal(plays.length, 9, 'Stop all starts a fresh interval without a timed pause');
  finish();
  change('avatarEnabled', false);
  advance(60500);
  assert.equal(plays.length, 10, 'Hidden avatar preserves automatic speech');
  start();
  finish();
  el('previewRemark').onclick();
  assert.equal(plays.length, 11, 'Hidden avatar preserves manual speech');
  start();
  finish();
  await w.HlasSettings.flush();
  change('remarkIntervalMin', 1);
  change('remarkIntervalMax', 1);
  w.HlasRemarks.tick();
  advance(500);
  const beforeSaving = plays.length;
  w.HlasResources = { active: true };
  fire('hlas:resource-state');
  advance(60000);
  assert.equal(plays.length, beforeSaving, 'Saving prevents automatic remarks');
  fire('hlas:resource-state');
  w.HlasResources.active = false;
  fire('hlas:resource-state');
  advance(499);
  assert.equal(plays.length, beforeSaving, 'Returning preserves the remaining remark delay');
  advance(1);
  assert.equal(plays.length, beforeSaving + 1, 'The paused remark countdown resumes');
  finish();
  const beforeState = plays.length;
  advance(60500);
  start();
  const pendingRemark = current;
  w.HlasStates = { active: { disableRemarks: true } };
  fire('hlas:companion-state');
  assert.equal(current, null, 'Entering a quiet state stops an automatic remark immediately');
  assert.equal(pendingRemark.canPlay(), false, 'A late synthesis cannot play in a quiet state');
  advance(120000);
  assert.equal(plays.length, beforeState + 1, 'A quiet state blocks scheduled remarks');
  el('previewRemark').onclick();
  assert.equal(plays.length, beforeState + 2, 'A quiet state preserves explicit previews');
  finish();
  w.HlasStates.active = null;
  fire('hlas:companion-state');
  advance(60500);
  assert.equal(plays.length, beforeState + 3, 'Leaving the state restores scheduled remarks');
  finish();
  await w.HlasSettings.flush();
  dom.window.close();
  console.log(
    'OK: automatic remarks, background/interaction continuity and music gates, late-play validation, quiet hours, stop-all restart and no catch-up.',
  );
})().catch((error) => {
  dom.window.close();
  console.error(error);
  process.exitCode = 1;
});
