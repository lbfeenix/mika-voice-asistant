export function mountCodexLimits(document, window) {
  const el = (id) => document.getElementById(id),
    field = el('codexLimitText');
  if (!field) return;
  const t = (text) => window.HlasI18n?.t(text) || text,
    language = () => window.HlasSettings.get('communicationLanguage') || 'cs',
    label = (key) => (key === 'primary' ? 'Five-hour limit' : 'Weekly limit'),
    translateSpeech = (text) =>
      window.HlasI18n?.[language() === 'cs' ? 'czech' : 'english'](text) || text,
    date = (stamp, code) =>
      new Intl.DateTimeFormat(code, { dateStyle: 'short', timeStyle: 'short' }).format(
        new Date(stamp * 1000),
      );
  let disposed = false,
    timer,
    controller,
    state = { state: 'disabled', windows: {} },
    chain = Promise.resolve();
  function syncText() {
    const definition = window.HlasReactions?.definition('codex-limit');
    // Other event editors may contain several alternatives; leave them intact until edited here.
    field.value = definition?.text[language()]?.[0] || '';
    field.disabled = !definition;
  }
  function render() {
    const messages = {
      disabled: 'Monitoring is disabled.',
      connecting: 'Connecting to Codex CLI…',
      ready: 'Codex limits are up to date.',
      unavailable:
        'Codex limits are unavailable. Check the CLI installation and its ChatGPT sign-in. Retrying automatically.',
    };
    const code = window.HlasSettings.get('uiLanguage') || 'cs';
    el('codexLimitStatus').textContent = t(messages[state.state] || messages.unavailable);
    el('codexLimitWindows').replaceChildren();
    for (const key of ['primary', 'secondary']) {
      const row = document.createElement('p'),
        quota = state.windows?.[key];
      row.textContent = `${t(label(key))}: ${
        quota
          ? `${t('Used')}: ${quota.usedPercent} % · ${t('Remaining')}: ${quota.remainingPercent} % · ${t('Resets')}: ${date(quota.resetsAt, code)}`
          : t('Unavailable')
      }`;
      el('codexLimitWindows').append(row);
    }
    const row = document.createElement('p');
    const credits = state.credits;
    let balance = t('Unavailable');
    if (credits?.unlimited) {
      balance = t('Unlimited');
    } else if (credits?.balance != null) {
      balance = new Intl.NumberFormat(code, { maximumFractionDigits: 2 }).format(credits.balance);
    }
    row.textContent = `${t('Remaining credits')}: ${balance}`;
    el('codexLimitWindows').append(row);
  }
  field.addEventListener('change', () => {
    const text = field.value,
      code = language();
    chain = chain
      .catch(() => {})
      .then(async () => {
        try {
          if (!field.checkValidity()) throw Error('The warning text is too long.');
          window.HlasMessageFormat.parse(text);
          if (!(await window.HlasReactions.setCodexLimitText(text, code)))
            throw Error('Could not save the warning text.');
          el('codexLimitSaveStatus').textContent = t('Reactions saved.');
        } catch (error) {
          el('codexLimitSaveStatus').textContent = t(error.message);
        }
      });
  });
  for (const name of ['hlas:communication-language', 'hlas:texts-updated', 'hlas:reactions-saved'])
    window.addEventListener(name, syncText);
  window.addEventListener('hlas:ui-language', render);
  async function poll() {
    if (disposed) return;
    controller = new window.AbortController();
    let delay = 0;
    try {
      const response = await window.fetch('/api/codex-limits/events?wait=1', {
        headers: { 'X-Local-Token': window.HlasSettings.csrf },
        signal: controller.signal,
      });
      if (!response.ok) throw Error('Could not read Codex limits.');
      state = await response.json();
      render();
      // Deliver two independent windows sequentially through the normal event runner.
      for (const event of state.events || []) {
        if (disposed || !window.HlasSettings.get('codexLimitsEnabled')) break;
        if (event.event !== 'codex-limit' || !['primary', 'secondary'].includes(event.window))
          continue;
        const definition = window.HlasReactions.definition('codex-limit');
        if (!definition?.enabled) continue;
        const code = language(),
          variants = (definition.text[code] || []).map((text) =>
            window.HlasMessageFormat.format(text, {
              limit: translateSpeech(label(event.window)),
              remaining: new Intl.NumberFormat(code, { maximumFractionDigits: 1 }).format(
                event.remainingPercent,
              ),
              reset: date(event.resetsAt, code),
            }),
          );
        const ticket = window.HlasReactions.run('codex-limit', {
          literalText: true,
          definition: { ...definition, text: { cs: [], en: [], [code]: variants } },
          valid: () => !disposed && window.HlasSettings.get('codexLimitsEnabled'),
        });
        await ticket.done;
      }
      if (!state.enabled) delay = 2000;
    } catch {
      if (!disposed) {
        state = { state: 'unavailable', windows: {} };
        render();
      }
      delay = 5000;
    } finally {
      if (!disposed) timer = window.setTimeout(poll, delay);
    }
  }
  window.addEventListener('pagehide', () => {
    disposed = true;
    window.clearTimeout(timer);
    controller?.abort();
  });
  syncText();
  render();
  poll();
}

if (typeof window !== 'undefined') mountCodexLimits(document, window);
