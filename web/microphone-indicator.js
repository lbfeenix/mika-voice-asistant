(() => {
  'use strict';
  const indicator = document.getElementById('startConversation');
  if (!indicator) return;
  const countdown = document.getElementById('microphoneCountdown');
  const tooltip = document.getElementById('microphoneTooltip');
  const labels = {
    off: 'Voice listening is off',
    unavailable: 'No microphone is selected or available',
    connecting: 'Connecting microphone',
    standby: 'Waiting for an addressed question',
    listening: 'Conversation active; listening for speech',
    recording: 'Recording your question',
    transcribing: 'Transcribing and listening for continuation',
    paused: 'Microphone capture is paused during the reply',
    warning: 'Recording is approaching the time limit',
    limit: 'Recording limit reached. The question will not be sent automatically.',
    error: 'Microphone or transcription error. See the status message.',
  };
  let current = { state: 'off', seconds: 0, limit: 55 },
    microphoneAvailable = true,
    alert = null,
    timer = null;
  const t = (text) => window.HlasI18n?.t(text) || text;
  function render() {
    const active = microphoneAvailable && ['recording', 'transcribing'].includes(current.state);
    const warning = active && current.seconds >= 45;
    const state = microphoneAvailable
      ? alert || (warning ? 'warning' : current.state)
      : 'unavailable';
    const waitingForSilence = state === 'standby' && current.waitingForSilence;
    let text = t(waitingForSilence ? 'Waiting for quiet' : labels[state]);
    if (active && !alert)
      text +=
        ' · ' +
        t('Recorded {0} / {1} s').replace('{0}', current.seconds).replace('{1}', current.limit);
    indicator.dataset.state = state;
    const action = t(
      document.getElementById('continuousListen').checked
        ? 'Turn listening off'
        : 'Turn listening on',
    );
    tooltip.textContent = action + ' · ' + text;
    window.dispatchEvent(
      new CustomEvent('hlas:microphone-indication', { detail: { state, text, waitingForSilence } }),
    );
    countdown.hidden = !warning || !!alert;
    countdown.textContent = countdown.hidden
      ? ''
      : Math.max(0, current.limit - current.seconds) + ' s';
  }
  window.addEventListener('hlas:microphone-state', (event) => {
    current = event.detail;
    if (current.alert) {
      alert = current.alert;
      clearTimeout(timer);
      timer = setTimeout(() => {
        alert = null;
        render();
      }, 5000);
    } else if (current.state === 'off' || current.state === 'connecting') {
      clearTimeout(timer);
      alert = null;
    }
    render();
  });
  window.addEventListener('hlas:ui-language', render);
  document.getElementById('continuousListen').addEventListener('change', render);
  window.addEventListener('hlas:listener-start', render);
  window.addEventListener('hlas:listener-stop', render);
  window.addEventListener('hlas:microphone-availability', (event) => {
    if (microphoneAvailable === event.detail.available) return;
    microphoneAvailable = event.detail.available;
    clearTimeout(timer);
    alert = null;
    render();
  });
  render();
})();
