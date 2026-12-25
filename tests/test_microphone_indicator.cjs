const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const dom = new JSDOM(readPageHtml(), {
  url: 'http://localhost/conversation',
  runScripts: 'outside-only',
});
const w = dom.window,
  el = (id) => w.document.getElementById(id),
  timers = new Map();
let timerId = 0;
w.setTimeout = (fn, delay) => {
  assert.equal(delay, 5000);
  timers.set(++timerId, fn);
  return timerId;
};
w.clearTimeout = (id) => timers.delete(id);
w.HlasSettings = { updateBrand() {}, restoreSelect() {} };
w.fetch = async (path) => ({
  ok: true,
  json: async () => JSON.parse(fs.readFileSync('web' + path, 'utf8')),
});
const fire = (state, seconds = 0, alert) =>
  w.dispatchEvent(
    new w.CustomEvent('hlas:microphone-state', { detail: { state, seconds, limit: 55, alert } }),
  );
const state = () => el('startConversation').dataset.state;
const expire = () => {
  const pending = [...timers.values()];
  timers.clear();
  pending.forEach((fn) => fn());
};
(async () => {
  w.eval(fs.readFileSync('web/i18n.js', 'utf8'));
  await w.HlasI18n.ready;
  w.eval(fs.readFileSync('web/conversation.js', 'utf8'));
  w.eval(fs.readFileSync('web/microphone-indicator.js', 'utf8'));
  const indicator = el('startConversation');
  assert.equal(state(), 'off');
  assert.equal(indicator.getAttribute('aria-label'), 'Zapnout naslouchání');
  assert.equal(indicator.tabIndex, 0, 'Indicator is keyboard focusable');
  assert.ok(indicator.closest('.companion-actions'));
  w.eval(fs.readFileSync('web/notifications.js', 'utf8'));
  assert.equal(indicator.nextElementSibling.id, 'toggleMikaSound');
  assert.equal(el('toggleMikaSound').nextElementSibling.id, 'stopConversation');
  assert.equal(
    el('microphoneIndicator'),
    null,
    'The microphone control replaces the separate indicator',
  );
  assert.equal(el('openNotifications').previousElementSibling.id, 'stopConversation');
  assert.equal(el('openNotifications').nextElementSibling.id, 'openMusicPlayer');
  assert.equal(el('openMusicPlayer').nextElementSibling.id, 'openAstronomy');
  assert.equal(el('openAstronomy').nextElementSibling.id, 'openWorldMap');
  assert.equal(el('openWorldMap').nextElementSibling.id, 'openKnowledgeMap');
  assert.equal(el('openKnowledgeMap').nextElementSibling.id, 'openKnowledge');
  assert.equal(el('openKnowledge').nextElementSibling.id, 'openSettings');
  assert.equal(el('openSettings').nextElementSibling.id, 'openHelp');
  assert.equal(el('toggleChat').previousElementSibling.id, 'openHelp');
  assert.equal(el('avatarStage').querySelector('#toggleChat, #microphoneIndicator'), null);
  el('toggleChat').click();
  assert.equal(el('companionChat').hidden, true);
  assert.equal(
    indicator.closest('[hidden]'),
    null,
    'Indicator remains outside hidden chat and settings',
  );
  el('avatarStatus').hidden = true;
  el('continuousListen').checked = true;
  w.dispatchEvent(
    new w.CustomEvent('hlas:microphone-state', {
      detail: { state: 'standby', waitingForSilence: true },
    }),
  );
  assert.equal(el('companionPhase').textContent, 'Čekám na ticho');
  assert.ok(el('microphoneTooltip').textContent.includes('Čekám na ticho'));
  fire('standby');
  assert.equal(el('companionPhase').textContent, 'Naslouchání je zapnuté');
  el('continuousListen').checked = false;
  assert.equal(state(), 'standby');
  assert.ok(el('microphoneTooltip').textContent.includes('otázku s oslovením'));
  fire('listening');
  assert.equal(state(), 'listening');
  assert.ok(el('microphoneTooltip').textContent.includes('Rozhovor je aktivní'));
  fire('recording', 23);
  assert.equal(state(), 'recording');
  assert.ok(el('microphoneTooltip').textContent.includes('23 / 55 s'));
  assert.equal(el('microphoneCountdown').hidden, true);
  fire('transcribing', 24);
  assert.equal(state(), 'transcribing');
  fire('recording', 44);
  assert.equal(state(), 'recording');
  fire('recording', 45);
  assert.equal(state(), 'warning');
  assert.equal(el('microphoneCountdown').textContent, '10 s');
  fire('transcribing', 49);
  assert.equal(state(), 'warning');
  assert.equal(el('microphoneCountdown').textContent, '6 s');
  assert.ok(indicator.querySelector('.ph-light.ph-microphone[aria-hidden="true"]'));
  assert.ok(indicator.querySelector('.ph-light.ph-microphone-slash[aria-hidden="true"]'));
  fire('transcribing', 55, 'limit');
  fire('listening');
  assert.equal(state(), 'limit', 'Limit remains visible after STT finishes');
  expire();
  assert.equal(state(), 'listening');
  fire('paused');
  assert.equal(state(), 'paused');
  fire('off', 0, 'error');
  assert.equal(state(), 'error');
  expire();
  assert.equal(state(), 'off');
  fire('recording', 55, 'limit');
  fire('off');
  assert.equal(state(), 'off', 'Explicitly stopping clears the warning');
  fire('connecting');
  assert.equal(state(), 'connecting');
  w.HlasI18n.setLanguage('en');
  fire('recording', 12);
  assert.equal(
    el('microphoneTooltip').textContent,
    'Turn listening on · Recording your question · Recorded 12 / 55 s',
  );
  w.HlasI18n.setLanguage('cs');
  assert.ok(el('microphoneTooltip').textContent.includes('Nahrávám'));
  assert.equal(indicator.getAttribute('aria-describedby'), 'microphoneTooltip');
  // Verify header sizing and preserve the indicator's state colors.
  const style = w.document.createElement('style');
  style.textContent = fs.readFileSync('web/styles/style.css', 'utf8');
  w.document.head.append(style);
  assert.equal(w.getComputedStyle(indicator).position, 'relative');
  assert.equal(w.getComputedStyle(indicator).minHeight, '42px');
  assert.equal(w.getComputedStyle(el('toggleChat')).height, '42px');
  fire('off');
  assert.equal(
    w.getComputedStyle(indicator).getPropertyValue('--microphone-color').trim(),
    '#697586',
  );
  const availability = (available) =>
    w.dispatchEvent(new w.CustomEvent('hlas:microphone-availability', { detail: { available } }));
  availability(false);
  assert.equal(state(), 'unavailable');
  assert.ok(
    el('microphoneTooltip').textContent.includes('Není vybraný nebo k dispozici žádný mikrofon'),
  );
  assert.equal(
    w.getComputedStyle(indicator).getPropertyValue('--microphone-color').trim(),
    '#b91c1c',
  );
  fire('off', 0, 'error');
  assert.equal(
    state(),
    'unavailable',
    'An unavailable device keeps its warning after a capture error',
  );
  expire();
  availability(true);
  assert.equal(state(), 'off', 'Reconnecting a device restores the listening state');
  assert.equal(
    w.getComputedStyle(indicator).getPropertyValue('--microphone-color').trim(),
    '#697586',
  );
  fire('standby');
  assert.equal(
    w.getComputedStyle(indicator).getPropertyValue('--microphone-color').trim(),
    '#15803d',
  );
  fire('listening');
  assert.equal(
    w.getComputedStyle(indicator).getPropertyValue('--microphone-color').trim(),
    '#15803d',
  );
  const classOnlyIndicator = indicator.cloneNode(false);
  classOnlyIndicator.removeAttribute('id');
  indicator.after(classOnlyIndicator);
  assert.equal(
    w.getComputedStyle(classOnlyIndicator).getPropertyValue('--microphone-color').trim(),
    '#15803d',
  );
  classOnlyIndicator.remove();
  await new Promise((resolve) => setImmediate(resolve));
  dom.window.close();
  console.log(
    'OK: header microphone states, hidden-chat visibility, countdown, held alerts, focus, translations and header placement.',
  );
})().catch((error) => {
  dom.window.close();
  console.error(error);
  process.exitCode = 1;
});
