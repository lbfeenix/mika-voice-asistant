const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

const settle = () => new Promise((resolve) => setImmediate(resolve));
const read = (file) => fs.readFileSync(file, 'utf8');

async function main() {
  const { window } = new JSDOM(readPageHtml(), {
    url: 'http://localhost:8765/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const el = (id) => window.document.getElementById(id);
  const load = (file) => window.eval(read(`web/${file}.js`));
  const change = (id) => el(id).dispatchEvent(new window.Event('change'));
  const defaults = JSON.parse(read('config.defaults.json'));
  const permission = new window.EventTarget();
  permission.state = 'prompt';
  const gps = [];
  const requests = [];
  const saved = { staticLocation: 'Olomouc, CZ' };
  let weatherTime = 0;
  Object.defineProperty(window.performance, 'now', { value: () => weatherTime });
  window.localStorage.setItem(
    'hlas.device.v1',
    JSON.stringify({
      version: 1,
      values: { browserLocation: true },
    }),
  );
  Object.defineProperties(window.navigator, {
    permissions: { value: { query: async () => permission } },
    geolocation: {
      value: { getCurrentPosition: (receive) => gps.push(receive) },
    },
  });
  window.fetch = async (path, options) => {
    if (path === '/api/weather') {
      assert.equal(options.headers['X-Local-Token'], 'test');
      const provider = saved.weatherProvider ?? defaults.settings.weatherProvider;
      return new Promise((resolve) => {
        requests.push({
          provider,
          location: JSON.parse(options.body).location,
          reply: (weather) => resolve({ ok: true, json: async () => ({ provider, weather }) }),
        });
      });
    }
    if (path.startsWith('/locales/'))
      return { ok: true, json: async () => JSON.parse(read('web' + path)) };
    assert.equal(path, '/api/settings');
    if (options?.body) Object.assign(saved, JSON.parse(options.body).values);
    return {
      ok: true,
      json: async () => ({
        csrf: 'test',
        defaults: defaults.settings,
        deviceDefaults: defaults.device,
        values: saved,
      }),
    };
  };
  try {
    load('i18n');
    await window.HlasI18n.ready;
    load('settings');
    await window.HlasSettings.ready;
    load('conversation');
    load('location');
    load('weather');
    await settle();
    assert.match(el('todayTime').dateTime, /^\d{2}:\d{2}$/);
    assert.match(el('todayDate').dateTime, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(gps.length, 0, 'Weather must not trigger the geolocation permission prompt');
    assert.deepEqual(requests[0].location, { mode: 'static', text: 'Olomouc, CZ' });

    permission.state = 'granted';
    permission.dispatchEvent(new window.Event('change'));
    await settle();
    gps[0]({ coords: { latitude: 49.59377, longitude: 17.25911, accuracy: 10 } });
    await settle();
    assert.deepEqual(requests[1].location, { mode: 'browser', latitude: 49.59, longitude: 17.26 });
    const reading = { code: 2, day: false, temperature: 7.3, place: '' };
    requests[1].reply(reading);
    requests[0].reply({ code: 3, day: true, temperature: 99, place: 'Olomouc' });
    await settle();
    assert.ok(el('todayWeatherIcon').matches('.ph-light.ph-cloud-moon[aria-hidden="true"]'));
    assert.match(el('todayTemperature').textContent, /7,3/);
    assert.equal(el('todayWeatherCondition').textContent, 'Polojasno');
    window.HlasI18n.setLanguage('en');
    await settle();
    assert.match(el('todayTemperature').textContent, /7\.3/);
    assert.equal(el('todayWeatherCondition').textContent, 'Partly cloudy');

    el('browserLocation').checked = false;
    change('browserLocation');
    await settle();
    el('weatherEnabled').checked = false;
    change('weatherEnabled');
    requests[2].reply(reading);
    await settle();
    assert.equal(
      el('todayWeather').hidden,
      true,
      'An in-flight response cannot restore disabled weather',
    );
    assert.ok(el('todayTime').textContent);
    assert.deepEqual(
      Array.from(el('weatherRefreshMinutes').options, (option) => option.value),
      ['1', '5', '10', '30', '60'],
    );
    assert.equal(el('weatherRefreshMinutes').value, '10');
    el('weatherRefreshMinutes').value = '1';
    change('weatherRefreshMinutes');
    el('weatherProvider').value = 'met-norway';
    change('weatherProvider');
    el('weatherEnabled').checked = true;
    change('weatherEnabled');
    await settle();
    assert.equal(saved.weatherRefreshMinutes, '1');
    assert.equal(requests[3].provider, 'met-norway');
    requests[3].reply({ ...reading, code: 'sleet', place: 'Olomouc' });
    await settle();
    assert.ok(el('todayWeatherIcon').matches('.ph-light.ph-snowflake'));
    assert.ok(!el('todayWeatherIcon').classList.contains('ph-cloud-moon'));
    assert.equal(el('todayWeatherCondition').textContent, 'Sleet');
    assert.equal(el('todayWeatherSource').title, 'Location data by Open-Meteo');
    weatherTime = 59_999;
    window.dispatchEvent(new window.Event('focus'));
    await settle();
    assert.equal(requests.length, 4);
    weatherTime++;
    window.dispatchEvent(new window.Event('focus'));
    await settle();
    assert.equal(requests[4].provider, 'met-norway');
    el('weatherProvider').value = 'open-meteo';
    change('weatherProvider');
    await settle();
    assert.equal(requests[5].provider, 'open-meteo');
    requests[5].reply(reading);
    requests[4].reply({ ...reading, temperature: 99 });
    await settle();
    assert.match(el('todayTemperature').textContent, /7\.3/);
    assert.equal(el('todayWeatherSource').title, 'Weather data by Open-Meteo');
    console.log(
      'OK: local clock, weather permission, refresh interval, provider switch and late responses.',
    );
  } finally {
    window.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
