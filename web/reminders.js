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
      const row = document
        .getElementById('reminderRowTemplate')
        .content.firstElementChild.cloneNode(true);
      const title = row.querySelector('[data-reminder-title]');
      const time = row.querySelector('[data-reminder-time]');
      const remove = row.querySelector('[data-reminder-remove]');
      title.textContent = item.text;
      time.textContent = `${new Intl.DateTimeFormat(window.HlasSettings.get('uiLanguage') || 'cs', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.dueAt))} · ${t(item.status === 'pending' ? 'Upcoming' : 'Already reminded')}`;
      remove.title = t('Remove');
      remove.setAttribute('aria-label', `${t('Remove')} · ${item.text}`);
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
      csrf = result.csrf;
      for (const item of result.events || []) {
        if (item.event === 'reminder-fired') {
          const googleReminder = ['google-calendar', 'google-tasks'].includes(item.reminder.source);
          if (!googleReminder) status.textContent = `Reminder: ${item.reminder.text}`;
          if (
            result.nativeReminders ||
            window.HlasResources?.nativeReminders ||
            window.HlasResources?.active
          )
            continue;
          let reminder = item.reminder;
          let claim;
          if (googleReminder) {
            ({ claim } = await api({ action: 'claim-google', id: reminder.id }));
            if (!claim) continue;
            reminder = claim.item;
          }
          if (claim) status.textContent = `Reminder: ${reminder.text}`;
          let played = false;
          try {
            const detail = { event: item.event, text: reminder.text };
            window.dispatchEvent(new CustomEvent('hlas:local-event-completed', { detail }));
            window.dispatchEvent(new CustomEvent('hlas:reminder-fired', { detail: reminder }));
            played = Boolean(
              await (detail.processed ||
                new Promise((resolve) => {
                  let started = false;
                  const accepted = window.HlasSpeech?.previewRemark({
                    text: reminder.text,
                    reaction: true,
                    onPlay: () => {
                      started = true;
                    },
                    onEnd: (error) => resolve(started && !error),
                  });
                  if (!accepted) resolve(false);
                })),
            );
          } finally {
            if (claim)
              await api({ action: 'finish-google', id: reminder.id, token: claim.token, played });
          }
          if (played && !claim) {
            const acknowledged = await api({ action: 'acknowledge', id: reminder.id });
            result.items = result.items.map((entry) =>
              entry.id === reminder.id ? acknowledged.item : entry,
            );
          }
        } else window.HlasReactions?.request(item.event);
      }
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
