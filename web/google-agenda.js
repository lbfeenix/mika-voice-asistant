(() => {
  'use strict';
  const cloneTemplate = (id) =>
    document.getElementById(id).content.firstElementChild.cloneNode(true);

  const el = (id) => document.getElementById(id);
  const t = (text) => window.HlasI18n?.t(text) || text;
  const file = el('googleClientFile');
  const interval = el('googleSyncInterval');
  const connect = el('googleConnect');
  const authorization = el('googleAuthorization');
  const cancel = el('googleCancel');
  const check = el('googleSources');
  const disconnect = el('googleDisconnect');
  const lists = el('googleSourceLists');
  const save = el('googleSaveSources');
  const upcoming = el('googleUpcomingPanel');
  const upcomingStatus = el('googleUpcomingStatus');
  const upcomingItems = el('googleUpcomingItems');
  const sidebar = el('sidebarAgenda');
  const defaultCalendarColor = '#3b82f6';
  const calendarRoles = [
    ['calendarIds', 'Events'],
    ['nameDayCalendarIds', 'Name days'],
    ['holidayCalendarIds', 'Public holidays'],
  ];
  let csrf = '';
  let state = {};
  let savedInterval = interval.value;
  let selection;
  let dirty = false;
  let busy = false;
  let poll;
  let upcomingRequest = 0;
  let sidebarRequest = 0;
  let sidebarTimer;
  let sidebarData;
  let sidebarDate;
  let sidebarError = '';

  function note(message) {
    el('googleStatus').textContent = t(message);
  }

  async function request(path = '', body) {
    const response = await fetch(
      '/api/google-agenda' + path,
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Local-Token': csrf },
            body: JSON.stringify(body),
          },
    );
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || 'Could not update the Google connection.');
    return value;
  }

  function controls() {
    interval.disabled = !csrf || busy;
    file.disabled = !csrf || busy || state.connected || state.pending;
    connect.hidden = state.connected || (state.pending && !authorization.hidden);
    connect.disabled = !csrf || !state.configured || busy;
    cancel.hidden = !state.pending;
    check.hidden = disconnect.hidden = !state.connected;
    cancel.disabled = check.disabled = disconnect.disabled = busy;
    save.disabled = busy || !dirty || !state.connected;
    for (const input of lists.querySelectorAll('input')) input.disabled = busy;
    for (const role of lists.querySelectorAll('[data-calendar-role]')) {
      const item = role.closest('li');
      const subscribed = item.querySelector('input[type="checkbox"]').checked;
      const color = item.querySelector('input[type="color"]');
      role.disabled = busy || !subscribed;
      color.hidden = !subscribed || role.value !== 'calendarIds';
      color.disabled = busy || color.hidden;
    }
  }

  function apply(value) {
    state = value;
    csrf = value.csrf || csrf;
    if (value.syncSeconds) {
      savedInterval = String(value.syncSeconds);
      interval.value = savedInterval;
    }
    if (value.authorizationUrl) {
      authorization.href = value.authorizationUrl;
      authorization.hidden = false;
    } else if (!value.pending) {
      authorization.removeAttribute('href');
      authorization.hidden = true;
    }
    if (!value.connected) {
      upcomingRequest++;
      upcoming.open = false;
      upcomingItems.replaceChildren();
      upcomingStatus.textContent = '';
      selection = undefined;
      dirty = false;
      lists.hidden = true;
      el('googleCalendars').replaceChildren();
      el('googleTaskLists').replaceChildren();
    }
    upcoming.hidden = !value.connected;
    const status = value.connected
      ? 'Google account connected for read-only access.'
      : value.pending
        ? 'Finish Google sign-in in your browser.'
        : value.configured
          ? 'Google OAuth client saved. Connect your Google account.'
          : 'Choose the JSON file downloaded from Google Personal Mode.';
    note(value.message || status);
    controls();
    window.dispatchEvent(new CustomEvent('hlas:google-agenda-changed'));
    refreshSidebar();
  }

  interval.onchange = () =>
    action(async () => {
      try {
        const value = await request('/interval', { syncSeconds: Number(interval.value) });
        savedInterval = String(value.syncSeconds);
        note('Calendar refresh interval saved.');
        refreshSidebar();
      } catch (error) {
        interval.value = savedInterval;
        throw error;
      }
    });

  function schedulePoll() {
    clearTimeout(poll);
    if (state.pending) {
      poll = setTimeout(async () => {
        if (busy) {
          schedulePoll();
          return;
        }
        try {
          const current = await request();
          if (!busy && state.pending) apply(current);
        } catch (error) {
          if (!busy) note(error.message);
        }
        schedulePoll();
      }, 1300);
    }
  }

  async function action(work) {
    busy = true;
    controls();
    try {
      await work();
    } catch (error) {
      note(error.message);
    } finally {
      busy = false;
      controls();
      schedulePoll();
    }
  }

  function render(id, sources, selected, roles, colors) {
    const labels = new Map(sources);
    for (const identifier of selected) {
      if (!labels.has(identifier)) labels.set(identifier, `${identifier} ${t('(unavailable)')}`);
    }
    const locale = document.documentElement.lang || 'en';
    const compare = window.HlasNameOrder?.(locale) ?? new Intl.Collator(locale).compare;
    const entries = [...labels].sort((left, right) => compare(left[1], right[1]));
    const items = entries.map(([identifier, name]) => {
      const item = cloneTemplate('googleAgendaItemTemplate');
      const checkbox = item.querySelector('[data-source-select]');
      checkbox.value = identifier;
      checkbox.checked = selected.includes(identifier);
      item.querySelector('[data-source-name]').textContent = name;
      const role = item.querySelector('[data-calendar-role]');
      const color = item.querySelector('[data-calendar-color]');
      if (roles) {
        role.setAttribute('aria-label', t('Calendar purpose'));
        role.value = roles.get(identifier) || 'calendarIds';
        color.value =
          colors && Object.hasOwn(colors, identifier) ? colors[identifier] : defaultCalendarColor;
        color.title = t('Calendar color');
        color.setAttribute('aria-label', t('Calendar color'));
      } else {
        role.remove();
        color.remove();
      }
      return item;
    });
    if (!items.length) {
      const empty = document.createElement('li');
      empty.textContent = t('None found.');
      items.push(empty);
    }
    el(id).replaceChildren(...items);
  }

  function selectedIds(id) {
    return [...el(id).querySelectorAll('input:checked')].map((input) => input.value);
  }

  function selectedCalendars() {
    const value = Object.fromEntries(calendarRoles.map(([key]) => [key, []]));
    const colors = new Map(Object.entries(selection?.calendarColors || {}));
    for (const role of el('googleCalendars').querySelectorAll('[data-calendar-role]')) {
      const item = role.closest('li');
      const input = item.querySelector('input[type="checkbox"]');
      const color = item.querySelector('input[type="color"]').value;
      if (input.checked) value[role.value].push(input.value);
      if (color === defaultCalendarColor) colors.delete(input.value);
      else colors.set(input.value, color);
    }
    return { ...value, calendarColors: Object.fromEntries(colors) };
  }

  function localDate(now) {
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((part) => String(part).padStart(2, '0'))
      .join('-');
  }

  function setEventTime(time, event) {
    const locale = document.documentElement.lang || 'en';
    const options = event.allDay
      ? { dateStyle: 'medium', timeZone: 'UTC' }
      : { dateStyle: 'medium', timeStyle: 'short' };
    const stamp = new Intl.DateTimeFormat(locale, options).format(new Date(event.start));
    time.dateTime = event.start;
    time.textContent = event.allDay ? `${stamp} (${t('All day')})` : stamp;
  }

  function renderSidebar() {
    const { events = [], hasCalendars, unavailable, nameDays, holidays } = sidebarData || {};
    const items = el('sidebarEvents');
    const rows = events.map((event) => {
      const row = cloneTemplate('googleSidebarEventTemplate');
      const calendars = row.querySelector('[data-event-calendars]');
      for (const calendar of event.calendars) {
        const dot = cloneTemplate('googleAgendaSidebarCalendarDotTemplate');
        dot.title = typeof calendar === 'string' ? calendar : calendar.name;
        dot.setAttribute('role', 'img');
        dot.setAttribute('aria-label', dot.title);
        dot.style.backgroundColor = calendar.color || defaultCalendarColor;
        calendars.append(dot);
      }
      setEventTime(row.querySelector('time'), event);
      row.querySelector('[data-event-name]').textContent = event.title || t('Untitled event');
      return row;
    });
    items.replaceChildren(...rows);
    el('sidebarUpcoming').hidden = !hasCalendars;
    el('sidebarEventsEmpty').hidden = rows.length > 0 || unavailable > 0;
    for (const [id, values] of [
      ['sidebarNameDays', nameDays],
      ['sidebarHolidays', holidays],
    ]) {
      const entry = el(id);
      entry.hidden = !values?.length;
      entry.querySelector('[data-i18n-ignore]').textContent = values?.join(', ') ?? '';
    }
    const days = el('sidebarCalendarDays');
    days.hidden = !nameDays?.length && !holidays?.length;
    const status = el('sidebarCalendarStatus');
    status.textContent = t(
      sidebarError || (unavailable ? 'Some Google calendars could not be loaded.' : ''),
    );
    status.hidden = !status.textContent;
    sidebar.hidden =
      !state.connected ||
      (!hasCalendars && days.hidden && status.hidden && !sidebarData?.hasTaskLists);
    renderTasks();
  }

  function renderTasks() {
    const { tasks = [], hasTaskLists, unavailableTaskLists } = sidebarData || {};
    const today = localDate(new Date());
    const dateFormat = new Intl.DateTimeFormat(document.documentElement.lang || 'en', {
      dateStyle: 'medium',
      timeZone: 'UTC',
    });
    const message = unavailableTaskLists
      ? 'Some task lists could not be loaded.'
      : tasks.length
        ? ''
        : 'No open tasks.';
    for (const [panel, items, status] of [
      ['sidebarOpenTasks', 'sidebarOpenTaskItems', 'sidebarOpenTaskStatus'],
      ['openTasksPanel', 'openTaskItems', 'openTaskStatus'],
    ]) {
      el(panel).hidden = !state.connected || !hasTaskLists;
      el(status).textContent = t(message);
      el(status).hidden = !message;
      el(items).replaceChildren(
        ...tasks.map((task) => {
          const row = cloneTemplate('openTaskRowTemplate');
          row.querySelector('[data-task-title]').textContent = task.title || t('Untitled task');
          const time = row.querySelector('time');
          time.hidden = !task.due;
          if (task.due) {
            time.dateTime = task.due;
            const date = dateFormat.format(new Date(task.due));
            time.textContent = task.due < today ? date + ' (' + t('Overdue') + ')' : date;
          }
          return row;
        }),
      );
    }
  }

  async function refreshSidebar() {
    clearTimeout(sidebarTimer);
    const current = ++sidebarRequest;
    if (!sidebar) return;
    const now = new Date();
    const today = localDate(now);
    if (!state.connected || today !== sidebarDate) {
      sidebarData = undefined;
      sidebarError = '';
      renderSidebar();
    }
    if (!state.connected || document.hidden) return;
    sidebarDate = today;
    try {
      const result = await request('/events', {
        sidebar: true,
        today,
        timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      });
      if (current !== sidebarRequest || !Object.hasOwn(result, 'nameDays')) return;
      sidebarData = result;
      sidebarError = '';
    } catch (error) {
      if (current !== sidebarRequest) return;
      sidebarData = undefined;
      sidebarError = error.message;
    }
    if (localDate(new Date()) !== today) {
      refreshSidebar();
      return;
    }
    renderSidebar();
    const after = new Date();
    const midnight = new Date(after.getFullYear(), after.getMonth(), after.getDate() + 1);
    if (!document.hidden)
      sidebarTimer = setTimeout(
        refreshSidebar,
        Math.min(Number(savedInterval) * 1000, midnight - after),
      );
  }

  document.addEventListener('visibilitychange', refreshSidebar);
  window.addEventListener('hlas:ui-language', () => {
    if (sidebar) renderSidebar();
  });

  async function loadUpcoming() {
    if (!upcoming.open || !state.connected) return;
    const current = ++upcomingRequest;
    const today = localDate(new Date());
    upcomingStatus.textContent = t('Loading Google events…');
    upcomingItems.replaceChildren();
    try {
      const { events, hasCalendars, unavailable } = await request('/events', { today });
      if (current !== upcomingRequest || !upcoming.open) return;
      const locale = document.documentElement.lang || 'en';
      const compare = window.HlasNameOrder?.(locale) ?? new Intl.Collator(locale).compare;
      const rows = events.map((event) => ({
        ...event,
        sortTime: new Date(event.allDay ? `${event.start}T00:00:00` : event.start).getTime(),
      }));
      rows.sort((a, b) => a.sortTime - b.sortTime || compare(a.title, b.title));
      const fragment = document.createDocumentFragment();
      for (const event of rows) {
        const row = cloneTemplate('googleUpcomingEventTemplate');
        setEventTime(row.querySelector('time'), event);
        row.querySelector('[data-event-name]').textContent = event.title || t('Untitled event');
        fragment.append(row);
      }
      upcomingItems.replaceChildren(fragment);
      const message = !hasCalendars
        ? 'Select a Google calendar to see upcoming events.'
        : unavailable
          ? 'Some Google calendars could not be loaded.'
          : rows.length
            ? ''
            : 'No upcoming Google events.';
      upcomingStatus.textContent = message ? t(message) : '';
    } catch (error) {
      if (current === upcomingRequest && upcoming.open)
        upcomingStatus.textContent = t(error.message);
    }
  }

  upcoming.addEventListener('toggle', () => {
    if (upcoming.open) loadUpcoming();
    else upcomingRequest++;
  });

  lists.addEventListener('change', () => {
    dirty = true;
    controls();
  });
  save.onclick = () =>
    action(async () => {
      selection = await request('/selection', {
        connectionId: selection.connectionId,
        ...selectedCalendars(),
        taskListIds: selectedIds('googleTaskLists'),
      });
      dirty = false;
      note('Google sources saved.');
      window.dispatchEvent(new CustomEvent('hlas:google-agenda-changed'));
      loadUpcoming();
      refreshSidebar();
    });

  file.onchange = () => {
    const selected = file.files[0];
    file.value = '';
    if (!selected) return;
    return action(async () => {
      let document;
      try {
        if (selected.size > 16000) throw new Error();
        document = JSON.parse(await selected.text());
      } catch {
        throw new Error('Choose a Google OAuth JSON file for a Desktop app.');
      }
      apply(await request('/client', document));
    });
  };
  connect.onclick = () => action(async () => apply(await request('/connect', {})));
  cancel.onclick = () => action(async () => apply(await request('/cancel', {})));
  disconnect.onclick = () => action(async () => apply(await request('/disconnect', {})));
  check.onclick = () =>
    action(async () => {
      note('Checking Google access…');
      try {
        const result = await request('/sources', {});
        dirty = dirty && selection?.connectionId === result.selection.connectionId;
        selection = result.selection;
        const calendarIds = dirty ? selectedCalendars() : selection;
        const roles = new Map(
          calendarRoles.flatMap(([key]) => (calendarIds[key] || []).map((id) => [id, key])),
        );
        const taskListIds = dirty ? selectedIds('googleTaskLists') : selection.taskListIds;
        render(
          'googleCalendars',
          result.calendars.map((entry) => [
            entry.id,
            entry.summaryOverride || entry.summary || entry.id,
          ]),
          [...roles.keys()],
          roles,
          calendarIds.calendarColors,
        );
        render(
          'googleTaskLists',
          result.taskLists.map((entry) => [entry.id, entry.title || entry.id]),
          taskListIds,
        );
        lists.hidden = false;
        note('Google Calendar and Tasks access verified.');
      } catch (error) {
        apply(await request());
        throw error;
      }
    });

  action(async () => apply(await request()));
})();
