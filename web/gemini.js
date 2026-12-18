(() => {
  'use strict';
  const el = (id) => document.getElementById(id);
  const t = (message) => window.HlasI18n?.t(message) ?? message;
  const panel = el('geminiSettings'),
    integrations = el('integrationsSettings'),
    key = el('geminiKey'),
    freeTier = el('geminiFreeTier'),
    save = el('geminiSaveKey'),
    remove = el('geminiRemoveKey'),
    status = el('geminiKeyStatus');

  async function request(action, fields = {}) {
    await window.HlasSettings.ready;
    if (!window.HlasSettings.featureEnabled?.('geminiTts'))
      throw new Error(t('Gemini is temporarily disabled for legal reasons.'));
    const response = await fetch('/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Local-Token': window.HlasSettings.csrf },
      body: JSON.stringify({ action, ...fields }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Gemini request failed.');
    return data;
  }

  function showKey({ configured }) {
    key.placeholder = configured ? '••••••••' : '';
    status.textContent = t(configured ? 'Gemini API key saved.' : 'Gemini API key required.');
    remove.disabled = !configured;
  }

  async function refreshKey() {
    save.disabled = true;
    remove.disabled = true;
    try {
      showKey(await request('status'));
    } catch (error) {
      status.textContent = t(error.message);
    } finally {
      save.disabled = false;
    }
  }

  async function changeKey(value) {
    save.disabled = true;
    const wasSaved = !remove.disabled;
    remove.disabled = true;
    try {
      const result = await request('key', { key: value, freeTier: freeTier.checked });
      key.value = '';
      freeTier.checked = false;
      showKey(result);
      window.dispatchEvent(new Event('hlas:gemini-key'));
    } catch (error) {
      remove.disabled = !wasSaved;
      status.textContent = t(error.message);
    } finally {
      save.disabled = false;
    }
  }

  window.HlasGemini = { request };
  if (!window.HlasSettings.featureEnabled?.('geminiTts')) return;
  el('geminiSettingsOpen').addEventListener('click', () => {
    el(integrations.getAttribute('aria-labelledby'))?.click();
    panel.open = true;
    key.focus({ preventScroll: true });
  });
  save.addEventListener('click', () => {
    if (key.value.trim()) void changeKey(key.value.trim());
  });
  remove.addEventListener('click', () => void changeKey(''));
  void refreshKey();
})();
