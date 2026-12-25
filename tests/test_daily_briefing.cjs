const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const readPageHtml = require('./page-fixture.cjs');
const { commands } = require('../data/daily_briefing.json');
const { settings: defaults } = require('../config.defaults.json');

async function main() {
  const { mountReactions } = await import('../web/reactions.mjs');
  const { window } = new JSDOM(readPageHtml(), {
    url: 'http://127.0.0.1:8765',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const el = (id) => window.document.getElementById(id);
  const day = '2026-12-09';
  const source = fs.readFileSync('web/daily-briefing.js', 'utf8');
  const BrowserDate = window.Date;
  const requests = [];
  let recognitionStarts = 0;
  let playback;
  let callback;
  let available = false;
  let played = false;
  window.Date = class extends BrowserDate {
    constructor(...args) {
      super(...(args.length ? args : [2026, 11, 9, 8]));
    }
  };
  window.setTimeout = (work) => {
    callback = work;
  };
  window.HlasSettings = {
    csrf: 'token',
    beforeSend: async () => {},
    get: (key) => structuredClone(defaults[key]),
  };
  window.HlasLocation = { resolve: async () => ({ mode: 'static', text: 'Prague' }) };
  window.HlasTime = { capture: () => ({ utc: '2026-12-09T07:00:00Z' }) };
  window.HlasVoiceReadiness = { readyForBriefing: false };
  window.HlasRecognition = {
    async prepare() {
      recognitionStarts++;
      window.HlasVoiceReadiness.recognitionPhase = 'loading';
    },
  };
  window.HlasSpeech = {
    previewRemark(options) {
      playback = options;
      return true;
    },
    stopRemark() {
      playback.onEnd({ cancelled: true });
    },
  };
  window.fetch = async (url, options) => {
    assert.equal(url, '/api/daily-briefing');
    let data = { commands, tasks: available, calendar: available };
    if (options) {
      assert.equal(options.headers['X-Local-Token'], 'token');
      const body = JSON.parse(options.body);
      requests.push(body);
      if (!body.action) data = { date: day, text: 'Daily briefing.', claim: 'claim' };
      else {
        if (body.action === 'played') played = true;
        data = { updated: true };
      }
    }
    return { ok: true, json: async () => data };
  };
  const flush = () => new Promise(setImmediate);
  const emit = (name, detail) => window.dispatchEvent(new window.CustomEvent(name, { detail }));
  el('dailyBriefingAuto').checked = true;
  el('dailyBriefingDate').checked = true;
  el('cameraEnabled').checked = true;
  el('speechEnabled').checked = true;
  el('recognitionEnabled').checked = true;
  window.document.documentElement.dataset.appState = 'ready';
  const reactions = mountReactions(window.document, window);
  window.eval(source);
  await flush();
  assert.equal(el('dailyBriefingCalendar').disabled, true);
  assert.equal(el('dailyBriefingTasks').disabled, true);
  assert.equal(el('dailyBriefingDate').disabled, false);
  assert.equal(el('dailyBriefingWeather').disabled, true);
  assert.equal(window.HlasDailyBriefing.matches('Miko, přehled dne, prosím.'), true);
  assert.equal(window.HlasDailyBriefing.matches('Co mám zítra?'), false);
  const briefing = reactions.definition('daily-briefing');
  briefing.phrases.cs = ['co mě čeká'];
  assert.equal(window.HlasDailyBriefing.matches('Miko, přehled dne.'), false);
  assert.equal(window.HlasDailyBriefing.matches('Miko, co me ceka?'), true);
  assert.equal(reactions.match('co mě čeká'), null);
  briefing.enabled = false;
  assert.equal(window.HlasDailyBriefing.matches('co mě čeká'), false);
  assert.equal(window.HlasDailyBriefing.matches('Google úkoly'), true);

  available = true;
  emit('hlas:google-agenda-changed');
  el('staticLocation').value = 'Prague';
  el('staticLocation').dispatchEvent(new window.Event('change'));
  await flush();
  assert.equal(el('dailyBriefingCalendar').disabled, false);
  assert.equal(el('dailyBriefingWeather').disabled, false);
  assert.equal(el('dailyBriefingTasks').disabled, false);

  el('dailyBriefingTime').value = '09:00';
  emit('hlas:camera-presence-state', 'present');
  await callback();
  assert.equal(recognitionStarts, 0);
  el('dailyBriefingTime').value = '08:00';
  el('dailyBriefingTime').dispatchEvent(new window.Event('change'));
  await callback();
  assert.equal(requests.length, 0);
  assert.equal(recognitionStarts, 1);
  window.HlasVoiceReadiness.readyForBriefing = true;
  emit('hlas:voice-readiness');
  const attempt = callback();
  await flush();
  assert.equal(playback.canPlay(), true);
  emit('hlas:camera-presence-state', 'absent');
  assert.equal(playback.canPlay(), false);
  await attempt;
  assert.equal(requests.at(-1).action, 'release');
  assert.equal(played, false);

  emit('hlas:camera-presence-state', 'present');
  const retry = callback();
  await flush();
  playback.onPlay();
  playback.onEnd();
  await retry;
  assert.equal(played, true);
  const count = requests.length;
  emit('hlas:camera-presence-state', 'absent');
  emit('hlas:camera-presence-state', 'present');
  await callback();
  assert.equal(requests.length, count);
  window.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
