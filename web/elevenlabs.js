(() => {
  'use strict';
  const el = (id) => document.getElementById(id);
  const t = (message) => window.HlasI18n?.t(message) ?? message;
  const panel = el('elevenLabsSettings'),
    integrations = el('integrationsSettings'),
    key = el('elevenLabsKey'),
    save = el('elevenLabsSave'),
    remove = el('elevenLabsRemove'),
    refresh = el('elevenLabsRefresh'),
    status = el('elevenLabsKeyStatus'),
    plan = el('elevenLabsPlan'),
    permissions = el('elevenLabsPermissions'),
    credits = el('elevenLabsCredits'),
    reset = el('elevenLabsReset');
  let creditRequest,
    lastTier,
    creditsWereVisible = false;
  const creditsVisible = () =>
    panel.open && integrations.open && window.HlasSettings.outputVisible(panel.id);

  async function request(action, fields, signal) {
    const response = await fetch('/api/elevenlabs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Local-Token': window.HlasSettings.csrf },
      body: JSON.stringify({ action, ...fields }),
      signal,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'ElevenLabs could not complete the request.');
    return data;
  }

  function showKey({ configured, saved }) {
    key.placeholder = configured ? '••••••••' : '';
    status.textContent = t(
      saved
        ? 'ElevenLabs API key saved.'
        : configured
          ? 'ElevenLabs API key loaded from the server environment.'
          : 'Set an ElevenLabs API key in voice settings first.',
    );
    remove.disabled = !saved;
  }

  function showPermissions(results) {
    const labels = {
      speech_to_text: 'Speech to Text',
      text_to_speech: 'Text to Speech',
      user_read: 'User → Read',
      voices_read: 'Voices → Read',
    };
    const matching = (state) =>
      Object.keys(labels)
        .filter((scope) => results[scope] === state)
        .map((scope) => labels[scope]);
    const missing = matching('missing'),
      unverified = matching('unverified');
    permissions.textContent =
      [
        missing.length &&
          t('Missing ElevenLabs permissions: {0}').replace('{0}', missing.join(', ')),
        unverified.length &&
          t('Could not verify ElevenLabs permissions: {0}').replace('{0}', unverified.join(', ')),
      ]
        .filter(Boolean)
        .join(' ') || t('All required ElevenLabs permissions are available.');
  }

  function showBalance(balance) {
    const language = document.documentElement.lang || 'en';
    const number = new Intl.NumberFormat(language);
    const remaining =
      balance.limit > 0
        ? ' · ' +
          new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1 }).format(
            balance.remaining / balance.limit,
          )
        : '';
    credits.textContent =
      t('ElevenLabs credits remaining: {remaining} of {limit}')
        .replace('{remaining}', number.format(balance.remaining))
        .replace('{limit}', number.format(balance.limit)) + remaining;
    const date = balance.resetsAt
      ? new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(
          new Date(balance.resetsAt * 1000),
        )
      : t('Unavailable');
    reset.textContent = t('ElevenLabs credits reset: {0}').replace('{0}', date);
  }

  async function refreshAccount() {
    if (!creditsVisible()) return;
    creditRequest?.abort();
    const requestController = (creditRequest = new AbortController());
    const { signal } = requestController;
    refresh.disabled = true;
    plan.textContent = '';
    permissions.textContent = '';
    reset.textContent = '';
    credits.textContent = t('Checking ElevenLabs credits…');
    try {
      const { configured, saved } = await request('status', undefined, signal);
      if (signal.aborted || !creditsVisible()) return;
      showKey({ configured, saved });
      if (!configured) {
        credits.textContent = t('Set an ElevenLabs API key in voice settings first.');
        return;
      }
      permissions.textContent = t('Checking ElevenLabs permissions…');
      const {
        permissions: results,
        credits: balance,
        tier,
      } = await request('permissions', undefined, signal);
      if (signal.aborted || !creditsVisible()) return;
      showPermissions(results);
      if (tier) {
        plan.textContent = t('ElevenLabs plan: {0}').replace(
          '{0}',
          tier[0].toUpperCase() + tier.slice(1),
        );
        if (tier !== lastTier) window.dispatchEvent(new Event('hlas:elevenlabs-plan'));
        lastTier = tier;
      }
      if (!balance) {
        credits.textContent = t('Could not read ElevenLabs credits.');
        return;
      }
      showBalance(balance);
    } catch (error) {
      if (!signal.aborted && creditsVisible()) {
        permissions.textContent = t('Could not check ElevenLabs permissions.');
        credits.textContent = t('Could not read ElevenLabs credits.') + ' ' + t(error.message);
      }
    } finally {
      if (creditRequest === requestController) {
        creditRequest = undefined;
        refresh.disabled = false;
      }
    }
  }

  async function changeKey(value) {
    save.disabled = true;
    const wasSaved = !remove.disabled;
    remove.disabled = true;
    try {
      const result = await request('key', { key: value });
      key.value = '';
      lastTier = undefined;
      showKey(result);
      window.dispatchEvent(new Event('hlas:elevenlabs-key'));
      await refreshAccount();
    } catch (error) {
      remove.disabled = !wasSaved;
      status.textContent = t(error.message);
    } finally {
      save.disabled = false;
    }
  }

  function updateOptions() {
    const onlineStt = el('model').value === 'elevenlabs',
      engine = el('speechEngine').value,
      onlineTts = engine === 'elevenlabs',
      fixedSpeed =
        onlineTts &&
        !el('elevenLabsTtsModel').selectedOptions[0]?.hasAttribute('data-speech-speed');
    for (const [selector, show] of [
      ['[data-local-stt]', !onlineStt],
      ['[data-online-stt]', onlineStt],
      ['[data-local-tts]', !onlineTts && engine !== 'gemini'],
      [
        '[data-gemini-tts]',
        engine === 'gemini' && window.HlasSettings?.featureEnabled?.('geminiTts'),
      ],
      ['[data-online-tts]', onlineTts],
      ['[data-piper-tts]', engine === 'piper'],
      ['[data-speech-speed-settings]', !fixedSpeed],
      ['[data-xtts-tts]', engine === 'xtts'],
    ])
      for (const node of document.querySelectorAll(selector)) node.hidden = !show;
    el('elevenLabsFixedSpeed').hidden = !fixedSpeed;

    const speed = el('speechSpeed');
    for (const option of speed.options) {
      const rate = Number(option.value);
      option.hidden = option.disabled = onlineTts && (rate < 0.7 || rate > 1.2);
    }
    const savedSpeed = window.HlasSettings.get('speechSpeed');
    speed.value = Array.from(speed.options).some(
      (option) => option.value === savedSpeed && !option.disabled,
    )
      ? savedSpeed
      : '1';
  }

  function syncCreditsVisibility() {
    const visible = creditsVisible();
    if (visible === creditsWereVisible) return;
    creditsWereVisible = visible;
    if (visible) void refreshAccount();
    else creditRequest?.abort();
  }

  window.HlasElevenLabs = {
    request,
    showMonitoredBalance(balance) {
      if (creditsVisible() && !creditRequest && balance) showBalance(balance);
    },
  };
  for (const node of document.querySelectorAll('[data-elevenlabs-open]'))
    node.addEventListener('click', () => {
      el(integrations.getAttribute('aria-labelledby'))?.click();
      panel.open = true;
      key.focus({ preventScroll: true });
    });
  save.addEventListener('click', () => {
    if (key.value.trim()) void changeKey(key.value.trim());
  });
  remove.addEventListener('click', () => void changeKey(''));
  refresh.addEventListener('click', () => void refreshAccount());
  panel.addEventListener('toggle', syncCreditsVisibility);
  for (const id of ['elevenLabsTtsModel', 'model', 'speechEngine'])
    el(id).addEventListener('change', updateOptions);
  window.addEventListener('hlas:settings-visibility', syncCreditsVisibility);
  window.addEventListener('hlas:communication-language', updateOptions);
  updateOptions();
  syncCreditsVisibility();
})();
