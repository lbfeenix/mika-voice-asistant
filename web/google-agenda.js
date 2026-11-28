(() => {
  'use strict';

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
  let csrf = '';
  let state = {};
  let savedInterval = interval.value;
  let selection;
  let dirty = false;
  let busy = false;
  let poll;
  let upcomingRequest = 0;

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
  }

  interval.onchange = () =>
    action(async () => {
      try {
        const value = await request('/interval', { syncSeconds: Number(interval.value) });
        savedInterval = String(value.syncSeconds);
        note('Calendar refresh interval saved.');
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

  function render(id, sources, selected) {
    const labels = new Map(sources);
    for (const identifier of selected) {
      if (!labels.has(identifier)) labels.set(identifier, `${identifier} ${t('(unavailable)')}`);
    }
    const entries = [...labels].sort((left, right) => left[1].localeCompare(right[1]));
    const items = entries.map(([identifier, name]) => {
      const item = document.createElement('li');
      const label = document.createElement('label');
      label.className = 'checkbox';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.value = identifier;
      checkbox.checked = selected.includes(identifier);
      label.append(checkbox, name);
      item.append(label);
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

  async function loadUpcoming() {
    if (!upcoming.open || !state.connected) return;
    const current = ++upcomingRequest;
    const now = new Date();
    const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((part) => String(part).padStart(2, '0'))
      .join('-');
    upcomingStatus.textContent = t('Loading Google events…');
    upcomingItems.replaceChildren();
    try {
      const { events, hasCalendars, unavailable } = await request('/events', { today });
      if (current !== upcomingRequest || !upcoming.open) return;
      const locale = document.documentElement.lang || 'en';
      const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
      const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
      const names = new Intl.Collator(locale);
      const rows = events.map((event) => ({
        ...event,
        sortTime: new Date(event.allDay ? `${event.start}T00:00:00` : event.start).getTime(),
      }));
      rows.sort((a, b) => a.sortTime - b.sortTime || names.compare(a.title, b.title));
      const fragment = document.createDocumentFragment();
      for (const event of rows) {
        const row = document.createElement('li');
        const start = document.createElement('time');
        start.dateTime = event.start;
        start.textContent = event.allDay
          ? `${date.format(new Date(event.start))} (${t('All day')})`
          : dateTime.format(new Date(event.start));
        row.append(start, ' – ', event.title || t('Untitled event'));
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
        calendarIds: selectedIds('googleCalendars'),
        taskListIds: selectedIds('googleTaskLists'),
      });
      dirty = false;
      note('Google sources saved.');
      loadUpcoming();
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
        const calendarIds = dirty ? selectedIds('googleCalendars') : selection.calendarIds;
        const taskListIds = dirty ? selectedIds('googleTaskLists') : selection.taskListIds;
        render(
          'googleCalendars',
          result.calendars.map((entry) => [
            entry.id,
            entry.summaryOverride || entry.summary || entry.id,
          ]),
          calendarIds,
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
