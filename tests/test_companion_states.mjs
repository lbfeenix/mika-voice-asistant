import readPageHtml from './page-fixture.cjs';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { CompanionStates, StateAnimation } from '../web/state-runtime.mjs';
import { ReactionRunner } from '../web/reaction-runner.mjs';
import { AnimationAutomation } from '../web/avatar-automation.mjs';
import { mountStates } from '../web/states.mjs';

const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
};
const first = {
  id: 'first',
  name: 'First',
  animation: 'loop',
  startEvents: ['enter'],
  endEvents: ['leave'],
  disableRemarks: true,
  disableIdle: true,
};
const second = { ...first, id: 'second', name: 'Second', startEvents: ['replace'] };
let items = [first, second],
  changes = 0;
const runtime = new CompanionStates({ items: () => items, changed: () => changes++ });
runtime.event('leave');
assert.equal(runtime.active, null);
runtime.event('enter');
assert.equal(runtime.active.id, 'first');
runtime.event('enter');
assert.equal(changes, 1, 'Repeated starting events preserve the current state');
runtime.event('unrelated');
assert.equal(runtime.active.id, 'first');
runtime.event('replace');
assert.equal(runtime.active.id, 'second');
runtime.event('leave');
assert.equal(runtime.active, null);
runtime.event('enter');
items = [{ ...first, disableIdle: false }];
runtime.refresh();
assert.equal(runtime.active.disableIdle, false);
items = [];
runtime.refresh();
assert.equal(runtime.active, null, 'Removing an active definition restores normal behavior');

{
  items = [first];
  let busy = false,
    played = 0,
    stopped = 0,
    pending;
  const background = new StateAnimation({
    state: () => runtime.active,
    allowed: () => !busy,
    play: async (id, valid) => {
      await new Promise((resolve) => {
        pending = resolve;
      });
      if (valid()) played++;
    },
    stop: () => stopped++,
  });
  runtime.event('enter');
  background.tick();
  await settle();
  busy = true;
  background.tick();
  pending();
  await settle();
  assert.equal(played, 0, 'An async animation load cannot overwrite a foreground reaction');
  assert.ok(stopped >= 2);
  busy = false;
  background.tick();
  await settle();
  pending();
  await settle();
  assert.equal(played, 1, 'The state resumes after the foreground reaction');
  background.tick();
  await settle();
  assert.equal(played, 1, 'A running loop is not restarted each frame');
  runtime.event('leave');
  background.tick();
  assert.equal(background.key, null);
}

{
  const runner = new ReactionRunner({
    items: () => [{ id: 'enter', event: 'custom', enabled: true }],
    language: () => 'en',
    speech: () => null,
    onEvent: (id) => runtime.event(id),
  });
  runner.run('custom', { preview: true });
  assert.equal(runtime.active, null, 'Previews never start or end a state');
  await runner.run('custom').done;
  assert.equal(
    runtime.active.id,
    'first',
    'State triggers are independent of optional reaction content',
  );
  runtime.event('leave');
  await runner.run('custom', { valid: () => false }).done;
  assert.equal(runtime.active, null, 'Cancelled events do not trigger states');
  const automation = new AnimationAutomation({
    items: () => [],
    state: () => ({ enabled: true, active: true, disableIdle: true }),
  });
  assert.equal(automation.allowed('idle'), false);
}

{
  const dom = new JSDOM(readPageHtml(), {
    url: 'http://localhost',
    runScripts: 'outside-only',
  });
  const window = dom.window,
    document = window.document;
  window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  let saved = [],
    fail = false;
  window.HlasSettings = {
    get: () => [],
    saveCompanionStates: async (next) => {
      if (fail) throw Error('Synthetic save failure');
      saved = structuredClone(next);
      return structuredClone(saved);
    },
  };
  window.HlasReactions = {
    library: [
      { id: 'custom-enter', name: 'Custom enter' },
      { id: 'custom-leave', name: 'Custom leave' },
    ],
    label: (item) => item.name,
  };
  window.HlasAvatarReactions = { items: () => [{ id: 'loop', name: 'Loop' }] };
  const layout = document.getElementById('statesEventRulesTemplate').content;
  const rules = layout.querySelector('[data-state-part="rules"]');
  const hint = rules.querySelector('.hint');
  // Rearrange the view and change a styling class without changing its hooks.
  rules.querySelector('summary').after(hint);
  hint.className = 'state-custom-hint';
  const actions = layout.querySelector('.vrma-item-heading');
  rules.before(actions);

  const runtime = mountStates(document, window);
  document.getElementById('newState').click();
  await settle();
  assert.equal(saved.length, 1);
  const row = document.querySelector('#stateItems details[data-state-id]');
  for (const [field, title] of [
    ['startEvents', 'Starting events'],
    ['endEvents', 'Ending events'],
  ]) {
    const checkbox = row.querySelector(`[data-field="${field}"]`);
    assert.equal(checkbox.closest('fieldset').querySelector(':scope > legend').textContent, title);
  }
  const change = async (field, value) => {
    const input = row.querySelector(`[data-field="${field}"]`);
    if (input.type === 'checkbox') input.checked = value;
    else input.value = value;
    input.dispatchEvent(new window.Event('change'));
    await settle();
  };
  await change('name', 'My own state');
  // Name input updates the draft as the user types.
  const name = row.querySelector('[data-field="name"]');
  name.dispatchEvent(new window.Event('input'));
  name.dispatchEvent(new window.Event('change'));
  await settle();
  await change('animation', 'loop');
  await change('entryDuration', '2.5');
  await change('exitDuration', '0');
  await change('entryAnimation', 'loop');
  assert.equal(row.querySelector('[data-field="entryDuration"]').disabled, true);
  assert.equal(row.querySelector('[data-field="exitDuration"]').disabled, false);
  await change('exitAnimation', 'loop');
  assert.equal(saved[0].entryAnimation, 'loop');
  assert.equal(saved[0].exitAnimation, 'loop');
  assert.equal(saved[0].entryDuration, 2.5);
  assert.equal(saved[0].exitDuration, 0);
  await change('entryAnimation', '');
  assert.equal(row.querySelector('[data-field="entryDuration"]').disabled, false);
  assert.equal(row.querySelector('[data-field="entryDuration"]').value, '2.5');
  await change('disableRemarks', true);
  await change('disableIdle', true);
  const enter = row.querySelector('[data-field="startEvents"][value="custom-enter"]');
  enter.checked = true;
  enter.dispatchEvent(new window.Event('change'));
  await settle();
  assert.equal(saved[0].name, 'My own state');
  runtime.event('custom-enter');
  assert.equal(runtime.active.disableIdle, true);
  assert.equal(runtime.active.disableRemarks, true);
  fail = true;
  await change('disableIdle', false);
  assert.equal(
    runtime.active.disableIdle,
    true,
    'Failed saves preserve the persisted runtime definition',
  );
  assert.match(document.getElementById('stateStatus').textContent, /Synthetic save failure/);
  fail = false;
  await change('disableIdle', false);
  assert.equal(runtime.active.disableIdle, false);
  window.HlasReactions.library = [];
  window.HlasAvatarReactions.items = () => [];
  window.dispatchEvent(new window.Event('hlas:local-commands-changed'));
  assert.match(row.textContent, /Unavailable event/);
  assert.equal(row.querySelector('[data-field="animation"]').value, 'loop');
  row.parentElement.querySelector('[data-remove-state]').click();
  await settle();
  const dialog = document.querySelector('dialog.delete-confirmation');
  dialog.returnValue = 'yes';
  dialog.dispatchEvent(new window.Event('close'));
  await settle();
  assert.deepEqual(saved, []);
  assert.equal(runtime.active, null);
  dom.window.close();
}
console.log('OK: companion states, playback ownership and editor persistence.');
