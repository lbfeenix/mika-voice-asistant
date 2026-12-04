export function mountElevenLabsLimits(document, window) {
  const el = (id) => document.getElementById(id);
  const field = el('elevenLabsLimitText');
  if (!field) return;
  const setting = 'elevenLabsLimitsEnabled',
    eventId = 'elevenlabs-limit';
  const enabled = () => window.HlasSettings.get(setting) === true;
  const language = () => window.HlasSettings.get('communicationLanguage') || 'cs';
  const t = (text) => window.HlasI18n?.t(text) || text;
  const messages = {
    disabled: 'Monitoring is disabled.',
    connecting: 'Checking ElevenLabs credits…',
    'no-key': 'Set an ElevenLabs API key in voice settings first.',
    ready: 'ElevenLabs credit monitoring is up to date.',
    unavailable:
      'ElevenLabs credit monitoring is unavailable. Check the key and User Read permission.',
  };
  let state = 'disabled',
    controller,
    timer,
    save = Promise.resolve();
  const render = () =>
    (el('elevenLabsLimitStatus').textContent = t(messages[state] || messages.unavailable));
  function syncText() {
    const definition = window.HlasReactions?.definition(eventId);
    field.value = definition?.text[language()]?.[0] || '';
    field.disabled = !definition;
  }
  field.addEventListener('change', () => {
    const text = field.value,
      code = language();
    save = save.then(async () => {
      const output = el('elevenLabsLimitSaveStatus');
      try {
        if (!field.checkValidity()) throw Error('The warning text is too long.');
        window.HlasMessageFormat.parse(text);
        if (!(await window.HlasReactions.setLimitText(eventId, text, code)))
          throw Error('Could not save the warning text.');
        output.textContent = t('Reactions saved.');
      } catch (error) {
        output.textContent = t(error.message);
      }
    });
  });
  for (const name of ['hlas:communication-language', 'hlas:texts-updated', 'hlas:reactions-saved'])
    window.addEventListener(name, syncText);
  window.addEventListener('hlas:ui-language', render);

  function busy() {
    return (
      window.HlasSpeech?.busy ||
      window.HlasReactions?.busy ||
      window.HlasResources?.active ||
      window.HlasListener?.occupied
    );
  }

  async function speak(alert, signal) {
    const active = () => enabled() && !signal.aborted;
    while (active() && busy()) await new Promise((resolve) => window.setTimeout(resolve, 750));
    const definition = window.HlasReactions.definition(eventId);
    if (!active() || !definition?.enabled) return;
    const code = language(),
      number = new Intl.NumberFormat(code, { maximumFractionDigits: 1 });
    const variants = (definition.text[code] || []).map((text) =>
      window.HlasMessageFormat.format(text, {
        remaining: number.format(alert.remainingPercent),
        credits: number.format(alert.remaining),
        reset: new Intl.DateTimeFormat(code, { dateStyle: 'short', timeStyle: 'short' }).format(
          new Date(alert.resetsAt * 1000),
        ),
      }),
    );
    await window.HlasReactions.run(eventId, {
      literalText: true,
      definition: { ...definition, text: { cs: [], en: [], [code]: variants } },
      valid: active,
    }).done;
  }
  async function poll(signal) {
    if (signal.aborted || !enabled()) return;
    let delay = 0;
    try {
      const response = await window.fetch('/api/elevenlabs-limits/events?wait=1', {
        headers: { 'X-Local-Token': window.HlasSettings.csrf },
        signal,
      });
      if (!response.ok) throw Error('Could not read ElevenLabs credits.');
      const snapshot = await response.json();
      if (signal.aborted) return;
      state = snapshot.state;
      render();
      window.HlasElevenLabs?.showMonitoredBalance(snapshot.credits);
      for (const alert of snapshot.events || []) {
        if (alert.event === eventId) await speak(alert, signal);
      }
      if (!snapshot.enabled) delay = 2000;
    } catch {
      if (signal.aborted) return;
      state = 'unavailable';
      render();
      delay = 5000;
    }
    if (!signal.aborted && enabled()) timer = window.setTimeout(() => poll(signal), delay);
  }

  function stop() {
    controller?.abort();
    window.clearTimeout(timer);
  }
  async function start() {
    stop();
    state = enabled() ? 'connecting' : 'disabled';
    render();
    if (!enabled()) return;
    const { signal } = (controller = new window.AbortController());
    await window.HlasSettings.beforeSend().catch(() => {});
    void poll(signal);
  }
  el(setting).addEventListener('change', start);
  window.addEventListener('pagehide', stop);
  syncText();
  void start();
}

if (typeof window !== 'undefined') mountElevenLabsLimits(document, window);
