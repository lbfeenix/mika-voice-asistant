import readPageHtml from './page-fixture.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { ReactionRunner } from '../web/reaction-runner.mjs';
import { mountReactions } from '../web/reactions.mjs';
import { mountMusicPanel } from '../web/music-ui.mjs';
const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings;
for (const item of defaults.eventReactions) {
  assert.ok(item.modelDescription?.trim(), `Missing model meaning for ${item.id}`);
}
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
};
{
  let callback, finishMotion;
  const definitions = structuredClone(defaults.eventReactions);
  const runner = new ReactionRunner({
    items: () => definitions,
    language: () => 'cs',
    speech: () => ({
      previewRemark(options) {
        callback = options;
        return true;
      },
      stopRemark() {},
    }),
  });
  runner.request('wake', {
    action: () =>
      new Promise((resolve) => {
        finishMotion = resolve;
      }),
    failureAction: () => {},
    operation: async () => false,
  });
  const initial = callback;
  assert.equal(initial.cacheAudio, true);
  initial.onPlay();
  initial.onEnd();
  await settle();
  assert.equal(callback, initial, 'Failure waits for both the original voice and animation');
  finishMotion(true);
  await settle();
  assert.notEqual(callback, initial);
  callback.onEnd();
}
{
  let callbacks,
    actions = [],
    errors = [];
  const definitions = structuredClone(defaults.eventReactions);
  const greeting = definitions.find((item) => item.event === 'wake');
  greeting.animations = ['first', 'second'];
  greeting.selection = 'sequence';
  greeting.cooldown = 0;
  const runner = new ReactionRunner({
    items: () => definitions,
    language: () => 'cs',
    speech: () => ({
      previewRemark(options) {
        callbacks = options;
        return true;
      },
      stopRemark() {
        callbacks.onEnd({ cancelled: true });
      },
    }),
    onError: (error) => errors.push(error),
  });
  const ticket = runner.request('wake', {
    action: (ids) => actions.push(ids),
    failureAction: (ids) => actions.push(ids),
    operation: async () => {
      throw Error('Synthetic failure');
    },
  });
  await settle();
  const first = callbacks;
  assert.equal(actions.length, 0);
  first.onPlay();
  first.onPlay();
  assert.deepEqual(actions, [['first', 'second']]);
  assert.equal(callbacks, first, 'Failure waits for the complete initial line');
  first.onEnd();
  await settle();
  assert.notEqual(callbacks, first);
  assert.ok(
    Object.values(definitions.find((item) => item.event === 'error').text)
      .flat()
      .includes(callbacks.text),
  );
  callbacks.onPlay();
  callbacks.onEnd();
  await settle();
  assert.equal(actions.length, 2);
  assert.equal(errors.length, 1);
  runner.request('wake', { action: () => {}, operation: async () => false });
  await settle();
  const rejected = callbacks;
  rejected.onEnd();
  await settle();
  assert.ok(
    Object.values(definitions.find((item) => item.event === 'rejection').text)
      .flat()
      .includes(callbacks.text),
  );
  callbacks.onEnd();
  runner.request('wake', {
    action: () => {},
    operation: async () => {
      throw Error('Late failure');
    },
  });
  await settle();
  runner.cancel();
  const old = callbacks;
  old.onEnd();
  await settle();
  assert.equal(callbacks, old, 'Cancellation invalidates pending failure reactions');
  runner.run('error', {
    action: () => {
      throw Error('Failure animation failed');
    },
  });
  callbacks.onPlay();
  callbacks.onEnd();
  await settle();
  assert.equal(runner.busy, false, 'Failure handlers cannot recurse');
}
{
  const dom = new JSDOM(readPageHtml(), {
      url: 'http://localhost:8765',
      runScripts: 'outside-only',
    }),
    w = dom.window,
    d = w.document,
    el = (id) => d.getElementById(id);
  let stored = structuredClone(defaults.eventReactions),
    callbacks,
    spoken = [],
    motions = [],
    failSave = false;
  w.HlasSettings = {
    get: (key) => (key === 'eventReactions' ? structuredClone(stored) : defaults[key]),
    notify: () => {},
    async saveEventReactions(items) {
      if (failSave) throw Error('Synthetic save failure');
      stored = structuredClone(items);
      return structuredClone(items);
    },
  };
  w.HlasSpeech = {
    busy: false,
    previewRemark(options) {
      callbacks = options;
      spoken.push(options.text);
      return true;
    },
    stopRemark() {
      callbacks?.onEnd({ cancelled: true });
    },
  };
  w.HlasAvatarReactions = {
    items: () => [
      { id: 'system-bow', name: 'Bow' },
      { id: 'system-shake', name: 'Shake' },
      { id: 'system-shrug', name: 'Shrug' },
    ],
    playList: (ids, valid) => {
      if (valid()) motions.push(ids);
      return true;
    },
    stop: () => {},
  };
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function (value) {
    this.returnValue = value;
    this.open = false;
    this.dispatchEvent(new w.Event('close'));
  };
  const api = mountReactions(d, w);
  assert.equal(
    d.getElementById('reactionChoice'),
    null,
    'The event editor is a list, never a dropdown',
  );
  assert.equal(d.querySelectorAll('[data-event-id]').length, stored.length);
  const newConversation = api.match('nový rozhovor', { peek: true });
  assert.equal(newConversation.event, 'conversation-new');
  assert.equal(api.matchSpokenVariant('zopakuj mi to')?.event, 'repeat');
  assert.equal(api.matchArtist('Přehraj mi něco od Mika Oldfielda').name, 'Mika Oldfielda');
  assert.equal(api.matchArtist('Přehraj mi něco od'), null);
  assert.equal(api.match('přehraj mi něco od', { peek: true }), null);
  let newConversations = 0;
  w.HlasChat = {
    async startNewConversation() {
      newConversations++;
      return true;
    },
  };
  assert.equal(await api.request(newConversation.event, { definition: newConversation }), true);
  assert.equal(newConversations, 1);
  assert.equal(motions.length, 0, 'The chat runs the reaction after the reset');
  const knowledge = api.definition('knowledge-changed');
  const knowledgeRow = d.querySelector('[data-event-id=knowledge-changed]');
  const knowledgeDescription = knowledgeRow.querySelector('[data-field=modelDescription]');
  assert.equal(knowledgeDescription.value, knowledge.modelDescription);
  assert.equal(knowledgeDescription.disabled, true);
  const knowledgeCooldown = knowledgeRow.querySelector('[data-field=cooldown]');
  knowledgeCooldown.value = '2';
  knowledgeCooldown.dispatchEvent(new w.Event('change', { bubbles: true }));
  await settle();
  const savedKnowledge = stored.find((item) => item.event === 'knowledge-changed');
  assert.equal(savedKnowledge.cooldown, 2);
  assert.equal(savedKnowledge.modelDescription, knowledge.modelDescription);
  assert.equal(
    api.match('zapamatuj si'),
    null,
    'A bare memory prefix cannot acknowledge an unsaved fact',
  );
  assert.equal(knowledgeRow.querySelector('[data-field=clickParts]').parentElement.hidden, true);
  const previewCount = spoken.length;
  w.dispatchEvent(
    new w.CustomEvent('hlas:knowledge-changed', {
      detail: { event: 'knowledge-changed', text: 'Successfully saved' },
    }),
  );
  assert.equal(callbacks.text, 'Successfully saved');
  callbacks.onPlay();
  callbacks.onEnd();
  await settle();
  assert.equal(spoken.length, previewCount + 1);
  motions.length = 0;
  const row = () => d.querySelector('[data-event-id=wake]');
  assert.equal(d.querySelector('[data-save-event]'), null, 'Events save automatically');
  assert.equal(
    row().querySelector('.event-animations').parentElement.parentElement,
    row().querySelector('[data-field=clickParts]').parentElement.parentElement,
    'Animation and double-click choices share a row',
  );
  const animationFieldset = row().querySelector('[data-reaction-part=motions]').closest('fieldset');
  const animationLegend = animationFieldset.querySelector(':scope > legend');
  assert.equal(animationLegend.textContent, 'Animation');
  w.dispatchEvent(new w.Event('hlas:local-commands-changed'));
  assert.equal(animationFieldset.querySelector(':scope > legend'), animationLegend);
  assert.equal(
    row().querySelector('[data-field=name]').parentElement.hidden,
    true,
    'System names come from translations',
  );
  const originalGreeting = defaults.eventReactions.find((item) => item.event === 'wake');
  for (const language of ['cs', 'en']) {
    assert.deepEqual(
      row().querySelector(`[data-field=text-${language}]`).value.split('\n'),
      originalGreeting.text[language],
    );
    assert.deepEqual(
      row().querySelector(`[data-field=phrases-${language}]`).value.split('\n'),
      originalGreeting.phrases[language],
    );
  }
  assert.equal(
    api.match(originalGreeting.phrases.en[0]),
    null,
    'Only current-language commands are active',
  );
  assert.ok(!el('wakePhrase').value.includes(originalGreeting.phrases.en[0]));
  const fields = [...row().querySelectorAll('textarea')].map((node) => node.dataset.field);
  assert.deepEqual(fields, ['phrases-cs', 'phrases-en', 'text-cs', 'text-en']);
  row().querySelector('[data-field=text-en]').value = 'English greeting';
  row().querySelector('[data-field=phrases-en]').value = 'hello there';

  row().querySelector('[data-field=text-cs]').value = 'Custom greeting';
  row().querySelector('[data-animation=system-bow]').checked = true;
  row()
    .querySelector('[data-field=text-cs]')
    .dispatchEvent(new w.Event('change', { bubbles: true }));
  await settle();
  assert.equal(stored.find((item) => item.event === 'wake').text.cs[0], 'Custom greeting');
  assert.deepEqual(stored.find((item) => item.event === 'wake').text.en, ['English greeting']);
  assert.deepEqual(stored.find((item) => item.event === 'wake').phrases.en, ['hello there']);
  assert.equal(api.match('hello there'), null);
  api.run('wake');
  assert.equal(callbacks.text, 'Custom greeting');
  callbacks.onPlay();
  callbacks.onEnd();
  assert.equal(motions.length, 1);
  el('communicationLanguage').value = 'en';
  w.dispatchEvent(new w.Event('hlas:communication-language'));
  assert.ok(api.match('hello there'));
  assert.equal(api.matchSpokenVariant('hello mi there'), null);
  const previewButton = row().querySelector('.vrma-item-heading [data-reaction-part="preview"]');
  const previewIcon = previewButton.querySelector('.ph-light.ph-play[aria-hidden="true"]');
  assert.ok(previewIcon);
  assert.ok(previewButton.getAttribute('aria-label'));
  previewIcon.click();
  assert.equal(callbacks.text, 'English greeting');
  callbacks.onEnd();
  row().querySelector('[data-field=text-en]').value = '';
  row()
    .querySelector('[data-field=text-en]')
    .dispatchEvent(new w.Event('change', { bubbles: true }));
  await settle();
  const speechCount = spoken.length;
  api.run('wake', { preview: true });
  assert.equal(spoken.length, speechCount, 'An empty English response never falls back to Czech');
  el('communicationLanguage').value = 'cs';
  row().querySelector('[data-field=text-cs]').value = 'Unsaved greeting';
  failSave = true;
  row()
    .querySelector('[data-field=text-cs]')
    .dispatchEvent(new w.Event('change', { bubbles: true }));
  await settle();
  failSave = false;
  assert.equal(
    row().querySelector('[data-field=text-cs]').value,
    'Unsaved greeting',
    'A failed save retains the draft',
  );
  assert.equal(stored.find((item) => item.event === 'wake').text.cs[0], 'Custom greeting');
  el('newReaction').click();
  const custom = [...el('reactionItems').children].find(
    (node) => node.querySelector('details').open && node !== row(),
  );
  assert.equal(custom.querySelector('details').open, true);
  assert.equal(
    row().querySelector('[data-field=text-cs]').value,
    'Unsaved greeting',
    'Adding an event preserves another open draft',
  );
  custom.querySelector('[data-field=name]').value = 'Custom dance';
  custom.querySelector('[data-field=phrases-cs]').value = 'custom dance\nzopakuj mi to';
  custom.querySelector('[data-field=text-cs]').value = 'With pleasure';
  custom.querySelector('[data-animation=system-bow]').checked = true;
  custom
    .querySelector('[data-field=text-cs]')
    .dispatchEvent(new w.Event('change', { bubbles: true }));
  await settle();
  assert.equal(api.match('custom dance').name, 'Custom dance');
  assert.equal(api.match('zopakuj mi to').name, 'Custom dance');
  assert.equal(api.matchSpokenVariant('zopakuj mi to'), null);
  const rows = [...el('reactionItems').children];
  assert.ok(
    rows
      .filter((node) => stored.find((item) => item.id === node.dataset.eventId)?.event !== 'custom')
      .every((node) => rows.indexOf(node) < rows.indexOf(custom)),
    'Custom events follow system events',
  );
  assert.equal(
    row().querySelector('[data-field=text-cs]').value,
    'Unsaved greeting',
    'Saving another event preserves the existing draft',
  );
  const systemRemove = row().querySelector('.vrma-item-heading [data-remove-reaction]');
  assert.equal(systemRemove.disabled, true);
  assert.ok(systemRemove.querySelector('.ph-trash'));
  systemRemove.click();
  assert.equal(d.querySelector('dialog.delete-confirmation'), null);
  const remove = custom.querySelector('.vrma-item-heading [data-remove-reaction]');
  assert.equal(remove.disabled, false);
  remove.click();
  assert.equal(d.querySelector('dialog.delete-confirmation p').textContent, 'Custom dance');
  d.querySelector('dialog.delete-confirmation .secondary').click();
  await settle();
  assert.ok(api.match('custom dance'), 'Declining preserves the reaction');
  const count = spoken.length;
  api.match('custom dance', { peek: true });
  assert.equal(spoken.length, count, 'Command probes never execute reactions');
  Object.defineProperty(d, 'hidden', { value: false, configurable: true });
  w.requestAnimationFrame = () => 1;
  w.cancelAnimationFrame = () => {};
  const input = {
    running: false,
    start: async () => {
      throw Object.assign(Error('Denied'), { name: 'NotAllowedError' });
    },
    stop() {
      this.running = false;
    },
    sample: () => null,
  };
  const dispose = mountMusicPanel(d, w, input);
  el('musicAnalysis').click();
  const initial = callbacks;
  assert.ok(Object.values(api.definition('music-start').text).flat().includes(initial.text));
  await settle();
  assert.equal(callbacks, initial, 'Permission rejection does not interrupt the original line');
  initial.onPlay();
  initial.onEnd();
  await settle();
  assert.ok(Object.values(api.definition('rejection').text).flat().includes(callbacks.text));
  callbacks.onEnd();
  input.start = async () => {
    throw Error('Broken device');
  };
  el('musicAnalysis').click();
  const failing = callbacks;
  await settle();
  failing.onEnd();
  await settle();
  assert.ok(Object.values(api.definition('error').text).flat().includes(callbacks.text));
  callbacks.onEnd();
  input.start = async () => {
    input.running = true;
    return true;
  };
  el('musicAnalysis').click();
  callbacks.onEnd();
  await settle();
  assert.equal(input.running, true);
  const beforeStop = spoken.length;
  w.dispatchEvent(new w.Event('hlas:stop-all'));
  assert.equal(spoken.length, beforeStop);
  assert.equal(input.running, false);
  const requests = [],
    request = api.request;
  let movementState;
  w.addEventListener('hlas:music-state', (event) => {
    movementState = event.detail.dance;
  });
  api.request = (event, options) => {
    requests.push({
      event,
      analysis: el('musicAnalysis').checked,
      dance: el('musicDance').checked,
      movementState,
    });
    return request(event, options);
  };
  el('musicAnalysis').click();
  assert.equal(requests.at(-1).event, 'music-start');
  assert.equal(
    requests.at(-1).analysis,
    true,
    'Analysis is checked before requesting its reaction',
  );
  callbacks.onEnd();
  await settle();
  assert.equal(el('musicAnalysis').checked, true);
  el('musicAnalysis').click();
  assert.equal(requests.at(-1).event, 'music-stop');
  assert.equal(
    requests.at(-1).analysis,
    false,
    'Analysis is unchecked before requesting its reaction',
  );
  callbacks.onEnd();
  await settle();
  assert.equal(input.running, false);
  const beforeRestore = spoken.length;
  const dance = el('musicDance'),
    danceDefinition = api.definition('dance-start');
  dance.checked = true;
  dance.dispatchEvent(new w.Event('change', { bubbles: true }));
  assert.equal(
    spoken.length,
    beforeRestore,
    'Restoring the movement preference does not request a reaction or capture',
  );
  assert.equal(input.running, false);
  dance.checked = false;
  danceDefinition.timing = 'before';
  const beforeDance = spoken.length;
  dance.click();
  assert.equal(dance.checked, true, 'The checkbox is checked immediately');
  assert.deepEqual(
    requests.at(-1),
    { event: 'dance-start', analysis: false, dance: true, movementState: true },
    'The checked movement state is published before requesting its reaction',
  );
  assert.equal(
    spoken.length,
    beforeDance + 1,
    'The movement checkbox requests one dance-start reaction',
  );
  assert.ok(Object.values(danceDefinition.text).flat().includes(callbacks.text));
  await settle();
  assert.equal(input.running, true, 'Enabling movement starts capture when needed');
  assert.equal(dance.checked, true, 'A before-timed reaction never clears the checkbox');
  callbacks.onPlay();
  callbacks.onEnd();
  await settle();
  assert.equal(dance.checked, true);
  const beforeDanceStop = spoken.length;
  dance.click();
  assert.equal(dance.checked, false, 'The checkbox is unchecked immediately');
  assert.deepEqual(
    requests.at(-1),
    { event: 'dance-stop', analysis: true, dance: false, movementState: false },
    'The unchecked movement state is published before requesting its reaction',
  );
  assert.equal(
    spoken.length,
    beforeDanceStop + 1,
    'The movement checkbox requests one dance-stop reaction',
  );
  assert.ok(Object.values(api.definition('dance-stop').text).flat().includes(callbacks.text));
  callbacks.onEnd();
  await settle();
  assert.equal(dance.checked, false);
  assert.equal(input.running, true, 'Stopping movement preserves capture');
  dance.click();
  await settle();
  assert.equal(
    dance.checked,
    true,
    'Movement can restart immediately with capture already running',
  );
  const interruptedStart = callbacks;
  dance.click();
  await settle();
  assert.equal(dance.checked, false, 'Movement can be disabled before its start reaction ends');
  interruptedStart.onEnd();
  await settle();
  assert.equal(
    dance.checked,
    false,
    'An interrupted reaction cannot restore an outdated checkbox state',
  );
  callbacks.onEnd();
  await settle();
  const beforeDanceCleanup = spoken.length;
  dispose();
  dance.click();
  assert.equal(
    spoken.length,
    beforeDanceCleanup,
    'Disposing the panel removes its checkbox handler',
  );
  remove.click();
  d.querySelector('dialog.delete-confirmation button:not(.secondary)').click();
  await settle();
  assert.equal(api.match('custom dance'), null, 'Confirming deletes the reaction');
  dom.window.close();
}
{
  const dom = new JSDOM(readPageHtml(), {
      url: 'http://localhost:8765',
    }),
    w = dom.window,
    d = w.document;
  let stored = structuredClone(defaults.eventReactions),
    release,
    calls = 0;
  w.HlasSettings = {
    get: () => structuredClone(stored),
    notify() {},
    async saveEventReactions(items) {
      calls++;
      if (calls === 1)
        await new Promise((resolve) => {
          release = resolve;
        });
      stored = structuredClone(items);
      return structuredClone(items);
    },
  };
  mountReactions(d, w);
  const wake = d.querySelector('[data-event-id=wake] [data-field=text-cs]');
  wake.focus();
  wake.value = 'First draft';
  wake.dispatchEvent(new w.Event('change', { bubbles: true }));
  await settle();
  wake.value = 'Latest draft';
  wake.dispatchEvent(new w.Event('change', { bubbles: true }));
  const area = d.querySelector('[data-event-id=stop] [data-field=clickParts] input[value=head]');
  area.click();
  const touch = area.closest('fieldset').querySelector('input[value=headStroke]');
  touch.click();
  release();
  await settle();
  assert.equal(
    stored.find((item) => item.event === 'wake').text.cs[0],
    'Latest draft',
    'Edits made during a request are queued',
  );
  assert.ok(
    stored.find((item) => item.event === 'stop').clickParts.includes('head'),
    'Another event retains its change',
  );
  assert.ok(stored.find((item) => item.event === 'stop').clickParts.includes('headStroke'));
  assert.equal(d.activeElement, wake, 'Autosave preserves the focused editor');
  area.click();
  await settle();
  assert.ok(!stored.find((item) => item.event === 'stop').clickParts.includes('head'));
  wake.value = 'Debounced draft';
  wake.dispatchEvent(new w.Event('input', { bubbles: true }));
  const before = calls;
  await new Promise((resolve) => w.setTimeout(resolve, 450));
  await settle();
  assert.equal(calls, before + 1);
  assert.equal(stored.find((item) => item.event === 'wake').text.cs[0], 'Debounced draft');
  dom.window.close();
}
for (const initial of [
  defaults.eventReactions.filter((item) => !item.event.startsWith('photo-')),
  [],
]) {
  const dom = new JSDOM(readPageHtml(), {
    url: 'http://localhost:8765',
  });
  const w = dom.window,
    d = w.document;
  let stored = structuredClone(initial),
    saves = 0;
  w.HlasSettings = {
    get: (key) => (key === 'eventReactions' ? structuredClone(stored) : defaults[key]),
    notify() {},
    async saveEventReactions(items) {
      saves++;
      stored = structuredClone(items);
      return structuredClone(items);
    },
  };
  const api = mountReactions(d, w);
  for (const event of ['photo-open', 'photo-capture', 'photo-cancel']) {
    const row = d.querySelector(`[data-event-id="${event}"]`);
    assert.ok(row, 'New camera events are editable in an existing library');
    assert.equal(row.querySelector('input[type=checkbox]').checked, false);
    assert.equal(api.definition(event), undefined, 'Missing events stay inactive until edited');
  }
  assert.equal(saves, 0, 'Displaying missing events never writes user settings');
  const text = d.querySelector('[data-event-id=photo-open] [data-field=text-en]');
  text.value = 'Camera ready';
  text.dispatchEvent(new w.Event('change', { bubbles: true }));
  await settle();
  assert.equal(stored.length, initial.length + 1, 'Only the edited event is added');
  assert.deepEqual(
    stored.filter((item) => item.event !== 'photo-open'),
    initial,
  );
  assert.deepEqual(api.definition('photo-open').text.en, ['Camera ready']);
  dom.window.close();
}
console.log(
  'OK: unified event list, custom commands, animation ownership, operation errors/rejections after speech and cancellation.',
);

{
  const dom = new JSDOM(readPageHtml(), {
      url: 'http://localhost:8765',
    }),
    w = dom.window,
    d = w.document;
  w.HlasSettings = { get: (key) => structuredClone(defaults[key]), notify() {} };
  const api = mountReactions(d, w);
  for (const event of ['custom', 'idle', 'music-dance']) {
    for (const interruption of ['hlas:interrupt', 'hlas:transcript']) {
      let finishMotion,
        stops = 0;
      const ticket = api.run(event, {
        definition: {
          id: 'noise-regression',
          event,
          enabled: true,
          animations: ['dance'],
          text: { cs: [], en: [] },
        },
        action: () => new Promise((resolve) => (finishMotion = resolve)),
        stop: () => stops++,
      });
      for (const continuation of [false, true]) {
        w.dispatchEvent(new w.CustomEvent('hlas:user-speech-start', { detail: { continuation } }));
        w.dispatchEvent(new w.CustomEvent('hlas:listener-activity', { detail: { busy: true } }));
        await settle();
        assert.equal(stops, 0, `${event}: unconfirmed microphone sound preserves motion`);
        assert.equal(ticket.valid(), true, `${event}: sound keeps the animation valid`);
        assert.equal(api.activeEvent, event);
      }
      w.dispatchEvent(new w.CustomEvent('hlas:listener-activity', { detail: { busy: false } }));
      w.dispatchEvent(
        new w.CustomEvent(interruption, { detail: { source: 'listener', text: 'Question' } }),
      );
      assert.equal(stops, 1, `${event}: accepted interaction still stops motion`);
      assert.equal(ticket.valid(), false);
      assert.equal(await ticket.done, false);
      finishMotion(true);
      await settle();
    }
  }
  dom.window.close();
}

{
  const dom = new JSDOM(readPageHtml(), {
      url: 'http://localhost:8765',
    }),
    w = dom.window,
    d = w.document;
  const interruptions = [],
    stops = [];
  w.HlasSettings = { get: (key) => structuredClone(defaults[key]), notify() {} };
  w.HlasAvatarReactions = {
    items: () => [],
    playList: () => true,
    stop: (options) => stops.push(options),
  };
  w.addEventListener('hlas:interrupt', (event) => interruptions.push(event.detail));
  const api = mountReactions(d, w);
  assert.equal(api.match('stop', { peek: true }).event, 'actions-stop');
  await api.request('actions-stop').done;
  assert.equal(
    interruptions.length,
    1,
    'Stop always interrupts independently of the automatic interruption preference',
  );
  assert.equal(interruptions[0].preserveMusic, true);
  assert.ok(
    stops.some((options) => options.preserveMusic),
    'The animation stop preserves music playback',
  );
  dom.window.close();
}
