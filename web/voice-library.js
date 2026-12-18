(() => {
  'use strict';
  const el = (id) => document.getElementById(id),
    t = (text) => window.HlasI18n?.t(text) || text;
  let data = { voices: [], operation: { phase: 'idle' } },
    working = false,
    speechBusy = false,
    timer = null,
    disposed = false,
    localError = '';
  const jobs = new Map();
  const selected = () => data.voices.find((voice) => voice.id === el('speechVoice').value);
  const fingerprint = () =>
    JSON.stringify(data.voices.map((voice) => [voice.id, voice.installed, voice.selectable]));
  const bytes = (value) =>
    value >= 1e9 ? (value / 1e9).toFixed(2) + ' GB' : (value / 1e6).toFixed(1) + ' MB';
  const note = (message, error = false) => {
    el('voiceCacheStatus').textContent = message;
    el('voiceCacheStatus').className = error ? 'hint error' : 'hint';
  };
  const active = () => ['downloading', 'cleaning'].includes(data.operation.phase);
  function render() {
    if (window.HlasSettings?.renderOutput)
      window.HlasSettings.renderOutput('voiceCacheStatus', paint);
    else paint();
  }
  function paint() {
    const operation = data.operation,
      item = selected(),
      progress = el('voiceCacheProgress');
    el('voiceCacheClean').disabled = working || speechBusy || active() || jobs.size > 0;
    el('voiceCacheRetry').hidden =
      !item || (!localError && operation.phase !== 'error') || !!item.installed;
    el('voiceCacheRetry').disabled = working || active();
    progress.hidden = operation.phase !== 'downloading';
    if (operation.total) {
      progress.max = operation.total;
      progress.value = operation.received || 0;
    } else progress.removeAttribute('value');
    const voice = data.voices.find((voice) => voice.id === operation.voice_id);
    const suffix =
      operation.phase === 'downloading'
        ? (voice ? ' ' + voice.name : '') +
          (operation.total
            ? ' · ' + bytes(operation.received || 0) + ' / ' + bytes(operation.total)
            : '')
        : '';
    note(
      localError || t(operation.message || '') + suffix,
      !!localError || operation.phase === 'error',
    );
    const terms = el('voiceCacheLicense');
    terms.hidden = !item?.model_card_url;
    if (item?.model_card_url) terms.href = item.model_card_url;
  }
  function apply(result) {
    const before = fingerprint();
    data = result;
    localError = '';
    render();
    if (before !== fingerprint()) window.HlasSpeech?.reloadVoices(false);
    schedule();
  }
  async function request(path, body) {
    const response = await fetch(
      path,
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Local-Token': window.HlasSettings.csrf,
            },
            body: JSON.stringify(body),
          },
    );
    const result = await response.json();
    if (!response.ok)
      throw Object.assign(new Error(result.error || 'Could not update the voice cache.'), {
        status: response.status,
      });
    return result;
  }
  function schedule() {
    clearTimeout(timer);
    timer = null;
    if (!disposed && active() && !jobs.size) timer = setTimeout(refresh, 700);
  }
  async function refresh() {
    if (disposed || working) return;
    try {
      apply(await request('/api/speech/cache'));
    } catch (error) {
      localError = error.message;
      render();
    }
  }
  const stopped = () => Object.assign(new Error('Speech was stopped.'), { name: 'AbortError' });
  function cancellable(promise, signal) {
    if (!signal) return promise;
    if (signal.aborted) return Promise.reject(stopped());
    return new Promise((resolve, reject) => {
      const abort = () => reject(stopped());
      signal.addEventListener('abort', abort, { once: true });
      promise.then(
        (value) => {
          signal.removeEventListener('abort', abort);
          resolve(value);
        },
        (error) => {
          signal.removeEventListener('abort', abort);
          reject(error);
        },
      );
    });
  }
  async function prepare(identifier) {
    const key = identifier.startsWith('xtts:') ? 'xtts' : identifier;
    let started = false;
    async function begin() {
      try {
        apply(await request('/api/speech/ensure', { id: identifier }));
        started = true;
      } catch (error) {
        if (error.status !== 409) throw error;
      }
    }
    await begin();
    while (!disposed) {
      if (data.voices.find((voice) => voice.id === identifier)?.installed) return;
      if (started && data.operation.phase === 'error' && data.operation.cache_key === key)
        throw new Error(data.operation.message);
      if (!active()) await begin();
      await new Promise((resolve) => setTimeout(resolve, 700));
      apply(await request('/api/speech/cache'));
    }
    throw stopped();
  }
  function ensureReady(identifier, signal) {
    if (signal?.aborted) return Promise.reject(stopped());
    if (data.voices.find((voice) => voice.id === identifier)?.installed) return Promise.resolve();
    if (!jobs.has(identifier)) {
      const promise = prepare(identifier)
        .catch((error) => {
          if (error.name !== 'AbortError') localError = error.message;
          throw error;
        })
        .finally(() => {
          jobs.delete(identifier);
          render();
          schedule();
        });
      jobs.set(identifier, promise);
      render();
    }
    return cancellable(jobs.get(identifier), signal);
  }
  el('voiceCacheClean').onclick = async () => {
    if (working || speechBusy || active() || jobs.size) return;
    working = true;
    render();
    try {
      await window.HlasSettings.beforeSend?.();
      apply(await request('/api/speech/clean', { id: el('speechVoice').value }));
      window.HlasSettings.notify?.('Unused voice models removed.');
    } catch (error) {
      localError = error.message;
    } finally {
      working = false;
      render();
    }
  };
  el('voiceCacheRetry').onclick = () =>
    ensureReady(el('speechVoice').value).catch((error) => note(error.message, true));
  el('speechVoice').addEventListener('change', render);
  window.addEventListener('hlas:voice-list', render);
  window.addEventListener('hlas:ui-language', render);
  window.addEventListener('hlas:speech-state', (event) => {
    speechBusy = !!event.detail.busy;
    render();
  });
  window.addEventListener('focus', refresh);
  window.addEventListener('beforeunload', () => {
    disposed = true;
    clearTimeout(timer);
  });
  window.HlasVoiceCache = { ensureReady, refresh };
  refresh();
})();
