(() => {
  'use strict';
  const el = (id) => document.getElementById(id);
  let active = '',
    items = [],
    busy = false,
    working = false,
    key = '',
    refreshRequest = 0;
  window.HlasConversationLibrary = {
    title: (id) => items.find((item) => item.id === id)?.title,
  };
  el('libraryActions').prepend(el('newChat'));
  const note = (text, error = false) => {
    el('libraryStatus').textContent = text;
    el('libraryStatus').className = error ? 'hint error' : 'hint';
  };
  function controls() {
    const selected = el('conversationPicker').value,
      blocked = busy || working;
    el('conversationPicker').disabled = blocked;
    el('deleteConversation').disabled = blocked || !selected;
    el('renameConversation').disabled =
      blocked || !selected || !el('conversationTitle').value.trim();
    el('conversationTitle').disabled = blocked || !selected;
    for (const [id, format] of [
      ['exportConversationJson', 'json'],
      ['exportConversationMd', 'md'],
    ]) {
      el(id).hidden = !selected;
      el(id).href = `/api/chat/export?id=${encodeURIComponent(selected)}&format=${format}`;
    }
  }
  async function api(path, body) {
    const settings = await fetch('/api/settings');
    if (!settings.ok) throw new Error('Server unavailable.');
    const { csrf } = await settings.json();
    const response = await fetch(
      path,
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Local-Token': csrf },
            body: JSON.stringify(body),
          },
    );
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || 'The request failed.');
    return value;
  }
  function selected() {
    el('conversationTitle').value =
      items.find((c) => c.id === el('conversationPicker').value)?.title || '';
    controls();
  }
  async function refresh() {
    const request = ++refreshRequest;
    try {
      const result = await api('/api/chat/conversations');
      if (request !== refreshRequest) return;
      const previous = el('conversationPicker').value;
      const changed = active !== result.active;
      items = result.conversations;
      active = result.active;
      el('conversationPicker').replaceChildren();
      for (const item of items) {
        const date = new Date(item.updated_at).toLocaleDateString(
          window.HlasI18n?.locale || 'cs-CZ',
        );
        el('conversationPicker').add(
          new Option(
            `${item.title} · ${date} · ${window.HlasI18n?.t(item.message_count + ' messages') || item.message_count + ' messages'}`,
            item.id,
          ),
        );
      }
      el('conversationPicker').value =
        !changed && items.some((c) => c.id === previous) ? previous : active;
      selected();
      note(
        result.warning ||
          'Conversations are saved automatically. Recent context limits, summaries and saved memories control what the model receives.',
      );
      window.dispatchEvent(new Event('hlas:conversation-library'));
    } catch (error) {
      if (request === refreshRequest) note(error.message, true);
    }
  }
  async function action(path, body) {
    working = true;
    controls();
    try {
      if (['/api/chat/open', '/api/chat/delete'].includes(path))
        window.dispatchEvent(new CustomEvent('hlas:conversation-changing'));
      window.dispatchEvent(new CustomEvent('hlas:speech-stop'));
      await api(path, body);
      await refresh();
      window.dispatchEvent(new Event('focus'));
    } catch (error) {
      if (path === '/api/chat/open') {
        const picker = el('conversationPicker');
        picker.value = active;
        picker.dispatchEvent(new Event('change'));
      }
      note(error.message, true);
    } finally {
      working = false;
      controls();
    }
  }
  el('conversationPicker').onchange = (event) => {
    selected();
    const id = event.currentTarget.value;
    if (!busy && !working && id && id !== active) return action('/api/chat/open', { id });
  };
  el('conversationTitle').oninput = controls;
  el('renameConversation').onclick = () =>
    action('/api/chat/rename', {
      id: el('conversationPicker').value,
      title: el('conversationTitle').value.trim(),
    });
  el('deleteConversation').onclick = () => {
    const item = items.find((c) => c.id === el('conversationPicker').value);
    if (
      item &&
      confirm(
        (window.HlasI18n?.t || ((text) => text))(
          `Mark conversation “${item.title}” and its messages as deleted? Attachments remain stored until permanent cleanup. Existing backups and exports will be retained.`,
        ),
      )
    )
      action('/api/chat/delete', { id: item.id });
  };
  el('backupData').onclick = async () => {
    try {
      const result = await api('/api/settings/backup', {});
      note('Backup saved: .local/backups/' + result.file);
    } catch (error) {
      note(error.message, true);
    }
  };
  window.addEventListener('hlas:chat-state', (event) => {
    busy = event.detail.busy;
    controls();
  });
  window.addEventListener('hlas:chat-view', (event) => {
    const next = JSON.stringify(event.detail);
    if (next !== key) {
      key = next;
      refresh();
    }
  });
  window.addEventListener('hlas:ui-language', refresh);
  refresh();
})();
