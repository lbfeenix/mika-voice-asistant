(() => {
  'use strict';
  const el = (id) => document.getElementById(id),
    settings = window.HlasSettings,
    start = el('regenerateLanguages'),
    cancel = el('cancelLanguageGeneration'),
    undo = el('undoLanguageGeneration'),
    progress = el('languageGenerationProgress'),
    status = el('languageGenerationStatus'),
    t = (text) => window.HlasI18n?.t(text) ?? text;
  if (!start) return;
  const llmDisabled = () => el('llmEnabled')?.checked === false;
  for (const node of document.querySelectorAll('[data-template-help]'))
    node.textContent = t(node.textContent.replace(/\s+/gu, ' ').trim());
  let polling = null,
    running = false,
    refreshing = false,
    lastPhase = null,
    submitting = false;
  const textEditors = [
    'assistantAddress',
    'editRemark',
    'jarvisSettingsFields',
    'newReaction',
    'reactionItems',
    'remarkEditor',
    'removeRemark',
  ];
  const note = (text, error = false) => {
    status.textContent = t(text);
    status.classList.toggle('error', error);
  };
  async function request(body) {
    const response = await fetch(
      '/api/settings/translation',
      body
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Local-Token': settings.csrf },
            body: JSON.stringify(body),
          }
        : {},
    );
    const result = await response.json();
    if (!response.ok) throw Error(result.error || 'Translation failed.');
    return result;
  }
  function lockEditors(locked) {
    for (const id of textEditors) if (el(id)) el(id).inert = locked;
  }
  function checkDrafts() {
    if (['newRemarkCs', 'newRemarkEn'].some((id) => el(id)?.value.trim()))
      throw Error('Save or cancel the remark draft before generating languages.');
    for (const node of document.querySelectorAll('[data-message-template]'))
      for (const line of node.value.split(/\r?\n/u)) window.HlasMessageFormat.parse(line);
  }
  function scope() {
    const source = el('communicationLanguage').value,
      texts = [
        ...settings
          .get('eventReactions')
          .flatMap((item) => [...item.phrases[source], ...item.text[source]]),
        ...settings.get('remarkLibrary').map((item) => item.text[source]),
        ...settings.get('jarvisMotionReplies' + (source === 'cs' ? 'Cs' : 'En')).split(/\r?\n/u),
        settings.get('assistantAddress'),
      ].filter((text) => text.trim()),
      characters = texts.reduce((sum, text) => sum + text.length, 0);
    return t(`Source texts: ${texts.length}. Characters: ${characters}.`);
  }
  function schedule() {
    window.clearTimeout(polling);
    if (running || refreshing) polling = window.setTimeout(poll, 1000);
  }
  async function display(state) {
    running = state.phase === 'running';
    refreshing = state.phase !== lastPhase && ['completed', 'restored'].includes(state.phase);
    start.disabled = llmDisabled() || running || submitting || refreshing;
    cancel.hidden = !running;
    undo.disabled = running || refreshing || !state.canUndo;
    progress.hidden = !running;
    start.setAttribute('aria-busy', String(running));
    progress.max = Math.max(1, state.total);
    progress.value = state.completed;
    lockEditors(running || refreshing);
    if (running && state.stage === 'repairing') note('Resolving conflicting trigger phrases…');
    else if (
      running &&
      (['checking', 'saving'].includes(state.stage) || state.completed >= state.total)
    )
      note('Checking and saving language templates…');
    else if (running) note(`Preparing language templates: ${state.completed} / ${state.total}.`);
    else if (state.phase === 'error') {
      note(state.error, true);
      if (state.conflicts?.length) {
        const locale = window.HlasI18n?.locale || 'en-US';
        const compare = window.HlasNameOrder?.(locale) ?? new Intl.Collator(locale).compare;
        const ids = new Set(state.conflicts.flatMap((conflict) => conflict.eventIds)),
          reactions = window.HlasReactions,
          labels = [...ids]
            .map((id) => {
              const item = reactions?.library.find((item) => item.id === id);
              return { label: item ? reactions.label(item) : id, custom: item?.event === 'custom' };
            })
            .sort((a, b) => Number(a.custom) - Number(b.custom) || compare(a.label, b.label))
            .map((item) => item.label);
        status.textContent += ' ' + t('Conflicting events: {0}.').replace('{0}', labels.join(', '));
      }
    } else if (state.phase === 'cancelled')
      note('Generation cancelled. Saved texts are unchanged.');
    else if (state.phase === 'completed') note('Other languages regenerated.');
    else if (state.phase === 'restored') note('Previous texts restored.');
    else note(scope());
    if (refreshing) await settings.reloadTexts();
    refreshing = false;
    lockEditors(running);
    start.disabled = llmDisabled() || running || submitting;
    undo.disabled = running || !state.canUndo;
    lastPhase = state.phase;
    if (state.resumedItems)
      status.textContent +=
        ' ' + t('Reused completed items: {0}.').replace('{0}', String(state.resumedItems));
    if (state.phase === 'completed' && state.mergedPhrases)
      status.textContent +=
        ' ' +
        t('Merged equivalent command variants: {0}.').replace('{0}', String(state.mergedPhrases));
    if (!running && state.usage?.length) {
      const tokens = state.usage.reduce((sum, usage) => sum + (usage?.total_tokens || 0), 0);
      if (tokens) status.textContent += ' ' + t(`Reported token usage: ${tokens}.`);
    }
    schedule();
  }
  async function poll() {
    try {
      await display(await request());
    } catch (error) {
      note(error.message, true);
      schedule();
    }
  }
  start.onclick = async () => {
    if (llmDisabled() || submitting || running || refreshing) return;
    submitting = true;
    start.disabled = true;
    lockEditors(true);
    try {
      // Do not submit unsaved or invalid editor drafts as if they were saved content.
      checkDrafts();
      await window.HlasReactions?.flush();
      await settings.beforeSend();
      if (window.HlasLLM && !window.HlasLLM.ready())
        throw new Error('Select an available AI model first.');
      const source = el('communicationLanguage').value;
      const selection = window.HlasLLM?.requestModel() || { model: el('chatModel').value };
      running = true;
      await display(await request({ action: 'start', source, ...selection }));
    } catch (error) {
      note(error.message, true);
      if (running || refreshing) schedule();
    } finally {
      submitting = false;
      start.disabled = llmDisabled() || running || refreshing;
      lockEditors(running || refreshing);
    }
  };
  el('llmEnabled')?.addEventListener('change', () => {
    start.disabled = llmDisabled() || running || submitting || refreshing;
  });
  cancel.onclick = async () => {
    try {
      await display(await request({ action: 'cancel' }));
    } catch (error) {
      note(error.message, true);
    }
  };
  undo.onclick = async () => {
    undo.disabled = true;
    lockEditors(true);
    try {
      checkDrafts();
      await window.HlasReactions?.flush();
      await settings.beforeSend();
      await display(await request({ action: 'undo' }));
    } catch (error) {
      note(error.message, true);
      undo.disabled = false;
    } finally {
      lockEditors(running || refreshing);
    }
  };
  function jarvisLanguage() {
    for (const [code, id] of [
      ['cs', 'jarvisMotionRepliesCs'],
      ['en', 'jarvisMotionRepliesEn'],
    ]) {
      const node = el(id);
      node.hidden = code !== el('communicationLanguage').value;
      node.previousElementSibling.hidden = node.hidden;
      node.dispatchEvent(new Event('hlas:template-update'));
    }
  }
  for (const id of ['jarvisMotionRepliesCs', 'jarvisMotionRepliesEn'])
    window.HlasMessageFormat?.bindEditor(el(id));
  window.addEventListener('hlas:communication-language', jarvisLanguage);
  window.addEventListener('hlas:communication-language', () => {
    if (!running) note(scope());
  });
  window.addEventListener('hlas:texts-updated', jarvisLanguage);
  window.addEventListener('pagehide', () => window.clearTimeout(polling));
  jarvisLanguage();
  void poll();
})();
