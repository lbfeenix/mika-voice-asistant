import { confirmDeletion } from './confirm-deletion.mjs';

(() => {
  'use strict';
  const el = (id) => document.getElementById(id),
    list = el('reminderItems'),
    status = el('reminderStatus');
  if (!list) return;
  let csrf = '',
    items = [],
    polling = false,
    disposed = false,
    timer,
    controller;
  const t = (value) => window.HlasI18n?.t(value) || value;
  const api = async (body) => {
    const response = await fetch(
      '/api/reminders',
      body
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Local-Token': csrf },
            body: JSON.stringify(body),
          }
        : {},
    );
    const result = await response.json();
    if (!response.ok) throw Error(result.error || 'Could not update reminders.');
    return result;
  };
  const render = () => {
    list.replaceChildren();
    for (const item of items) {
      const row = document.createElement('div');
      row.className = 'reminder-item';
      const detail = document.createElement('div'),
        title = document.createElement('strong'),
        time = document.createElement('p');
      title.textContent = item.text;
      time.className = 'hint';
      time.textContent = `${new Intl.DateTimeFormat(window.HlasSettings.get('uiLanguage') || 'cs', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.dueAt))} · ${t(item.status === 'pending' ? 'Upcoming' : 'Already reminded')}`;
      detail.append(title, time);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'vrma-icon reminder-remove';
      remove.title = t('Remove');
      remove.setAttribute('aria-label', `${t('Remove')} · ${item.text}`);
      remove.innerHTML =
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>';
      remove.onclick = async () => {
        if (!(await confirmDeletion(document, 'Delete reminder?', item.text))) return;
        try {
          const result = await api({ action: 'delete', id: item.id });
          items = items.filter((entry) => entry.id !== result.item.id);
          render();
          status.textContent = t('Reminder removed.');
        } catch (error) {
          status.textContent = error.message;
        }
      };
      row.append(detail, remove);
      list.append(row);
    }
  };
  el('addReminder').onclick = async () => {
    const text = el('reminderText').value.trim(),
      raw = el('reminderDueAt').value;
    if (!text || !raw) {
      status.textContent = t('Enter a reminder and its due time.');
      return;
    }
    const date = new Date(raw);
    if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) {
      status.textContent = t('Choose a future time.');
      return;
    }
    try {
      const result = await api({ action: 'create', text, dueAt: date.toISOString() });
      items.push(result.item);
      render();
      el('reminderText').value = '';
      status.textContent = t('Reminder saved.');
    } catch (error) {
      status.textContent = error.message;
    }
  };
  async function poll() {
    if (polling || disposed) return;
    polling = true;
    controller = new AbortController();
    let delay = 0;
    try {
      const response = await fetch('/api/reminders/events?wait=1', {
        headers: { 'X-Local-Token': csrf },
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Could not load reminders.');
      window.dispatchEvent(
        new CustomEvent('hlas:notification-summary', { detail: result.notifications }),
      );
      if (result.events?.length) delay = 1500;
      for (const item of result.events || []) {
        if (item.event === 'reminder-fired') {
          status.textContent = `Reminder: ${item.reminder.text}`;
          if (
            result.nativeReminders ||
            window.HlasResources?.nativeReminders ||
            window.HlasResources?.active
          )
            continue;
          const detail = { event: item.event, text: item.reminder.text };
          window.dispatchEvent(new CustomEvent('hlas:local-event-completed', { detail }));
          window.dispatchEvent(new CustomEvent('hlas:reminder-fired', { detail: item.reminder }));
          const processed =
            detail.processed ||
            new Promise((resolve) => {
              let played = false;
              const accepted = window.HlasSpeech?.previewRemark({
                text: item.reminder.text,
                reaction: true,
                onPlay: () => {
                  played = true;
                },
                onEnd: (error) => resolve(played && !error),
              });
              if (!accepted) resolve(false);
            });
          if (await processed) {
            const acknowledged = await api({ action: 'acknowledge', id: item.reminder.id });
            result.items = result.items.map((entry) =>
              entry.id === item.reminder.id ? acknowledged.item : entry,
            );
          }
        } else window.HlasReactions?.request(item.event);
      }
      csrf = result.csrf;
      items = result.items;
      render();
    } catch {
      delay = 5000; /* Retry after a backend failure without a tight loop. */
    } finally {
      polling = false;
      if (!disposed) timer = setTimeout(poll, delay);
    }
  }
  (async () => {
    try {
      const result = await api();
      csrf = result.csrf;
      items = result.items;
      render();
      poll();
    } catch (error) {
      status.textContent = error.message;
    }
  })();
  window.addEventListener('hlas:ui-language', render);
  window.addEventListener('pagehide', () => {
    disposed = true;
    clearTimeout(timer);
    controller?.abort();
  });
  window.addEventListener('pageshow', () => {
    if (disposed) {
      disposed = false;
      if (!polling) poll();
    }
  });
})();
