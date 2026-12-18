(() => {
  'use strict';
  const states = new Map();
  const setSpeakerVoicePhase = initSpeaker();
  const messages = {
    recognition: {
      loading: 'Loading speech recognition… Please wait before giving a voice command.',
      error: 'Speech recognition could not be prepared. Check the voice settings and installation.',
      keyRequired: 'Set an ElevenLabs API key in voice settings first.',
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
    const compare = window.HlasNameOrder?.() ?? new Intl.Collator().compare;
    const pending = [...states]
      .filter(([kind, phase]) => messages[kind]?.[phase])
      .sort(([left], [right]) => compare(left, right));
    const t = (text) => window.HlasI18n?.t(text) || text;
    banner.hidden = paused || !pending.length;
    banner.textContent = pending.map(([kind, phase]) => t(messages[kind][phase])).join(' ');
    const failed = pending.find(([, phase]) => phase === 'error' || phase === 'keyRequired');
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
    banner.classList.toggle('error', !!failed);
  }
  window.HlasVoiceReadiness = {
    get recognitionPhase() {
      return states.get('recognition');
    },
    get readyForBriefing() {
      return (
        states.get('speech') === 'ready' &&
        (!document.getElementById('recognitionEnabled')?.checked ||
          states.get('recognition') === 'ready')
      );
    },
    set(kind, phase) {
      states.set(kind, phase);
      render();
      if (kind === 'speech') setSpeakerVoicePhase?.(phase);
      window.dispatchEvent(new CustomEvent('hlas:voice-readiness'));
    },
  };
  window.addEventListener('hlas:ui-language', render);
  window.addEventListener('hlas:resource-state', () => {
    if (window.HlasResources?.active) states.clear();
    render();
  });

  function initSpeaker() {
    const button = document.getElementById('toggleMikaSound');
    if (!button) return;
    // WAVs, streamed XTTS and saved vocal sounds all use speechPlayer.
    const players = ['speechPlayer', 'playback'].map((id) => document.getElementById(id));
    const savedPlayerStates = new Map();
    let voicePhase = 'loading',
      voicePrepared = false,
      muted = false,
      playing = false;

    function render() {
      const preparing = !voicePrepared;
      button.dataset.state = muted
        ? 'muted'
        : preparing
          ? 'preparing'
          : playing
            ? 'speaking'
            : 'on';
      button.setAttribute('aria-pressed', String(muted));
      const label = muted
        ? 'Unmute sound'
        : preparing
          ? voicePhase === 'loading'
            ? 'Preparing the voice'
            : 'Voice unavailable'
          : 'Mute sound';
      const t = (text) => window.HlasI18n?.t(text) || text;
      button.setAttribute('aria-label', t(label));
      button.title = t(label);
    }

    function updatePlayback() {
      playing = players.some((player) => !player.paused && !player.ended);
      render();
    }

    for (const player of players)
      for (const event of ['playing', 'pause', 'ended', 'emptied', 'error'])
        player.addEventListener(event, updatePlayback);

    button.addEventListener('click', () => {
      muted = !muted;
      for (const player of players) {
        if (muted) {
          savedPlayerStates.set(player, { muted: player.muted, controls: player.controls });
          player.muted = true;
          // Native controls include an independent mute switch.
          player.controls = false;
        } else {
          const state = savedPlayerStates.get(player);
          player.muted = state.muted;
          player.controls = state.controls;
          savedPlayerStates.delete(player);
        }
      }
      render();
      window.dispatchEvent(new CustomEvent('hlas:speaker-mute', { detail: { muted } }));
    });
    window.addEventListener('hlas:ui-language', render);
    // The browser's default output is usable even when it hides output devices.
    render();
    return (phase) => {
      voicePhase = phase;
      if (phase === 'ready' || phase === 'disabled') voicePrepared = true;
      render();
    };
  }
})();
