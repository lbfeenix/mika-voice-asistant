(() => {
  'use strict';
  const cloneTemplate = (id) =>
    document.getElementById(id).content.firstElementChild.cloneNode(true);

  const el = (id) => document.getElementById(id),
    deviceKey = 'hlas.device.v1';
  const pendingOutputs = new Map();
  function outputVisible(id) {
    const dialog = el(id)?.closest('dialog');
    return !dialog || dialog.open;
  }
  function renderOutput(id, render) {
    if (outputVisible(id)) {
      pendingOutputs.delete(id);
      render();
    } else pendingOutputs.set(id, render);
  }
  window.addEventListener('hlas:settings-visibility', () => {
    for (const [id, render] of pendingOutputs) {
      if (outputVisible(id)) {
        pendingOutputs.delete(id);
        render();
      }
    }
  });
  const checks = [
    'waitingVocalEnabled',
    'monologueVocalEnabled',
    'cameraEnabled',
    'cameraHeadTracking',
    'cameraPixyInvertX',
    'cameraPixyInvertY',
    'cameraPixyTracking',
    'chatVisible',
    'autoStartListening',
    'vad',
    'autoTranscribe',
    'autoSendSTT',
    'codexLimitsEnabled',
    'elevenLabsLimitsEnabled',
    'listenWhileSpeaking',
    'interruptOnQuestion',
    'autoSpeak',
    'speechEnabled',
    'vrSpeakers',
    'vrMicrophone',
    'recognitionEnabled',
    'speechWholeResponse',
    'streamSpeech',
    'splitSpeechClauses',
    'xttsAudioStreaming',
    'remarksAutomatic',
    'remarkQuietHours',
    'remarkGestures',
    'avatarEnabled',
    'avatarLimitFps',
    'avatarIdle',
    'avatarLookAt',
    'avatarEmotions',
    'avatarRandomIdle',
    'musicDance',
    'musicDanceRandomTurning',
    'webSearch',
    'last30daysEnabled',
    'llmEnabled',
    'llmRequestLogging',
    'browserLocation',
    'summaryEnabled',
    'memoryEnabled',
    'topicsEnabled',
    'weatherEnabled',
    'dailyBriefingAuto',
    'dailyBriefingCalendar',
    'dailyBriefingDate',
    'dailyBriefingTasks',
    'dailyBriefingWeather',
    'watchSummariesInChat',
    'googleTaskReminders',
    'localCommandsLLM',
    'profileEnabled',
    'assistantEnabled',
  ];
  const selects = [
    'developmentAgent',
    'elevenLabsTtsModel',
    'geminiTtsModel',
    'recordingPlaybackMode',
    'cameraDevice',
    'resourceMode',
    'avatarPictureFrame',
    'avatarDisplayMode',
    'avatarBackgroundImage',
    'uiLanguage',
    'communicationLanguage',
    'recognitionLanguage',
    'microphone',
    'model',
    'device',
    'listenTimeout',
    'listenSilence',
    'listenStartSilence',
    'speechVoice',
    'speechSpeed',
    'chatModel',
    'llmProvider',
    'ollamaKeepAliveSeconds',
    'ollamaModel',
    'avatarShadows',
    'avatarGround',
    'avatarGroundModel',
    'avatarLightingStyle',
    'avatarView',
    'profileAddress',
    'profileResponseLength',
    'profileGender',
    'profileAgeGroup',
    'assistantGender',
    'responseFormat',
    'sttStrictness',
    'themeMode',
    'themeColor',
    'musicSource',
    'musicOutput',
    'musicDanceIntensity',
    'musicDanceRhythm',
    'weatherProvider',
    'weatherRefreshMinutes',
  ];
  const texts = [
    'developmentProjectPath',
    'musicDirectory',
    'jarvisMotionRepliesCs',
    'jarvisMotionRepliesEn',
    'avatarGroundColor',
    'resourceGames',
    'remarkQuietStart',
    'remarkQuietEnd',
    'googleTaskReminderTime',
    'dailyBriefingTime',
    'assistantAddress',
    'staticLocation',
    'profileDisplayName',
    'profileName',
    'profileAbout',
    'profileInstructions',
    'assistantName',
    'assistantRole',
    'assistantPersona',
  ];
  const numberLimits = {
    vrAudioReserveMs: [50, 1000, true],
    vrAudioLimitMs: [60, 1200, true],
    waitingVocalDelay: [0.5, 3600, false],
    monologueVocalDelay: [0.5, 3600, false],
    avatarGroundScale: [0.05, 10, false],
    avatarGroundRotation: [-180, 180, false],
    avatarGroundOffset: [-2, 2, false],
    cameraArrivalSeconds: [0.5, 3600, false],
    cameraDepartureSeconds: [0.5, 3600, false],
    cameraConfidence: [0.1, 1, false],
    cameraHeadTurnStrength: [0, 200, true],
    cameraPixyZoom: [100, 150, true],
    avatarColorContrast: [0, 2, false],
    avatarColorSaturation: [0, 2, false],
    avatarShadowContrast: [0, 1, false],
    avatarLightingBrightness: [0.25, 2, false],
    avatarAutoMinDuration: [0, 3600, false],
    speechVolume: [0, 100, true],
    remarkVolume: [0, 100, true],
    reactionVolume: [0, 100, true],
    remarkIntervalMin: [1 / 60, 1440, false],
    remarkIntervalMax: [1 / 60, 1440, false],
    remarkRepeatMinutes: [1 / 60, 10080, false],
    avatarIdleMin: [5, 3600, true],
    avatarIdleMax: [5, 3600, true],
    musicBpmTolerance: [0, 50, true],
    musicTempoHold: [0, 60, false],
    musicTempoFade: [0.1, 30, false],
    musicDanceAttack: [0.1, 5, false],
    musicDanceRelease: [0.1, 60, false],
    ollamaNumGpu: [-1, 9999, true],
  };
  const remarkTimings = new Set(['remarkIntervalMin', 'remarkIntervalMax', 'remarkRepeatMinutes']);
  const fromInput = (id) => Number(el(id).value) / (remarkTimings.has(id) ? 60 : 1);
  const numbers = Object.keys(numberLimits);
  const vrTimings = ['vrAudioReserveMs', 'vrAudioLimitMs'];
  const ids = [...numbers, ...checks, ...selects, ...texts, 'listenThreshold'];
  const deviceIds = new Set(['browserLocation', 'musicSource', 'musicOutput']);
  const mediaIds = new Set(['microphone', 'cameraDevice']);
  const resolvedMedia = new Map();
  function updateBrand() {
    const name = el('assistantName').value.trim() || 'Test';
    for (const node of document.querySelectorAll('.brand-name')) node.textContent = name;
  }
  const explicit = new Set();
  let defaults = {},
    features = {},
    values = {},
    recognition = {},
    csrf = '',
    outbox = {},
    timer,
    chain = Promise.resolve(),
    loaded = false,
    runtimeInvalid = false;
  const disabled = new Map();
  for (const id of ids) {
    const node = el(id);
    if (node) {
      disabled.set(id, node.disabled);
      node.disabled = true;
    }
  }
  let toastTimer;
  const toast = el('settingsToast');
  const note = (text, error = false, duration = 5000) => {
    clearTimeout(toastTimer);
    // Keep notifications in the top layer while a modal confirmation is open.
    (document.querySelector('dialog:modal') || document.body).append(toast);
    toast.textContent = text;
    toast.classList.toggle('error', error);
    toast.setAttribute('role', error ? 'alert' : 'status');
    toast.setAttribute('aria-live', error ? 'assertive' : 'polite');
    toast.hidden = false;
    toastTimer = setTimeout(() => {
      toast.hidden = true;
      toast.textContent = '';
    }, duration);
  };
  document.addEventListener(
    'close',
    () => {
      if (toast.closest('dialog') && !toast.closest('dialog').open) document.body.append(toast);
    },
    true,
  );
  const read = (key) => {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null')?.values || {};
    } catch {
      return {};
    }
  };
  const device = read(deviceKey);
  const fixedSelects = new Set([
    'developmentAgent',
    'elevenLabsTtsModel',
    'geminiTtsModel',
    'weatherProvider',
    'weatherRefreshMinutes',
    'ollamaKeepAliveSeconds',
    'resourceMode',
    'avatarDisplayMode',
    'uiLanguage',
    'communicationLanguage',
    'recognitionLanguage',
    'model',
    'device',
    'listenTimeout',
    'listenSilence',
    'listenStartSilence',
    'speechSpeed',
    'avatarShadows',
    'avatarGround',
    'avatarView',
    'profileAddress',
    'profileResponseLength',
    'profileGender',
    'profileAgeGroup',
    'assistantGender',
    'responseFormat',
    'sttStrictness',
    'themeMode',
    'themeColor',
    'musicDanceIntensity',
    'musicDanceRhythm',
  ]);
  const applyTheme = () => window.HlasTheme?.apply(el('themeMode').value, el('themeColor').value);
  const limits = {
    jarvisMotionRepliesCs: 40039,
    jarvisMotionRepliesEn: 40039,
    resourceGames: 4000,
    staticLocation: 300,
    developmentProjectPath: 1024,
    musicDirectory: 32767,
    profileAbout: 2000,
    profileInstructions: 3000,
    assistantRole: 300,
    assistantPersona: 2000,
  };
  const valid = (id, value) =>
    checks.includes(id)
      ? typeof value === 'boolean'
      : numbers.includes(id)
        ? Number.isFinite(value) &&
          (!numberLimits[id][2] || Number.isInteger(value)) &&
          value >= numberLimits[id][0] &&
          value <= numberLimits[id][1]
        : id === 'listenThreshold'
          ? typeof value === 'number' && value >= -60 && value <= -20
          : typeof value === 'string' &&
            value.length <= (limits[id] || (selects.includes(id) ? 256 : 80)) &&
            (!fixedSelects.has(id) || Array.from(el(id).options).some((o) => o.value === value)) &&
            (![
              'googleTaskReminderTime',
              'dailyBriefingTime',
              'remarkQuietStart',
              'remarkQuietEnd',
            ].includes(id) ||
              /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) &&
            (id !== 'avatarGroundColor' || /^#[0-9a-fA-F]{6}$/.test(value)) &&
            (id !== 'assistantAddress' || !!value.trim());
  for (const id of deviceIds) {
    const value = device[id];
    if (valid(id, value)) {
      values[id] = value;
      explicit.add(id);
    }
  }
  try {
    localStorage.setItem(
      deviceKey,
      JSON.stringify({
        version: 1,
        values: {
          ...values,
          ...(valid('microphone', device.microphone) ? { microphone: device.microphone } : {}),
        },
      }),
    );
  } catch {
    /* Server settings remain usable without browser storage. */
  }
  function restoreSelect(id) {
    const node = el(id),
      value = values[id];
    if (node && mediaIds.has(id)) {
      const options = Array.from(node.options);
      let match = options.find((option) => option.value === value);
      if (!match && value && values[id + 'Label']) {
        const matches = options.filter(
          (option) => option.value && option.dataset.deviceLabel === values[id + 'Label'],
        );
        if (matches.length === 1) match = matches[0];
      }
      node.value = match?.value || '';
      resolvedMedia.set(id, node.value);
      const label = match?.value ? match.dataset.deviceLabel : '';
      if (loaded && label && !values[id + 'Label']) {
        values[id + 'Label'] = label;
        outbox[id + 'Label'] = label;
        flush();
      }
      return;
    }
    if (
      node &&
      typeof value === 'string' &&
      Array.from(node.options).some((o) => o.value === value)
    )
      node.value = value;
  }
  function updateLightingOutputs() {
    for (const id of [
      'avatarShadowContrast',
      'avatarLightingBrightness',
      'avatarColorContrast',
      'avatarColorSaturation',
    ])
      el(id + 'Value').textContent = Math.round(Number(el(id).value) * 100) + ' %';
    el('avatarCanvas').style.filter =
      `contrast(${Number(el('avatarColorContrast').value)}) saturate(${Number(el('avatarColorSaturation').value)})`;
    el('avatarStage').style.setProperty('--avatar-contrast', el('avatarColorContrast').value);
    el('avatarStage').style.setProperty('--avatar-saturation', el('avatarColorSaturation').value);
  }
  function updateVolumeOutputs() {
    for (const id of ['speechVolume', 'remarkVolume', 'reactionVolume']) {
      const node = el(id),
        output = el(id + 'Value');
      if (node && output)
        output.textContent = `${node.value !== '' ? node.value : (values[id] ?? defaults[id] ?? 0)} %`;
    }
  }
  for (const id of ['speechVolume', 'remarkVolume', 'reactionVolume'])
    el(id)?.addEventListener('input', updateVolumeOutputs);
  for (const id of [
    'avatarShadowContrast',
    'avatarLightingBrightness',
    'avatarColorContrast',
    'avatarColorSaturation',
  ])
    el(id).addEventListener('input', updateLightingOutputs);
  function apply() {
    for (const id of ids) {
      const node = el(id);
      if (!node || !(id in values)) continue;
      if (checks.includes(id)) node.checked = values[id];
      else if (selects.includes(id)) restoreSelect(id);
      else node.value = String(remarkTimings.has(id) ? Math.round(values[id] * 60) : values[id]);
    }
    if (el('listenThresholdValue'))
      el('listenThresholdValue').textContent = `${el('listenThreshold').value} dBFS`;
    updateLightingOutputs();
    updateVolumeOutputs();
    updateBrand();
    window.dispatchEvent(new CustomEvent('hlas:display-settings'));
    applyTheme();
    window.HlasI18n?.setLanguage(el('uiLanguage')?.value || 'cs');
  }
  async function request(path, body, keepalive = true) {
    const response = await fetch(
      path,
      body === undefined
        ? {}
        : {
            method: 'POST',
            keepalive,
            headers: { 'Content-Type': 'application/json', 'X-Local-Token': csrf },
            body: JSON.stringify(body),
          },
    );
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not save settings.');
    return result;
  }
  function flush() {
    clearTimeout(timer);
    if (!loaded || !Object.keys(outbox).length) return chain;
    const patch = outbox;
    outbox = {};
    chain = chain
      .catch(() => {})
      .then(async () => {
        try {
          await request('/api/settings', { values: patch });
          note('Settings saved on the server.', false, 3000);
        } catch (error) {
          for (const [id, value] of Object.entries(patch))
            if (values[id] === value && !(id in outbox)) outbox[id] = value;
          note(`Not saved: ${error.message} Try changing the setting again.`, true);
        }
      });
    return chain;
  }
  const compactProfileText = (text) =>
    text
      .split(/\r\n?|\n/)
      .filter((line) => line.trim().length > 0)
      .join('\n');
  const voiceEngine = (voice) =>
    voice?.startsWith('elevenlabs:')
      ? 'elevenlabs'
      : voice?.startsWith('gemini:')
        ? 'gemini'
        : voice?.startsWith('xtts:')
          ? 'xtts'
          : 'piper';
  function speechSelection() {
    const language = values.communicationLanguage,
      profile = values.languageProfiles?.[language] || {},
      current = values.speechVoice,
      engine = profile.speechEngine || voiceEngine(current),
      voice =
        profile.speechVoices?.[engine] ??
        (current && voiceEngine(current) === engine ? current : undefined) ??
        (!profile.speechEngine && explicit.has('speechVoice') ? '' : undefined);
    return { engine, voice };
  }
  for (const id of ['profileAbout', 'profileInstructions']) {
    const node = el(id);
    node.addEventListener('paste', (event) => {
      if (node.disabled || node.readOnly || !event.clipboardData) return;
      event.preventDefault();
      const text = compactProfileText(event.clipboardData.getData('text/plain'));
      const available =
        node.maxLength - (node.value.length - (node.selectionEnd - node.selectionStart));
      node.setRangeText(
        text.slice(0, Math.max(0, available)),
        node.selectionStart,
        node.selectionEnd,
        'end',
      );
      node.dispatchEvent(new Event('input', { bubbles: true }));
    });
    node.addEventListener('change', () => {
      node.value = compactProfileText(node.value);
    });
  }
  for (const id of ids) {
    const node = el(id);
    if (!node) continue;
    const save = (event) => {
      if (['jarvisMotionRepliesCs', 'jarvisMotionRepliesEn'].includes(id)) {
        try {
          for (const line of node.value.split(/\r?\n/u)) window.HlasMessageFormat?.parse(line);
        } catch (error) {
          note(error.message, true);
          return;
        }
      }
      if (vrTimings.includes(id)) {
        const invalid = vrTimings.find((key) => !el(key).checkValidity());
        if (invalid) {
          el(invalid).reportValidity();
          return;
        }
        if (fromInput('vrAudioLimitMs') < fromInput('vrAudioReserveMs') + 10) {
          note('The PCM queue limit must be at least 10 ms above the reserve.', true);
          return;
        }
        for (const key of vrTimings) {
          values[key] = fromInput(key);
          outbox[key] = values[key];
        }
      }
      if (numbers.includes(id) && node.value === '') return;
      const value = checks.includes(id)
        ? node.checked
        : id === 'listenThreshold' || numbers.includes(id)
          ? fromInput(id)
          : node.value;
      if (!valid(id, value) || (remarkTimings.has(id) && !node.checkValidity())) {
        if (event.type === 'change' && numbers.includes(id)) {
          node.reportValidity();
          note(`Not saved: ${node.validationMessage || id}`, true);
        }
        return;
      }
      if (['remarkIntervalMin', 'remarkIntervalMax'].includes(id)) {
        const minimum = fromInput('remarkIntervalMin'),
          maximum = fromInput('remarkIntervalMax');
        if (
          !el('remarkIntervalMin').value ||
          !el('remarkIntervalMax').value ||
          !valid('remarkIntervalMin', minimum) ||
          !valid('remarkIntervalMax', maximum) ||
          minimum > maximum
        ) {
          note('Minimum remark interval must not exceed maximum.', true);
          return;
        }
        values.remarkIntervalMin = minimum;
        values.remarkIntervalMax = maximum;
        outbox.remarkIntervalMin = minimum;
        outbox.remarkIntervalMax = maximum;
      }
      const previousLanguage = values.communicationLanguage || 'cs';
      values[id] = value;
      explicit.add(id);
      if (mediaIds.has(id)) {
        resolvedMedia.set(id, value);
        const label = value ? node.selectedOptions[0]?.dataset.deviceLabel || '' : '';
        values[id + 'Label'] = label;
        outbox[id + 'Label'] = label;
      }
      if (id === 'uiLanguage') window.HlasI18n?.setLanguage(value);
      if (id === 'communicationLanguage') {
        const profiles = JSON.parse(JSON.stringify(values.languageProfiles || {})),
          fields = ['assistantAddress', 'speechVoice'];
        profiles[previousLanguage] = {
          ...profiles[previousLanguage],
          ...Object.fromEntries(fields.map((field) => [field, values[field] ?? el(field).value])),
        };
        const profile = { ...defaults.languageProfiles[value], ...profiles[value] };
        for (const field of fields) {
          values[field] = profile[field] || '';
          outbox[field] = values[field];
          if (field === 'speechVoice') restoreSelect(field);
          else el(field).value = values[field];
        }
        profiles[value] = { ...profile };
        values.languageProfiles = profiles;
        outbox.languageProfiles = profiles;
        if (el('speechEngine')) el('speechEngine').value = speechSelection().engine;
        window.dispatchEvent(
          new CustomEvent('hlas:communication-language', { detail: { language: value } }),
        );
      } else if (['assistantAddress', 'speechVoice'].includes(id)) {
        const profiles = JSON.parse(JSON.stringify(values.languageProfiles || {}));
        profiles[previousLanguage] = {
          ...profiles[previousLanguage],
          ...Object.fromEntries(
            ['assistantAddress', 'speechVoice'].map((field) => [
              field,
              values[field] ?? el(field).value,
            ]),
          ),
        };
        if (id === 'speechVoice' && profiles[previousLanguage].speechEngine) {
          const profile = profiles[previousLanguage];
          profile.speechVoices = { ...profile.speechVoices, [profile.speechEngine]: value };
        }
        values.languageProfiles = profiles;
        outbox.languageProfiles = profiles;
      }
      if (['avatarPictureFrame', 'avatarDisplayMode', 'avatarBackgroundImage'].includes(id))
        window.dispatchEvent(new CustomEvent('hlas:display-settings'));
      if (id === 'assistantName') updateBrand();
      if (id === 'themeMode' || id === 'themeColor') applyTheme();
      if (deviceIds.has(id)) {
        try {
          localStorage.setItem(
            deviceKey,
            JSON.stringify({ version: 1, values: { ...read(deviceKey), [id]: value } }),
          );
          note('Device selection saved in this browser.', false, 3000);
        } catch {
          note('Could not save device selection in this browser.', true);
        }
      } else {
        outbox[id] = value;
        if (event.type === 'change') flush();
        else {
          clearTimeout(timer);
          timer = setTimeout(flush, 300);
        }
      }
    };
    node.addEventListener('change', save);
    if (
      texts.includes(id) ||
      id === 'listenThreshold' ||
      [
        'speechVolume',
        'remarkVolume',
        'reactionVolume',
        'avatarShadowContrast',
        'avatarLightingBrightness',
        'avatarColorContrast',
        'avatarColorSaturation',
        'cameraHeadTurnStrength',
        'musicTempoHold',
        'musicTempoFade',
        'musicDanceAttack',
        'musicDanceRelease',
        'ollamaNumGpu',
      ].includes(id)
    )
      node.addEventListener('input', save);
  }
  window.addEventListener('pagehide', flush);
  const api = {
    async reloadTexts() {
      await api.beforeSend();
      const config = await request('/api/settings');
      for (const key of [
        'eventReactions',
        'jarvisMotionRepliesCs',
        'jarvisMotionRepliesEn',
        'languageProfiles',
        'remarkLibrary',
      ]) {
        values[key] = config.values?.[key] ?? config.defaults[key];
        if (key === 'eventReactions') values[key] = config.eventDefinitions ?? values[key];
        if (el(key)) el(key).value = values[key];
      }
      const profile = values.languageProfiles[values.communicationLanguage];
      values.assistantAddress = profile.assistantAddress;
      el('assistantAddress').value = profile.assistantAddress;
      window.dispatchEvent(new CustomEvent('hlas:texts-updated'));
    },
    get: (id) => (mediaIds.has(id) ? (resolvedMedia.get(id) ?? '') : values[id]),
    featureEnabled: (name) => features[name] === true,
    async saveOnlinePolicy(access, background) {
      if (!loaded || !['local', 'adult'].includes(access) || typeof background !== 'boolean')
        throw new Error('Invalid online services preference.');
      await flush();
      const patch = {
        onlineAccess: access,
        chatgptBackgroundConsent: access === 'adult' && background,
      };
      const operation = chain
        .catch(() => {})
        .then(async () => {
          await request('/api/settings', { values: patch }, false);
          Object.assign(values, patch);
          Object.keys(patch).forEach((id) => explicit.add(id));
          window.dispatchEvent(new CustomEvent('hlas:online-policy'));
        });
      chain = operation.catch(() => {});
      return operation;
    },
    speechSelection,
    setSpeechEngine(engine) {
      const previous = speechSelection();
      if (engine === 'gemini' && !api.featureEnabled('geminiTts')) {
        el('speechEngine').value = previous.engine;
        return;
      }
      if (
        !loaded ||
        previous.engine === engine ||
        !['elevenlabs', 'gemini', 'piper', 'xtts'].includes(engine)
      )
        return;
      const language = values.communicationLanguage,
        profile = values.languageProfiles[language],
        speechVoices = { ...profile.speechVoices };
      if (previous.voice !== undefined) speechVoices[previous.engine] = previous.voice;
      values.speechVoice = speechVoices[engine] ?? '';
      values.languageProfiles = {
        ...values.languageProfiles,
        [language]: {
          ...profile,
          speechEngine: engine,
          speechVoice: values.speechVoice,
          speechVoices,
        },
      };
      outbox.speechVoice = values.speechVoice;
      outbox.languageProfiles = values.languageProfiles;
      void flush();
    },
    get speechRecognition() {
      return recognition;
    },
    get defaults() {
      return defaults;
    },
    restoreSelect,
    outputVisible,
    renderOutput,
    updateBrand,
    notify: note,
    get csrf() {
      return csrf;
    },
    has: (id) => explicit.has(id),
    flush,
    saveWorkspaceAstronomy(preference) {
      values.workspaceAstronomy = preference;
      explicit.add('workspaceAstronomy');
      outbox.workspaceAstronomy = preference;
      return flush();
    },
    async saveWorkspaceAvatarPosition(position) {
      await flush();
      const operation = chain
        .catch(() => {})
        .then(async () => {
          await request('/api/settings', { values: { workspaceAvatarPosition: position } }, false);
          values.workspaceAvatarPosition = position;
          explicit.add('workspaceAvatarPosition');
        });
      chain = operation.catch(() => {});
      return operation;
    },
    async savePixyCenter(center) {
      await flush();
      const operation = chain
        .catch(() => {})
        .then(async () => {
          await request('/api/settings', { values: { cameraPixyCenter: center } }, false);
          values.cameraPixyCenter = center;
          explicit.add('cameraPixyCenter');
        });
      chain = operation.catch(() => {});
      return operation;
    },
    setVocalGroups(id, groups) {
      if (
        !loaded ||
        !['waitingVocalGroup', 'monologueVocalGroup'].includes(id) ||
        !Array.isArray(groups) ||
        groups.length > 200 ||
        new Set(groups).size !== groups.length ||
        groups.some((group) => typeof group !== 'string' || !/^[a-z0-9_-]{1,80}$/.test(group))
      )
        throw new Error('Invalid vocal reaction groups.');
      values[id] = [...groups];
      explicit.add(id);
      outbox[id] = values[id];
      return flush();
    },
    setChatVisible(visible) {
      if (!loaded || typeof visible !== 'boolean') return;
      values.chatVisible = visible;
      explicit.add('chatVisible');
      outbox.chatVisible = visible;
      return flush();
    },
    async saveCompanionStates(states) {
      if (!loaded || !Array.isArray(states)) throw new Error('The states could not be saved.');
      const next = JSON.parse(JSON.stringify(states));
      await flush();
      const operation = chain
        .catch(() => {})
        .then(async () => {
          await request('/api/settings', { values: { companionStates: next } }, false);
          values.companionStates = next;
          explicit.add('companionStates');
          return JSON.parse(JSON.stringify(next));
        });
      chain = operation.catch(() => {});
      return operation;
    },
    async saveEventReactions(reactions) {
      if (!loaded || !Array.isArray(reactions))
        throw new Error('The reactions could not be saved.');
      const next = JSON.parse(JSON.stringify(reactions));
      await flush();
      const operation = chain
        .catch(() => {})
        .then(async () => {
          await request('/api/settings', { values: { eventReactions: next } }, false);
          values.eventReactions = next;
          explicit.add('eventReactions');
          return JSON.parse(JSON.stringify(next));
        });
      chain = operation.catch(() => {});
      return operation;
    },
    async saveEmojiMappings(mappings) {
      await api.ready;
      await flush();
      const next = JSON.parse(JSON.stringify(mappings));
      const operation = chain
        .catch(() => {})
        .then(async () => {
          await request('/api/settings', { values: { emojiMappings: next } }, false);
          values.emojiMappings = next;
          explicit.add('emojiMappings');
        });
      chain = operation.catch(() => {});
      return operation;
    },
    async saveRemarkLibrary(library) {
      if (!loaded || !Array.isArray(library))
        throw new Error('The remark library could not be saved.');
      const next = JSON.parse(JSON.stringify(library));
      await flush();
      const operation = chain
        .catch(() => {})
        .then(async () => {
          await request('/api/settings', { values: { remarkLibrary: next } });
          values.remarkLibrary = next;
          explicit.add('remarkLibrary');
          return JSON.parse(JSON.stringify(next));
        });
      chain = operation.catch(() => {});
      return operation;
    },
    beforeSend: async () => {
      await flush();
      if (!loaded || runtimeInvalid || Object.keys(outbox).length)
        throw new Error(
          'Settings or profile could not be saved. Your question remains in the input; check the server and try again.',
        );
    },
  };
  window.HlasSettings = api;
  function updateProfileTransfer() {
    const field = el('profileTransferPrompt');
    if (!field || !window.HlasI18n) return;
    const translate =
      el('communicationLanguage').value === 'en' ? window.HlasI18n.english : window.HlasI18n.czech;
    const persona = el('assistantEnabled').checked
      ? Object.fromEntries(
          ['assistantName', 'assistantRole', 'assistantPersona']
            .map((id) => [id, el(id).value.trim()])
            .filter(([, value]) => value),
        )
      : {};
    field.value = translate('Profile transfer prompt').replace('{persona}', () =>
      JSON.stringify(persona, null, 2),
    );
  }
  for (const id of [
    'assistantEnabled',
    'assistantName',
    'assistantRole',
    'assistantPersona',
    'communicationLanguage',
  ]) {
    el(id).addEventListener('input', updateProfileTransfer);
    el(id).addEventListener('change', updateProfileTransfer);
  }
  el('profileTransfer').addEventListener('toggle', updateProfileTransfer);
  window.addEventListener('hlas:ui-language', updateProfileTransfer);
  el('profileTransferCopy').addEventListener('click', async () => {
    updateProfileTransfer();
    const field = el('profileTransferPrompt');
    try {
      await navigator.clipboard.writeText(field.value);
      note('Prompt copied. Review the answer in ChatGPT before sharing selected information here.');
    } catch {
      field.focus();
      field.select();
      note('Could not copy automatically. The prompt is selected; copy it manually.', true);
    }
  });
  function setupRuntime(schema, overrides) {
    if (!schema) return;
    const controls = [],
      groups = new Map();
    const status = el('applicationOptionsStatus');
    const targets = {
      Conversations: 'conversationMemory',
      'Conversation context and backups': 'connectionSettings',
      'Speech playback': 'speechSettings',
      'Browser location': 'locationSettings',
      Attachments: 'connectionSettings',
      'Topic organization': 'topicHistoryBox',
      'Automatic resource saving': 'resourceSettings',
    };
    for (const [key, spec] of Object.entries(schema)) {
      const timeout = spec.group === 'Network timeouts';
      const groupKey = timeout ? key : spec.group;
      if (!groups.has(groupKey)) {
        const target = el(
          timeout
            ? key === 'homeTimeoutSeconds'
              ? 'homeAssistantSettings'
              : 'connectionSettings'
            : targets[spec.group],
        );
        const template = timeout
          ? 'settingsTimeoutGroupTemplate'
          : ['Conversation context and backups', 'Conversations'].includes(spec.group)
            ? 'settingsExpandedGroupTemplate'
            : 'settingsDisclosureGroupTemplate';
        const group = cloneTemplate(template);
        group.dataset.runtimeGroup = groupKey;
        const grid = group.querySelector('[data-setting-grid]');
        if (!timeout) {
          group.querySelector('[data-setting-title]').textContent = spec.group;
          group.querySelector('[data-setting-help]').remove();
        }
        if (spec.group === 'Conversations') el('conversationSummaryBox').before(group);
        else target.append(group);
        groups.set(groupKey, grid);
      }
      const boolean = spec.min === null;
      const container = cloneTemplate(
        boolean ? 'settingsCheckboxTemplate' : 'settingsNumberTemplate',
      );
      const label = container.querySelector('label');
      const input = container.querySelector('input');
      const hint = container.querySelector('[data-setting-help]');
      const message = hint.querySelector('[data-setting-message]');
      const valid = (value) =>
        boolean
          ? typeof value === 'boolean'
          : Number.isInteger(value) && value >= spec.min && value <= spec.max;
      if (!valid(values[key])) throw new Error('Invalid distribution default: ' + key);
      if (Object.hasOwn(overrides, key) && valid(overrides[key])) {
        values[key] = overrides[key];
        explicit.add(key);
      }
      input.id = key;
      input.dataset.runtimeOption = key;
      label.htmlFor = key;
      if (boolean) label.append(spec.label);
      else label.textContent = spec.label;
      if (boolean) {
        input.checked = values[key];
      } else {
        input.min = spec.min;
        input.max = spec.max;
        input.step = 1;
        input.value = values[key];
      }
      hint.id = key + '-help';
      message.textContent = spec.help;
      if (!boolean)
        hint.querySelector('[data-setting-range]').textContent = `: ${spec.min} – ${spec.max}`;
      input.setAttribute('aria-describedby', hint.id);
      groups.get(groupKey).append(container);
      controls.push(input);
      input.addEventListener('change', () => {
        const next = {};
        input.closest('[data-runtime-group]').append(status);
        for (const control of controls) control.removeAttribute('aria-invalid');
        const fail = (message, control) => {
          runtimeInvalid = true;
          status.textContent = message;
          status.classList.add('error');
          control?.setAttribute('aria-invalid', 'true');
        };
        for (const control of controls) {
          if (control.type === 'number' && (control.value === '' || !control.checkValidity())) {
            fail('Not saved. Use a value within the displayed range.', control);
            return;
          }
          next[control.id] = control.type === 'checkbox' ? control.checked : Number(control.value);
        }
        for (const [small, large] of [
          ['speechBufferPerAnswer', 'speechBufferTotal'],
          ['attachmentMaxFileMiB', 'attachmentMaxTotalMiB'],
          ['attachmentMaxTotalMiB', 'contextAttachmentMiB'],
          ['attachmentMaxTextChars', 'attachmentMaxTotalTextChars'],
          ['attachmentMaxTotalTextChars', 'contextAttachmentTextChars'],
        ]) {
          if (next[small] > next[large]) {
            fail('The per-item limit must not exceed its combined limit.', el(small));
            return;
          }
        }
        runtimeInvalid = false;
        for (const [id, value] of Object.entries(next))
          if (values[id] !== value) {
            values[id] = value;
            outbox[id] = value;
            explicit.add(id);
          }
        status.textContent = 'Settings will be used by the next request or backup.';
        status.classList.remove('error');
        window.dispatchEvent(new CustomEvent('hlas:runtime-settings'));
        flush();
      });
    }
  }
  function setupRecognition() {
    const holder = el('recognitionTuningFields');
    if (!holder || !recognition.microphone) return;
    const controls = [];
    const at = (object, path) => path.split('.').reduce((value, key) => value?.[key], object);
    function put(object, path, value) {
      const keys = path.split('.'),
        last = keys.pop();
      for (const key of keys) object = object[key] ??= {};
      object[last] = value;
    }
    function group(title, help, parent = holder, collapsible = true) {
      const details = cloneTemplate(
        collapsible ? 'settingsDisclosureGroupTemplate' : 'settingsExpandedGroupTemplate',
      );
      details.dataset.recognitionGroup = '';
      const summary = details.querySelector('[data-setting-title]');
      const hint = details.querySelector('[data-setting-help]');
      const grid = details.querySelector('[data-setting-grid]');
      if (!collapsible) summary.classList.remove('form-legend-medium');
      summary.textContent = title;
      hint.textContent = help;
      parent.append(details);
      return grid;
    }
    function field(parent, path, title, min, max, step, help) {
      const checkbox = typeof at(recognition, path) === 'boolean';
      const container = cloneTemplate(
        checkbox ? 'settingsCheckboxTemplate' : 'settingsNumberTemplate',
      );
      const label = container.querySelector('label');
      const input = container.querySelector('input');
      const hint = container.querySelector('[data-setting-help]');
      const message = hint.querySelector('[data-setting-message]');
      input.id = 'recognition-' + path.replaceAll('.', '-');
      input.dataset.recognition = path;
      label.htmlFor = input.id;
      if (checkbox) {
        label.append(title);
        input.checked = at(recognition, path);
      } else {
        label.textContent = title;
        input.min = min;
        input.max = max;
        input.step = [
          'beamSize',
          'diagnosticMaxRecords',
          'questionArchiveMaxRecords',
          'referenceMinWords',
        ].includes(path)
          ? step
          : 'any';
        input.value = at(recognition, path);
      }
      if (help) {
        hint.id = input.id + '-help';
        message.textContent = help;
        if (!checkbox) hint.querySelector('[data-setting-range]').textContent = `: ${min} – ${max}`;
        input.setAttribute('aria-describedby', hint.id);
      } else hint.remove();
      parent.append(container);
      controls.push(input);
      input.addEventListener('change', saveRecognition);
      return container;
    }
    const microphone = group(
      'Microphone processing',
      'Your browser may not support every processing option. Noise suppression can remove quiet syllables; automatic gain can also amplify background noise.',
      el('microphoneProcessingFields'),
      false,
    );
    for (const [mode, title] of [
      ['listener', 'Continuous listening'],
      ['manual', 'Manual recording'],
    ]) {
      const box = cloneTemplate('settingsBoxTemplate'),
        legend = box.children[0];
      legend.textContent = title;
      microphone.append(box);
      for (const [key, label] of [
        ['echoCancellation', 'Echo cancellation'],
        ['noiseSuppression', 'Noise suppression'],
        ['autoGainControl', 'Automatic microphone gain'],
      ])
        field(box, 'microphone.' + mode + '.' + key, label);
    }
    const segmentation = group(
      'Speech detection and timing',
      'These values control the microphone before STT. The speech threshold and end-of-question pause remain in the listening settings.',
    );
    for (const row of [
      [
        'preRollMs',
        'Audio retained before speech (ms)',
        0,
        3000,
        10,
        'Increase this if the beginnings of words disappear. Must cover speech confirmation.',
      ],
      [
        'startMs',
        'Speech confirmation (ms)',
        10,
        1000,
        10,
        'Increase to ignore bumps; decrease for brief speech.',
      ],
      [
        'continuationMs',
        'Continuation confirmation (ms)',
        10,
        1000,
        10,
        'Increase to ignore clicks; decrease if short continuations are missed.',
      ],
      [
        'minVoicedMs',
        'Minimum voiced audio (ms)',
        0,
        3000,
        10,
        'Decrease if short answers never reach transcription.',
      ],
      [
        'outputCooldownMs',
        'Wait after assistant playback (ms)',
        0,
        5000,
        10,
        'Increase if the microphone captures the end of the assistant voice.',
      ],
    ])
      field(segmentation, ...row);
    const decoder = group(
      'Decoder and speech filter',
      'Decoder and Silero values apply to the next manual or automatic transcription. Automatic VAD is independent of the manual VAD checkbox.',
    );
    decoder.parentElement.dataset.localStt = '';
    for (const row of [
      [
        'beamSize',
        'Decoder search width',
        1,
        20,
        1,
        'Lower values can reduce processing time; higher values explore more alternatives.',
      ],
      [
        'temperature',
        'Decoder temperature',
        0,
        1,
        0.01,
        'Zero favors repeatable results. Nonzero values introduce variation.',
      ],
      [
        'vadThreshold',
        'Silero speech threshold',
        0,
        1,
        0.01,
        'Lower values admit quieter speech and more noise.',
      ],
      [
        'vadMinSpeechMs',
        'Silero minimum speech (ms)',
        0,
        3000,
        10,
        'Shorter speech chunks are discarded. Increase cautiously for brief commands.',
      ],
      [
        'vadSilenceMs',
        'Silero separation silence (ms)',
        0,
        5000,
        10,
        'Separates speech chunks inside uploaded audio; not the end-of-question pause.',
      ],
      [
        'vadSpeechPadMs',
        'Silero padding on each side (ms)',
        0,
        3000,
        10,
        'Increase if filtering clips word boundaries.',
      ],
    ])
      field(decoder, ...row);
    field(decoder, 'automaticVad', 'Use Silero VAD for automatic listening');
    field(
      decoder,
      'commandContext',
      'Use a text command vocabulary during transcription',
      null,
      null,
      null,
      'Hints from enabled events in the recognition language may help short commands, but can bias brief replies. Manual tests are unchanged.',
    );
    field(
      decoder,
      'commandContextMaxSeconds',
      'Command context: maximum recording length (s)',
      1,
      30,
      0.5,
      'Context is applied only to automatic recordings up to this length, including silence. Longer recordings use ordinary recognition.',
    );
    field(
      decoder,
      'conditionOnPreviousText',
      'Continue from the previous part of the recording',
      null,
      null,
      null,
      'Applies only to consecutive parts of one recording, not earlier commands or chat history. May improve continuity but propagate errors and repetitions.',
    );
    const references = group(
      'Reference recordings',
      'Saves the last accepted longer sentence on this computer without expiry. It is restored for the same microphone and language; a new longer sentence replaces it.',
    );
    references.parentElement.id = 'recognitionReferenceSettings';
    references.parentElement.dataset.localStt = '';
    const referenceSwitch = field(
      references,
      'referenceAudio',
      'Use saved speech for short commands',
    );
    references.parentElement.firstElementChild.after(referenceSwitch);
    for (const row of [
      ['referenceTargetMaxSeconds', 'Reference: maximum command length (s)', 0.5, 8, 0.5],
      ['referenceGapMs', 'Reference: separation gap (ms)', 100, 1000, 10],
      ['referenceMinWords', 'Reference: minimum words', 5, 30, 1],
      ['referenceMaxSeconds', 'Reference: maximum length (s)', 2, 15, 0.5],
    ])
      field(references, ...row, 'Applies to reference audio.');
    const referenceStatus = el('recognitionReferenceStatus');
    if (referenceStatus) references.parentElement.append(referenceStatus);
    const diagnostics = group(
      'Recognition diagnostics',
      'Records submitted audio, transcripts and routing decisions for troubleshooting. It does not provide recognition context.',
    );
    diagnostics.parentElement.id = 'recognitionDiagnosticsSettings';
    const diagnosticSwitch = field(
      diagnostics,
      'diagnosticRecording',
      'Save local recognition diagnostics',
    );
    diagnostics.parentElement.firstElementChild.after(diagnosticSwitch);
    field(
      diagnostics,
      'diagnosticMaxRecords',
      'Maximum retained diagnostic recordings',
      1,
      200,
      1,
      'Older diagnostic recordings and their logs are removed when this limit is reached.',
    );
    field(
      diagnostics,
      'questionArchive',
      'Save recordings of voice questions',
      null,
      null,
      null,
      'Keeps the audio, original transcript and routing reason for questions accepted from continuous listening.',
    );
    field(
      diagnostics,
      'questionArchiveMaxRecords',
      'Maximum retained voice questions',
      1,
      200,
      1,
      'Voice questions have their own retention limit and are saved independently of general diagnostics.',
    );
    const quality = group(
      'Transcript quality thresholds',
      'Only automatic submissions are rejected by these thresholds. Manual diagnostics retain raw text and confidence scores. Scores are heuristics, not calibrated probabilities.',
    );
    quality.classList.add('form-grid-stacked');
    for (const [level, title] of [
      ['relaxed', 'Relaxed'],
      ['normal', 'Normal'],
      ['strict', 'Strict'],
      ['very-strict', 'Very strict'],
    ]) {
      const profile = group(
        title,
        'This profile is used when selected in Transcription strictness.',
        quality,
      );
      for (const row of [
        [
          'wordNoSpeech',
          'Single word: maximum no-speech score',
          0,
          1,
          0.01,
          'Increase to admit more uncertain single-word transcripts.',
        ],
        [
          'wordLogprob',
          'Single word: minimum log probability',
          -10,
          0,
          0.01,
          'Decrease to admit more uncertain single-word transcripts.',
        ],
        [
          'noSpeech',
          'Longer text: maximum no-speech score',
          0,
          1,
          0.01,
          'Increase to admit more uncertain longer transcripts.',
        ],
        [
          'logprob',
          'Longer text: minimum log probability',
          -10,
          0,
          0.01,
          'Decrease to admit more uncertain longer transcripts.',
        ],
        [
          'compressionRatio',
          'Maximum repetition ratio',
          1,
          10,
          0.1,
          'Increase to admit more repetition; decrease to reject repetitive text.',
        ],
      ])
        field(profile, 'qualityLevels.' + level + '.' + row[0], ...row.slice(1));
    }
    function saveRecognition(event) {
      const next = JSON.parse(JSON.stringify(recognition)),
        status = el('recognitionTuningStatus');
      event.target.closest('[data-recognition-group]').append(status);
      for (const input of controls) {
        input.setCustomValidity('');
        input.removeAttribute('aria-invalid');
      }
      for (const input of controls) {
        if (input.type === 'number' && (input.value === '' || !input.checkValidity())) {
          input.setAttribute('aria-invalid', 'true');
          status.textContent = 'Not saved. Use a value within the displayed range.';
          status.classList.add('error');
          return;
        }
        put(
          next,
          input.dataset.recognition,
          input.type === 'checkbox' ? input.checked : Number(input.value),
        );
      }
      if (next.preRollMs < next.startMs) {
        el('recognition-preRollMs').setAttribute('aria-invalid', 'true');
        status.textContent = 'Not saved. Retained audio must cover speech confirmation.';
        status.classList.add('error');
        return;
      }
      const overrides = JSON.parse(JSON.stringify(values.speechRecognition || {}));
      for (const input of controls) {
        const path = input.dataset.recognition;
        if (at(next, path) !== at(recognition, path)) put(overrides, path, at(next, path));
      }
      recognition = next;
      values.speechRecognition = overrides;
      outbox.speechRecognition = overrides;
      status.textContent =
        'Speech recognition changes apply to the next recording or transcription.';
      status.classList.remove('error');
      flush();
    }
    let listening = false,
      manualBusy = false;
    const lock = () => {
      for (const input of controls) input.disabled = listening || manualBusy;
    };
    window.addEventListener('hlas:listener-start', () => {
      listening = true;
      lock();
    });
    window.addEventListener('hlas:listener-stop', () => {
      listening = false;
      lock();
    });
    window.addEventListener('hlas:manual-audio-state', (event) => {
      manualBusy = !!event.detail.busy;
      lock();
    });
  }
  api.ready = (async () => {
    let config = await request('/api/settings');
    csrf = config.csrf;
    const runtimeSchema = config.runtimeOptions;
    defaults = config.defaults;
    features = config.features || {};
    const geminiEnabled = api.featureEnabled('geminiTts');
    const geminiOption = el('speechEngine')?.querySelector('option[value="gemini"]');
    if (geminiOption) {
      geminiOption.disabled = !geminiEnabled;
      geminiOption.textContent = geminiEnabled
        ? 'Gemini TTS - online'
        : 'Gemini TTS - online (temporarily disabled)';
    }
    el('geminiDisabledNotice').hidden = geminiEnabled;
    el('geminiSettingsFields').hidden = !geminiEnabled;
    el('geminiSettingsFields').inert = !geminiEnabled;
    recognition = config.speechRecognition || {};
    if (!defaults || !config.deviceDefaults) throw new Error('Distribution defaults are missing.');
    const deviceOverrides = { ...values };
    values = { ...defaults, ...config.deviceDefaults, ...deviceOverrides };
    if (['unreviewed', 'local', 'adult'].includes(config.values?.onlineAccess))
      values.onlineAccess = config.values.onlineAccess;
    if (typeof config.values?.chatgptBackgroundConsent === 'boolean')
      values.chatgptBackgroundConsent = config.values.chatgptBackgroundConsent;
    for (const id of ids)
      if (!(id in values) || !valid(id, values[id]))
        throw new Error('Invalid distribution default: ' + id);
    for (const [id, value] of Object.entries(config.values || {}))
      if (ids.includes(id) && !deviceIds.has(id) && valid(id, value)) {
        values[id] = value;
        explicit.add(id);
      }
    for (const id of ['waitingVocalGroup', 'monologueVocalGroup']) {
      const saved = config.values?.[id] ?? defaults[id];
      values[id] = Array.isArray(saved) ? [...saved] : saved ? [saved] : [];
    }
    for (const id of mediaIds)
      values[id + 'Label'] = config.values?.[id + 'Label'] ?? defaults[id + 'Label'];
    if (
      !Object.hasOwn(config.values || {}, 'microphone') &&
      valid('microphone', device.microphone)
    ) {
      values.microphone = device.microphone;
      explicit.add('microphone');
      outbox.microphone = device.microphone;
    }
    values.emojiMappings = Object.hasOwn(config.values || {}, 'emojiMappings')
      ? config.values.emojiMappings
      : defaults.emojiMappings;
    values.cameraPixyCenter = config.values?.cameraPixyCenter ?? defaults.cameraPixyCenter;
    values.workspaceAvatarPosition =
      config.values?.workspaceAvatarPosition ?? defaults.workspaceAvatarPosition;
    values.workspaceAstronomy = config.values?.workspaceAstronomy ?? defaults.workspaceAstronomy;
    values.avatarGroundAppearance = {
      ...defaults.avatarGroundAppearance,
      ...config.values?.avatarGroundAppearance,
    };
    values.avatarGroundColor =
      config.values?.avatarGroundColor ?? values.avatarGroundAppearance.color;
    values.avatarShadowQuality = {
      ...defaults.avatarShadowQuality,
      ...config.values?.avatarShadowQuality,
    };
    values.avatarLightingProfiles =
      config.values?.avatarLightingProfiles ?? defaults.avatarLightingProfiles;
    const lightingSelect = el('avatarLightingStyle');
    const populateLighting = () => {
      const selected = values.avatarLightingStyle;
      const language = el('uiLanguage').value;
      const label = (profile) => profile.label[language] ?? profile.label.en ?? profile.id;
      const options = { sensitivity: 'base', numeric: true };
      const compare =
        window.HlasNameOrder?.(language, options) ?? new Intl.Collator(language, options).compare;
      lightingSelect.replaceChildren(
        ...[...values.avatarLightingProfiles]
          .sort((a, b) => compare(label(a), label(b)))
          .map((profile) => {
            const option = document.createElement('option');
            option.value = profile.id;
            option.setAttribute('data-i18n-ignore', '');
            option.textContent = label(profile);
            return option;
          }),
      );
      lightingSelect.value = selected;
    };
    populateLighting();
    el('uiLanguage').addEventListener('change', populateLighting);
    values.speechRecognition = config.values?.speechRecognition || {};
    const remarkLibrary = Object.hasOwn(config.values || {}, 'remarkLibrary')
      ? config.values.remarkLibrary
      : defaults.remarkLibrary;
    if (!Array.isArray(remarkLibrary)) throw new Error('Invalid remark library configuration.');
    values.remarkLibrary = JSON.parse(JSON.stringify(remarkLibrary));
    const eventReactions =
      config.eventDefinitions ??
      (Object.hasOwn(config.values || {}, 'eventReactions')
        ? config.values.eventReactions
        : defaults.eventReactions);
    if (!Array.isArray(eventReactions)) throw new Error('Invalid event reaction configuration.');
    values.eventReactions = JSON.parse(JSON.stringify(eventReactions));
    const companionStates =
      config.stateDefinitions ??
      (Object.hasOwn(config.values || {}, 'companionStates')
        ? config.values.companionStates
        : defaults.companionStates);
    if (!Array.isArray(companionStates)) throw new Error('Invalid companion state configuration.');
    values.companionStates = JSON.parse(JSON.stringify(companionStates));
    values.languageProfiles = Object.fromEntries(
      Object.entries(defaults.languageProfiles).map(([language, profile]) => [
        language,
        { ...profile, ...config.values?.languageProfiles?.[language] },
      ]),
    );
    const savedProfile = config.values?.languageProfiles?.[values.communicationLanguage];
    if (!explicit.has('speechVoice') && typeof savedProfile?.speechVoice === 'string') {
      values.speechVoice = savedProfile.speechVoice;
      explicit.add('speechVoice');
    }
    if (el('speechEngine')) el('speechEngine').value = speechSelection().engine;
    setupRuntime(runtimeSchema, config.values || {});
    setupRecognition();
    apply();
    loaded = true;
    for (const id of mediaIds) restoreSelect(id);
    await flush();
    if (!Object.hasOwn(outbox, 'microphone')) {
      try {
        const remaining = read(deviceKey);
        delete remaining.microphone;
        localStorage.setItem(deviceKey, JSON.stringify({ version: 1, values: remaining }));
      } catch {
        /* Shared settings remain usable without browser storage. */
      }
    }
    for (const [id, value] of disabled) el(id).disabled = value;
    updateProfileTransfer();
    el('profileTransferCopy').disabled = false;
    if (config.warning) note(config.warning, true);
  })();
})();
