import assert from 'node:assert/strict';
import { ReactionRunner } from '../web/reaction-runner.mjs';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { confirmDeletion } from '../web/confirm-deletion.mjs';
import readPageHtml from './page-fixture.cjs';

const reminderSource = fs.readFileSync('web/reminders.js', 'utf8').replace(/^import .*;\r?\n/, '');

for (const outcome of ['success', 'error', 'cancel', 'rejected', 'no-play', 'disabled']) {
  let callback;
  const runner = new ReactionRunner({
    items: () => [
      {
        id: 'due',
        event: 'reminder-fired',
        enabled: true,
        text: { en: ['Reminder'] },
        animations: [],
        cooldown: 0,
      },
    ],
    language: () => 'en',
    speech: () => ({
      enabled: outcome !== 'disabled',
      previewRemark(options) {
        callback = options;
        return outcome !== 'rejected';
      },
      stopRemark() {},
    }),
  });
  const ticket = runner.run('reminder-fired', { requireSpeech: true });
  if (outcome !== 'rejected' && outcome !== 'disabled') {
    if (outcome !== 'no-play') callback.onPlay();
    if (outcome === 'cancel') runner.cancel();
    else callback.onEnd(outcome === 'error' ? new Error('Playback failed') : undefined);
  }
  if (outcome === 'disabled') assert.equal(callback, undefined);
  assert.equal(await ticket.spoken, outcome === 'success', outcome);
}
console.log('Reminder playback acknowledgement tests passed.');

for (const [source, outcome] of [
  [undefined, 'success'],
  [undefined, 'error'],
  ['google-calendar', 'success'],
  ['google-calendar', 'error'],
  ['google-calendar', 'muted-before'],
  ['google-calendar', 'muted-during'],
  ['google-tasks', 'success'],
  ['quest', 'success'],
  ['quest', 'interrupted'],
]) {
  const dom = new JSDOM(
    '<div id="scheduleItems"></div><div id="scheduleStatus"></div>' +
      '<select id="scheduleKind"></select><button id="cancelScheduleEdit"></button><button id="saveSchedule"></button>' +
      '<button id="toggleMikaSound"></button><audio id="speechPlayer"></audio><audio id="playback"></audio>',
    { runScripts: 'outside-only' },
  );
  const w = dom.window,
    requests = [];
  let resourceUpdate;
  w.HlasResources = {
    watchEvents: () => (state) => {
      resourceUpdate = state;
    },
  };
  let complete;
  w.HlasSettings = { get: () => 'en' };
  w.HlasSpeech = { enabled: true, stopRemark: () => complete(false) };
  w.setTimeout = () => {};
  w.eval(fs.readFileSync('web/voice-readiness.js', 'utf8'));
  const speaker = w.document.getElementById('toggleMikaSound');
  if (outcome === 'muted-before') speaker.click();
  if (source === 'quest') {
    w.HlasQuest = {
      active: true,
      owner: true,
      send(event) {
        assert.equal(event.kind, 'reminder');
        assert.equal(event.text, 'Reminder');
        return new Promise((resolve) => {
          complete = resolve;
        });
      },
    };
  } else {
    w.addEventListener('hlas:local-event-completed', (event) => {
      event.detail.processed = new Promise((resolve) => {
        complete = resolve;
      });
    });
  }
  w.fetch = async (url, options) => {
    const body = options?.body && JSON.parse(options.body);
    if (body) requests.push(body);
    const reminder = { id: 'due', text: 'Reminder', source };
    return {
      ok: true,
      json: async () =>
        body?.action === 'claim-voice'
          ? { claim: { token: 'claim-token', item: reminder } }
          : url.includes('/events?wait=1')
            ? {
                items: [],
                csrf: 'token',
                resources: { active: false, released: false },
                events: [{ event: 'reminder-fired', reminder }],
              }
            : { items: [], csrf: 'token' },
    };
  };
  w.confirmDeletion = confirmDeletion;
  w.eval(reminderSource);
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(resourceUpdate, { active: false, released: false });
  if (outcome === 'muted-before') {
    assert.deepEqual(requests, []);
    assert.equal(complete, undefined);
    dom.window.close();
    continue;
  }
  const initial = [{ action: 'claim-voice', id: 'due' }];
  assert.deepEqual(requests, initial, 'Receiving an event does not acknowledge playback');
  if (outcome === 'muted-during') speaker.click();
  else complete(outcome === 'success');
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(requests, [
    ...initial,
    { action: 'finish-voice', id: 'due', token: 'claim-token', played: outcome === 'success' },
  ]);
  dom.window.close();
}
console.log('Reminder frontend acknowledgement tests passed.');

{
  const dom = new JSDOM(readPageHtml(), { runScripts: 'outside-only' });
  const w = dom.window,
    d = w.document,
    requests = [];
  const item = {
    id: 'saved',
    title: 'Call the dentist',
    prompt: 'Call the dentist',
    kind: 'reminder',
    repeat: 'once',
    enabled: 1,
    anchor: '2030-01-01T12:00',
    next_due: '2030-01-01T12:00:00Z',
    zone: 'UTC',
    historyDays: 0,
    webSearch: 0,
  };
  w.HlasSettings = { get: () => 'en' };
  w.confirmDeletion = confirmDeletion;
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function (value) {
    this.returnValue = value;
    this.open = false;
    this.dispatchEvent(new w.Event('close'));
  };
  w.fetch = async (url, options = {}) => {
    if (url.includes('/events?')) return new Promise(() => {});
    if (options.body) {
      assert.equal(options.headers['X-Local-Token'], 'token');
      requests.push(JSON.parse(options.body));
    }
    return {
      ok: true,
      json: async () => ({ csrf: 'token', schedules: options.body ? [] : [item] }),
    };
  };
  const settle = async () => {
    for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
  };
  const remove = () => d.querySelector('.reminder-remove');
  const answer = (text) =>
    [...d.querySelectorAll('.delete-confirmation button')]
      .find((button) => button.textContent === text)
      .click();
  w.eval(reminderSource);
  await settle();
  assert.equal(d.querySelector('[data-schedule-next-run]').hidden, true);
  assert.match(d.querySelector('[data-schedule-last-due]').textContent, /^Scheduled run · .+2030/);
  assert.match(
    d.querySelector('[data-schedule-last-started]').textContent,
    /^Actual start · Not run yet$/,
  );
  assert.equal(d.querySelector('[data-schedule-time]').textContent, 'Reminder · Once · Enabled');
  remove().click();
  await settle();
  assert.equal(d.querySelector('.delete-confirmation p').textContent, item.title);
  assert.deepEqual(requests, [], 'Opening the dialog does not delete the reminder');
  answer('No');
  await settle();
  assert.ok(remove());
  assert.deepEqual(requests, []);
  remove().click();
  await settle();
  d.querySelector('dialog.delete-confirmation').close();
  await settle();
  assert.ok(remove());
  assert.deepEqual(requests, [], 'Dismissing the dialog keeps the reminder');
  remove().click();
  await settle();
  answer('Yes');
  await settle();
  assert.deepEqual(requests, [{ action: 'schedule-delete', id: item.id }]);
  assert.equal(remove(), null);
  dom.window.close();
}
console.log('Reminder deletion confirmation tests passed.');

{
  const dom = new JSDOM(readPageHtml(), { runScripts: 'outside-only' });
  const w = dom.window;
  const el = (id) => w.document.getElementById(id);
  const requests = [];
  let schedules = [];
  w.HlasSettings = { get: () => w.HlasI18n.language };
  w.confirmDeletion = async () => true;
  w.fetch = async (url, options = {}) => {
    if (url.startsWith('/locales/')) {
      return { ok: true, json: async () => JSON.parse(fs.readFileSync(`web${url}`, 'utf8')) };
    }
    if (url.includes('/events?')) return new Promise(() => {});
    if (options.body) {
      const body = JSON.parse(options.body);
      requests.push(body);
      if (body.action === 'schedule-save') {
        schedules = [{ ...body, id: 'weekly', enabled: 1, next_due: '2030-01-07T08:00:00Z' }];
      } else if (body.action === 'schedule-enable') {
        schedules = [
          {
            ...schedules[0],
            enabled: Number(body.enabled),
            lastDue: '2030-01-07T08:00:00Z',
            lastStartedAt: '2030-01-07T08:05:12Z',
            lastState: 'complete',
            next_due: '2030-01-14T08:00:00Z',
          },
        ];
      } else if (body.action === 'schedule-delete') {
        schedules = [];
      }
    }
    return { ok: true, json: async () => ({ csrf: 'token', items: [], schedules }) };
  };
  const settle = () => new Promise(setImmediate);
  w.eval(fs.readFileSync('web/i18n.js', 'utf8'));
  await w.HlasI18n.ready;
  w.HlasI18n.setLanguage('en');
  w.eval(reminderSource);
  await settle();
  el('scheduleTitle').value = 'Weekly project recap';
  el('scheduleKind').value = 'ai';
  el('scheduleKind').dispatchEvent(new w.Event('change'));
  assert.equal(el('scheduleAiOptions').hidden, false);
  el('scheduleAnchor').value = '2030-01-07T08:00';
  el('scheduleRepeat').value = 'weekly';
  el('schedulePrompt').value = 'Summarize last week';
  el('scheduleHistoryDays').value = '7';
  el('saveSchedule').click();
  await settle();
  assert.equal(requests[0].historyDays, 7);
  assert.equal(requests[0].repeat, 'weekly');
  assert.equal(
    el('scheduleItems').querySelector('[data-schedule-name]').textContent,
    'Weekly project recap',
  );
  assert.equal(el('sidebarSchedules').hidden, false);
  assert.match(
    el('scheduleItems').querySelector('[data-schedule-last-started]').textContent,
    /Not run yet/,
  );
  el('scheduleItems').querySelector('[data-schedule-enabled]').click();
  await settle();
  assert.equal(requests[1].enabled, false);
  const dateFormat = new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'medium',
    timeZone: schedules[0].zone,
  });
  assert.equal(
    el('scheduleItems').querySelector('[data-schedule-last-due]').textContent,
    `Last scheduled run · ${dateFormat.format(new Date(schedules[0].lastDue))}`,
  );
  assert.equal(
    el('scheduleItems').querySelector('[data-schedule-last-started]').textContent,
    `Last actual start · ${dateFormat.format(new Date(schedules[0].lastStartedAt))}`,
  );
  assert.equal(
    el('scheduleItems').querySelector('[data-schedule-next-run]').textContent,
    `Next scheduled run · ${dateFormat.format(new Date(schedules[0].next_due))}`,
  );
  assert.equal(
    el('scheduleItems').querySelector('[data-schedule-time]').textContent,
    'AI task · Weekly · Disabled',
  );
  w.HlasI18n.setLanguage('cs');
  await settle();
  assert.equal(
    el('scheduleItems').querySelector('[data-schedule-time]').textContent,
    'Úloha AI · Týdně · Vypnuto',
  );
  assert.match(
    el('scheduleItems').querySelector('[data-schedule-next-run]').textContent,
    /^Příští plánované spuštění · /,
  );
  assert.match(
    el('scheduleItems').querySelector('[data-schedule-last-due]').textContent,
    /^Poslední plánované spuštění · /,
  );
  assert.match(
    el('scheduleItems').querySelector('[data-schedule-last-started]').textContent,
    /^Poslední skutečné spuštění · /,
  );
  assert.equal(el('saveSchedule').textContent.trim(), 'Uložit plán');
  assert.equal(
    el('reminderSettings').querySelector('summary').textContent.trim(),
    'Kalendář a připomínky',
  );
  assert.equal(el('scheduleItems').querySelector('[data-schedule-edit]').title, 'Upravit');
  el('scheduleItems').querySelector('[data-schedule-edit]').click();
  assert.equal(el('scheduleHistoryDays').value, '7');
  assert.equal(el('scheduleAnchor').value, '2030-01-07T08:00');
  el('scheduleItems').querySelector('[data-schedule-remove]').click();
  await settle();
  assert.equal(requests[2].action, 'schedule-delete');
  assert.equal(el('scheduleItems').children.length, 0);
  dom.window.close();
}
console.log('Scheduled task editor and sidebar tests passed.');
