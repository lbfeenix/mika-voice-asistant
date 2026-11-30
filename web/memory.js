(() => {
  'use strict';
  const el = (id) => document.getElementById(id),
    t = (text) => window.HlasI18n?.t(text) || text;
  let busy = false,
    working = false,
    sequence = 0,
    dirty = false,
    viewKey = '',
    memoryOffset = 0,
    moreMemories = false;
  const drafts = new Map();
  const norm = (text) => text.toLocaleLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');
  window.HlasMemory = {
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
      const events = window.HlasReactions?.library ?? settings.get('eventReactions');
      const memory = events?.filter(
        (item) => ['memory-save', 'memory-forget'].includes(item.event) && item.enabled,
      );
      return (memory || [])
        .flatMap((item) => item.phrases[language] || [])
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
    el('memoryStatus').textContent = text;
    el('memoryStatus').classList.toggle('error', error);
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
    el('previousMemories').disabled = busy || working || memoryOffset === 0;
    el('nextMemories').disabled = busy || working || !moreMemories;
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
  async function action(path, body) {
    working = true;
    controls();
    try {
      await window.HlasSettings.beforeSend();
      await api(path, body);
      if (body.id) drafts.delete(body.id);
      dirty = drafts.size > 0;
      await refresh();
      note('Memory changes saved.');
      return true;
    } catch (error) {
      note(error.message, true);
      return false;
    } finally {
      working = false;
      controls();
    }
  }
  async function refresh() {
    if (window.HlasSettings?.outputVisible?.('conversationMemory') === false) return;
    const selected = el('conversationPicker').value,
      request = ++sequence;
    if (!selected) return;
    try {
      const data = await api(
        '/api/chat/memory?id=' +
          encodeURIComponent(selected) +
          '&memory_offset=' +
          memoryOffset +
          '&q=' +
          encodeURIComponent(el('memorySearch').value),
      );
      if (request !== sequence || selected !== el('conversationPicker').value) return;
      if (window.HlasSettings?.outputVisible?.('conversationMemory') === false) return;
      const summary = data.summary;
      moreMemories = !!data.more_memories;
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
        const block = document.createElement('article'),
          label = document.createElement('p'),
          content = document.createElement('p');
        block.id = 'summary-source-' + source.id;
        block.className = 'memory-source';
        label.className = 'hint';
        label.textContent =
          '#' +
          source.id +
          ' · ' +
          t(source.role === 'user' ? 'You' : 'Assistant') +
          ' · ' +
          new Date(source.created_at).toLocaleString(window.HlasI18n?.locale);
        content.textContent = source.content;
        content.className = 'memory-content';
        block.append(label, content);
        sources.append(block);
      }
      const list = el('memoryItems');
      list.replaceChildren();
      dirty = drafts.size > 0;
      if (!data.memories.length) {
        const empty = document.createElement('p');
        empty.textContent = 'No saved memories.';
        list.append(empty);
      }
      for (const memory of data.memories) {
        const row = document.createElement('div');
        row.className = 'memory-entry';
        const input = document.createElement('textarea');
        input.value = drafts.get(memory.id) ?? memory.content;
        input.maxLength = 1000;
        input.rows = 2;
        input.addEventListener('input', () => {
          drafts.set(memory.id, input.value);
          dirty = true;
        });
        input.setAttribute('aria-label', t('Memory text'));
        const source = document.createElement('p');
        source.className = 'hint';
        source.setAttribute('data-i18n-ignore', '');
        source.textContent =
          t('Updated') + ': ' + new Date(memory.updated_at).toLocaleString(window.HlasI18n?.locale);
        if (memory.conversation_id && memory.message_id && !memory.source_deleted) {
          const link = document.createElement('button');
          link.type = 'button';
          link.className = 'text-button';
          link.textContent = t('Open source conversation');
          link.onclick = async () => {
            if (busy || working) return;
            window.dispatchEvent(new CustomEvent('hlas:conversation-changing'));
            if (await action('/api/chat/open', { id: memory.conversation_id })) {
              window.dispatchEvent(new Event('focus'));
            }
          };
          source.append(' · #' + memory.message_id + ' · ', link);
        } else
          source.append(
            ' · ' +
              t(
                memory.source_deleted
                  ? 'Source message deleted'
                  : 'Manual entry or source conversation deleted',
              ),
          );
        const save = document.createElement('button');
        save.type = 'button';
        save.className = 'secondary';
        save.textContent = 'Save memory';
        save.onclick = () =>
          action('/api/chat/memory/save', { id: memory.id, content: input.value });
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'text-button';
        remove.textContent = 'Delete memory';
        remove.onclick = () => {
          if (
            confirm(
              t(
                'Delete this saved memory? Existing messages, summaries, exports and backups are retained.',
              ),
            )
          )
            action('/api/chat/memory/delete', { id: memory.id });
        };
        row.append(input, source, save, remove);
        list.append(row);
      }
      note(
        'Deleting a memory does not remove information from original messages, summaries, exports or backups.',
      );
      controls();
    } catch (error) {
      note(error.message, true);
    }
  }
  el('refreshMemory').onclick = () => {
    if (!dirty || confirm(t('Discard unsaved memory edits and refresh?'))) {
      drafts.clear();
      dirty = false;
      refresh();
    }
  };
  el('searchMemories').onclick = () => {
    memoryOffset = 0;
    refresh();
  };
  el('previousMemories').onclick = () => {
    memoryOffset = Math.max(0, memoryOffset - 100);
    refresh();
  };
  el('nextMemories').onclick = () => {
    memoryOffset += 100;
    refresh();
  };
  el('addMemory').onclick = async () => {
    if (await action('/api/chat/memory/save', { content: el('newMemory').value }))
      el('newMemory').value = '';
  };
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
    if (el('conversationMemory').open && !working && !dirty) refresh();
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
      if (el('conversationMemory').open && !working && !dirty) refresh();
    }
  });
  window.addEventListener('hlas:summary-updated', (event) => {
    if (
      event.detail.id === el('conversationPicker').value &&
      el('conversationMemory').open &&
      !working &&
      !dirty
    )
      refresh();
  });
  window.addEventListener('hlas:ui-language', () => {
    if (el('conversationMemory').open && !dirty) refresh();
  });
  el('summaryEnabled').addEventListener('change', controls);
  controls();
})();
