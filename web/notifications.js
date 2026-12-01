(() => {
  'use strict';
  const t = (value) => window.HlasI18n?.t(value) || value;
  const button = document.getElementById('openNotifications');
  const badge = button.querySelector('.notification-count');
  const dialog = document.getElementById('notificationCenter');
  const list = dialog.querySelector('.notification-items'),
    status = dialog.querySelector('.notification-status'),
    more = dialog.querySelector('.notification-more');
  let csrf = '',
    items = [],
    cursor = null,
    summary = { latest: 0, unread: 0 },
    loading = false,
    refreshPending = false;

  function updateSummary(value) {
    summary = value;
    badge.textContent = String(summary.unread);
    badge.hidden = !summary.unread;
    button.title = t('Notifications');
    button.setAttribute('aria-label', `${t('Notifications')} · ${t('Unread')}: ${summary.unread}`);
  }

  function render() {
    updateSummary(summary);
    list.replaceChildren();
    for (const item of items) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'notification-item secondary';
      row.classList.toggle('unread', !item.readAt);
      row.setAttribute('aria-label', `${item.text} · ${t(item.readAt ? 'Read' : 'Unread')}`);
      const text = document.createElement('span'),
        metadata = document.createElement('span'),
        time = document.createElement('time'),
        state = document.createElement('span');
      text.textContent = item.text;
      text.setAttribute('data-i18n-ignore', '');
      time.dateTime = item.firedAt;
      time.textContent = new Intl.DateTimeFormat(window.HlasSettings.get('uiLanguage') || 'cs', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(item.firedAt));
      state.textContent = t(item.readAt ? 'Read' : 'Unread');
      metadata.className = 'hint';
      metadata.append(time, ' · ', state);
      row.append(text, metadata);
      row.onclick = async () => {
        if (item.readAt) return;
        row.disabled = true;
        try {
          const response = await fetch('/api/notifications', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Local-Token': csrf },
            body: JSON.stringify({ action: 'read', id: item.id }),
          });
          const result = await response.json();
          if (!response.ok) throw Error(result.error || 'Could not update notifications.');
          items = items.map((entry) =>
            entry.id === item.id ? { ...entry, readAt: new Date().toISOString() } : entry,
          );
          updateSummary(result.summary);
          status.textContent = '';
          render();
          const index = items.findIndex((entry) => entry.id === item.id);
          list.querySelectorAll('button')[index]?.focus();
        } catch (error) {
          status.textContent = t(error.message);
        } finally {
          row.disabled = false;
        }
      };
      list.append(row);
    }
    more.hidden = cursor === null;
  }

  async function load(append = false) {
    if (loading) {
      if (!append) refreshPending = true;
      return;
    }
    loading = true;
    more.disabled = true;
    status.textContent = t('Loading notifications…');
    try {
      const response = await fetch(`/api/notifications${append ? `?before=${cursor}` : ''}`);
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Could not load notifications.');
      csrf = result.csrf;
      items = append ? [...items, ...result.items] : result.items;
      cursor = result.nextCursor;
      updateSummary(result.summary);
      render();
      status.textContent = items.length ? '' : t('No notifications yet.');
    } catch (error) {
      status.textContent = t(error.message);
    } finally {
      loading = false;
      more.disabled = false;
      if (refreshPending) {
        refreshPending = false;
        load();
      }
    }
  }
  button.onclick = () => {
    dialog.showModal();
    load();
  };
  dialog.querySelector('.notification-close').onclick = () => dialog.close();
  more.onclick = () => load(true);
  window.addEventListener('hlas:notification-summary', ({ detail }) => {
    if (!detail) return;
    const changed = detail.latest !== summary.latest || detail.unread !== summary.unread;
    updateSummary(detail);
    if (changed && dialog.open) load();
  });
  window.addEventListener('hlas:ui-language', () => {
    render();
    if (!items.length && !loading) status.textContent = t('No notifications yet.');
  });
  updateSummary(summary);
  load();
})();
