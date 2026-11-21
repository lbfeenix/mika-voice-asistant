(() => {
  'use strict';
  const states = new Map();
  const messages = {
    recognition: {
      loading: 'Loading speech recognition… Please wait before giving a voice command.',
      error: 'Speech recognition could not be prepared. Check the voice settings and installation.',
      unavailable:
        'Speech recognition model is not cached. It will download on first transcription.',
    },
    speech: {
      loading: 'Preparing the voice… Spoken replies may be delayed. Please wait.',
      error: 'The voice could not be prepared. Check the voice settings and installation.',
    },
  };
  function render() {
    const banner = document.getElementById('voiceReadiness');
    if (!banner) return;
    const paused = window.HlasResources?.active;
    const pending = [...states]
      .filter(([kind, phase]) => messages[kind]?.[phase])
      .sort(([left], [right]) => left.localeCompare(right));
    const t = (text) => window.HlasI18n?.t(text) || text;
    banner.hidden = paused || !pending.length;
    banner.textContent = pending.map(([kind, phase]) => t(messages[kind][phase])).join(' ');
    const failed = pending.find(([, phase]) => phase === 'error');
    const loading = pending.filter(([, phase]) => phase === 'loading');
    banner.dataset.summary = failed
      ? failed[0] === 'recognition'
        ? 'Speech recognition unavailable'
        : 'Voice unavailable'
      : loading.length > 1
        ? 'Preparing voice features…'
        : loading.length
          ? loading[0][0] === 'recognition'
            ? 'Loading speech recognition…'
            : 'Preparing speech'
          : 'Speech recognition model is not downloaded';
    banner.dataset.loading = String(pending.some(([, phase]) => phase === 'loading'));
    banner.classList.toggle(
      'error',
      pending.some(([, phase]) => phase === 'error'),
    );
  }
  window.HlasVoiceReadiness = {
    set(kind, phase) {
      states.set(kind, phase);
      render();
    },
  };
  window.addEventListener('hlas:ui-language', render);
  window.addEventListener('hlas:resource-state', () => {
    if (window.HlasResources?.active) states.clear();
    render();
  });
})();
