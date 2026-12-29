import { confirmDeletion } from './confirm-deletion.mjs';

(() => {
  'use strict';
  const el = (id) => document.getElementById(id),
    scheduleList = el('scheduleItems'),
    scheduleStatus = el('scheduleStatus');
  if (!scheduleList) return;
  let csrf = '',
    polling = false,
    disposed = false,
    playingReminder = false,
    timer,
    controller;
  const t = (value) => window.HlasI18n?.t(value) || value;
  const canSpeak = () =>
    !disposed &&
    (!window.HlasQuest?.active || window.HlasQuest.owner) &&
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
  let schedules = [];
  let editingSchedule;
  const updateScheduleKind = () => {
    el('scheduleAiOptions').hidden = el('scheduleKind').value !== 'ai';
  };
  el('scheduleKind')?.addEventListener('change', updateScheduleKind);

  function resetScheduleEditor() {
    editingSchedule = undefined;
    el('scheduleTitle').value = '';
    el('schedulePrompt').value = '';
    el('scheduleAnchor').value = '';
    el('scheduleKind').value = 'reminder';
    el('scheduleRepeat').value = 'once';
    el('scheduleHistoryDays').value = '0';
    el('scheduleWebSearch').checked = false;
    el('cancelScheduleEdit').hidden = true;
    updateScheduleKind();
  }
  el('cancelScheduleEdit').onclick = resetScheduleEditor;

  function renderSidebarSchedules() {
    const sidebar = el('sidebarSchedules');
    if (!sidebar) return;
    const list = el('sidebarScheduleItems');
    const upcoming = schedules
      .filter((item) => item.enabled && item.next_due)
      .sort((left, right) => left.next_due.localeCompare(right.next_due));
    const format = new Intl.DateTimeFormat(window.HlasSettings.get('uiLanguage') || 'cs', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    list.replaceChildren();
    if (el('dailyBriefingAuto')?.checked) {
      const row = el('googleSidebarEventTemplate').content.firstElementChild.cloneNode(true);
      row.querySelector('[data-event-name]').textContent = t('Daily briefing');
      row.querySelector('time').textContent =
        `${t('Daily')} · ${el('dailyBriefingTime').value || '00:00'}`;
      list.append(row);
    }
    for (const item of upcoming.slice(0, 5)) {
      const row = el('googleSidebarEventTemplate').content.firstElementChild.cloneNode(true);
      row.querySelector('[data-event-name]').textContent = item.title;
      const time = row.querySelector('time');
      time.dateTime = item.next_due;
      time.textContent = format.format(new Date(item.next_due));
      list.append(row);
    }
    sidebar.hidden = !list.children.length;
  }
  for (const id of ['dailyBriefingAuto', 'dailyBriefingTime']) {
    el(id)?.addEventListener('change', renderSidebarSchedules);
  }
  window.addEventListener('hlas:ready', renderSidebarSchedules);

  function renderSchedules(next = schedules, force = false) {
    if (!Array.isArray(next)) return;
    if (!force && JSON.stringify(next) === JSON.stringify(schedules)) {
      renderSidebarSchedules();
      return;
    }
    schedules = next;
    renderSidebarSchedules();
    scheduleList.replaceChildren();
    for (const item of schedules) {
      const row = el('scheduleRowTemplate').content.firstElementChild.cloneNode(true);
      row.querySelector('[data-schedule-name]').textContent = item.title;
      const enabled = row.querySelector('[data-schedule-enabled]');
      enabled.checked = Boolean(item.enabled);
      enabled.disabled = !item.next_due;
      const repeat = { once: 'Once', daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' };
      const displayZone =
        item.repeat === 'once' && item.zone === 'UTC'
          ? Intl.DateTimeFormat().resolvedOptions().timeZone
          : item.zone;
      const format = new Intl.DateTimeFormat(window.HlasSettings.get('uiLanguage') || 'cs', {
        dateStyle: 'medium',
        timeStyle: 'medium',
        timeZone: displayZone,
      });
      const status = item.next_due
        ? t(item.enabled ? 'Enabled' : 'Disabled')
        : t(
            item.lastState === 'running'
              ? 'Running'
              : item.lastState === 'failed'
                ? 'Failed'
                : item.lastDelivered
                  ? 'Completed'
                  : 'Upcoming',
          );
      row.querySelector('[data-schedule-time]').textContent =
        `${t(item.kind === 'ai' ? 'AI task' : 'Reminder')} · ${t(repeat[item.repeat])} · ${status}`;
      const once = item.repeat === 'once';
      const nextRun = row.querySelector('[data-schedule-next-run]');
      nextRun.hidden = once;
      nextRun.textContent = `${t('Next scheduled run')} · ${item.next_due ? format.format(new Date(item.next_due)) : '—'}`;
      const plannedRun = once ? item.next_due || item.lastDue : item.lastDue;
      row.querySelector('[data-schedule-last-due]').textContent =
        `${t(once ? 'Scheduled run' : 'Last scheduled run')} · ${plannedRun ? format.format(new Date(plannedRun)) : '—'}`;
      const actualStart =
        once && item.next_due
          ? t('Not run yet')
          : item.lastStartedAt
            ? format.format(new Date(item.lastStartedAt))
            : t(
                item.lastDue && item.lastState !== 'cancelled'
                  ? 'Start time unknown'
                  : 'Not run yet',
              );
      row.querySelector('[data-schedule-last-started]').textContent =
        `${t(once ? 'Actual start' : 'Last actual start')} · ${actualStart}`;
      const result = row.querySelector('[data-schedule-result]');
      result.hidden = !item.lastState;
      let resultText = item.lastResult || t('Running');
      if (item.lastState === 'failed') {
        const prefix = `${item.lastTitle || item.title}: `;
        resultText = resultText.startsWith(prefix)
          ? prefix + t(resultText.slice(prefix.length))
          : t(resultText);
      }
      row.querySelector('[data-schedule-text]').textContent = resultText;
      enabled.onchange = async () => {
        try {
          const response = await api({
            action: 'schedule-enable',
            id: item.id,
            enabled: enabled.checked,
          });
          renderSchedules(response.schedules);
        } catch (error) {
          enabled.checked = Boolean(item.enabled);
          enabled.disabled = !item.next_due;
          scheduleStatus.textContent = t(error.message);
        }
      };
      const edit = row.querySelector('[data-schedule-edit]');
      edit.title = t('Edit');
      edit.setAttribute('aria-label', `${t('Edit')} · ${item.title}`);
      edit.onclick = () => {
        editingSchedule = item;
        if (item.repeat === 'once' && item.zone === 'UTC') {
          const date = new Date(item.anchor + 'Z');
          const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
          editingSchedule = {
            ...item,
            anchor: local.toISOString().slice(0, 19),
            zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          };
        }
        el('scheduleTitle').value = item.title;
        el('schedulePrompt').value = item.prompt;
        el('scheduleKind').value = item.kind;
        el('scheduleRepeat').value = item.repeat;
        el('scheduleAnchor').value = editingSchedule.anchor;
        el('scheduleHistoryDays').value = item.historyDays;
        el('scheduleWebSearch').checked = Boolean(item.webSearch);
        el('cancelScheduleEdit').hidden = false;
        updateScheduleKind();
        el('scheduleTitle').focus();
      };
      const remove = row.querySelector('[data-schedule-remove]');
      remove.title = t('Remove');
      remove.setAttribute('aria-label', `${t('Remove')} · ${item.title}`);
      remove.onclick = async () => {
        if (!(await confirmDeletion(document, 'Delete schedule?', item.title))) return;
        try {
          const response = await api({ action: 'schedule-delete', id: item.id });
          if (editingSchedule?.id === item.id) resetScheduleEditor();
          renderSchedules(response.schedules);
        } catch (error) {
          scheduleStatus.textContent = t(error.message);
        }
      };
      scheduleList.append(row);
    }
  }

  el('saveSchedule').onclick = async () => {
    try {
      const response = await api({
        action: 'schedule-save',
        id: editingSchedule?.id,
        title: el('scheduleTitle').value,
        prompt: el('schedulePrompt').value,
        kind: el('scheduleKind').value,
        repeat: el('scheduleRepeat').value,
        anchor: el('scheduleAnchor').value,
        zone: editingSchedule?.zone || Intl.DateTimeFormat().resolvedOptions().timeZone,
        historyDays: Number(el('scheduleHistoryDays').value),
        webSearch: el('scheduleWebSearch').checked,
      });
      renderSchedules(response.schedules);
      resetScheduleEditor();
      scheduleStatus.textContent = t('Schedule saved.');
    } catch (error) {
      scheduleStatus.textContent = t(error.message);
    }
  };
  async function poll() {
    if (polling || disposed) return;
    polling = true;
    controller = new AbortController();
    const updateResources = window.HlasResources?.watchEvents?.();
    let delay = 0;
    try {
      const response = await fetch('/api/reminders/events?wait=1', {
        headers: { 'X-Local-Token': csrf },
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Could not load reminders.');
      updateResources?.(result.resources);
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
            scheduleStatus.textContent = reminder.text;
            const detail = { event: item.event, text: reminder.text };
            window.dispatchEvent(new CustomEvent('hlas:local-event-completed', { detail }));
            window.dispatchEvent(new CustomEvent('hlas:reminder-fired', { detail: reminder }));
            if (window.HlasQuest?.active && !detail.processed)
              detail.processed = window.HlasQuest.send({ kind: 'reminder', text: reminder.text });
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
            await api(
              { action: 'finish-voice', id: reminder.id, token: claim.token, played },
              true,
            );
          }
        } else window.HlasReactions?.request(item.event);
      }
      renderSchedules(result.schedules);
    } catch {
      updateResources?.();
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
      renderSchedules(result.schedules);
      poll();
    } catch (error) {
      scheduleStatus.textContent = error.message;
    }
  })();
  window.addEventListener('hlas:ui-language', () => {
    renderSchedules(schedules, true);
  });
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
