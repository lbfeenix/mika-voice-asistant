const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const distribution = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8'));
const html = fs.readFileSync('web/index.html', 'utf8');
const clone = (value) => JSON.parse(JSON.stringify(value));
function merge(base, patch) {
  const result = clone(base);
  for (const [key, value] of Object.entries(patch))
    result[key] =
      value && typeof value === 'object' && !Array.isArray(value)
        ? merge(result[key] || {}, value)
        : value;
  return result;
}
let config = { values: {} },
  reject = false,
  requests = 0;
async function page(conversation = false, earlyView = false) {
  const dom = new JSDOM(
    conversation ? html.replace('<body>', '<body class="conversation-page">') : html,
    { url: 'http://localhost:8765', runScripts: 'outside-only' },
  );
  const w = dom.window;
  w.fetch = async (path, options = {}) => {
    if (options.method) {
      requests++;
      if (reject) return { ok: false, json: async () => ({ error: 'disk full' }) };
      config.values = merge(config.values, JSON.parse(options.body).values);
    }
    return {
      ok: true,
      json: async () => ({
        ...config,
        defaults: distribution.settings,
        deviceDefaults: distribution.device,
        speechRecognition: merge(
          distribution.speechRecognition,
          config.values.speechRecognition || {},
        ),
        csrf: 'test',
      }),
    };
  };
  w.eval(fs.readFileSync('web/settings.js', 'utf8'));
  if (earlyView) w.eval(fs.readFileSync('web/conversation.js', 'utf8'));
  await w.HlasSettings.ready;
  if (!earlyView) w.eval(fs.readFileSync('web/conversation.js', 'utf8'));
  return dom;
}
function control(w, path) {
  return w.document.querySelector(`[data-recognition="${path}"]`);
}
async function change(w, path, value) {
  const input = control(w, path);
  if (input.type === 'checkbox') input.checked = value;
  else input.value = value;
  input.dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
}
(async () => {
  const lab = await page(),
    w = lab.window;
  assert.equal(w.document.querySelectorAll('[data-recognition]').length, 41);
  assert.equal(w.document.querySelectorAll('#recognitionTuningFields>details').length, 3);
  for (const input of w.document.querySelectorAll('[data-recognition]')) {
    assert.ok(w.document.querySelector(`label[for="${input.id}"]`));
    if (input.type === 'number') assert.ok(input.getAttribute('aria-describedby'));
  }
  await change(w, 'preRollMs', 900);
  assert.equal(control(w, 'commandContext').checked, true);
  await change(w, 'commandContext', false);
  assert.equal(config.values.speechRecognition.commandContext, false);
  await change(w, 'commandContext', true);
  await change(w, 'commandContextMaxSeconds', 4);
  assert.equal(config.values.speechRecognition.commandContext, true);
  assert.equal(config.values.speechRecognition.commandContextMaxSeconds, 4);
  await change(w, 'microphone.listener.autoGainControl', true);
  await change(w, 'qualityLevels.strict.wordNoSpeech', 0.3);
  assert.equal(config.values.speechRecognition.preRollMs, 900);
  assert.equal(config.values.speechRecognition.microphone.listener.autoGainControl, true);
  assert.equal(config.values.speechRecognition.qualityLevels.strict.wordNoSpeech, 0.3);
  assert.equal(
    config.values.speechRecognition.beamSize,
    undefined,
    'Do not materialize unchanged defaults',
  );
  const previous = requests;
  await change(w, 'beamSize', 1.5);
  assert.equal(requests, previous, 'Reject a fractional beam size before HTTP');
  assert.equal(control(w, 'beamSize').getAttribute('aria-invalid'), 'true');
  await change(w, 'beamSize', 5);
  await change(w, 'preRollMs', 20);
  assert.equal(config.values.speechRecognition.preRollMs, 900, 'Reject cross-field mismatch');
  assert.match(w.document.getElementById('recognitionTuningStatus').textContent, /must cover/);
  await change(w, 'preRollMs', 900);
  w.dispatchEvent(new w.CustomEvent('hlas:listener-start'));
  assert.equal(control(w, 'startMs').disabled, true);
  w.dispatchEvent(new w.CustomEvent('hlas:listener-stop'));
  assert.equal(control(w, 'startMs').disabled, false);
  w.dispatchEvent(new w.CustomEvent('hlas:manual-audio-state', { detail: { busy: true } }));
  assert.equal(control(w, 'temperature').disabled, true);
  w.dispatchEvent(new w.CustomEvent('hlas:manual-audio-state', { detail: { busy: false } }));
  reject = true;
  await change(w, 'beamSize', 3);
  await assert.rejects(w.HlasSettings.beforeSend(), /could not be saved/);
  reject = false;
  await w.HlasSettings.flush();
  assert.equal(config.values.speechRecognition.beamSize, 3, 'Retry a failed tuning save');
  const companion = await page(true),
    cw = companion.window;
  assert.ok(
    control(cw, 'preRollMs').closest('#conversationSettings'),
    'Same controls belong to the settings dialog',
  );
  assert.equal(control(cw, 'preRollMs').value, '900');
  assert.equal(control(cw, 'beamSize').value, '3');
  assert.equal(control(cw, 'microphone.listener.autoGainControl').checked, true);
  await change(cw, 'vadThreshold', 0.7);
  const reloaded = await page();
  assert.equal(control(reloaded.window, 'vadThreshold').value, '0.7');
  const early = await page(true, true);
  for (const window of [w, cw, early.window]) {
    assert.equal(window.document.getElementById('recognitionTuning'), null);
    const microphone = control(window, 'microphone.listener.autoGainControl');
    assert.equal(microphone.closest('.recognition-tuning-group').tagName, 'SECTION');
    assert.ok(microphone.closest('.microphone-panel'));
    for (const path of ['preRollMs', 'beamSize', 'qualityLevels.strict.wordNoSpeech']) {
      const input = control(window, path);
      assert.ok(input.closest('.recognition-settings'));
      assert.equal(input.closest('details').open, false);
    }
    const ids = [...window.document.querySelectorAll('[id]')].map((node) => node.id);
    assert.equal(new Set(ids).size, ids.length);
  }
  await change(cw, 'microphone.listener.autoGainControl', false);
  assert.ok(cw.document.getElementById('recognitionTuningStatus').closest('.microphone-panel'));
  await change(cw, 'beamSize', 0);
  assert.ok(cw.document.getElementById('recognitionTuningStatus').closest('.recognition-settings'));
  for (const dom of [lab, companion, reloaded, early]) dom.window.close();
  console.log(
    'OK: shared STT controls, sparse persistence, nested profiles, validation, capture locks, retry and reload.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
