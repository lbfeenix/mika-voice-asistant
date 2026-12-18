const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

const dom = new JSDOM(readPageHtml(), {
  url: 'http://127.0.0.1:8765',
  runScripts: 'outside-only',
  pretendToBeVisual: true,
});
const window = dom.window;
const el = (id) => window.document.getElementById(id);
let status = { configured: false, connected: false, pending: false };
let selection = { connectionId: 'test-connection-id', calendarIds: [], taskListIds: ['inbox'] };
let poll;
let syncSeconds = 60;
let eventReads = 0;
let nameDays = ['Blanka'];
let holidays = [];
let unavailableTaskLists = 0;
let tasks = [
  { title: '<b>Pay bill</b>', due: '2026-01-01' },
  { title: 'Undated task', due: null },
];
window.setTimeout = (callback) => {
  poll = callback;
};
window.fetch = async (url, options) => {
  if (options.method === 'POST') assert.equal(options.headers['X-Local-Token'], 'local-token');
  let result;
  switch (url.split('/').at(-1)) {
    case 'client':
      assert.equal(JSON.parse(options.body).installed.client_secret, 'test-secret');
      status = { ...status, configured: true };
      break;
    case 'connect':
      status = { ...status, pending: true };
      result = { ...status, authorizationUrl: 'https://accounts.google.com/example' };
      break;
    case 'sources':
      result = {
        calendars: [
          { id: 'z', summary: 'zebra' },
          { id: 'calendar', summary: '<b>calendar</b>' },
        ],
        taskLists: [{ id: 'inbox', title: 'Inbox' }],
        selection,
      };
      break;
    case 'selection':
      selection = JSON.parse(options.body);
      result = selection;
      break;
    case 'disconnect':
      status = { ...status, connected: false };
      break;
    case 'google-agenda':
      result = { ...status, syncSeconds, csrf: 'local-token' };
      break;
    case 'interval':
      syncSeconds = JSON.parse(options.body).syncSeconds;
      result = { syncSeconds };
      break;
    case 'events':
      const body = JSON.parse(options.body);
      assert.match(body.today, /^\d{4}-\d{2}-\d{2}$/);
      if (body.sidebar) {
        result = {
          hasCalendars: selection.calendarIds.length > 0,
          unavailable: 0,
          events: selection.calendarIds.length
            ? [
                {
                  title: '<b>Meeting</b>',
                  start: '2026-11-28T13:00:00+01:00',
                  allDay: false,
                  calendars: [
                    { name: '<b>calendar</b>', color: selection.calendarColors?.calendar },
                    { name: 'Family', color: null },
                  ],
                },
              ]
            : [],
          nameDays: selection.nameDayCalendarIds?.length ? nameDays : null,
          holidays,
          hasTaskLists: selection.taskListIds.length > 0,
          tasks,
          unavailableTaskLists,
        };
        break;
      }
      eventReads++;
      result = {
        hasCalendars: true,
        unavailable: 0,
        events: [
          { title: '<b>Meeting</b>', start: '2026-11-28T13:00:00+01:00', allDay: false },
          { title: 'Holiday', start: '2026-11-27', allDay: true },
        ],
      };
      break;
    default:
      throw new Error(`Unexpected request ${url}`);
  }
  return { ok: true, json: async () => result || status };
};

(async () => {
  window.eval(fs.readFileSync('web/google-agenda.js', 'utf8'));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(el('googleConnect').disabled, true);
  const interval = el('googleSyncInterval');
  assert.deepEqual(
    [...interval.options].map((option) => Number(option.value)),
    [30, 60, 300, 600, 1800, 3600],
  );
  interval.value = '300';
  await interval.onchange();
  assert.equal(syncSeconds, 300);
  const file = el('googleClientFile');
  Object.defineProperty(file, 'files', {
    value: [{ size: 65, text: async () => '{"installed":{"client_secret":"test-secret"}}' }],
  });
  await file.onchange();
  assert.equal(el('googleConnect').disabled, false);
  await el('googleConnect').onclick();
  assert.equal(el('googleAuthorization').hidden, false);
  assert.equal(el('googleAuthorization').href, 'https://accounts.google.com/example');
  status = { ...status, connected: true, pending: false };
  await poll();
  assert.equal(el('googleAuthorization').hidden, true);
  await el('googleSources').onclick();
  assert.equal(
    el('googleCalendars').firstChild.querySelector('label').textContent.trim(),
    '<b>calendar</b>',
  );
  assert.equal(el('googleCalendars').querySelector('b'), null);
  assert.equal(el('googleTaskLists').querySelector('input').checked, true);
  const calendar = el('googleCalendars').querySelector('input');
  const color = el('googleCalendars').querySelector('input[type="color"]');
  assert.equal(color.hidden, true);
  calendar.checked = true;
  calendar.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(color.hidden, false);
  const second = el('googleCalendars').lastChild;
  const secondCheckbox = second.querySelector('input');
  const role = second.querySelector('select');
  assert.equal(role.disabled, true);
  secondCheckbox.checked = true;
  secondCheckbox.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(role.disabled, false);
  role.value = 'nameDayCalendarIds';
  role.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(second.querySelector('input[type="color"]').hidden, true);
  assert.equal(el('googleSaveSources').disabled, false);
  await el('googleSaveSources').onclick();
  assert.deepEqual(selection.calendarIds, ['calendar']);
  assert.equal(el('googleSaveSources').disabled, true);
  color.value = '#f97316';
  color.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(el('googleSaveSources').disabled, false);
  await el('googleSaveSources').onclick();
  assert.deepEqual(selection.calendarColors, { calendar: '#f97316' });
  assert.deepEqual(selection.nameDayCalendarIds, ['z']);
  assert.deepEqual(selection.taskListIds, ['inbox']);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(el('sidebarAgenda').hidden, false);
  assert.equal(el('sidebarOpenTasks').hidden, false);
  assert.equal(el('openTasksPanel').hidden, false);
  assert.equal(el('sidebarOpenTasks').querySelector('h3').textContent.trim(), 'Open tasks');
  assert.equal(el('openTasksPanel').querySelector('summary').textContent.trim(), 'Open tasks');
  assert.equal(el('dailyBriefingTasks').parentElement.textContent.trim(), 'Open tasks');
  assert.equal(
    el('googleTaskReminders').parentElement.textContent.trim(),
    'Remind me about Google Tasks due today or overdue',
  );
  const taskItems = el('sidebarOpenTaskItems');
  assert.equal(taskItems.querySelector('b'), null);
  assert.equal(
    taskItems.firstElementChild.querySelector('[data-task-title]').textContent,
    '<b>Pay bill</b>',
  );
  assert.equal(taskItems.firstElementChild.querySelector('time').dateTime, '2026-01-01');
  assert.equal(taskItems.lastElementChild.querySelector('time').hidden, true);
  tasks = [];
  await poll();
  assert.equal(el('sidebarOpenTaskStatus').textContent, 'No open tasks.');
  assert.equal(el('openTaskStatus').textContent, 'No open tasks.');
  unavailableTaskLists = 1;
  await poll();
  assert.equal(el('sidebarOpenTaskStatus').textContent, 'Some task lists could not be loaded.');
  assert.equal(el('openTaskStatus').textContent, 'Some task lists could not be loaded.');
  const sidebarEvent = el('sidebarEvents').firstElementChild;
  assert.match(sidebarEvent.textContent, /<b>Meeting<\/b>/);
  assert.doesNotMatch(sidebarEvent.textContent, /calendar|Family/);
  const [dot, fallbackDot] = sidebarEvent.querySelectorAll('.sidebar-calendar-dot');
  assert.equal(dot, sidebarEvent.querySelector('[data-event-calendars]').firstElementChild);
  assert.equal(dot.title, '<b>calendar</b>');
  assert.equal(dot.style.backgroundColor, 'rgb(249, 115, 22)');
  assert.equal(fallbackDot.title, 'Family');
  assert.equal(fallbackDot.style.backgroundColor, 'rgb(59, 130, 246)');
  assert.equal(el('sidebarEvents').querySelector('b'), null);
  const dayText = (id) => el(id).textContent.trim().replace(/\s+/g, ' ');
  assert.equal(dayText('sidebarNameDays'), 'Name day today: Blanka');
  assert.equal(el('sidebarNameDays').hidden, false);
  assert.equal(el('sidebarHolidays').hidden, true);
  holidays = ['Christmas'];
  await poll();
  assert.equal(dayText('sidebarHolidays'), 'Public holiday today: Christmas');
  assert.equal(el('sidebarHolidays').hidden, false);
  nameDays = [];
  await poll();
  assert.equal(el('sidebarNameDays').hidden, true);
  assert.equal(el('sidebarHolidays').hidden, false);
  holidays = [];
  await poll();
  assert.equal(el('sidebarCalendarDays').hidden, true);
  assert.equal(el('sidebarUpcoming').hidden, false);
  await el('googleSources').onclick();
  assert.equal(el('googleCalendars').querySelector('input[type="color"]').value, '#f97316');
  assert.equal(el('googleCalendars').lastChild.querySelector('select').value, 'nameDayCalendarIds');
  assert.equal(el('googleSaveSources').disabled, true);
  const upcoming = el('googleUpcomingPanel');
  assert.equal(upcoming.hidden, false);
  assert.equal(eventReads, 0);
  upcoming.open = true;
  upcoming.dispatchEvent(new window.Event('toggle'));
  await new Promise((resolve) => setImmediate(resolve));
  const events = el('googleUpcomingItems');
  assert.equal(events.children.length, 2);
  assert.match(events.firstChild.textContent.replace(/\s+/g, ' '), /All day.*Holiday/);
  assert.match(events.lastChild.textContent, /<b>Meeting<\/b>/);
  assert.equal(events.querySelector('b'), null);
  assert.equal(window.localStorage.length, 0);
  await el('googleDisconnect').onclick();
  assert.equal(el('googleSourceLists').hidden, true);
  assert.equal(el('googleCalendars').childElementCount, 0);
  assert.equal(upcoming.hidden, true);
  assert.equal(events.childElementCount, 0);
  assert.equal(el('sidebarAgenda').hidden, true);
  console.log('Google Calendar and Tasks settings UI passed.');
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => dom.window.close());
