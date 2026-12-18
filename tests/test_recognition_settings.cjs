const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const distribution = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8'));
const html = readPageHtml();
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
  const dom = new JSDOM(html, { url: 'http://localhost:8765', runScripts: 'outside-only' });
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
        features: { ...distribution.features, geminiTts: true },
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
  assert.equal(w.document.querySelectorAll('[data-recognition]').length, 50);
  assert.equal(w.document.querySelectorAll('#recognitionTuningFields>details').length, 5);
  for (const input of w.document.querySelectorAll('[data-recognition]')) {
    assert.ok(w.document.querySelector(`label[for="${input.id}"]`));
    if (input.type === 'number') assert.ok(input.getAttribute('aria-describedby'));
  }
  await change(w, 'preRollMs', 900);
  assert.equal(control(w, 'referenceAudio').checked, false);
  await change(w, 'referenceAudio', true);
  assert.equal(control(w, 'referenceMinWords').min, '5');
  assert.equal(control(w, 'referenceMinWords').max, '30');
  await change(w, 'referenceMinWords', 5);
  assert.equal(config.values.speechRecognition.referenceMinWords, 5);
  await change(w, 'referenceMinWords', 8);
  assert.equal(config.values.speechRecognition.referenceAudio, true);
  assert.equal(config.values.speechRecognition.referenceMinWords, 8);
  assert.equal(control(w, 'diagnosticRecording').checked, false);
  await change(w, 'diagnosticRecording', true);
  await change(w, 'diagnosticMaxRecords', 20);
  assert.equal(control(w, 'questionArchive').checked, false);
  assert.equal(control(w, 'questionArchiveMaxRecords').value, '5');
  await change(w, 'questionArchive', true);
  await change(w, 'questionArchiveMaxRecords', 8);
  assert.equal(config.values.speechRecognition.questionArchive, true);
  assert.equal(config.values.speechRecognition.questionArchiveMaxRecords, 8);
  assert.equal(config.values.speechRecognition.diagnosticRecording, true);
  assert.equal(config.values.speechRecognition.diagnosticMaxRecords, 20);
  const beforeInvalidRetention = requests;
  await change(w, 'diagnosticMaxRecords', 1.5);
  assert.equal(requests, beforeInvalidRetention, 'Reject fractional diagnostic retention');
  await change(w, 'diagnosticMaxRecords', 20);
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
    const references = window.document.getElementById('recognitionReferenceSettings');
    const decoder = control(window, 'beamSize').closest('details');
    const diagnostics = window.document.getElementById('recognitionDiagnosticsSettings');
    assert.equal(references.nextElementSibling, diagnostics);
    assert.equal(diagnostics.parentElement, decoder.parentElement);
    assert.equal(diagnostics.open, false);
    for (const path of [
      'diagnosticRecording',
      'diagnosticMaxRecords',
      'questionArchive',
      'questionArchiveMaxRecords',
    ])
      assert.equal(control(window, path).closest('details'), diagnostics);
    for (const path of ['commandContext', 'commandContextMaxSeconds', 'conditionOnPreviousText'])
      assert.equal(control(window, path).closest('details'), decoder);
    assert.equal(decoder.nextElementSibling, references);
    assert.equal(references.parentElement, decoder.parentElement);
    assert.equal(references.open, false);
    assert.deepEqual(
      [...references.querySelectorAll('[data-recognition]')].map(
        (input) => input.dataset.recognition,
      ),
      [
        'referenceAudio',
        'referenceTargetMaxSeconds',
        'referenceGapMs',
        'referenceMinWords',
        'referenceMaxSeconds',
      ],
    );
    for (const path of [
      'referenceAudio',
      'referenceMinWords',
      'referenceMaxSeconds',
      'referenceTargetMaxSeconds',
      'referenceGapMs',
    ])
      assert.equal(control(window, path).closest('details'), references);
    assert.ok(references.contains(window.document.getElementById('recognitionReferenceStatus')));
    assert.doesNotMatch(references.textContent, /experimental/i);
    assert.equal(window.document.getElementById('recognitionTuning'), null);
    const microphone = control(window, 'microphone.listener.autoGainControl');
    assert.equal(microphone.closest('[data-recognition-group]').tagName, 'FIELDSET');
    assert.ok(microphone.closest('#microphoneSettings'));
    for (const path of ['preRollMs', 'beamSize', 'qualityLevels.strict.wordNoSpeech']) {
      const input = control(window, path);
      assert.ok(input.closest('#recognitionSettings'));
      assert.equal(input.closest('details').open, false);
    }
    const ids = [...window.document.querySelectorAll('[id]')].map((node) => node.id);
    assert.equal(new Set(ids).size, ids.length);
  }
  await change(cw, 'microphone.listener.autoGainControl', false);
  assert.ok(cw.document.getElementById('recognitionTuningStatus').closest('#microphoneSettings'));
  await change(cw, 'beamSize', 0);
  assert.ok(cw.document.getElementById('recognitionTuningStatus').closest('#recognitionSettings'));

  const el = (id) => w.document.getElementById(id);
  const changeSelect = async (id, value) => {
    el(id).value = value;
    el(id).dispatchEvent(new w.Event('change'));
    await w.HlasSettings.flush();
  };
  const fetchSettings = w.fetch;
  const accountActions = [];
  let tier = 'free',
    planChanges = 0;
  w.addEventListener('hlas:elevenlabs-plan', () => planChanges++);
  w.fetch = async (path, options) => {
    if (path !== '/api/elevenlabs') return fetchSettings(path, options);
    assert.equal(options.headers['X-Local-Token'], 'test');
    const { action } = JSON.parse(options.body);
    accountActions.push(action);
    return {
      ok: true,
      json: async () =>
        action === 'permissions'
          ? {
              credits: { remaining: 88, limit: 100, resetsAt: 1797052137 },
              tier,
              permissions: {
                speech_to_text: 'unverified',
                text_to_speech: 'available',
                user_read: 'available',
                voices_read: 'missing',
              },
            }
          : { configured: true, saved: true },
    };
  };
  w.eval(fs.readFileSync('web/elevenlabs.js', 'utf8'));
  const open = (id) => el(el(id).getAttribute('aria-labelledby')).click();
  el('conversationSettings').setAttribute('open', '');
  open('recognitionSettings');
  await changeSelect('model', 'elevenlabs');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(config.values.model, 'elevenlabs');
  assert.equal(el('device').closest('[data-local-stt]').hidden, true);
  assert.equal(el('recognitionDiagnosticsSettings').hidden, false);
  const onlineRecognition = el('recognitionSettings').querySelector('[data-online-stt]');
  assert.equal(onlineRecognition.hidden, false);
  assert.deepEqual(accountActions, [], 'Opening STT never reads the credit balance');
  open('integrationsSettings');
  assert.equal(el('elevenLabsSettings').open, false);
  assert.equal(el('elevenLabsSettings').parentElement, el('integrationsSettings'));
  assert.equal(w.document.querySelector('[aria-controls="elevenLabsSettings"]'), null);
  assert.deepEqual(accountActions, [], 'The closed integration never reads the credit balance');
  open('recognitionSettings');
  onlineRecognition.querySelector('[data-elevenlabs-open]').click();
  el('elevenLabsSettings').dispatchEvent(new w.Event('toggle'));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(el('integrationsSettings').hidden, false);
  assert.equal(el('elevenLabsSettings').open, true);
  assert.match(el('elevenLabsCredits').textContent, /88.*100/);
  assert.match(el('elevenLabsCredits').textContent, /88\s*%/);
  assert.match(el('elevenLabsReset').textContent, /2026/);
  assert.match(el('elevenLabsPlan').textContent, /Free/);
  assert.deepEqual(accountActions, ['status', 'permissions']);
  assert.equal(el('elevenLabsKey').placeholder, '••••••••');
  assert.equal(el('elevenLabsKey').value, '');
  assert.match(el('elevenLabsPermissions').textContent, /Missing.*Voices → Read/);
  assert.match(el('elevenLabsPermissions').textContent, /Could not verify.*Speech to Text/);
  el('elevenLabsKey').value = 'synthetic-key';
  el('elevenLabsSave').click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(accountActions, ['status', 'permissions', 'key', 'status', 'permissions']);
  assert.equal(el('elevenLabsKey').value, '');

  const piper = 'cs_CZ-jirka-medium';
  el('speechVoice').add(new w.Option('Jirka', piper));
  await changeSelect('speechVoice', piper);
  await changeSelect('speechSpeed', '0.5');
  open('speechSettings');
  w.HlasSettings.setSpeechEngine('elevenlabs');
  await changeSelect('speechEngine', 'elevenlabs');
  assert.deepEqual(
    accountActions.slice(2),
    ['key', 'status', 'permissions'],
    'Opening online TTS does not load credits',
  );
  assert.equal(el('speechSpeed').value, '1');
  assert.equal(el('elevenLabsTtsModel').value, 'eleven_flash_v2_5');
  await changeSelect('elevenLabsTtsModel', 'eleven_v4');
  assert.equal(config.values.elevenLabsTtsModel, 'eleven_v4');
  assert.equal(el('speechSpeed').closest('[data-speech-speed-settings]').hidden, true);
  await changeSelect('elevenLabsTtsModel', 'eleven_multilingual_v2');
  assert.equal(el('speechSpeed').closest('[data-speech-speed-settings]').hidden, false);
  assert.equal(el('xttsAudioStreaming').closest('[data-xtts-tts]').hidden, true);
  const onlineVoice = 'elevenlabs:cs:example';
  el('speechVoice').add(new w.Option('Example', onlineVoice));
  await changeSelect('speechVoice', onlineVoice);
  w.HlasSettings.setSpeechEngine('piper');
  await changeSelect('speechEngine', 'piper');
  assert.equal(el('speechSpeed').value, '0.5');
  assert.equal(config.values.elevenLabsTtsModel, 'eleven_multilingual_v2');
  assert.equal(w.HlasSettings.speechSelection().voice, piper);
  assert.equal(config.values.languageProfiles.cs.speechVoices.elevenlabs, onlineVoice);

  assert.equal(planChanges, 2, 'The saved key triggers a fresh plan check');
  tier = 'starter';
  open('integrationsSettings');
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(el('elevenLabsPlan').textContent, /Starter/);
  assert.equal(planChanges, 3, 'A paid plan refreshes the voice list without changing the key');

  const geminiActions = [];
  let geminiConfigured = true;
  const fetchWithElevenLabs = w.fetch;
  w.fetch = async (path, options) => {
    if (path !== '/api/gemini') return fetchWithElevenLabs(path, options);
    assert.equal(options.headers['X-Local-Token'], 'test');
    const request = JSON.parse(options.body);
    geminiActions.push(request);
    if (request.action === 'key') {
      if (request.key) assert.equal(request.freeTier, true);
      geminiConfigured = Boolean(request.key);
    }
    return { ok: true, json: async () => ({ configured: geminiConfigured }) };
  };
  w.eval(fs.readFileSync('web/gemini.js', 'utf8'));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(el('geminiSettings').parentElement, el('integrationsSettings'));
  assert.equal(el('geminiKey').placeholder, '••••••••');
  assert.equal(el('geminiKey').value, '');
  assert.equal(el('geminiRemoveKey').disabled, false);
  open('speechSettings');
  w.HlasSettings.setSpeechEngine('gemini');
  await changeSelect('speechEngine', 'gemini');
  assert.equal(el('geminiSettingsOpen').closest('[data-gemini-tts]').hidden, false);
  assert.equal(el('geminiTtsModel').value, 'gemini-3.8-flash-tts');
  assert.equal(
    el('geminiTtsModel').querySelector('[value="gemini-2.5-pro-preview-tts"]').disabled,
    true,
  );
  await changeSelect('geminiTtsModel', 'gemini-3.1-flash-tts-preview');
  assert.equal(config.values.geminiTtsModel, 'gemini-3.1-flash-tts-preview');
  assert.equal(el('geminiKey').closest('#speechSettings'), null);
  el('geminiSettingsOpen').click();
  assert.equal(el('integrationsSettings').hidden, false);
  assert.equal(el('geminiSettings').open, true);
  assert.equal(w.document.activeElement, el('geminiKey'));
  el('geminiKey').value = 'synthetic-key';
  el('geminiFreeTier').checked = true;
  el('geminiSaveKey').click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(el('geminiKey').value, '');
  assert.equal(el('geminiKey').placeholder, '••••••••');
  el('geminiRemoveKey').click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(el('geminiKey').placeholder, '');
  assert.equal(el('geminiRemoveKey').disabled, true);
  assert.deepEqual(
    geminiActions.map(({ action }) => action),
    ['status', 'key', 'key'],
  );

  for (const dom of [lab, companion, reloaded, early]) dom.window.close();
  console.log(
    'OK: shared STT controls, sparse persistence, nested profiles, validation, capture locks, retry and reload.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
