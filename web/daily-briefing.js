(() => {
  'use strict';
  const el = (id) => document.getElementById(id);
  const settings = window.HlasSettings;
  const playedDates = new Set();
  let patterns = [];
  let calendarAvailable = false;
  let tasksAvailable = false;
  let locationPermission;
  let availabilityRequest = 0;
  let presence = 'unknown';
  let chatBusy = false;
  let audioBusy = false;
  let preparingRecognition = false;
  let running = false;
  let cancelPlayback;
  let timer;

  function updateControls() {
    el('dailyBriefingTime').disabled = !el('dailyBriefingAuto').checked;
    el('dailyBriefingCalendar').disabled = !calendarAvailable;
    el('dailyBriefingTasks').disabled = !tasksAvailable;
    el('googleTaskReminders').disabled = !tasksAvailable;
    el('googleTaskReminderTime').disabled = !tasksAvailable || !el('googleTaskReminders').checked;
    el('dailyBriefingWeather').disabled =
      !el('weatherEnabled').checked ||
      !(
        el('staticLocation').value.trim() ||
        (el('browserLocation').checked && locationPermission?.state === 'granted')
      );
  }

  async function refreshAvailability() {
    const request = ++availabilityRequest;
    try {
      const response = await fetch('/api/daily-briefing');
      if (!response.ok) throw new Error('Could not load daily briefing settings.');
      const { commands, calendar, tasks } = await response.json();
      if (request !== availabilityRequest) return;
      patterns = commands.tasks.map((pattern) => new RegExp('^(?:' + pattern + ')$', 'u'));
      calendarAvailable = calendar;
      tasksAvailable = tasks;
    } catch (error) {
      if (request !== availabilityRequest) return;
      calendarAvailable = tasksAvailable = false;
      console.warn('Could not load daily briefing settings.', error);
    }
    updateControls();
    window.dispatchEvent(new CustomEvent('hlas:daily-briefing-commands'));
    schedule();
  }

  function matches(text) {
    if (window.HlasReactions?.matchesBriefing(text)) return true;
    let question = text
      .toLowerCase()
      .replace(/[,.!?;:]+/gu, ' ')
      .trim()
      .replace(/\s+/gu, ' ');
    const addresses = ['mika', 'miko', el('assistantName').value, el('assistantAddress').value]
      .map((address) => address.toLowerCase().trim())
      .filter(Boolean)
      .sort((left, right) => right.length - left.length);
    const address = addresses.find((value) => question.startsWith(value + ' '));
    if (address) question = question.slice(address.length + 1);
    return patterns.some((pattern) => pattern.test(question));
  }

  async function location(options) {
    return !el('dailyBriefingWeather').disabled && el('dailyBriefingWeather').checked
      ? window.HlasLocation.resolve(options)
      : null;
  }

  function localDate(now) {
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((value) => String(value).padStart(2, '0'))
      .join('-');
  }

  function wanted() {
    return (
      document.documentElement.dataset.appState === 'ready' &&
      presence === 'present' &&
      !document.hidden &&
      el('dailyBriefingAuto').checked &&
      el('cameraEnabled').checked &&
      el('speechEnabled').checked &&
      !window.HlasResources?.active &&
      ['Date', 'Calendar', 'Tasks', 'Weather'].some((part) => {
        const input = el('dailyBriefing' + part);
        return input.checked && !input.disabled;
      })
    );
  }

  function canSpeak(day) {
    return (
      wanted() &&
      day === localDate(new Date()) &&
      window.HlasVoiceReadiness.readyForBriefing &&
      el('toggleMikaSound').dataset.state !== 'muted' &&
      !chatBusy &&
      !audioBusy &&
      !window.HlasListener?.occupied
    );
  }

  async function requestBriefing(body, keepalive = false) {
    const response = await fetch('/api/daily-briefing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Local-Token': settings.csrf },
      body: JSON.stringify(body),
      keepalive,
    });
    const briefing = await response.json();
    if (!response.ok) throw new Error(briefing.error || 'Could not read the daily briefing.');
    return briefing;
  }

  async function speak(day) {
    await settings.beforeSend();
    const place = await location({ passive: true });
    if (!canSpeak(day) || window.HlasSpeech.busy) return;
    const briefing = await requestBriefing({
      client_clock: window.HlasTime.capture(),
      location: place,
    });
    if (briefing.played) playedDates.add(briefing.date);
    if (!briefing.claim) return;
    const update = (action) =>
      requestBriefing({ date: briefing.date, token: briefing.claim, action }, true);
    let active = true;
    let played = false;
    const lease = setInterval(async () => {
      try {
        active = (await update('renew')).updated;
      } catch (error) {
        console.warn('Could not renew the daily briefing playback claim.', error);
      }
    }, 60000);
    try {
      if (briefing.date !== day || !canSpeak(day) || window.HlasSpeech.busy) return;
      played = await new Promise((resolve) => {
        let started = false;
        const finish = (error) => {
          cancelPlayback = undefined;
          resolve(started && !error);
        };
        cancelPlayback = () => window.HlasSpeech.stopRemark();
        const accepted = window.HlasSpeech.previewRemark({
          text: briefing.text,
          reaction: true,
          segment: true,
          waitForAudio: true,
          canPlay: () => active && canSpeak(day),
          onPlay: () => {
            started = true;
          },
          onEnd: finish,
        });
        if (!accepted) finish();
      });
      if (played) playedDates.add(day);
    } finally {
      clearInterval(lease);
      await update(played ? 'played' : 'release');
    }
  }

  function schedule(delay = 0) {
    if (cancelPlayback && !wanted()) cancelPlayback();
    clearTimeout(timer);
    timer = setTimeout(check, delay);
  }

  async function check() {
    if (running || !wanted()) return;
    const now = new Date();
    const day = localDate(now);
    const [hour, minute] = (el('dailyBriefingTime').value || '00:00').split(':').map(Number);
    const due = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute);
    if (due > now) {
      schedule(due - now);
      return;
    }
    if (playedDates.has(day)) {
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      schedule(midnight - now);
      return;
    }
    if (
      el('recognitionEnabled').checked &&
      !window.HlasVoiceReadiness.recognitionPhase &&
      !preparingRecognition
    ) {
      preparingRecognition = true;
      Promise.resolve(window.HlasRecognition.prepare())
        .catch((error) => console.warn('Could not prepare speech recognition.', error))
        .finally(() => {
          preparingRecognition = false;
          schedule();
        });
    }
    if (!canSpeak(day) || window.HlasSpeech.busy) {
      schedule(3000);
      return;
    }
    running = true;
    let delay = 10000;
    try {
      await speak(day);
      if (playedDates.has(day)) delay = 0;
    } catch (error) {
      console.warn('Could not read the daily briefing.', error);
      delay = 30000;
    } finally {
      running = false;
      schedule(delay);
    }
  }

  window.HlasDailyBriefing = { matches, location };
  window.addEventListener('hlas:google-agenda-changed', refreshAvailability);
  window.addEventListener('hlas:camera-presence-state', (event) => {
    presence = event.detail;
    schedule();
  });
  window.addEventListener('hlas:chat-state', (event) => {
    const changed = chatBusy !== event.detail.busy;
    chatBusy = event.detail.busy;
    if (changed) schedule();
  });
  window.addEventListener('hlas:manual-audio-state', (event) => {
    audioBusy = event.detail.busy;
    schedule();
  });
  for (const event of ['hlas:ready', 'hlas:voice-readiness', 'hlas:resource-state'])
    window.addEventListener(event, () => schedule());
  window.addEventListener('hlas:settings-visibility', refreshAvailability);
  window.addEventListener('pagehide', () => cancelPlayback?.());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshAvailability();
    else schedule();
  });
  for (const id of [
    'browserLocation',
    'cameraEnabled',
    'dailyBriefingAuto',
    'dailyBriefingTime',
    'dailyBriefingCalendar',
    'dailyBriefingDate',
    'dailyBriefingTasks',
    'dailyBriefingWeather',
    'googleTaskReminders',
    'speechEnabled',
    'staticLocation',
    'weatherEnabled',
  ]) {
    el(id).addEventListener('change', () => {
      updateControls();
      schedule();
    });
  }
  navigator.permissions
    ?.query({ name: 'geolocation' })
    .then((permission) => {
      locationPermission = permission;
      permission.addEventListener('change', updateControls);
      updateControls();
    })
    .catch(() => {});
  updateControls();
  refreshAvailability();
})();
