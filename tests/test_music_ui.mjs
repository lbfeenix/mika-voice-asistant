import readPageHtml from './page-fixture.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { mountReactions } from '../web/reactions.mjs';
import { mountMusicPanel } from '../web/music-ui.mjs';

const settle = async () => {
  for (let i = 0; i < 3; i++) await new Promise((resolve) => setImmediate(resolve));
};
const cs = JSON.parse(fs.readFileSync('web/locales/cs.json', 'utf8'));
const feature = {
  time: 1,
  rms: 0.1,
  energy: 0.4,
  silent: false,
  bands: { bass: 0.6, mid: 0.3, treble: 0.1 },
  bpm: 120,
  confidence: 0.8,
  onset: true,
};
function fixture(conversation = false) {
  const dom = new JSDOM(readPageHtml(), {
    url: 'http://localhost:8765',
    runScripts: 'outside-only',
  });
  const w = dom.window,
    d = w.document,
    el = (id) => d.getElementById(id),
    callbacks = new Map();
  let sequence = 0;
  Object.defineProperty(d, 'hidden', { value: false, configurable: true });
  w.requestAnimationFrame = (callback) => {
    callbacks.set(++sequence, callback);
    return sequence;
  };
  w.cancelAnimationFrame = (id) => callbacks.delete(id);
  w.HlasI18n = {
    language: 'en',
    locale: 'en-US',
    sourceText: (node) => node.textContent,
    t: (text) => (w.HlasI18n.language === 'cs' ? cs[text] || text : text),
  };
  if (conversation) d.body.classList.add('conversation-page');
  if (conversation) {
    readPageHtml.loadDialogs(w);
    w.eval(fs.readFileSync('web/conversation.js', 'utf8'));
  }
  const input = {
    running: false,
    calls: [],
    stops: 0,
    next: feature,
    async start(source, options) {
      this.calls.push([source, options]);
      this.running = true;
      return true;
    },
    stop() {
      this.running = false;
      this.stops++;
    },
    sample() {
      return this.next;
    },
  };
  const dispose = mountMusicPanel(d, w, input);
  const tick = (now) => {
    const entries = [...callbacks.values()];
    callbacks.clear();
    for (const callback of entries) callback(now);
  };
  return { dom, w, d, el, input, callbacks, tick, dispose };
}
{
  const { dom, w, d, el, input, callbacks, tick, dispose } = fixture();
  let clock;
  w.Worker = class {
    constructor(url) {
      assert.equal(url, '/music-clock.js');
      clock = this;
    }
    postMessage() {
      this.pending = true;
    }
    terminate() {
      this.stopped = true;
    }
  };
  const times = [];
  w.addEventListener('hlas:music-features', (event) => times.push(event.detail.features.time));
  el('musicAnalysis').click();
  await settle();
  tick(0);
  const visibility = (hidden) => {
    Object.defineProperty(d, 'hidden', { value: hidden, configurable: true });
    d.dispatchEvent(new w.Event('visibilitychange'));
  };
  visibility(true);
  assert.equal(callbacks.size, 0);
  for (const time of [2, 3]) {
    input.next = { ...feature, time };
    assert.ok(clock.pending);
    clock.pending = false;
    clock.onmessage();
  }
  visibility(false);
  assert.equal(clock.stopped, true);
  clock.onmessage();
  assert.deepEqual(times, [1, 2, 3]);
  assert.equal(callbacks.size, 1);
  visibility(true);
  dispose();
  assert.equal(clock.stopped, true);
  dom.window.close();
}
for (const source of ['microphone', 'shared', 'windows-loopback']) {
  const { dom, w, d, el, input, tick, dispose } = fixture();
  if (source === 'windows-loopback') el('musicSource').add(new w.Option('Native audio', source));
  el('musicSource').value = source;
  el('musicDance').checked = true;
  let resolve;
  input.start = () =>
    new Promise((done) => {
      resolve = done;
    });
  el('musicAnalysis').click();
  Object.defineProperty(d, 'hidden', { value: true, configurable: true });
  d.dispatchEvent(new w.Event('visibilitychange'));
  input.running = true;
  resolve(true);
  await settle();
  assert.equal(input.running, true, `${source}: capture can finish starting in the background`);
  const stops = input.stops;
  for (let i = 0; i < 3; i++) {
    Object.defineProperty(d, 'hidden', { value: false, configurable: true });
    d.dispatchEvent(new w.Event('visibilitychange'));
    w.dispatchEvent(new w.Event('blur'));
    w.dispatchEvent(new w.Event('focus'));
    tick(100 * i);
    Object.defineProperty(d, 'hidden', { value: true, configurable: true });
    d.dispatchEvent(new w.Event('visibilitychange'));
  }
  assert.equal(input.stops, stops, `${source}: visibility and focus changes preserve capture`);
  assert.equal(el('musicAnalysis').checked, true);
  assert.equal(el('musicDance').checked, true);
  assert.equal(el('musicFrames').textContent, '3');
  w.dispatchEvent(new w.Event('hlas:stop-all'));
  assert.equal(input.running, false, `${source}: explicit stop still works while hidden`);
  dispose();
  dom.window.close();
}
{
  const { dom, w, d, el, input, callbacks, tick, dispose } = fixture();
  assert.equal(input.calls.length, 0, 'Opening the laboratory must not request audio');
  assert.equal(el('musicSharedHelp').hidden, true);
  el('musicSource').value = 'shared';
  el('musicSource').dispatchEvent(new w.Event('change'));
  assert.equal(el('musicSharedHelp').hidden, false);
  el('musicSource').value = 'microphone';
  el('musicSource').dispatchEvent(new w.Event('change'));
  assert.equal(el('musicSharedHelp').hidden, true);
  el('microphone').add(new w.Option('Music microphone', 'device-2'));
  el('microphone').value = 'device-2';
  el('musicAnalysis').click();
  assert.equal(el('musicAnalysis').checked, true);
  assert.equal(el('musicAnalysis').disabled, false, 'Pending capture can be cancelled');
  await settle();
  assert.deepEqual(input.calls, [['microphone', { deviceId: 'device-2' }]]);
  tick(0);
  assert.equal(el('musicFrames').textContent, '1');
  assert.equal(el('musicOnsets').textContent, '1');
  assert.equal(el('musicTempo').textContent, '120 BPM');
  assert.equal(el('musicConfidence').textContent, '80 %');
  assert.equal(el('musicLevel').textContent, '-20 dBFS');
  assert.equal(el('musicBass').value, 0.6);
  input.next = { ...feature, time: 2, onset: false };
  tick(110);
  assert.equal(el('musicFrames').textContent, '2');
  assert.equal(el('musicDuration').textContent, '1 s');
  input.next = null;
  tick(215);
  assert.equal(
    el('musicStatus').textContent,
    'Analyzing audio locally.',
    'A repeated audio timestamp is not a suspended context',
  );
  tick(800);
  assert.equal(el('musicStatus').textContent, 'Audio processing is paused by the browser.');
  input.next = { ...feature, time: 3, silent: true, bpm: null, confidence: 0, onset: false };
  tick(910);
  assert.match(el('musicStatus').textContent, /silence/);
  assert.equal(el('musicTempo').textContent, '—');
  w.HlasI18n.language = 'cs';
  w.HlasI18n.locale = 'cs-CZ';
  w.dispatchEvent(new w.Event('hlas:ui-language'));
  assert.equal(
    el('musicStatus').textContent,
    cs['Analyzing locally · silence or very quiet input.'],
  );
  el('musicAnalysis').click();
  assert.equal(input.running, false);
  assert.equal(callbacks.size, 0);
  assert.equal(el('musicEnergy').value, 0);
  assert.equal(el('musicAnalysis').disabled, false);
  assert.equal(el('musicStatus').textContent, cs['Music analysis is off.']);
  el('musicSource').value = 'shared';
  el('musicAnalysis').click();
  await settle();
  assert.equal(input.calls.at(-1)[0], 'shared');
  input.running = false;
  tick(330);
  assert.equal(el('musicStatus').textContent, cs['Music sharing ended.']);
  el('musicAnalysis').click();
  await settle();
  Object.defineProperty(d, 'hidden', { value: true, configurable: true });
  d.dispatchEvent(new w.Event('visibilitychange'));
  assert.equal(input.running, true, 'Hiding the page keeps shared audio capture alive');
  assert.equal(callbacks.size, 1);
  assert.equal(el('musicAnalysis').checked, true);
  Object.defineProperty(d, 'hidden', { value: false, configurable: true });
  d.dispatchEvent(new w.Event('visibilitychange'));
  tick(400);
  assert.equal(el('musicFrames').textContent, '1', 'Analysis continues after returning');
  w.dispatchEvent(new w.Event('pagehide'));
  assert.equal(input.running, false, 'Leaving the page still releases capture');
  assert.equal(callbacks.size, 0);
  dispose();
  dom.window.close();
}
{
  const { dom, el, input, dispose } = fixture();
  input.start = async () => {
    throw Object.assign(Error('Denied'), { name: 'NotAllowedError' });
  };
  el('musicAnalysis').click();
  await settle();
  assert.match(el('musicStatus').textContent, /denied/);
  assert.match(el('musicStatus').className, /error/);
  assert.equal(el('musicAnalysis').disabled, false);
  assert.equal(el('musicSource').disabled, false);
  input.start = async () => {
    input.running = true;
    return true;
  };
  el('musicAnalysis').click();
  await settle();
  assert.equal(input.running, true, 'A failed start can be retried');
  dispose();
  dom.window.close();
}
{
  const { dom, w, d, el, input, dispose } = fixture();
  let reject;
  input.start = () =>
    new Promise((resolve, fail) => {
      reject = fail;
    });
  el('musicSource').value = 'shared';
  el('musicAnalysis').click();
  const stops = input.stops;
  Object.defineProperty(d, 'hidden', { value: true, configurable: true });
  d.dispatchEvent(new w.Event('visibilitychange'));
  assert.equal(
    input.stops,
    stops,
    'Temporarily hiding the source page must not cancel a pending picker',
  );
  Object.defineProperty(d, 'hidden', { value: false, configurable: true });
  reject(
    Error(
      'The selected source did not share audio. Enable audio sharing in the browser picker, or try Chrome or Edge. Firefox currently does not provide shared audio.',
    ),
  );
  await settle();
  assert.match(
    el('musicStatus').textContent,
    /Firefox/,
    'Preserve the actionable no-audio error after the picker closes',
  );
  assert.match(el('musicStatus').className, /error/);
  assert.equal(el('musicAnalysis').disabled, false);
  w.HlasI18n.language = 'cs';
  w.dispatchEvent(new w.Event('hlas:ui-language'));
  assert.match(el('musicStatus').textContent, /Firefox zatím/);
  dispose();
  dom.window.close();
}
{
  const { dom, w, d, el, input, tick, dispose } = fixture();
  let resolve;
  input.start = () =>
    new Promise((done) => {
      resolve = done;
    });
  el('musicAnalysis').click();
  Object.defineProperty(d, 'hidden', { value: true, configurable: true });
  d.dispatchEvent(new w.Event('visibilitychange'));
  Object.defineProperty(d, 'hidden', { value: false, configurable: true });
  d.dispatchEvent(new w.Event('visibilitychange'));
  input.running = true;
  resolve(true);
  await settle();
  tick(0);
  assert.equal(
    el('musicFrames').textContent,
    '1',
    'Returning from a successful picker starts analysis',
  );
  dispose();
  dom.window.close();
}
{
  const { dom, el, input, callbacks, dispose } = fixture();
  let resolve;
  input.start = () =>
    new Promise((done) => {
      resolve = done;
    });
  el('musicAnalysis').click();
  el('musicAnalysis').click();
  resolve(true);
  await settle();
  assert.equal(el('musicStatus').textContent, 'Music analysis is off.');
  assert.equal(callbacks.size, 0);
  assert.equal(el('musicAnalysis').disabled, false);
  dispose();
  dom.window.close();
}
{
  const { dom, w, el, input, callbacks, dispose } = fixture();
  el('musicAnalysis').click();
  await settle();
  w.dispatchEvent(new w.Event('pagehide'));
  assert.equal(input.running, false);
  assert.equal(callbacks.size, 0);
  dispose();
  dom.window.close();
}
{
  const { dom, el, input, tick, dispose } = fixture();
  el('musicAnalysis').click();
  await settle();
  input.sample = () => {
    throw Error('Analysis error');
  };
  tick(0);
  assert.equal(input.running, false);
  assert.match(el('musicStatus').textContent, /Analysis error/);
  assert.equal(el('musicAnalysis').disabled, false);
  dispose();
  dom.window.close();
}
{
  const { dom, w, el, input, dispose } = fixture();
  input.catalog = async () => ({
    sources: [
      {
        id: 'windows-loopback',
        label: 'Windows',
        available: true,
        devices: [{ id: 'headphones', name: 'Test headphones' }],
      },
      { id: 'future-linux-monitor', label: 'Future Linux monitor', available: false, devices: [] },
    ],
  });
  el('musicSource').value = 'windows-loopback';
  el('musicSource').dispatchEvent(new w.Event('change'));
  assert.equal(el('musicAnalysis').disabled, true);
  await settle();
  assert.equal(input.calls.length, 0, 'Listing native outputs must not start capture');
  assert.equal(el('musicNativeControls').hidden, false);
  assert.equal(el('musicAnalysis').disabled, false);
  assert.equal(el('musicOutput').options[1].textContent, 'Test headphones');
  assert.ok(
    [...el('musicSource').options].some((option) => option.value === 'future-linux-monitor'),
  );
  el('musicOutput').value = 'headphones';
  el('musicAnalysis').click();
  await settle();
  assert.deepEqual(input.calls[0], ['windows-loopback', { outputId: 'headphones' }]);
  assert.equal(el('musicRefreshOutputs').disabled, true);
  assert.equal(el('musicOutput').disabled, true);
  el('musicAnalysis').click();
  assert.equal(el('musicOutput').disabled, false);
  input.catalog = async () => ({
    sources: [
      {
        id: 'windows-loopback',
        available: false,
        devices: [],
        error: 'Windows loopback is only available on Windows.',
      },
    ],
  });
  el('musicRefreshOutputs').click();
  await settle();
  assert.equal(el('musicAnalysis').disabled, true);
  assert.match(el('musicNativeStatus').textContent, /only available/);
  el('musicSource').value = 'microphone';
  el('musicSource').dispatchEvent(new w.Event('change'));
  assert.equal(el('musicAnalysis').disabled, false);
  assert.equal(el('musicNativeControls').hidden, true);
  dispose();
  dom.window.close();
}
{
  const { dom, w, el, input, tick, dispose } = fixture(),
    states = [],
    frames = [];
  w.addEventListener('hlas:music-state', (event) => states.push(event.detail));
  w.addEventListener('hlas:music-features', (event) => frames.push(event.detail.features));
  assert.equal(el('musicDance').checked, false, 'Movement is off by default');
  el('musicDance').checked = true;
  el('musicDance').dispatchEvent(new w.Event('change'));
  assert.equal(states.at(-1).running, false);
  assert.equal(input.calls.length, 0, 'Opting into motion does not start audio capture');
  el('musicAnalysis').click();
  await settle();
  tick(0);
  assert.equal(states.at(-1).running, true);
  assert.equal(states.at(-1).dance, true);
  assert.equal(frames[0], feature);
  assert.equal(el('avatarStopMusicDance'), null, 'The redundant stop dancing button is removed');
  el('musicDanceIntensity').value = '0.5';
  el('musicDanceIntensity').dispatchEvent(new w.Event('change'));
  assert.equal(states.at(-1).intensity, 0.5);
  el('musicDanceIntensity').value = '2';
  el('musicDanceIntensity').dispatchEvent(new w.Event('change'));
  assert.equal(states.at(-1).intensity, 2, 'The very lively setting reaches the motion adapter');
  el('musicTempoHold').value = '20';
  el('musicTempoHold').dispatchEvent(new w.Event('change'));
  assert.equal(states.at(-1).timing.hold, 20, 'Live timing reaches the music adapter');
  el('musicTempoHold').value = '99';
  el('musicTempoHold').dispatchEvent(new w.Event('change'));
  assert.equal(states.at(-1).timing.hold, 20, 'Invalid draft timing cannot change the motion');
  assert.equal(cs['Very lively'], 'Velmi výrazná');
  assert.equal(el('musicDanceRhythm').value, 'every');
  el('musicDanceRhythm').value = 'every';
  el('musicDanceRhythm').dispatchEvent(new w.Event('change'));
  assert.equal(states.at(-1).rhythm, 'every');
  assert.equal(input.running, true);
  assert.equal(input.calls.length, 1, 'Changing rhythm keeps the existing audio capture');
  assert.equal(cs['Every beat'], 'Na každý beat');
  el('musicDanceRhythm').value = 'half';
  el('musicDanceRhythm').dispatchEvent(new w.Event('change'));
  assert.equal(states.at(-1).rhythm, 'half');
  el('musicDanceRhythm').value = 'auto';
  el('musicDanceRhythm').dispatchEvent(new w.Event('change'));
  assert.equal(states.at(-1).rhythm, 'auto');
  assert.equal(input.calls.length, 1, 'Automatic rhythm keeps the existing capture');
  el('musicDance').checked = false;
  el('musicDance').dispatchEvent(new w.Event('change'));
  assert.equal(el('musicDance').checked, false);
  assert.equal(states.at(-1).dance, false);
  assert.equal(input.running, true, 'Stopping dancing leaves the analysis available');
  el('musicAnalysis').click();
  assert.equal(states.at(-1).running, false);
  dispose();
  dom.window.close();
}
{
  const { dom, el, input, tick, dispose } = fixture();
  el('musicAnalysis').click();
  await settle();
  tick(0);
  assert.equal(el('musicTempoStatus').textContent, 'Tempo is tracking the detected beat.');
  input.next = { ...feature, time: 2, tempoState: 'coasting' };
  tick(110);
  assert.equal(el('musicTempo').textContent, '120 BPM');
  assert.equal(
    el('musicTempoStatus').textContent,
    'Tempo is being confirmed after an irregular or missing beat.',
  );
  input.next = { ...feature, time: 3, bpm: null, tempoState: 'searching' };
  tick(220);
  assert.equal(el('musicTempo').textContent, '—');
  assert.equal(el('musicTempoStatus').textContent, 'Searching for a regular beat.');
  el('musicAnalysis').click();
  assert.equal(el('musicTempoStatus').textContent, 'Tempo analysis is waiting for audio.');
  dispose();
  dom.window.close();
}
{
  const { dom, w, d, el, input, tick, dispose } = fixture(true);
  assert.ok(el('musicPanel').closest('#conversationSettings'));
  assert.equal(el('musicToggle'), null);
  assert.ok(el('musicAnalysis').closest('#conversationSettings'));
  assert.equal(el('musicAnalysis').checked, false);
  assert.equal(input.calls.length, 0);
  assert.equal(el('musicStart'), null);
  assert.equal(
    el('musicStop'),
    null,
    'The analysis checkbox replaces separate start and stop buttons',
  );
  assert.ok(
    el('musicTempo').closest('#musicDiagnostics'),
    'Tempo belongs to collapsible diagnostics',
  );
  d.querySelector('[role="tab"][aria-controls="musicPanel"]').click();
  assert.equal(
    el('musicDiagnostics').closest('[hidden]'),
    null,
    'Detailed analysis is available in settings',
  );
  assert.equal(el('musicHeading').textContent, 'Music analysis');
  el('musicAnalysis').click();
  await settle();
  tick(0);
  assert.equal(input.calls.length, 1);
  assert.equal(input.running, true);
  assert.equal(el('musicAnalysis').checked, true);
  assert.equal(el('musicAnalysis').disabled, false);
  w.HlasI18n.language = 'cs';
  w.dispatchEvent(new w.Event('hlas:ui-language'));
  assert.equal(el('musicAnalysis').checked, true);
  el('musicAnalysis').click();
  assert.equal(input.running, false);
  assert.equal(el('musicAnalysis').checked, false);
  input.start = async () => {
    throw Object.assign(Error('Denied'), { name: 'NotAllowedError' });
  };
  el('musicAnalysis').click();
  await settle();
  assert.equal(el('conversationMusicStatus').hidden, false);
  assert.match(el('conversationMusicStatus').textContent, /přístup|Přístup/);
  assert.equal(
    el('companionPhase').closest('[hidden]'),
    null,
    'Capture errors are visible without opening settings',
  );
  assert.match(el('companionTooltip').textContent, /přístup|Přístup/);
  assert.ok(el('companionPhase').closest('.status-error'));
  assert.equal(el('musicAnalysis').checked, false);
  input.start = async () => {
    input.running = true;
    return true;
  };
  el('musicAnalysis').click();
  await settle();
  assert.equal(input.running, true);
  assert.equal(el('conversationMusicStatus').hidden, true);
  el('stopConversation').click();
  assert.equal(input.running, false, 'Stop all also releases music capture');
  el('musicAnalysis').click();
  await settle();
  Object.defineProperty(d, 'hidden', { value: true, configurable: true });
  d.dispatchEvent(new w.Event('visibilitychange'));
  assert.equal(input.running, true);
  assert.equal(el('musicAnalysis').checked, true);
  dispose();
  dom.window.close();
}
{
  const { dom, w, el, input, dispose } = fixture(true);
  let resolve;
  input.start = () =>
    new Promise((done) => {
      resolve = done;
    });
  el('musicAnalysis').click();
  assert.equal(el('musicAnalysis').checked, true);
  assert.equal(
    el('conversationMusicStatus').hidden,
    true,
    'Starting capture keeps the transient status in settings without shifting the conversation',
  );
  assert.equal(el('musicAnalysis').getAttribute('aria-busy'), 'true');
  assert.match(el('musicStatus').textContent, /Choose or allow a music audio source/);
  assert.equal(
    el('musicAnalysis').disabled,
    false,
    'Pending browser selection can be cancelled from settings',
  );
  el('musicAnalysis').click();
  resolve(false);
  await settle();
  assert.equal(el('musicAnalysis').checked, false);
  assert.equal(input.running, false);
  input.catalog = async () => ({
    sources: [
      {
        id: 'windows-loopback',
        available: false,
        devices: [],
        error: 'No loopback audio outputs were found.',
      },
    ],
  });
  el('musicSource').value = 'windows-loopback';
  el('musicSource').dispatchEvent(new w.Event('change'));
  await settle();
  assert.equal(
    el('musicAnalysis').disabled,
    true,
    'Unavailable sources cannot start from settings',
  );
  el('musicSource').value = 'microphone';
  el('musicSource').dispatchEvent(new w.Event('change'));
  assert.equal(el('musicAnalysis').disabled, false);
  dispose();
  dom.window.close();
}
{
  const { dom, w, el, input, dispose } = fixture();
  dispose();
  const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings;
  const library = structuredClone(defaults.eventReactions);
  for (const item of library) {
    item.text = { cs: [], en: [] };
    item.animations = [];
  }
  w.HlasSettings = {
    get: (key) => (key === 'eventReactions' ? library : defaults[key]),
    notify: () => {},
  };
  const events = mountReactions(w.document, w),
    cleanup = mountMusicPanel(w.document, w, input);
  const command = (text, probe = false) => {
    const event = new w.CustomEvent('hlas:music-command', {
      cancelable: true,
      detail: { text, probe },
    });
    w.dispatchEvent(event);
    return event;
  };
  assert.equal(command('TANCI PODLE HUDBY!', true).defaultPrevented, true);
  assert.equal(input.calls.length, 0);
  command('TANCI PODLE HUDBY!');
  await settle();
  assert.equal(input.running, true);
  assert.equal(el('musicDance').checked, true);
  command('tanči podle hudby');
  await settle();
  assert.equal(input.calls.length, 1, 'Repeated start commands reuse capture');
  command('přestaň tančit');
  await settle();
  assert.equal(input.running, true);
  assert.equal(el('musicDance').checked, false);
  command('neposlouchej hudbu');
  await settle();
  assert.equal(input.running, false);
  events.definition('music-start').phrases = { cs: ['analyze this', 'listen now'], en: [] };
  events.definition('dance-start').phrases = { cs: [], en: [] };
  assert.equal(
    command('poslouchej hudbu').defaultPrevented,
    false,
    'Edited event phrases take effect immediately',
  );
  assert.equal(
    command('tanči podle hudby').defaultPrevented,
    false,
    'Empty event phrases disable the command',
  );
  assert.equal(command('why analyze this').defaultPrevented, false);
  command('LISTEN NOW!');
  await settle();
  assert.equal(input.running, true);
  const vocabulary = new w.CustomEvent('hlas:animation-vocabulary', { detail: { phrases: [] } });
  w.dispatchEvent(vocabulary);
  assert.ok(vocabulary.detail.phrases.includes('listen now'));
  assert.equal(vocabulary.detail.phrases.includes(''), false);
  assert.equal(command('analyze this listen now').defaultPrevented, false);
  cleanup();
  assert.equal(command('analyze this').defaultPrevented, false);
  dom.window.close();
}

{
  const { dom, w, el, input, tick, dispose } = fixture(true);
  const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8'));
  w.HlasI18n.setLanguage = () => {};
  w.HlasI18n.czech = w.HlasI18n.english = (text) => text;
  w.HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
    this.dispatchEvent(new w.Event('close'));
  };
  w.fetch = async () => ({
    ok: true,
    json: async () => ({
      values: {},
      defaults: defaults.settings,
      deviceDefaults: defaults.device,
      csrf: 'synthetic',
    }),
  });
  w.eval(fs.readFileSync('web/settings.js', 'utf8'));
  await w.HlasSettings.ready;
  const events = [];
  w.addEventListener('hlas:music-features', (event) => events.push(event.detail.features));
  el('musicSource').value = 'microphone';
  el('musicAnalysis').click();
  await settle();
  const initialFrames = el('musicFrames').textContent;
  const captureStops = input.stops;
  tick(0);
  input.next = { ...feature, time: 2, bpm: 130 };
  tick(110);
  assert.equal(input.running, true, 'Closing settings preserves audio analysis');
  assert.equal(events.length, 2, 'Avatar keeps receiving music features while settings are closed');
  assert.equal(el('musicFrames').textContent, initialFrames, 'Hidden diagnostics are not painted');
  el('openSettings').click();
  assert.equal(el('musicFrames').textContent, '2', 'Opening settings paints current counters');
  assert.equal(el('musicTempo').textContent, '130 BPM');
  el('closeSettings').click();
  input.next = { ...feature, time: 3, bpm: 140 };
  tick(220);
  assert.equal(events.length, 3);
  assert.equal(el('musicTempo').textContent, '130 BPM');
  el('openSettings').click();
  assert.equal(el('musicTempo').textContent, '140 BPM');
  assert.equal(input.stops, captureStops, 'Settings visibility never stops capture');
  dispose();
  dom.window.close();
}

{
  const { dom, w, d, el, input, dispose } = fixture();
  w.HlasResources = { active: false };
  const resource = (active) => {
    w.HlasResources.active = active;
    w.dispatchEvent(new w.Event('hlas:resource-state'));
  };
  resource(true);
  resource(false);
  await settle();
  assert.equal(input.calls.length, 0, 'Inactive music stays inactive after saving');
  el('musicDance').checked = true;
  el('musicAnalysis').click();
  await settle();
  resource(true);
  assert.equal(input.running, false, 'Saving releases music capture');
  resource(true);
  resource(false);
  await settle();
  assert.equal(input.running, true, 'Music capture resumes without another command');
  assert.equal(el('musicDance').checked, true, 'Dancing stays enabled');
  assert.equal(input.calls.length, 2, 'Duplicate pause events preserve the snapshot');

  resource(true);
  el('musicDance').checked = false;
  el('musicDance').dispatchEvent(new w.Event('change'));
  Object.defineProperty(d, 'hidden', { value: true, configurable: true });
  resource(false);
  await settle();
  assert.equal(input.running, false, 'A hidden page defers capture restoration');
  Object.defineProperty(d, 'hidden', { value: false, configurable: true });
  d.dispatchEvent(new w.Event('visibilitychange'));
  await settle();
  assert.equal(input.running, true);
  assert.equal(el('musicDance').checked, false, 'A newer dance preference wins');

  resource(true);
  w.dispatchEvent(new w.Event('hlas:stop-all'));
  resource(false);
  await settle();
  assert.equal(input.running, false, 'Stop all cancels automatic music restoration');
  el('musicAnalysis').click();
  await settle();
  resource(true);
  el('microphone').dispatchEvent(new w.Event('change'));
  resource(false);
  await settle();
  assert.equal(input.running, false, 'Changing the device cancels the old request');

  el('musicSource').value = 'shared';
  el('musicSource').dispatchEvent(new w.Event('change'));
  el('musicAnalysis').click();
  await settle();
  resource(true);
  const calls = input.calls.length;
  resource(false);
  await settle();
  assert.equal(input.calls.length, calls, 'Shared audio waits for a user gesture');
  assert.match(el('musicStatus').textContent, /Click Start music analysis/);
  el('musicAnalysis').click();
  await settle();
  assert.equal(input.running, true, 'A click can request shared audio again');
  resource(true);
  dispose();
  resource(false);
  await settle();
  assert.equal(input.running, false, 'Disposal drops the temporary snapshot');
  dom.window.close();
}

{
  const { dom, w, el, input, dispose } = fixture();
  w.HlasResources = { active: false };
  el('musicAnalysis').click();
  await settle();
  w.HlasResources.active = true;
  w.dispatchEvent(new w.Event('hlas:resource-state'));
  input.start = async () => {
    throw Object.assign(Error('Device unavailable'), { name: 'NotFoundError' });
  };
  w.HlasResources.active = false;
  w.dispatchEvent(new w.Event('hlas:resource-state'));
  await settle();
  assert.equal(input.running, false, 'Unavailable audio stays stopped after restoration fails');
  assert.equal(el('musicAnalysis').disabled, false, 'A failed restoration allows manual retry');
  assert.match(el('musicStatus').textContent, /No audio input device/);
  dispose();
  dom.window.close();
}

console.log(
  'OK: shared music preferences, analysis checkbox, local commands, errors, cancellation, translations and cleanup.',
);
