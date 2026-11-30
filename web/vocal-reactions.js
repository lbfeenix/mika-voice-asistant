(() => {
  'use strict';
  const el = (id) => document.getElementById(id),
    status = el('vocalReactionStatus');
  if (!status) return;
  const t = (text) => window.HlasI18n?.t(text) || text;
  const speechEnabled = () => el('speechEnabled')?.checked !== false;
  const active = new Set([
    'queued',
    'waiting-voice',
    'reference',
    'loading',
    'converting',
    'publishing',
    'cancelling',
  ]);
  const messages = {
    queued: 'Preparing missing sounds can take several minutes. Conversion uses one CPU core.',
    'waiting-voice': 'Waiting for the selected voice to be ready…',
    reference: 'Preparing a short reference with the selected voice…',
    loading: 'Loading the sound converter on one CPU core…',
    converting: 'Preparing saved vocal reactions…',
    publishing: 'Finishing the saved sound set…',
    cancelling: 'Stopping preparation. A running TTS reference may need to finish first…',
    cancelled: 'Sound preparation was cancelled.',
    disabled: 'Automatic sound preparation is disabled.',
    superseded: 'Sound preparation was switched to another voice.',
  };
  const client = window.crypto.randomUUID();
  let voice = null,
    clips = [],
    error = '',
    loading = false,
    revision = 0,
    controller = null,
    timer = null,
    operation = null,
    ensuring = false,
    cancelRequested = false;
  const changed = () => window.dispatchEvent(new window.Event('hlas:vocal-reactions'));
  function render() {
    if (window.HlasSettings?.renderOutput)
      window.HlasSettings.renderOutput('vocalReactionStatus', paint);
    else paint();
  }
  function paint() {
    const phase = operation?.phase,
      busy = ensuring || active.has(phase);
    let message = error || operation?.message;
    if (!message)
      message = loading
        ? 'Loading saved vocal reactions…'
        : messages[phase] ||
          (clips.length
            ? clips.some((clip) => clip.unreviewed)
              ? 'Automatically prepared sounds. Listen to check voice similarity.'
              : 'Ready to play saved sounds.'
            : voice
              ? 'No saved sounds for this voice.'
              : 'Select a voice to prepare saved sounds.');
    status.textContent =
      t(message) + (phase === 'converting' ? ` ${operation.completed}/${operation.total}` : '');
    status.classList.toggle('error', !!error || phase === 'error');
    const progress = el('vocalReactionProgress');
    if (progress) {
      progress.hidden = !busy;
      if (phase === 'converting') {
        progress.max = operation.total || 1;
        progress.value = operation.completed || 0;
      } else progress.removeAttribute('value');
    }
    if (el('vocalReactionCancel')) {
      el('vocalReactionCancel').hidden = !busy;
      el('vocalReactionCancel').disabled = phase === 'cancelling' || cancelRequested;
    }
    if (el('vocalReactionRetry'))
      el('vocalReactionRetry').hidden =
        !voice || busy || !['error', 'cancelled', 'superseded'].includes(phase);
  }
  async function post(action, body, signal) {
    const token =
      window.HlasSettings?.csrf || (await (await fetch('/api/app', { signal })).json()).csrf;
    const response = await fetch('/api/vocal-reactions/' + action, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', 'X-Local-Token': token },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      let result;
      try {
        result = await response.json();
      } catch {}
      throw new Error(
        result?.error || 'Could not start vocal reaction preparation. Restart the updated server.',
      );
    }
    return (await response.json()).operation;
  }
  async function catalog(run) {
    const response = await fetch('/api/vocal-reactions?' + new URLSearchParams({ voice }), {
      signal: controller.signal,
    });
    if (!response.ok)
      throw new Error('Could not load saved vocal reactions. Restart the updated server.');
    const result = await response.json();
    if (run !== revision) return;
    clips = result.voice === voice && Array.isArray(result.clips) ? result.clips : [];
    changed();
  }
  function schedule(run) {
    window.clearTimeout(timer);
    if (run === revision && active.has(operation?.phase))
      timer = window.setTimeout(() => poll(run), 2000);
  }
  async function poll(run) {
    try {
      const response = await fetch('/api/vocal-reactions/preparation', {
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('Could not read sound preparation progress.');
      const result = (await response.json()).operation;
      if (run !== revision) return;
      operation = result.voice === voice ? result : { phase: 'superseded' };
      if (operation.phase === 'ready') await catalog(run);
    } catch (caught) {
      if (run === revision && caught.name !== 'AbortError') {
        error = caught.message;
        operation = { phase: 'error' };
      }
    } finally {
      if (run === revision) {
        render();
        schedule(run);
      }
    }
  }
  async function cancel() {
    cancelRequested = true;
    render();
    if (ensuring) return;
    const run = revision;
    try {
      const result = await post(
        'cancel',
        { voice, revision: operation?.revision },
        controller.signal,
      );
      if (run === revision) operation = result;
    } catch (caught) {
      if (run === revision && caught.name !== 'AbortError') error = caught.message;
    } finally {
      if (run === revision) {
        cancelRequested = false;
        render();
        schedule(run);
      }
    }
  }
  async function ensure(run, retry = false) {
    if (!speechEnabled()) return;
    ensuring = true;
    render();
    try {
      await window.HlasSettings?.beforeSend?.();
      if (run !== revision) return;
      const result = await post(
        'ensure',
        { voice, speed: Number(el('speechSpeed').value), retry, client, selection: run },
        controller.signal,
      );
      if (run !== revision) return;
      operation = result.voice === voice ? result : { phase: 'superseded' };
      if (operation.phase === 'ready' && !clips.length) await catalog(run);
    } catch (caught) {
      if (run === revision && caught.name !== 'AbortError') {
        error = caught.message;
        operation = { phase: 'error' };
      }
    } finally {
      if (run === revision) {
        ensuring = false;
        if (cancelRequested && active.has(operation?.phase)) void cancel();
        else {
          cancelRequested = false;
          render();
          schedule(run);
        }
      }
    }
  }
  async function load() {
    const run = ++revision;
    controller?.abort();
    controller = new AbortController();
    window.clearTimeout(timer);
    voice = el('speechVoice').value;
    clips = [];
    error = '';
    operation = null;
    cancelRequested = false;
    ensuring = false;
    loading = !!voice;
    render();
    changed();
    try {
      await window.HlasSettings?.beforeSend?.();
      if (run !== revision) return;
      if (voice) await catalog(run);
      if (run !== revision) return;
      loading = false;
      if (speechEnabled() && voice && !clips.length) operation = { phase: 'queued' };
      render();
      await ensure(run);
    } catch (caught) {
      if (run === revision && caught.name !== 'AbortError') {
        loading = false;
        error = caught.message;
        operation = { phase: 'error' };
        render();
        void ensure(run);
      }
    }
  }
  window.HlasVocalReactions = {
    clips: () => (voice === el('speechVoice').value ? clips.slice() : []),
  };
  window.HlasVocalReactions.prepare = () => {
    error = '';
    void ensure(revision, true);
  };
  el('vocalReactionCancel')?.addEventListener('click', () => void cancel());
  el('vocalReactionRetry')?.addEventListener('click', () => {
    error = '';
    void ensure(revision, true);
  });
  el('speechVoice').addEventListener('change', load);
  el('speechEnabled')?.addEventListener('change', load);
  el('assistantGender')?.addEventListener('change', load);
  el('speechSpeed')?.addEventListener('change', load);
  window.addEventListener('hlas:vocal-library-changed', load);
  window.addEventListener('hlas:speech-state', () => {
    if (voice !== el('speechVoice').value) void load();
    else render();
  });
  window.addEventListener('hlas:ui-language', render);
  window.addEventListener('hlas:communication-language', load);
  window.addEventListener('hlas:stop-all', () => {
    if (loading || ensuring) {
      cancelRequested = true;
      render();
    } else if (active.has(operation?.phase)) void cancel();
  });
  window.addEventListener('beforeunload', () => {
    controller?.abort();
    window.clearTimeout(timer);
  });
  void load();
})();
