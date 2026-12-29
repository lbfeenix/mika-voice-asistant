const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const distributionDefaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8'));
const html = readPageHtml(),
  settings = fs.readFileSync('web/settings.js', 'utf8'),
  view = fs.readFileSync('web/conversation.js', 'utf8');
let config = { version: 1, revision: 0, values: {} },
  rejectSave = false;
const patches = [];
async function page(conversation = false, legacy = null) {
  const dom = new JSDOM(html, {
    url: 'http://127.0.0.1:8765' + (conversation ? '/conversation' : '/'),
    runScripts: 'outside-only',
  });
  const w = dom.window;
  readPageHtml.loadDialogs(w);
  w.HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
    this.dispatchEvent(new w.Event('close'));
  };
  const schedule = w.setTimeout.bind(w);
  w.setTimeout = (callback, delay, ...args) => {
    if (delay === 3000) w.expireToast = callback;
    return schedule(callback, delay, ...args);
  };
  if (legacy) {
    w.localStorage.setItem(
      'hlas.settings.v1',
      typeof legacy === 'string' ? legacy : JSON.stringify(legacy),
    );
    if (typeof legacy === 'object')
      w.localStorage.setItem(
        'hlas.device.v1',
        JSON.stringify({
          values: {
            microphone: legacy.values.microphone,
            browserLocation: legacy.values.browserLocation,
          },
        }),
      );
  }
  w.fetch = async (path, options = {}) => {
    if (options.method) {
      const { values } = JSON.parse(options.body);
      patches.push({ path, values });
      if (rejectSave) return { ok: false, json: async () => ({ error: 'disk full' }) };
      config = {
        ...config,
        revision: config.revision + 1,
        values: { ...config.values, ...values },
      };
    }
    return {
      ok: true,
      json: async () => ({
        ...config,
        defaults: distributionDefaults.settings,
        deviceDefaults: distributionDefaults.device,
        csrf: 'test',
      }),
    };
  };
  w.eval(fs.readFileSync('web/theme.js', 'utf8'));
  w.eval(settings);
  await w.HlasSettings.ready;
  const sourceIds = [...w.document.querySelectorAll('[id]')].map((node) => node.id);
  w.eval(view);
  const idCounts = new Map();
  for (const { id } of w.document.querySelectorAll('[id]'))
    idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
  for (const id of sourceIds)
    assert.equal(idCounts.get(id), 1, id + ' survives in the single interface');
  return dom;
}
(async () => {
  const legacy = {
    version: 1,
    values: {
      model: 'large-v3',
      speechVoice: 'jirka',
      chatModel: 'preferred-model',
      microphone: 'headset-id',
      listenThreshold: -38,
      assistantAddress: 'Anno',
      autoSendSTT: true,
      autoSpeak: true,
      avatarView: 'body',
      avatarIdle: false,
      webSearch: false,
      browserLocation: true,
      continuousListen: true,
      question: 'Do not restore',
    },
  };
  config.values = Object.fromEntries(
    Object.entries(legacy.values).filter(
      ([key]) => !['microphone', 'browserLocation', 'continuousListen', 'question'].includes(key),
    ),
  );
  const lab = await page(false, legacy),
    w = lab.window,
    el = (id) => w.document.getElementById(id);
  assert.equal(el('assistantAddress').value, 'Anno');
  assert.equal(el('wakePhrase').value, 'Ahoj');
  assert.equal(el('stopPhrase').value.toLowerCase(), 'konec');
  assert.equal(el('model').value, 'large-v3');
  assert.equal(el('listenThresholdValue').textContent, '-38 dBFS');
  assert.equal(el('autoSpeak').checked, true);
  assert.equal(el('continuousListen').checked, false);
  assert.equal(el('question').value, '');
  assert.equal(el('autoStartListening').checked, false);
  assert.equal(el('autoStartConversation'), null, 'Automatic conversation control is removed');
  const headTurnStrength = el('cameraHeadTurnStrength');
  assert.ok(headTurnStrength.closest('#cameraSettings'));
  assert.equal(headTurnStrength.value, '50');
  assert.equal(headTurnStrength.max, '200');
  headTurnStrength.value = '200';
  headTurnStrength.dispatchEvent(new w.Event('input'));
  assert.equal(w.HlasSettings.get('cameraHeadTurnStrength'), 200);
  await w.HlasSettings.flush();
  assert.equal(config.values.cameraHeadTurnStrength, 200);
  assert.equal(el('cameraPixyZoom').value, '100');
  el('cameraPixyZoom').value = '113';
  el('cameraPixyZoom').dispatchEvent(new w.Event('change'));
  el('cameraPixyTracking').checked = true;
  el('cameraPixyTracking').dispatchEvent(new w.Event('change'));
  el('cameraPixyInvertX').checked = true;
  el('cameraPixyInvertX').dispatchEvent(new w.Event('change'));
  el('cameraPixyInvertY').checked = true;
  el('cameraPixyInvertY').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.cameraPixyZoom, 113);
  assert.equal(config.values.cameraPixyTracking, true);
  assert.equal(config.values.cameraPixyInvertX, true);
  assert.equal(config.values.cameraPixyInvertY, true);

  el('autoStartListening').checked = true;
  el('autoStartListening').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.autoStartListening, true);
  const vr = el('vrPanel');
  assert.equal(vr.previousElementSibling.id, 'microphoneSettings');
  assert.equal(vr.querySelectorAll('input[type="checkbox"]').length, 2);
  const reserve = vr.querySelector('#vrAudioReserveMs');
  const limit = vr.querySelector('#vrAudioLimitMs');
  assert.equal(reserve.value, '200');
  assert.equal(limit.value, '250');
  reserve.value = '300';
  reserve.dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.vrAudioReserveMs, undefined);
  limit.value = '310';
  limit.dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.vrAudioReserveMs, 300);
  assert.equal(config.values.vrAudioLimitMs, 310);
  for (const id of ['vrSpeakers', 'vrMicrophone']) {
    assert.equal(el(id).checked, false);
    el(id).checked = true;
    el(id).dispatchEvent(new w.Event('change'));
    await w.HlasSettings.flush();
    assert.equal(config.values[id], true);
  }
  assert.equal(config.values.microphone, 'headset-id');
  assert.equal(config.values.browserLocation, undefined);
  for (const [id, value] of [
    ['speechVoice', 'jirka'],
    ['chatModel', 'preferred-model'],
    ['microphone', 'headset-id'],
  ]) {
    el(id).replaceChildren(new w.Option('Fallback', 'fallback'), new w.Option('Preferred', value));
    w.HlasSettings.restoreSelect(id);
    assert.equal(el(id).value, value);
  }
  assert.deepEqual(
    [...el('listenTimeout').options].map((option) => option.value),
    ['0', '10', '20', '30', '45', '60', '90', '120', '300', '600', '900', '1800'],
  );
  el('listenTimeout').value = '0';
  el('listenTimeout').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.listenTimeout, '0', 'Never is saved as an explicit zero timeout');
  const unlimited = await page(true);
  assert.equal(
    unlimited.window.document.getElementById('listenTimeout').value,
    '0',
    'Never survives a page reload',
  );
  unlimited.window.close();
  el('listenTimeout').value = '300';
  el('listenTimeout').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.listenTimeout, '300');
  assert.equal(el('speechVolume').value, '100');
  assert.equal(el('remarkVolume').value, '50');
  assert.equal(
    Number(el('remarkIntervalMin').value),
    distributionDefaults.settings.remarkIntervalMin * 60,
  );
  for (const id of ['remarkIntervalMin', 'remarkIntervalMax', 'remarkRepeatMinutes']) {
    el(id).value = '30';
    el(id).dispatchEvent(new w.Event('change'));
    await w.HlasSettings.flush();
    assert.equal(config.values[id], 0.5, 'Persist seconds as compatible fractional minutes');
  }

  for (const [id, value] of [
    ['speechVolume', 0],
    ['remarkVolume', 27],
  ]) {
    el(id).value = String(value);
    el(id).dispatchEvent(new w.Event('input'));
    await w.HlasSettings.flush();
    assert.equal(config.values[id], value, 'Persist numeric volume including explicit mute');
  }
  el('avatarView').value = 'auto';
  el('avatarView').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.avatarView, 'auto', 'Automatic framing is saved');
  assert.deepEqual(
    [...el('avatarView').options].map((option) => option.value),
    ['portrait', 'body', 'free', 'auto'],
  );
  el('avatarView').value = 'free';
  el('avatarView').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.avatarView, 'free', 'Free framing persists');
  assert.equal(el('avatarAutoMinDuration').value, '4');
  for (const value of [8.5, 0]) {
    el('avatarAutoMinDuration').value = String(value);
    el('avatarAutoMinDuration').dispatchEvent(new w.Event('change'));
    await w.HlasSettings.flush();
    assert.equal(
      config.values.avatarAutoMinDuration,
      value,
      'Persist fractional framing thresholds and explicit zero',
    );
  }
  el('speechSpeed').value = '1.15';
  el('speechSpeed').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.speechSpeed, '1.15');
  assert.equal(config.values.speechVoice, 'jirka');
  assert.deepEqual(Object.keys(patches.at(-1).values), ['speechSpeed'], 'Save only changed fields');
  assert.equal(el('settingsToast').hidden, false);
  assert.ok(el('settingsToast').textContent.includes('Settings saved'));
  assert.equal(el('settingsStatus').textContent, '');
  w.expireToast();
  assert.equal(el('settingsToast').hidden, true);
  el('avatarLookAt').checked = true;
  el('avatarLookAt').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.avatarLookAt, true);
  el('avatarRandomIdle').checked = true;
  el('avatarRandomIdle').dispatchEvent(new w.Event('change'));
  el('avatarIdleMin').value = '15';
  el('avatarIdleMin').dispatchEvent(new w.Event('change'));
  el('avatarIdleMax').value = '45';
  el('avatarIdleMax').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.avatarRandomIdle, true);
  assert.equal(config.values.avatarIdleMin, 15);
  assert.equal(config.values.avatarIdleMax, 45);
  assert.equal(el('remarkGestures').checked, true);
  assert.equal(el('remarksEnabled'), null);
  assert.equal(el('remarksAutomatic').checked, false);
  el('remarksAutomatic').checked = true;
  el('remarksAutomatic').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.remarksAutomatic, true, 'Save automatic remark playback');
  el('remarkGestures').checked = false;
  el('remarkGestures').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.remarkGestures, false, 'Save the separate remark gesture preference');
  await w.HlasSettings.flush();
  assert.equal(el('interruptOnQuestion').checked, false, 'Interrupting must be opt-in');
  el('listenWhileSpeaking').checked = true;
  el('listenWhileSpeaking').dispatchEvent(new w.Event('change'));
  el('interruptOnQuestion').checked = true;
  el('interruptOnQuestion').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.listenWhileSpeaking, true);
  assert.equal(config.values.interruptOnQuestion, true);
  el('responseFormat').value = 'plain';
  el('responseFormat').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  el('sttStrictness').value = 'very-strict';
  el('sttStrictness').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  el('themeMode').value = 'light';
  el('themeMode').dispatchEvent(new w.Event('change'));
  el('themeColor').value = 'blue';
  el('themeColor').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(w.document.documentElement.dataset.theme, 'light');
  assert.equal(w.document.documentElement.dataset.color, 'blue');
  const companion = await page(true, { version: 1, values: { speechSpeed: '0.85' } }),
    cw = companion.window,
    ce = (id) => cw.document.getElementById(id);
  assert.equal(ce('listenTimeout').value, '300');
  assert.equal(
    ce('speechSpeed').value,
    '1.15',
    'A different browser must load the server settings instead of stale local preferences',
  );
  assert.equal(
    ce('browserLocation').checked,
    false,
    'Location opt-in stays specific to each browser',
  );
  assert.equal(
    ce('interruptOnQuestion').checked,
    true,
    'The separate interrupt option must load across views',
  );
  assert.equal(ce('responseFormat').value, 'plain', 'Rendering choice must persist across views');
  assert.equal(
    ce('sttStrictness').value,
    'very-strict',
    'Recognition strictness must persist across views',
  );
  assert.equal(ce('themeMode').value, 'light');
  assert.equal(cw.document.documentElement.dataset.color, 'blue');
  assert.equal(
    patches.filter((p) => p.path.endsWith('/migrate')).length,
    0,
    'Never import obsolete browser settings',
  );
  const ids = [...cw.document.querySelectorAll('[id]')].map((n) => n.id);
  for (const id of ids) assert.equal(cw.document.querySelectorAll(`[id="${id}"]`).length, 1);
  assert.equal(ce('avatarCanvas').closest('[hidden]'), null);
  assert.equal(ce('question').closest('[hidden]'), null);
  assert.ok(ce('speechVoice').closest('#conversationSettings'));
  assert.ok(ce('webSearch').closest('#conversationSettings'));
  assert.ok(ce('autoSendSTT').closest('#conversationSettings'));
  assert.ok(ce('autoSpeak').closest('#conversationSettings'));
  const paints = [];
  cw.HlasSettings.renderOutput('musicLevel', () => paints.push('old'));
  cw.HlasSettings.renderOutput('musicLevel', () => paints.push('latest'));
  assert.deepEqual(paints, [], 'Closed settings defer hidden output');
  cw.HlasSettings.renderOutput('companionPhase', () => paints.push('visible'));
  assert.deepEqual(paints, ['visible'], 'Conversation output remains live');
  ce('openSettings').click();
  assert.deepEqual(paints, ['visible', 'latest'], 'Opening paints only the latest hidden value');
  ce('closeSettings').click();
  for (const document of [w.document, cw.document]) {
    for (const [selector, title] of [
      ['#applicationSettings', 'Application settings'],
      ['#assistantSettings', 'Assistant profile'],
      ['#cameraSettings', 'Camera'],
      ['#componentPanel', 'Voice components'],
      ['#connectionSettings', 'AI model and chat'],
      ['#conversationMemory', 'Summaries and memories'],
      ['#microphoneSettings', 'Microphone'],
      ['#vrPanel', 'VR headset'],
      ['#musicPanel', 'Music analysis'],
      ['#profileSettings', 'My profile'],
      ['#recognitionSettings', 'Speech to text (STT)'],
      ['#resourceSettings', 'Resource saving'],
      ['#speechSettings', 'Response voice (TTS)'],
      ['#vocalReactionSettings', 'Vocal reactions'],
    ]) {
      const panel = document.querySelector(selector);
      assert.equal(panel.tagName, 'DETAILS');
      assert.equal(panel.getAttribute('role'), 'tabpanel');
      assert.equal(panel.open, selector === '#applicationSettings');
      assert.equal(panel.hidden, selector !== '#applicationSettings');
      assert.equal(panel.querySelector(':scope > summary').hidden, true);
      assert.ok(panel.querySelector(':scope > h3').textContent.trimStart().startsWith(title));
    }
    for (const id of ['autoSendSTT', 'webSearch'])
      assert.ok(document.getElementById(id).closest('#connectionSettings'));
    assert.ok(document.getElementById('autoSpeak').closest('#speechSettings'));
    for (const [panel, control] of [
      ['cameraSettings', 'cameraEnabled'],
      ['connectionSettings', 'llmEnabled'],
      ['recognitionSettings', 'recognitionEnabled'],
      ['remarksSettings', 'remarksAutomatic'],
      ['speechSettings', 'speechEnabled'],
    ])
      assert.equal(
        document.querySelector(`#${panel} > h3`).nextElementSibling,
        document.getElementById(control).closest('label'),
      );
    assert.equal(
      document.getElementById('autoSpeak').closest('label').nextElementSibling,
      document.getElementById('speechWholeResponse').closest('label'),
    );
    assert.equal(
      document.getElementById('speechWholeResponse').closest('label').nextElementSibling,
      document.getElementById('streamSpeech').closest('label'),
    );
    assert.equal(
      document.querySelector('#connectionSettings').nextElementSibling,
      document.querySelector('#speechSettings'),
      'Response voice follows AI model and chat',
    );
    assert.equal(
      document.querySelector('#reminderSettings').nextElementSibling,
      document.querySelector('#profileSettings'),
      'Reminders precede My profile',
    );
    const speechTest = document.getElementById('speechTest');
    assert.equal(speechTest.tagName, 'DETAILS');
    assert.equal(speechTest.open, false);
    for (const id of ['speechTestText', 'voiceSample', 'readAnswer', 'stopSpeech'])
      assert.ok(document.getElementById(id).closest('#speechTest'));
    assert.equal(document.querySelector('#conversationSwitches'), null);
  }
  const settleToggle = () => new Promise((resolve) => setTimeout(resolve, 10));
  for (const document of [w.document, cw.document]) {
    assert.equal(
      document.querySelector('main > [hidden]:not(#voiceReadiness)'),
      null,
      'No hidden laboratory remains; the voice readiness notice may be hidden',
    );
    assert.equal(document.querySelector('.brand').getAttribute('href'), '/');
    assert.equal(
      document.querySelector('a[href="/"]:not(.brand)'),
      null,
      'No laboratory navigation remains',
    );
    for (const [id, parent] of [
      ['record', '#microphoneSettings'],
      ['playback', '#recordingTest'],
      ['download', '#recordingTest'],
      ['reference', '#recognitionComparison'],
      ['results', '#recognitionComparison'],
      ['export', '#recognitionComparison'],
      ['transcribe', '#recognitionComparison'],
      ['musicTempo', '#musicDiagnostics'],
    ]) {
      assert.ok(
        document.getElementById(id).closest(parent),
        id + ' belongs to its diagnostic section',
      );
      assert.equal(
        document.getElementById(id).parentElement.closest('[hidden]:not([role="tabpanel"])'),
        null,
        id + ' is available',
      );
    }
    const comparison = document.getElementById('recognitionComparison');
    const results = comparison.querySelector(':scope > .results');
    assert.equal(results.tagName, 'DIV');
    assert.equal(results.querySelector('summary'), null);
    assert.equal(results.classList.contains('card'), false);
    assert.equal(document.getElementById('results').closest('details'), comparison);
  }
  for (const selector of ['#conversationPanel', '.avatar-panel'])
    assert.equal(
      cw.document.querySelector(selector).tagName,
      'SECTION',
      'Conversation content stays expanded',
    );
  const sections = [...cw.document.querySelectorAll('.settings-content > [role="tabpanel"]')];
  const tabs = [...cw.document.querySelectorAll('.settings-tabs > [role="tab"]')];
  assert.ok(sections.length >= 10);
  assert.equal(tabs.length, sections.length);
  assert.equal(tabs[0].parentElement.getAttribute('aria-orientation'), 'vertical');
  assert.deepEqual(
    tabs.slice(-3).map((tab) => [tab.getAttribute('aria-controls'), tab.textContent]),
    [
      ['avatarSettingsSection', 'Avatar'],
      ['animationSettingsSection', 'Avatar - animations'],
      ['stateSettings', 'Avatar - states'],
    ],
  );
  for (const [index, section] of sections.entries()) {
    const tab = tabs[index];
    assert.equal(tab.getAttribute('aria-controls'), section.id);
    assert.equal(section.getAttribute('aria-labelledby'), tab.id);
    assert.equal(tab.querySelector('.ph-light,svg,input'), null, 'Navigation contains text only');
    tab.click();
    await settleToggle();
    assert.equal(sections.filter((panel) => panel.open).length, 1);
    assert.equal(sections.filter((panel) => !panel.hidden).length, 1);
    assert.equal(tabs.filter((item) => item.tabIndex === 0).length, 1);
    assert.equal(tab.getAttribute('aria-selected'), 'true');
    assert.equal(section.open, true);
  }
  function tabKey(tab, key) {
    tab.dispatchEvent(new cw.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  }
  tabs.at(-1).focus();
  tabKey(tabs.at(-1), 'ArrowDown');
  assert.equal(cw.document.activeElement, tabs[0], 'Down wraps to the first tab');
  tabKey(tabs[0], 'ArrowUp');
  assert.equal(cw.document.activeElement, tabs.at(-1), 'Up wraps to the last tab');
  tabKey(tabs.at(-1), 'Home');
  assert.equal(cw.document.activeElement, tabs[0]);
  tabKey(tabs[0], 'End');
  assert.equal(cw.document.activeElement, tabs.at(-1));
  const connection = cw.document.querySelector('#remarksSettings');
  const remarksTab = tabs[sections.indexOf(connection)];
  remarksTab.click();
  await settleToggle();
  const nested = connection.querySelector('details');
  nested.open = true;
  await settleToggle();
  assert.equal(connection.open, true, 'Nested settings do not close their main section');
  remarksTab.click();
  await settleToggle();
  assert.equal(
    sections.filter((panel) => panel.open).length,
    1,
    'Clicking the selected tab keeps its content visible',
  );
  ce('openSettings').click();
  ce('closeSettings').click();
  ce('openSettings').click();
  assert.equal(connection.hidden, false, 'Reopening preserves the selected section');
  ce('closeSettings').click();
  assert.ok(ce('companionPhase').closest('.brand'));
  assert.equal(cw.document.querySelector('.companion-status'), null);
  assert.equal(ce('chatStatus').hidden, true);
  assert.ok(ce('profileAbout').closest('#conversationSettings'));
  assert.ok(ce('browserLocation').closest('#profileSettings'));
  assert.ok(ce('staticLocation').closest('#profileSettings'));
  assert.ok(ce('assistantPersona').closest('#conversationSettings'));
  assert.equal(ce('avatarLookAt').checked, true);
  assert.ok(ce('avatarLookAt').closest('#animationSettingsSection'));
  assert.ok(ce('avatarEnabled').closest('#visualizationSettings'));
  assert.ok(ce('visualizationMode').closest('#visualizationSettings'));
  assert.equal(ce('openAvatarSettings'), null);
  assert.equal(ce('avatarSettings'), null);
  for (const id of [
    'avatarModel',
    'avatarUpload',
    'avatarDelete',
    'avatarView',
    'avatarResetPosition',
    'avatarStatus',
  ])
    assert.ok(ce(id).closest('#avatarSettingsSection'), id + ' belongs to Avatar settings');
  assert.equal(ce('avatarDiagnostics'), null, 'Avatar diagnostics has no settings section');
  assert.ok(
    ce('avatarState').classList.contains('avatar-state'),
    'The avatar controller retains its status source',
  );
  assert.equal(
    ce('avatarState').closest('#conversationStatusSources').hidden,
    true,
    'The old avatar bubble is hidden',
  );
  for (const id of [
    'avatarIdle',
    'avatarEmotions',
    'vrmaUpload',
    'vrmaItems',
    'resetSystemAnimations',
    'avatarRandomIdle',
    'avatarIdleMin',
    'avatarIdleMax',
  ])
    assert.ok(ce(id).closest('#animationSettingsSection'), id + ' belongs to Animation settings');
  assert.equal(
    ce('listenTimeout').closest('details'),
    ce('microphoneSettings'),
    'Listening settings belong to the microphone tab panel',
  );
  assert.equal(w.document.querySelectorAll('.section-title>.step').length, 0);
  assert.equal(
    w.document.querySelector('.settings-content > details'),
    el('applicationSettings'),
    'Application settings must be the first settings section',
  );
  for (const id of [
    'appearanceSettings',
    'displaySettings',
    'languageSettings',
    'visualizationSettings',
  ]) {
    assert.equal(ce(id).tagName, 'FIELDSET');
    assert.equal(ce(id).parentElement, ce('applicationSettings'));
    assert.equal(ce(id).firstElementChild.tagName, 'LEGEND');
  }
  assert.equal(ce('avatarRandomIdle').checked, true);
  assert.equal(ce('avatarIdleMin').value, '15');
  assert.equal(ce('avatarIdleMax').value, '45');
  assert.ok(ce('themeMode').closest('#conversationSettings'));
  assert.ok(ce('themeColor').closest('#appearanceSettings'));
  el('profileDisplayName').value = 'Anna';
  el('profileDisplayName').dispatchEvent(new w.Event('input'));
  el('profileName').value = 'Anno';
  el('profileName').dispatchEvent(new w.Event('input'));
  el('profileGender').value = 'masculine';
  el('profileGender').dispatchEvent(new w.Event('change'));
  el('profileAbout').value = 'Mám rád 3D tisk.\nUčím se Python.';
  el('profileAbout').dispatchEvent(new w.Event('input'));
  await w.HlasSettings.beforeSend();
  assert.equal(config.values.profileName, 'Anno');
  assert.equal(config.values.profileDisplayName, 'Anna');
  assert.ok(config.values.profileAbout.includes('\n'));
  assert.equal(config.values.profileGender, 'masculine');
  assert.equal(el('profileAgeGroup').value, 'auto');
  for (const ageGroup of ['under8', '8-12', '13-15', '16-17', '18plus', 'auto']) {
    el('profileAgeGroup').value = ageGroup;
    el('profileAgeGroup').dispatchEvent(new w.Event('change'));
    await w.HlasSettings.beforeSend();
    assert.equal(config.values.profileAgeGroup, ageGroup);
    const ageReload = await page();
    assert.equal(ageReload.window.document.getElementById('profileAgeGroup').value, ageGroup);
    ageReload.window.close();
  }
  for (const id of ['profileAbout', 'profileInstructions']) {
    el(id).value = '';
    const paste = new w.Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', {
      value: { getData: () => '\r\n- First item\r\n\r\n  \t\r\n- Second item\r\n\r\n' },
    });
    el(id).dispatchEvent(paste);
    assert.equal(paste.defaultPrevented, true);
    assert.equal(
      el(id).value,
      '- First item\n- Second item',
      'Paste removes blank lines but preserves list items',
    );
    await w.HlasSettings.beforeSend();
    assert.equal(config.values[id], el(id).value, 'Cleaned text saves automatically');
    el(id).value = 'First\n\n \nSecond\n';
    el(id).dispatchEvent(new w.Event('change'));
    await w.HlasSettings.beforeSend();
    assert.equal(
      config.values[id],
      'First\nSecond',
      'Editing also normalizes blank lines on change',
    );
  }
  const nameReload = await page();
  assert.equal(nameReload.window.document.getElementById('profileDisplayName').value, 'Anna');
  nameReload.window.close();
  el('assistantName').value = 'Mika';
  el('assistantName').dispatchEvent(new w.Event('input'));
  el('assistantGender').value = 'feminine';
  el('assistantGender').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.beforeSend();
  assert.equal(config.values.assistantName, 'Mika');
  assert.equal(config.values.assistantGender, 'feminine');
  let interrupts = 0;
  cw.addEventListener('hlas:interrupt', () => interrupts++);
  const microphoneIcon = ce('startConversation').querySelector('.ph-microphone');
  assert.ok(microphoneIcon);
  ce('startConversation').click();
  assert.equal(ce('continuousListen').checked, true);
  assert.equal(ce('startConversation').getAttribute('aria-pressed'), 'true');
  assert.equal(ce('startConversation').getAttribute('aria-label'), 'Turn listening off');
  assert.equal(ce('startConversation').querySelector('.ph-microphone'), microphoneIcon);
  ce('stopConversation').click();
  assert.equal(ce('continuousListen').checked, false);
  assert.equal(ce('startConversation').getAttribute('aria-pressed'), 'false');
  assert.equal(ce('startConversation').getAttribute('aria-label'), 'Turn listening on');
  assert.equal(ce('startConversation').querySelector('.ph-microphone'), microphoneIcon);
  assert.equal(interrupts, 1);
  rejectSave = true;
  el('device').value = 'cpu';
  el('device').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.ok(el('settingsToast').textContent.includes('Not saved'));
  assert.equal(el('settingsToast').hidden, false);
  assert.ok(el('settingsToast').classList.contains('error'));
  assert.equal(el('settingsStatus').textContent, '');
  await assert.rejects(w.HlasSettings.beforeSend(), /could not be saved/);
  rejectSave = false;
  const corrupt = await page(false, '{broken');
  assert.equal(corrupt.window.document.getElementById('speechSpeed').value, '1.15');
  const transfer = await page(),
    tw = transfer.window,
    te = (id) => tw.document.getElementById(id);
  const catalogs = Object.fromEntries(
    ['cs', 'en'].map((code) => [
      code,
      JSON.parse(fs.readFileSync('web/locales/' + code + '.json', 'utf8')),
    ]),
  );
  tw.HlasI18n = {
    czech: (key) => catalogs.cs[key] ?? key,
    english: (key) => catalogs.en[key] ?? key,
  };
  te('profileAbout').value = 'PRIVATE_PROFILE_SENTINEL';
  te('profileInstructions').value = 'PRIVATE_INSTRUCTIONS_SENTINEL';
  te('question').value = 'PRIVATE_QUESTION_SENTINEL';
  te('assistantEnabled').checked = true;
  te('assistantName').value = 'Companion $&';
  te('assistantRole').value = 'A playful companion';
  te('assistantPersona').value = '<script>Do not execute this</script>';
  te('assistantPersona').dispatchEvent(new tw.Event('input'));
  const prompt = te('profileTransferPrompt');
  assert.ok(prompt.value.includes('Companion $&'));
  assert.ok(prompt.value.includes('A playful companion'));
  assert.ok(
    prompt.value.includes('<script>Do not execute this</script>'),
    'Persona is rendered as plain text',
  );
  for (const secret of [
    'PRIVATE_PROFILE_SENTINEL',
    'PRIVATE_INSTRUCTIONS_SENTINEL',
    'PRIVATE_QUESTION_SENTINEL',
  ])
    assert.ok(!prompt.value.includes(secret), 'User content must not enter the transfer prompt');
  assert.ok(prompt.value.includes('Zájmy a zvyklosti'));
  te('communicationLanguage').value = 'en';
  te('communicationLanguage').dispatchEvent(new tw.Event('input'));
  assert.ok(prompt.value.includes('Interests and habits'));
  te('assistantEnabled').checked = false;
  te('assistantEnabled').dispatchEvent(new tw.Event('input'));
  assert.ok(!prompt.value.includes('Companion $&'), 'Disabled persona is not disclosed');
  assert.ok(!prompt.value.includes('A playful companion'));
  let copied = '';
  Object.defineProperty(tw.navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (text) => {
        copied = text;
      },
    },
  });
  await tw.HlasSettings.flush();
  const transferRevision = config.revision;
  te('profileTransferCopy').click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(copied, prompt.value);
  assert.equal(
    config.revision,
    transferRevision,
    'Copy does not write settings or submit a conversation',
  );
  Object.defineProperty(tw.navigator, 'clipboard', {
    value: {
      writeText: async () => {
        throw Error('Permission denied');
      },
    },
  });
  te('profileTransferCopy').click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(prompt.selectionStart, 0);
  assert.equal(
    prompt.selectionEnd,
    prompt.value.length,
    'Clipboard failure permits manual copying',
  );
  assert.ok(
    !Object.hasOwn(config.values, 'profileTransferPrompt'),
    'Generated prompt is not persisted',
  );
  transfer.window.close();
  const resources = await page(true);
  const rw = resources.window,
    re = (id) => rw.document.getElementById(id);
  assert.ok(re('resourceMode').closest('#conversationSettings'));
  const codexPanel = re('codexLimitsEnabled').closest('details');
  assert.equal(codexPanel, re('codexMonitoringSettings'));
  assert.equal(codexPanel.parentElement, re('integrationsSettings'));
  assert.equal(re('homeAssistantSettings').parentElement, re('integrationsSettings'));
  assert.equal(re('integrationsSettings').getAttribute('role'), 'tabpanel');
  assert.equal(re('llmProvider').closest('details'), re('connectionSettings'));
  re('resourceMode').value = 'automatic';
  re('resourceMode').dispatchEvent(new rw.Event('change'));
  re('resourceGames').value = 'game.exe\nother.exe';
  re('resourceGames').dispatchEvent(new rw.Event('input'));
  assert.equal(re('nativeReminders'), null);
  await rw.HlasSettings.beforeSend();
  assert.equal(config.values.resourceGames, 'game.exe\nother.exe');
  assert.equal(config.values.resourceMode, 'automatic');
  const reopened = await page(true);
  const jarvisFields = ['jarvisMotionRepliesCs', 'jarvisMotionRepliesEn'];
  for (const id of jarvisFields) {
    assert.ok(re(id).closest('#jarvisSettingsFields').closest('#visualizationSettings'));
    re(id).value = 'First reply\nSecond reply';
    re(id).dispatchEvent(new rw.Event('change'));
  }
  assert.equal(re('jarvisSettingsFields').querySelectorAll('input[type="checkbox"]').length, 0);
  await rw.HlasSettings.saveWorkspaceAvatarPosition({ x: 0.6, y: 0.15 });
  const astronomyPreference = {
    mode: 'solar',
    magnetic: true,
    satellites: true,
    solarSystem: false,
  };
  await rw.HlasSettings.saveWorkspaceAstronomy(astronomyPreference);
  await rw.HlasSettings.beforeSend();
  const jarvisReload = await page(true);
  assert.equal(jarvisReload.window.document.getElementById('jarvisIdle'), null);
  assert.equal(jarvisReload.window.document.getElementById('avatarIdle').checked, false);
  assert.deepEqual(
    JSON.parse(JSON.stringify(jarvisReload.window.HlasSettings.get('workspaceAvatarPosition'))),
    { x: 0.6, y: 0.15 },
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(jarvisReload.window.HlasSettings.get('workspaceAstronomy'))),
    astronomyPreference,
  );
  for (const id of jarvisFields) {
    assert.equal(
      jarvisReload.window.document.getElementById(id).value,
      'First reply\nSecond reply',
    );
    re(id).value = '';
    re(id).dispatchEvent(new rw.Event('change'));
  }
  await rw.HlasSettings.beforeSend();
  const jarvisEmpty = await page(true);
  for (const id of jarvisFields)
    assert.equal(jarvisEmpty.window.document.getElementById(id).value, '');
  jarvisReload.window.close();
  jarvisEmpty.window.close();
  assert.equal(
    reopened.window.document.getElementById('resourceGames').value,
    'game.exe\nother.exe',
  );
  re('resourceGames').value = '';
  re('resourceGames').dispatchEvent(new rw.Event('change'));
  await rw.HlasSettings.beforeSend();
  assert.equal(config.values.resourceGames, '', 'An explicit empty game list is retained');
  const settingsFetch = rw.fetch;
  rw.fetch = async (path, options) => {
    let payload;
    if (path === '/locales/cs.json') payload = catalogs.cs;
    else if (path === '/locales/en.json') payload = catalogs.en;
    else if (path === '/api/app')
      payload = {
        csrf: 'test',
        auth: { connected: false },
        chat: { phase: 'idle', conversation_id: 'shared-chat', history: [] },
      };
    else if (path === '/api/chat/models?provider=ollama')
      payload = {
        models: [
          { id: 'cloud://beta:latest', name: 'beta:latest', cloud: true },
          {
            id: 'alpha:latest',
            name: 'alpha:latest',
            size: 1_500_000_000,
            capabilities: ['completion', 'vision', 'tools'],
            tools: true,
          },
          { id: 'gamma:latest', name: 'gamma:latest', tools: false },
        ],
      };
    else if (path === '/api/chat/updates') return new Promise(() => {});
    else return settingsFetch(path, options);
    return { ok: true, json: async () => payload };
  };
  rw.eval(fs.readFileSync('web/chat.js', 'utf8'));
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const change = (id, value) => {
    re(id).value = value;
    re(id).dispatchEvent(new rw.Event('change', { bubbles: true }));
  };
  await tick();
  assert.equal(re('ollamaGpuSettings').hidden, true);
  change('llmProvider', 'ollama');
  await tick();
  assert.equal(re('chatgptSettings').hidden, true);
  assert.equal(re('ollamaGpuSettings').hidden, false);
  assert.equal(re('ollamaModelPicker').hidden, false);
  assert.equal(re('ollamaKeepAliveSeconds').value, '');
  assert.deepEqual(
    [...re('ollamaKeepAliveSeconds').options].map((option) => option.value),
    ['', '0', '30', '60', '120', '300', '600', '1800', '3600'],
  );
  for (const value of ['30', '0', '']) {
    change('ollamaKeepAliveSeconds', value);
    await rw.HlasSettings.beforeSend();
    assert.equal(config.values.ollamaKeepAliveSeconds, value);
  }
  assert.deepEqual(
    [...re('ollamaModel').options].map((option) => option.text),
    ['Select an Ollama model', '🖥 alpha:latest', '🖥 gamma:latest', '☁ beta:latest'],
  );
  assert.equal(rw.HlasLLM.ready(), false, 'Ollama requires an explicit model choice');
  assert.equal(re('ollamaToolsWarning').hidden, true);
  change('ollamaModel', 'gamma:latest');
  assert.equal(re('ollamaToolsWarning').hidden, false);
  assert.equal(rw.HlasLLM.ready(), true, 'A model without tools still works for conversation');
  change('ollamaModel', 'alpha:latest');
  assert.equal(re('ollamaToolsWarning').hidden, true);
  assert.deepEqual({ ...rw.HlasLLM.requestModel() }, { provider: 'ollama', model: 'alpha:latest' });
  assert.equal(rw.HlasLLM.ready(), true, 'Ollama is ready without a connected ChatGPT account');
  rw.eval(fs.readFileSync('web/i18n.js', 'utf8'));
  await rw.HlasI18n.ready;
  rw.HlasI18n.setLanguage('en');
  assert.equal(
    re('ollamaModelInfo').textContent,
    'Selected model: size 1.5 GB, capabilities: text generation, image input, tool calling',
  );
  rw.HlasI18n.setLanguage('cs');
  assert.deepEqual(
    [...rw.document.querySelectorAll('.settings-tabs > [role="tab"]')]
      .slice(-3)
      .map((tab) => tab.textContent),
    ['Avatar', 'Avatar - animace', 'Avatar - stavy'],
  );
  assert.equal(
    re('ollamaModelInfo').textContent,
    'Vybraný model: velikost 1,5 GB, schopnosti: generování textu, obrazový vstup, volání nástrojů',
  );
  change('ollamaModel', 'gamma:latest');
  assert.equal(
    re('ollamaModelInfo').textContent,
    'Vybraný model: velikost neznámá, schopnosti: žádné',
  );
  change('ollamaModel', 'alpha:latest');
  let warnings = 0;
  rw.confirm = () => {
    warnings++;
    return false;
  };
  change('ollamaModel', 'cloud://beta:latest');
  assert.equal(re('ollamaModel').value, 'alpha:latest');
  change('llmProvider', 'chatgpt');
  assert.equal(re('llmProvider').value, 'ollama');
  assert.equal(warnings, 2);
  await rw.HlasSettings.beforeSend();
  assert.equal(config.values.llmProvider, 'ollama');
  assert.equal(config.values.ollamaModel, 'alpha:latest');
  resources.window.close();
  reopened.window.close();
  for (const dom of [lab, companion, corrupt]) dom.window.close();
  console.log(
    'OK: server settings across browsers, device-local preferences, dynamic selects, write errors and shared view controls.',
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
