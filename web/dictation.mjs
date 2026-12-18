export function mountDictation(document, window, popup) {
  const el = (id) => document.getElementById(id);
  const text = el('dictationText');
  let paused = false,
    previous = '',
    history = [];
  function remember() {
    history.push(previous);
    if (history.length > 100) history.shift();
    previous = text.value;
  }
  const tool = {
    label: 'Dictation',
    panel: 'dictationPanel',
    closeEvent: 'dictation-close',
    events: {
      'dictation-open': { open: true },
      'dictation-new': { action: 'clear' },
      'dictation-pause': { action: 'pause' },
      'dictation-read': { action: 'read', reactionBefore: true },
      'dictation-resume': { action: 'resume' },
      'dictation-close': { action: 'close' },
    },
    reset() {
      text.value = '';
      previous = '';
      history = [];
      paused = false;
    },
    state: () =>
      popup.reading ? 'Reading dictation' : paused ? 'Dictation paused' : 'Dictation active',
    available(action) {
      if (['copy', 'attach', 'read'].includes(action)) return !!text.value.trim();
      if (action === 'undo') return !!history.length;
      if (action === 'pause') return !paused;
      if (action === 'resume') return paused;
      return true;
    },
    append(value) {
      if (paused) return;
      text.value += (text.value && !/\s$/u.test(text.value) ? ' ' : '') + value.trim();
      remember();
      text.scrollTop = text.scrollHeight;
      popup.render();
    },
    async attach() {
      const question = el('question');
      const next = question.value + (question.value ? '\n\n' : '') + text.value;
      if (question.maxLength > 0 && next.length > question.maxLength)
        throw Error('The dictation exceeds the question length limit. Copy it instead.');
      question.value = next;
      question.dispatchEvent(new window.Event('input', { bubbles: true }));
      popup.status('Dictation added to the question. Nothing was sent.');
    },
    async copy() {
      try {
        if (window.MikaDesktop?.writeClipboard)
          await window.MikaDesktop.writeClipboard({ type: 'text', text: text.value });
        else await window.navigator.clipboard.writeText(text.value);
      } catch {
        text.focus();
        text.select();
        throw Error('Could not copy automatically. The text is selected; copy it manually.');
      }
      popup.status('Copied to clipboard.');
    },
    clear() {
      popup.discardAudio();
      text.value = '';
      remember();
    },
    close: () => popup.close(false),
    pause() {
      popup.discardAudio();
      paused = true;
    },
    resume() {
      popup.discardAudio();
      paused = false;
    },
    read: () => popup.read(text.value),
    undo() {
      text.value = history.pop();
      previous = text.value;
    },
    render() {
      el('dictationListeningHint').hidden = !!el('continuousListen')?.checked;
      el('dictationListeningHint').textContent =
        window.HlasI18n?.t(
          'Turn listening on with the microphone button above to dictate. You can also edit the text manually.',
        ) ||
        'Turn listening on with the microphone button above to dictate. You can also edit the text manually.';
      el('dictationPause').hidden = paused;
      el('dictationResume').hidden = !paused;
      el('dictationRead').disabled = !text.value.trim() || popup.reading;
    },
  };
  text.addEventListener('input', () => {
    remember();
    popup.render();
  });
  el('continuousListen')?.addEventListener('change', () => popup.render());
  for (const [id, event] of [
    ['dictationNew', 'dictation-new'],
    ['dictationPause', 'dictation-pause'],
    ['dictationRead', 'dictation-read'],
    ['dictationResume', 'dictation-resume'],
  ])
    el(id).addEventListener('click', () => void popup.perform(event));
  popup.register('dictation', tool);
  return tool;
}
