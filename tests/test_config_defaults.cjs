const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const distribution = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8'));
const html = readPageHtml(),
  script = fs.readFileSync('web/settings.js', 'utf8');
let config = { values: {} },
  defaults = structuredClone(distribution.settings),
  deviceDefaults = structuredClone(distribution.device);
async function page(device = null) {
  const dom = new JSDOM(html, { url: 'http://localhost:8765', runScripts: 'outside-only' }),
    w = dom.window;
  w.localStorage.setItem(
    'hlas.settings.v1',
    JSON.stringify({ values: { speechSpeed: '0.5', avatarShadows: true, listenSilence: '1400' } }),
  );
  if (device) w.localStorage.setItem('hlas.device.v1', JSON.stringify({ values: device }));
  w.fetch = async (path, options = {}) => {
    if (options.method) {
      const patch = JSON.parse(options.body).values;
      if (Object.hasOwn(patch, 'eventReactions'))
        assert.equal(
          options.keepalive,
          false,
          'Authored event libraries must not use the browser keepalive body quota',
        );
      config = { ...config, values: { ...config.values, ...patch } };
    }
    return {
      ok: true,
      json: async () => ({
        ...config,
        defaults,
        features: distribution.features,
        deviceDefaults,
        speechRecognition: distribution.speechRecognition,
        csrf: 'test',
      }),
    };
  };
  w.eval(script);
  await w.HlasSettings.ready;
  return dom;
}
(async () => {
  defaults.listenTimeout = '90';
  defaults.autoSpeak = true;
  defaults.musicTempoHold = 22;
  deviceDefaults.musicSource = 'shared';
  let dom = await page(),
    w = dom.window,
    el = (id) => w.document.getElementById(id);
  assert.equal(w.HlasSettings.featureEnabled('geminiTts'), false);
  assert.equal(el('speechEngine').querySelector('option[value="gemini"]').disabled, true);
  assert.equal(el('geminiDisabledNotice').hidden, false);
  assert.equal(el('geminiSettingsFields').hidden, true);
  w.HlasSettings.setSpeechEngine('gemini');
  assert.equal(w.HlasSettings.speechSelection().engine, 'piper');
  w.eval(fs.readFileSync('web/conversation.js', 'utf8'));
  assert.equal(el('companionChat').hidden, false);
  assert.equal(el('companionTools').hidden, false);
  el('toggleChat').click();
  await w.HlasSettings.flush();
  assert.equal(config.values.chatVisible, false);
  const hiddenPage = await page();
  hiddenPage.window.eval(fs.readFileSync('web/conversation.js', 'utf8'));
  const hiddenChat = hiddenPage.window.document.getElementById('companionChat');
  const hiddenTools = hiddenPage.window.document.getElementById('companionTools');
  assert.equal(hiddenChat.hidden, true, 'A reload restores the saved hidden chat');
  assert.equal(hiddenTools.hidden, true, 'The saved setting also hides the left panel');
  assert.equal(
    hiddenPage.window.document.getElementById('toggleChat').getAttribute('aria-expanded'),
    'false',
  );
  hiddenPage.window.document.getElementById('toggleChat').click();
  assert.equal(hiddenTools.hidden, false);
  await hiddenPage.window.HlasSettings.flush();
  assert.equal(config.values.chatVisible, true);
  hiddenPage.window.close();
  delete config.values.chatVisible;
  assert.equal(el('listenTimeout').value, '90');
  assert.equal(el('listenStartSilence').value, '2000');
  assert.equal(el('autoSpeak').checked, true);
  assert.equal(el('musicTempoHold').value, '22');
  assert.equal(el('musicSource').value, 'shared');
  assert.equal(
    w.HlasSettings.has('avatarIdle'),
    false,
    'Inherited defaults are not explicit accessibility preferences',
  );
  assert.equal(w.HlasSettings.speechRecognition.preRollMs, 500);
  assert.equal(w.HlasSettings.speechRecognition.microphone.listener.echoCancellation, true);
  assert.deepEqual(
    config.values,
    {},
    'First-run initialization must never save distribution defaults as overrides',
  );
  assert.deepEqual(JSON.parse(w.localStorage.getItem('hlas.device.v1')).values, {});
  assert.equal(el('avatarLightingBrightness').value, '1');
  assert.equal(el('avatarShadowContrast').value, '0.55');
  assert.equal(el('avatarLightingBrightnessValue').textContent, '100 %');
  assert.equal(el('avatarShadowContrastValue').textContent, '55 %');
  el('avatarLightingBrightness').value = '1.25';
  el('avatarLightingBrightness').dispatchEvent(new w.Event('input'));
  el('avatarShadowContrast').value = '0';
  el('avatarShadowContrast').dispatchEvent(new w.Event('input'));
  assert.equal(el('avatarLightingBrightnessValue').textContent, '125 %');
  assert.equal(el('avatarShadowContrastValue').textContent, '0 %');
  await w.HlasSettings.flush();
  assert.equal(config.values.avatarShadowContrast, 0);
  assert.equal(config.values.avatarLightingBrightness, 1.25);
  assert.equal(el('avatarGround').value, 'none');
  el('avatarGround').value = 'pedestal';
  el('avatarGround').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.avatarGround, 'pedestal');
  assert.equal(el('avatarGroundColor').value, '#8b9099');
  el('avatarGroundColor').value = '#123456';
  el('avatarGroundColor').dispatchEvent(new w.Event('input'));
  el('avatarGroundScale').value = '1.5';
  el('avatarGroundScale').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.avatarGroundColor, '#123456');
  assert.equal(config.values.avatarGroundScale, 1.5);
  assert.equal(el('avatarShadows').value, 'none');
  el('avatarShadows').value = 'left';
  el('avatarShadows').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.avatarShadows, 'left');
  assert.equal(el('avatarLightingStyle').value, 'dimensional');
  el('avatarLightingStyle').value = 'original';
  el('avatarLightingStyle').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.avatarLightingStyle, 'original');
  assert.equal(el('avatarLimitFps').checked, true);
  el('avatarLimitFps').checked = false;
  el('avatarLimitFps').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.avatarLimitFps, false);
  const reopened = await page();
  assert.equal(reopened.window.document.getElementById('avatarGround').value, 'pedestal');
  assert.equal(reopened.window.document.getElementById('avatarGroundColor').value, '#123456');
  assert.equal(reopened.window.document.getElementById('avatarGroundScale').value, '1.5');
  assert.equal(reopened.window.document.getElementById('avatarLimitFps').checked, false);
  assert.equal(reopened.window.document.getElementById('avatarShadows').value, 'left');
  assert.equal(reopened.window.document.getElementById('avatarLightingStyle').value, 'original');
  assert.equal(reopened.window.document.getElementById('avatarLightingBrightness').value, '1.25');
  assert.equal(reopened.window.document.getElementById('avatarShadowContrast').value, '0');
  reopened.window.close();
  el('communicationLanguage').value = 'en';
  defaults.languageProfiles.en.assistantAddress = 'Welcome';
  el('communicationLanguage').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  // The loaded language profile is a snapshot of the defaults supplied at startup.
  assert.equal(el('assistantAddress').value, 'Mika');
  dom.window.close();
  config = {
    values: { autoSpeak: false, musicTempoHold: 0, assistantName: '', avatarShadowContrast: 0 },
  };
  defaults.listenTimeout = '120';
  defaults.assistantName = 'Example';
  dom = await page({ browserLocation: false, musicSource: 'microphone' });
  w = dom.window;
  el = (id) => w.document.getElementById(id);
  assert.equal(el('listenTimeout').value, '120');
  assert.equal(el('autoSpeak').checked, false);
  assert.equal(el('musicTempoHold').value, '0');
  assert.equal(el('assistantName').value, '');
  assert.equal(el('musicSource').value, 'microphone');
  assert.equal(el('continuousListen').checked, false);
  assert.equal(w.HlasSettings.get('languageProfiles').en.assistantAddress, 'Welcome');
  dom.window.close();
  const { systemAnimations } = await import('../web/avatar-system.mjs');
  const rules = structuredClone(defaults.systemAnimationRules);
  Object.assign(rules.bow, { name: 'Custom bow', intensity: 2, repeatCount: 3 });
  const bow = systemAnimations({}, rules).find((item) => item.kind === 'bow');
  assert.equal(bow.rules.name, 'Custom bow');
  assert.equal(bow.rules.cooldown, undefined);
  assert.equal(bow.rules.intensity, 2);
  assert.equal(bow.rules.repeatCount, 3);
  assert.equal(bow.rules.commands, undefined);
  const customRemark = structuredClone(defaults.remarkLibrary[0]);
  customRemark.id = 'custom-line';
  customRemark.text = { cs: 'Moje vlastní hláška.', en: 'My custom remark.' };
  config = { values: { remarkLibrary: [customRemark] } };
  dom = await page();
  w = dom.window;
  el = (id) => w.document.getElementById(id);
  w.eval(fs.readFileSync('web/remarks-scheduler.js', 'utf8'));
  w.eval(fs.readFileSync('web/remarks.js', 'utf8'));
  assert.equal(
    el('remarkChoice').options.length,
    1,
    'The browser uses the configured library instead of bundled lines',
  );
  assert.equal(el('remarkText').textContent, customRemark.text.cs);
  el('communicationLanguage').value = 'en';
  el('communicationLanguage').dispatchEvent(new w.Event('change'));
  assert.equal(
    el('remarkText').textContent,
    customRemark.text.en,
    'Configured translations follow the conversation language',
  );
  await w.HlasSettings.flush();
  dom.window.close();
  config = { values: { remarkLibrary: [] } };
  dom = await page();
  w = dom.window;
  el = (id) => w.document.getElementById(id);
  w.eval(fs.readFileSync('web/remarks-scheduler.js', 'utf8'));
  w.eval(fs.readFileSync('web/remarks.js', 'utf8'));
  assert.equal(
    w.HlasSettings.get('remarkLibrary').length,
    0,
    'An empty library replaces the defaults',
  );
  assert.equal(el('remarkChoice').options.length, 0);
  assert.equal(el('remarkText').textContent, '');
  assert.equal(el('previewRemark').disabled, true);
  assert.equal(el('randomRemark').disabled, true);
  assert.match(el('remarkStatus').textContent, /library is empty/);
  dom.window.close();
  config = { values: { eventReactions: [] } };
  dom = await page();
  w = dom.window;
  assert.equal(
    w.HlasSettings.get('eventReactions').length,
    0,
    'An explicit empty reaction library replaces defaults',
  );
  assert.equal(w.HlasSettings.get('companionStates').length, 0);
  const authoredState = {
    id: 'authored',
    name: 'Authored',
    animation: '',
    startEvents: [],
    endEvents: [],
    disableRemarks: true,
    disableIdle: false,
  };
  await w.HlasSettings.saveCompanionStates([authoredState]);
  authoredState.name = 'Changed after save';
  assert.equal(w.HlasSettings.get('companionStates')[0].name, 'Authored');
  assert.equal(config.values.companionStates[0].disableIdle, false);
  await w.HlasSettings.saveCompanionStates([]);
  assert.deepEqual(
    config.values.companionStates,
    [],
    'Removing every state saves an explicit empty library',
  );
  const authoredReaction = structuredClone(defaults.eventReactions[0]);
  authoredReaction.text.cs = [];
  await w.HlasSettings.saveEventReactions([authoredReaction]);
  assert.deepEqual(
    config.values.eventReactions[0].text.cs,
    [],
    'Reaction silence persists through the settings API',
  );
  authoredReaction.text.cs.push('Changed after save');
  assert.equal(
    w.HlasSettings.get('eventReactions')[0].text.cs.length,
    0,
    'Saved reactions are independent snapshots',
  );
  dom.window.close();
  const eventReactions = structuredClone(distribution.settings.eventReactions);
  eventReactions.find((item) => item.event === 'photo-open').phrases.cs = [];
  config = { values: { avatarShadowContrast: 0, eventReactions } };
  const contrastPage = await page();
  assert.equal(contrastPage.window.HlasSettings.get('avatarShadowContrast'), 0);
  assert.deepEqual(
    JSON.parse(JSON.stringify(contrastPage.window.HlasSettings.get('eventReactions'))),
    eventReactions,
    'User camera phrases, including empty lists, override the distribution phrases',
  );
  contrastPage.window.close();
  config = { values: {} };
  const firstPrivacyPage = await page();
  assert.equal(firstPrivacyPage.window.HlasSettings.get('onlineAccess'), 'unreviewed');
  assert.equal(firstPrivacyPage.window.HlasSettings.get('chatgptBackgroundConsent'), false);
  await firstPrivacyPage.window.HlasSettings.saveOnlinePolicy('adult', true);
  assert.equal(config.values.onlineAccess, 'adult');
  assert.equal(config.values.chatgptBackgroundConsent, true);
  firstPrivacyPage.window.close();
  const restoredPrivacyPage = await page();
  assert.equal(restoredPrivacyPage.window.HlasSettings.get('onlineAccess'), 'adult');
  assert.equal(restoredPrivacyPage.window.HlasSettings.get('chatgptBackgroundConsent'), true);
  await restoredPrivacyPage.window.HlasSettings.saveOnlinePolicy('local', true);
  assert.equal(config.values.onlineAccess, 'local');
  assert.equal(config.values.chatgptBackgroundConsent, false);
  restoredPrivacyPage.window.close();
  const geminiVoice = 'gemini:cs:lite:Sulafat';
  config = {
    values: {
      speechVoice: geminiVoice,
      languageProfiles: {
        cs: {
          speechEngine: 'gemini',
          speechVoice: geminiVoice,
          speechVoices: { gemini: geminiVoice, piper: 'cs_CZ-kasandra-medium' },
        },
      },
    },
  };
  const disabledGeminiPage = await page();
  assert.equal(disabledGeminiPage.window.HlasSettings.speechSelection().voice, geminiVoice);
  assert.equal(
    disabledGeminiPage.window.document.querySelector('#speechEngine option[value="gemini"]')
      .disabled,
    true,
  );
  disabledGeminiPage.window.close();
  distribution.features.geminiTts = true;
  const restoredGeminiPage = await page();
  assert.equal(
    restoredGeminiPage.window.document.querySelector('#speechEngine option[value="gemini"]')
      .disabled,
    false,
  );
  assert.equal(
    restoredGeminiPage.window.document.getElementById('geminiSettingsFields').hidden,
    false,
  );
  assert.equal(restoredGeminiPage.window.HlasSettings.speechSelection().voice, geminiVoice);
  restoredGeminiPage.window.close();
  distribution.features.geminiTts = false;
  console.log(
    'OK: editable distribution defaults, sparse settings, device precedence and explicit empty/false/zero overrides.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
