(() => {
  'use strict';
  const el = (id) => document.getElementById(id);
  const staleLimit = 60 * 60_000;
  let reading = null;
  let locationKey = null;
  let lastRefresh = -Infinity;
  let revision = 0;
  let refreshing = false;
  let pendingSettings = 0;
  let clockTimer;
  let weatherTimer;

  function updateClock() {
    clearTimeout(clockTimer);
    if (document.hidden) return;
    const now = new Date();
    const locale = window.HlasI18n.locale;
    const time = el('todayTime');
    const date = el('todayDate');
    const pad = (value) => String(value).padStart(2, '0');
    time.dateTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    time.textContent = new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(now);
    date.dateTime = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    date.textContent = new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(now);
    clockTimer = setTimeout(updateClock, 60_000 - (now.getTime() % 60_000));
  }

  // Open-Meteo uses WMO codes for the current weather.
  function appearance({ code, day }) {
    const partlyCloudy = day ? 'ph-light ph-cloud-sun' : 'ph-light ph-cloud-moon';
    if (code === 0) return [day ? 'ph-light ph-sun' : 'ph-light ph-moon', 'Clear sky'];
    if (code === 1) return [partlyCloudy, 'Mostly clear'];
    if (code === 2) return [partlyCloudy, 'Partly cloudy'];
    if (code === 3) return ['ph-light ph-cloud', 'Overcast'];
    if ([45, 48].includes(code)) return ['ph-light ph-cloud-fog', 'Fog'];
    if ([51, 53, 55].includes(code)) return ['ph-light ph-cloud-rain', 'Drizzle'];
    if ([56, 57, 66, 67].includes(code))
      return ['ph-light ph-cloud-rain', 'Freezing precipitation'];
    if ([61, 63, 65, 80, 81, 82].includes(code)) return ['ph-light ph-cloud-rain', 'Rain'];
    if (code === 'sleet') return ['ph-light ph-snowflake', 'Sleet'];
    if ([71, 73, 75, 77, 85, 86].includes(code)) return ['ph-light ph-cloud-snow', 'Snow'];
    if (code === 95) return ['ph-light ph-cloud-lightning', 'Thunderstorm'];
    if ([96, 99].includes(code)) return ['ph-light ph-cloud-lightning', 'Thunderstorm with hail'];
    return ['', 'Weather conditions'];
  }

  function render(status = '') {
    el('todayWeather').hidden = !reading;
    el('todayWeatherDetails').hidden = !reading;
    el('todayWeatherStatus').hidden = !status;
    el('todayWeatherStatus').textContent = status;
    if (!reading) return;
    const { weather, mode, provider } = reading;
    const source = el('todayWeatherSource');
    const credit =
      provider === 'open-meteo' ? 'Weather data by Open-Meteo' : 'Location data by Open-Meteo';
    source.hidden = provider !== 'open-meteo' && mode === 'browser';
    source.title = credit;
    source.setAttribute('aria-label', credit);
    const [iconClass, description] = appearance(weather);
    el('todayWeatherIcon').className = iconClass ? `weather-icon ${iconClass}` : 'weather-icon';
    el('todayWeatherCondition').textContent = description;
    el('todayWeatherPlace').textContent =
      mode === 'browser' ? window.HlasI18n.t('Current browser location') : weather.place;
    const temperature = new Intl.NumberFormat(window.HlasI18n.locale, {
      maximumFractionDigits: 1,
      style: 'unit',
      unit: 'celsius',
    }).format(weather.temperature);
    el('todayTemperature').textContent = temperature;
  }

  function scheduleWeather() {
    clearTimeout(weatherTimer);
    if (
      document.hidden ||
      el('companionTools').hidden ||
      !el('weatherEnabled').checked ||
      window.HlasDesktop?.companion ||
      pendingSettings ||
      refreshing
    )
      return;
    const interval = Number(el('weatherRefreshMinutes').value) * 60_000;
    const delay = lastRefresh + interval - performance.now();
    if (delay > 0) weatherTimer = setTimeout(scheduleWeather, delay);
    else refresh();
  }

  async function refresh() {
    const request = ++revision;
    lastRefresh = performance.now();
    refreshing = true;
    try {
      const place = await window.HlasLocation.resolve({ passive: true });
      if (request !== revision) return;
      let location = place && { mode: place.mode, text: place.text };
      if (place?.mode === 'browser') {
        location = {
          mode: 'browser',
          latitude: Number(place.latitude.toFixed(2)),
          longitude: Number(place.longitude.toFixed(2)),
        };
      }
      const key = JSON.stringify(location);
      if (key !== locationKey || (reading && performance.now() - reading.received >= staleLimit)) {
        reading = null;
        locationKey = key;
        render();
      }
      if (!location) {
        render('Set a location to see weather.');
        return;
      }

      const response = await fetch('/api/weather', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Local-Token': window.HlasSettings.csrf,
        },
        body: JSON.stringify({ location, language: window.HlasI18n.language }),
      });
      if (!response.ok) throw new Error('Weather request failed.');
      const { enabled, provider, weather } = await response.json();
      if (request !== revision) return;
      reading = weather
        ? { weather, mode: location.mode, provider, received: performance.now() }
        : null;
      render(
        enabled === false || weather
          ? ''
          : 'Weather location not found. Check the town in the location settings.',
      );
    } catch {
      if (request === revision)
        render(reading ? 'Showing last available weather.' : 'Weather is temporarily unavailable.');
    } finally {
      if (request === revision) {
        refreshing = false;
        scheduleWeather();
      }
    }
  }

  function clearWeather() {
    revision++;
    refreshing = false;
    locationKey = null;
    reading = null;
    render();
    lastRefresh = -Infinity;
  }

  function locationChanged() {
    clearWeather();
    scheduleWeather();
  }

  el('browserLocation').addEventListener('change', locationChanged);
  el('staticLocation').addEventListener('change', locationChanged);
  window.addEventListener('hlas:online-policy', locationChanged);
  for (const id of ['weatherEnabled', 'weatherProvider', 'weatherRefreshMinutes'])
    el(id).addEventListener('change', async () => {
      pendingSettings++;
      if (id !== 'weatherRefreshMinutes') clearWeather();
      scheduleWeather();
      try {
        await window.HlasSettings.flush();
      } finally {
        pendingSettings--;
        scheduleWeather();
      }
    });
  function updateVisiblePanel() {
    updateClock();
    scheduleWeather();
  }
  document.addEventListener('visibilitychange', updateVisiblePanel);
  window.addEventListener('focus', updateVisiblePanel);
  window.addEventListener('hlas:side-panels', scheduleWeather);
  window.addEventListener('hlas:desktop-mode', scheduleWeather);
  window.addEventListener('hlas:ui-language', () => {
    const status = el('todayWeatherStatus');
    if (reading) render(status.hidden ? '' : window.HlasI18n.english(status.textContent));
    updateClock();
  });
  navigator.permissions
    ?.query({ name: 'geolocation' })
    .then((permission) => {
      permission.addEventListener('change', () => {
        if (el('browserLocation').checked) locationChanged();
      });
    })
    .catch(() => {});
  updateVisiblePanel();
})();
