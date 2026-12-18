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
    playingReminder = false,
    timer,
    controller;
  const t = (value) => window.HlasI18n?.t(value) || value;
  const canSpeak = () =>
    !disposed &&
    window.HlasSpeech?.enabled &&
    !window.HlasResources?.active &&
    el('toggleMikaSound')?.dataset.state !== 'muted' &&
    el('reactionVolume')?.value !== '0';
  const api = async (body, keepalive = false) => {
    const response = await fetch(
      '/api/reminders',
      body
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Local-Token': csrf },
            body: JSON.stringify(body),
            keepalive,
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
          if (!canSpeak()) continue;
          const { claim } = await api({ action: 'claim-voice', id: item.reminder.id });
          if (!claim) continue;
          const reminder = claim.item;
          let played = false;
          try {
            if (!canSpeak()) continue;
            playingReminder = true;
            status.textContent = `Reminder: ${reminder.text}`;
            const detail = { event: item.event, text: reminder.text };
            window.dispatchEvent(new CustomEvent('hlas:local-event-completed', { detail }));
            window.dispatchEvent(new CustomEvent('hlas:reminder-fired', { detail: reminder }));
            const completed = await (detail.processed ||
              new Promise((resolve) => {
                let started = false;
                const accepted = window.HlasSpeech.previewRemark({
                  text: reminder.text,
                  reaction: true,
                  failOnBlocked: true,
                  onPlay: () => {
                    started = true;
                  },
                  onEnd: (error) => resolve(started && !error),
                });
                if (!accepted) resolve(false);
              }));
            played = Boolean(completed && canSpeak());
          } finally {
            playingReminder = false;
            const { item: completed } = await api(
              { action: 'finish-voice', id: reminder.id, token: claim.token, played },
              true,
            );
            if (completed) {
              result.items = result.items.map((entry) =>
                entry.id === reminder.id ? completed : entry,
              );
            }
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
  const stopIfUnavailable = () => {
    if (playingReminder && !canSpeak()) window.HlasSpeech.stopRemark();
  };
  window.addEventListener('hlas:speaker-mute', stopIfUnavailable);
  el('reactionVolume')?.addEventListener('input', stopIfUnavailable);
  window.addEventListener('pagehide', () => {
    disposed = true;
    stopIfUnavailable();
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
