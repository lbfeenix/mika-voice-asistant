const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const distributionDefaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8'));
Object.assign(distributionDefaults.settings, {
  locationHighAccuracy: false,
  locationTimeoutMs: 12000,
  locationMaxAgeMs: 90000,
});
const dom = new JSDOM(readPageHtml(), {
  url: 'http://127.0.0.1:8765/',
  runScripts: 'outside-only',
});
const w = dom.window,
  el = (id) => w.document.getElementById(id);
let requests = [];
Object.defineProperty(w.navigator, 'geolocation', {
  value: {
    getCurrentPosition(success, error, options) {
      requests.push({ success, error, options });
    },
  },
});
let config = { values: {}, csrf: 'test' };
const lookups = [];
w.fetch = async (path, options = {}) => {
  if (path === '/api/location/geocode') {
    lookups.push(options);
    return { ok: true, json: async () => ({ location: { latitude: 49.59, longitude: 17.25 } }) };
  }
  if (options.body) Object.assign(config.values, JSON.parse(options.body).values);
  return {
    ok: true,
    json: async () => ({
      ...config,
      defaults: distributionDefaults.settings,
      deviceDefaults: distributionDefaults.device,
    }),
  };
};
w.eval(fs.readFileSync('web/settings.js', 'utf8'));
const settle = () => new Promise((r) => setImmediate(r));
(async () => {
  await w.HlasSettings.ready;
  w.eval(fs.readFileSync('web/location.js', 'utf8'));
  assert.equal(el('browserLocation').checked, false);
  assert.equal(requests.length, 0);
  el('staticLocation').value = 'Olomouc, Česko';
  el('staticLocation').dispatchEvent(new w.Event('input'));
  assert.equal((await w.HlasLocation.resolve()).text, 'Olomouc, Česko');
  const coordinates = await w.HlasLocation.coordinates();
  assert.equal(coordinates.latitude, 49.59);
  assert.equal(coordinates.longitude, 17.25);
  assert.equal(lookups[0].headers['X-Local-Token'], 'test');
  assert.deepEqual(JSON.parse(lookups[0].body).location, {
    mode: 'static',
    text: 'Olomouc, Česko',
  });
  assert.equal(requests.length, 0);
  assert.equal(el('locationStatus').textContent, '');
  assert.equal(el('locationStatus').hidden, true);
  el('browserLocation').checked = true;
  el('browserLocation').dispatchEvent(new w.Event('change'));
  const first = w.HlasLocation.resolve();
  const mapPosition = w.HlasLocation.coordinates();
  assert.equal(requests.length, 1, 'Share an in-progress location request');
  assert.equal(requests[0].options.enableHighAccuracy, false);
  assert.equal(requests[0].options.timeout, 12000);
  assert.equal(requests[0].options.maximumAge, 90000);
  requests[0].success({ coords: { latitude: 49.59, longitude: 17.25, accuracy: 30 } });
  const position = await first;
  assert.equal(position.mode, 'browser');
  assert.equal(position.latitude, 49.59);
  assert.equal(position.text, undefined, 'Do not attach the home address when travelling');
  assert.equal((await mapPosition).latitude, 49.59);
  assert.equal(lookups.length, 1, 'Browser coordinates stay on the client for the map');
  await w.HlasSettings.flush();
  const storage = JSON.parse(w.localStorage.getItem('hlas.device.v1'));
  assert.equal(storage.values.browserLocation, true);
  assert.equal(config.values.staticLocation, 'Olomouc, Česko');
  assert.equal(JSON.stringify(storage).includes('latitude'), false);
  const next = w.HlasLocation.resolve();
  assert.equal(requests.length, 2);
  requests[1].success({ coords: { latitude: 50.08, longitude: 14.43, accuracy: 45 } });
  assert.equal((await next).latitude, 50.08, 'Refresh location on subsequent questions');
  const denied = w.HlasLocation.resolve();
  requests[2].error({ code: 1 });
  assert.equal((await denied).text, 'Olomouc, Česko');
  assert.ok(el('locationStatus').textContent.includes('denied'));
  await w.HlasLocation.resolve();
  assert.equal(requests.length, 3, 'Do not repeatedly request a denied permission');
  el('browserLocation').checked = false;
  el('browserLocation').dispatchEvent(new w.Event('change'));
  el('browserLocation').checked = true;
  el('browserLocation').dispatchEvent(new w.Event('change'));
  const late = w.HlasLocation.resolve();
  el('browserLocation').checked = false;
  el('browserLocation').dispatchEvent(new w.Event('change'));
  requests[3].success({ coords: { latitude: 1, longitude: 2, accuracy: 10 } });
  assert.equal((await late).mode, 'static', 'Late GPS result must not override static selection');
  el('staticLocation').value = '';
  el('staticLocation').dispatchEvent(new w.Event('input'));
  assert.equal(await w.HlasLocation.resolve(), null);
  assert.equal(await w.HlasLocation.coordinates(), null);
  await w.HlasSettings.flush();
  assert.equal(config.values.staticLocation, '', 'Clearing the saved address must persist');
  await settle();
  dom.window.close();
  console.log(
    'OK: default off, static/browser selection, fresh location, denial fallback, stale callback and no coordinate persistence.',
  );
})().catch((e) => {
  dom.window.close();
  console.error(e);
  process.exitCode = 1;
});
