(() => {
  'use strict';
  const cloneTemplate = (id) =>
    document.getElementById(id).content.firstElementChild.cloneNode(true);

  const el = (id) => document.getElementById(id),
    t = (text) => window.HlasI18n?.t(text) || text;
  let busy = false,
    working = false,
    sequence = 0,
    viewKey = '';
  let commands = {};
  const norm = (text) => text.toLocaleLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');
  window.HlasMemory = {
    setCommands(value) {
      if (value) commands = value;
    },
    phrases(kind, language) {
      return commands[kind]?.[language] || [];
    },
    isCommand(question) {
      const settings = window.HlasSettings;
      if (!settings) return false;
      let text = question.trim();
      const language = settings.get('communicationLanguage') || 'cs';
      const addresses = [
        settings.get('assistantAddress'),
        settings.get('languageProfiles')?.[language]?.assistantAddress,
      ]
        .filter(Boolean)
        .sort((a, b) => b.length - a.length);
      for (const address of addresses)
        if (norm(text).startsWith(norm(address)) && /^[\s,:!]/u.test(text.slice(address.length))) {
          text = text.slice(address.length).replace(/^[\s,:!]+/u, '');
          break;
        }
      return Object.values(commands)
        .flatMap((item) => item[language] || [])
        .map((phrase) => window.HlasMessageFormat?.format(phrase) ?? phrase)
        .some(
          (phrase) =>
            norm(text).startsWith(norm(phrase)) &&
            /^[\s,:]/u.test(text.slice(phrase.length)) &&
            text.slice(phrase.length).replace(/^[\s,:]+/u, '').length > 0,
        );
    },
  };
  const note = (text, error = false) => {
    el('summaryStatus').textContent = t(text);
    el('summaryStatus').classList.toggle('error', error);
  };
  function controls() {
    for (const button of el('conversationMemory').querySelectorAll('button'))
      button.disabled = busy || working;
    el('rebuildSummary').disabled =
      busy ||
      working ||
      !el('summaryEnabled').checked ||
      !(window.HlasLLM?.ready() ?? el('chatModel').value) ||
      !el('conversationPicker').value;
  }
  async function api(path, body) {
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
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'The request failed.');
    return data;
  }
  async function refresh() {
    if (window.HlasSettings?.outputVisible?.('conversationMemory') === false) return;
    const selected = el('conversationPicker').value,
      request = ++sequence;
    if (!selected) return;
    try {
      const data = await api(
        '/api/chat/memory?id=' + encodeURIComponent(selected) + '&summary_only=1',
      );
      if (request !== sequence || selected !== el('conversationPicker').value) return;
      if (window.HlasSettings?.outputVisible?.('conversationMemory') === false) return;
      const summary = data.summary;
      el('summaryContent').textContent =
        summary?.content ||
        t(
          'No summary yet. It is created after at least four older completed exchanges leave the recent context.',
        );
      el('summaryMetadata').textContent = summary
        ? new Date(summary.updated_at).toLocaleString(window.HlasI18n?.locale) +
          ' · ' +
          summary.model +
          ' · ' +
          summary.message_ids.length +
          ' ' +
          t('source messages')
        : '';
      const sources = el('summarySources');
      sources.replaceChildren();
      for (const source of data.sources) {
        const block = cloneTemplate('memorySourceTemplate'),
          label = block.querySelector('[data-memory-meta]'),
          content = block.querySelector('[data-memory-content]');
        block.id = 'summary-source-' + source.id;

        label.textContent =
          '#' +
          source.id +
          ' · ' +
          t(source.role === 'user' ? 'You' : 'Assistant') +
          ' · ' +
          new Date(source.created_at).toLocaleString(window.HlasI18n?.locale);
        content.textContent = source.content;

        sources.append(block);
      }
      note('');
      controls();
    } catch (error) {
      note(error.message, true);
    }
  }
  el('refreshConversationSummary').onclick = refresh;
  el('rebuildSummary').onclick = async () => {
    if (window.HlasLLM?.cloudModel() && !window.HlasLLM.confirmCloud()) return;
    working = true;
    controls();
    note('Rebuilding the summary…');
    try {
      await window.HlasSettings.beforeSend();
      await api('/api/chat/summary/rebuild', {
        id: el('conversationPicker').value,
        ...(window.HlasLLM?.requestModel() || { model: el('chatModel').value }),
      });
      await refresh();
    } catch (error) {
      note(error.message, true);
    } finally {
      working = false;
      controls();
    }
  };
  el('conversationMemory').addEventListener('toggle', () => {
    if (el('conversationMemory').open) refresh();
  });
  window.addEventListener('hlas:settings-visibility', () => {
    if (el('conversationMemory').open && !working) refresh();
  });
  el('conversationPicker').addEventListener('change', () => {
    sequence++;
    if (el('conversationMemory').open) refresh();
  });
  window.addEventListener('hlas:chat-state', (event) => {
    busy = event.detail.busy;
    controls();
  });
  window.addEventListener('hlas:chat-view', (event) => {
    const next = JSON.stringify(event.detail);
    if (next !== viewKey) {
      viewKey = next;
      if (el('conversationMemory').open && !working) refresh();
    }
  });
  window.addEventListener('hlas:summary-updated', (event) => {
    if (
      event.detail.id === el('conversationPicker').value &&
      el('conversationMemory').open &&
      !working
    )
      refresh();
  });
  window.addEventListener('hlas:ui-language', () => {
    if (el('conversationMemory').open && !working) refresh();
  });
  el('summaryEnabled').addEventListener('change', controls);
  controls();
})();
