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
]) {
  const dom = new JSDOM(
    '<div id="reminderItems"></div><div id="reminderStatus"></div><button id="addReminder"></button>' +
      '<button id="toggleMikaSound"></button><audio id="speechPlayer"></audio><audio id="playback"></audio>',
    { runScripts: 'outside-only' },
  );
  const w = dom.window,
    requests = [];
  let complete;
  w.HlasSettings = { get: () => 'en' };
  w.HlasSpeech = { enabled: true, stopRemark: () => complete(false) };
  w.setTimeout = () => {};
  w.eval(fs.readFileSync('web/voice-readiness.js', 'utf8'));
  const speaker = w.document.getElementById('toggleMikaSound');
  if (outcome === 'muted-before') speaker.click();
  w.addEventListener('hlas:local-event-completed', (event) => {
    event.detail.processed = new Promise((resolve) => {
      complete = resolve;
    });
  });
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
                events: [{ event: 'reminder-fired', reminder }],
              }
            : { items: [], csrf: 'token' },
    };
  };
  w.confirmDeletion = confirmDeletion;
  w.eval(reminderSource);
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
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
    text: 'Call the dentist',
    dueAt: '2030-01-01T12:00:00Z',
    status: 'pending',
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
    return { ok: true, json: async () => ({ csrf: 'token', items: [item], item }) };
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
  remove().click();
  await settle();
  assert.equal(d.querySelector('.delete-confirmation p').textContent, item.text);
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
  assert.deepEqual(requests, [{ action: 'delete', id: item.id }]);
  assert.equal(remove(), null);
  dom.window.close();
}
console.log('Reminder deletion confirmation tests passed.');
