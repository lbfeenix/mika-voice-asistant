# Calendar, weather and reminders

[Documentation index](../README.md)

## Google Calendar and Tasks with Google Personal Mode

In **Settings → Integrations → Google Calendar and Tasks**, open **Google Personal Mode**.
In Google, choose your personal project, create a **Desktop app** client and download its JSON.
Select the file in Mika, click **Connect Google account** and open **Sign in with Google** in
your browser. Grant read access to calendars, calendar events and tasks.
[Google setup guide](https://developers.google.com/workspace/guides/workspace-cli#quick_setup_personal_mode)

**Check Google access** loads available calendars and task lists. Select the sources Mika should
use and click **Save Google sources**. An empty selection leaves all sources disabled. Select the
sources again after reconnecting the account.
For each selected calendar, choose **Events**, **Name days** or **Public holidays**.
You can choose a color for each event calendar. The left panel shows up to five upcoming
events with their dates and times. The colored dot identifies the source calendar. Hover
over it to see the calendar name.
Below the events, the panel shows today’s name days and public holiday when the selected
sources provide them. The daily briefing also uses name-day calendars.
Event lists, reminders and calendar questions use calendars marked **Events**.
If Google denies access, check whether the Google Calendar API and Google Tasks API are enabled in
your personal project. Mika encrypts the client configuration and refresh token for the current
Windows user. **Disconnect Google account** removes the local token and asks Google to revoke
access. The client configuration is kept for the next connection.

Set **Calendar refresh interval** to 30 seconds or 1, 5, 10, 30 or 60 minutes. The default is one
minute. Mika also fetches calendars when the backend starts and when the selection changes.
Opening **Upcoming Google events** loads events from the selected calendars for the next 29 days.
It shows the start and title of events, including all-day events and events without reminders. On refresh, the left panel and the list in Settings include events in progress until they end.
For timed events, Mika uses event-specific reminder offsets or the calendar defaults. It delivers
them like local reminders. Mika uses speech when available and falls back to Windows notifications.
If fetching fails, Mika waits for the next successful fetch. If several
reminder times passed meanwhile, it delivers the most recent one as long as the event has yet to
start. A zero-minute reminder is delivered at the event start with a one-minute tolerance.

The left panel and the expandable **Open tasks** section show incomplete tasks from the selected
lists, including tasks without a due date. Overdue tasks are labeled next to their dates. You can
also ask **“Mika, what are my open tasks?”**.

**Remind me about Google Tasks due today or overdue** is off by default. When enabled, Mika sends
one reminder per eligible task per day at the configured time, using the backend computer's time
zone. If Mika is off or the data is unavailable at that time, the reminder can arrive later that
day. The same delivery rules apply as for event reminders.

In a typed or spoken conversation, ask about selected calendars with questions like **“Mika,
what's on my calendar tomorrow?”** or **“What's on my calendar on December 3?”** ChatGPT and local
Ollama models with tool support receive results for the requested day from the local MCP tool
`list_calendar_events`. This works beyond the preview window, includes all-day events and uses
your time zone unless you specify another one. When you use ChatGPT, event titles and times are
sent to the model as context for its answer. The `/mcp` endpoint runs on the local backend and
requires its access token.

Mika handles direct questions like **“What's on my calendar next week?”** locally through MCP.
It calculates the Monday-to-Sunday boundaries using the device time and builds the answer from
all retrieved days. The `list_calendar_events_in_range` tool is also available to the model for
other ranges of up to 31 days.
Mika calculates dates for common relative periods. The `list_relative_calendar_events` tool
accepts a direction, unit and count for days, weeks and weekends within a 31-day span. “The next
three weeks” start next Monday, and each weekend covers Saturday and Sunday. Asking about both
weekends returns two separate groups.

## Daily briefing

In **Settings → Integrations → Daily briefing**, choose the date and name days, open tasks,
today's events and the weather forecast. Google options become available after you select their
sources. Weather requires the integration to be enabled and a default or permitted location.
The date is always available, and name days come from the selected calendar. The briefing includes
all-day events and tasks with future or missing due dates. If a selected source fails, Mika reads
the sections it can retrieve.

With camera presence detection enabled, Mika automatically reads the briefing once per local day.
It waits for the selected voice and, if enabled, speech recognition to be ready. Playback starts
while you are still in front of the camera and no other conversation or playback is active. The
backend remembers successful playback after a restart and across open windows. Automatic playback
has a separate switch that is available when the camera and speech synthesis are enabled.
If the browser requires a gesture before playing sound, click **Enable audio**.

At any time, say or type **“Mika, read me the daily briefing”**. Edit the trigger phrases for the
current conversation language in **Settings → Event reactions → Daily briefing**. See active
phrases in **Help → Commands**. Disabling the reaction or clearing its phrases prevents activation
by command in that language. Presence-triggered playback has its own switch under Integrations.
Mika builds the response directly from available sources, including when the language model is
disabled. Depending on the hours available from MET Norway, the forecast may cover the rest of the day.

## Local date, time and weather

The **Today** panel in the left conversation column shows the date and time based on the device clock
and time zone. It updates every minute and when you return to the tab or window.
The temperature in °C and the weather icon show modeled conditions for the configured location.
While the panel is visible, it checks the weather every 1, 5, 10, 30 or 60 minutes. Weather is on by default,
with a 10-minute interval. The provider determines how often new data becomes available. If a check fails,
Mika marks the last reading for the same location as outdated and displays it for up to an hour after fetching it.

In **Settings → Integrations → Weather**, choose a provider and refresh interval or turn weather off.
The default provider, [Open-Meteo](https://open-meteo.com/en/docs), requires no key and is free for
noncommercial use. [MET Norway](https://api.met.no/doc/locationforecast/HowTO) offers a global forecast
without a key. Mika waits until a cached MET Norway response expires before requesting another one.
The weather settings link to the data sources, license and MET Weather API terms.

The selected provider receives coordinates rounded to two decimal places. MET Weather API terms apply
when you select MET Norway. Mika uses the browser location or looks up the town through Open-Meteo. For example, it looks up “Praha, CZ” from the full address
“Václavské náměstí 68, 110 00 Praha 1, Česko”. It also accepts a town, a town and country, or a postal code
known to Open-Meteo. Weather does not prompt for location permission on load. It uses the browser
location when **Use current browser location** is enabled and permission is granted. Otherwise it uses the default
location. Geocoding and weather results are cached temporarily in memory.
The interface and weather icons use the locally bundled [Phosphor Light](https://github.com/phosphor-icons/web)
webfont under the MIT license. `python -m unittest tests.test_weather` and `node tests/test_weather.cjs`
cover weather and refresh behavior.

Each question includes current UTC time, the browser's local offset and its time zone.
This works with location disabled and no address entered. “Today” and “tomorrow” refer to this time,
not the home server's clock. For web search, the browser time zone takes precedence over the location's time zone.
The offset includes current daylight saving time and comes from the device clock.
If an older client sends no time, server time is used. No location or other permission is needed.
Time is captured when sending, not just when opening the page.

### Default and current location

**Settings → My profile** contains **Use current browser location** and **Default town or address**.
The checkbox is initially off and belongs to the browser; the static location is shared in server configuration.

- Off: the entered static town/address is sent with the question. An empty field means no default location.
- On: with permission, the browser supplies coordinates and estimated accuracy. Each question requests them again;
  the browser may reuse a position up to 30 seconds old. No continuous tracking is used.
- If permission is denied, lookup times out or location is unavailable, the static location is used and the panel
  explains why. A denial is not requested repeatedly on the same page; toggle the checkbox off/on to retry.
- After reloading, a saved enabled choice does not prompt for permission on its own. The browser may
  request permission when you send a question. Weather uses the browser location once access is granted.

Coordinates are not saved in `localStorage` or a separate location history. Location information is context for
the question sent to OpenAI; the assistant may mention the area in an answer retained in history.
Current browser location replaces the static location. A place explicitly named in the question takes priority.
The browser time zone is also sent while traveling. Coordinates and any town identification are handled by the model with web search.

Geolocation requires browser permission and a secure context (HTTPS or local loopback).
The server is still accessible only on this PC through `127.0.0.1`; network/mobile access and HTTPS are not configured.
This prepares location support for mobile use without making the app accessible on a phone.
See [Geolocation API](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition).
Verification: `node tests/test_location.cjs`, `python -m unittest tests.test_location`.
Local checks: `node tests/test_web_frontend.cjs`, `node tests/test_settings_view.cjs`,
`python -m unittest tests.test_backend tests.test_chatgpt`.

## Reminders

The bell in the conversation toolbar opens **Notifications**, a separate history of fired reminders. Its badge counts unread entries. Select an entry to mark it read; opening the list, spoken playback and Windows delivery do not mark entries read. The list starts with the latest 20 entries; **Load more** retrieves older ones. Reminders, history and read state are stored in the shared `.local/conversations.sqlite3`, in the `reminders` and `notifications` tables, and survive restarts and deletion of the scheduled reminder. Delivery retries reuse the same entry. History starts with reminders fired after this feature is installed; previously completed reminders are not imported. Reminders and notification history, including read state, are included in database backups and restores. `notifications.reminder_id` is a foreign key to `reminders.id`; deleted reminders remain marked as deleted in the database to preserve each notification's source. On first startup, the original `reminders.json` and `notifications.sqlite3` are migrated automatically, including IDs and read state. The original files remain untouched and are no longer used after successful migration. Older notifications whose reminders were already deleted retain the original ID and text; unknown reminder timestamps remain null. Older backups do not contain this data.

In **Settings → Reminders**, enter the text and a future date and time, then click **Add reminder**. Reminders are stored locally; the server checks their due times while running. The application page must be open for spoken playback.

When a reminder is due, Mika tries spoken playback first. Windows delivers a notification if
the toolbar audio control is muted, speech is disabled, the page is closed, resource saving is
active, or playback fails to finish. Mika marks the reminder complete after playback is confirmed
or Windows accepts the notification. Failed delivery is retried. On other systems, a reminder
waits for spoken playback. Previously completed reminders are not automatically restored.
