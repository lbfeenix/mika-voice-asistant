const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const readPage = require('./page-fixture.cjs');
const { loadDialogs } = readPage;

(async () => {
  const dom = new JSDOM(readPage(), { runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  const document = w.document;
  for (const id of ['jarvisShowSolarSystem', 'jarvisShowEffects']) {
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.id = id;
    checkbox.checked = true;
    document.body.append(checkbox);
  }
  const stage = document.getElementById('avatarStage');
  Object.defineProperties(stage, { clientWidth: { value: 700 }, clientHeight: { value: 600 } });
  document.getElementById('avatarEnabled').checked = true;
  document.documentElement.lang = 'en';
  Object.defineProperty(w.HTMLElement.prototype, 'offsetWidth', {
    get() {
      return this.textContent.length * 7;
    },
  });
  let pixelScale;
  const strokes = [];
  let gradients = 0;
  w.HTMLCanvasElement.prototype.getContext = () =>
    new Proxy(
      {
        scale: (size) => (pixelScale = size),
        stroke() {
          strokes.push(this.strokeStyle);
        },
        createRadialGradient() {
          gradients++;
          return { addColorStop() {} };
        },
      },
      { get: (target, key) => target[key] ?? (() => ({ addColorStop() {} })) },
    );
  let frame;
  w.requestAnimationFrame = (callback) => {
    frame = callback;
    return 1;
  };
  w.cancelAnimationFrame = () => (frame = null);
  let now = w.performance.now();
  const tick = () => frame((now = Math.max(now, w.performance.now()) + 40));
  const requests = [];
  const profileRequests = [];
  w.HlasLocation = {
    coordinates: (signal) => new Promise((resolve) => profileRequests.push({ signal, resolve })),
  };
  w.fetch = async (path) => {
    requests.push(path);
    return { ok: true, json: async () => JSON.parse(fs.readFileSync('web' + path, 'utf8')) };
  };
  loadDialogs(w);
  for (const script of ['jarvis-scene', 'jarvis-map-labels', 'jarvis']) {
    w.eval(fs.readFileSync(`web/${script}.js`, 'utf8'));
  }

  const asset = '/assets/jarvis/earth-capitals.json';
  const bordersAsset = '/assets/jarvis/earth-borders.json';
  const countriesAsset = '/assets/jarvis/earth-countries.json';
  const borderColor = 'rgba(112,205,225,0.55)';
  const magneticAsset = '/assets/jarvis/earth-magnetic-field.json';
  const { capitals, countries } = JSON.parse(fs.readFileSync('web' + asset, 'utf8'));
  assert.ok(capitals.length > 190);
  assert.equal(capitals.filter((city) => city.country === 'ZA').length, 3);
  for (const city of capitals) {
    assert.ok(countries[city.country]);
    assert.ok(Math.abs(city.latitude) <= 90 && Math.abs(city.longitude) <= 180);
    assert.doesNotThrow(() => new Intl.DateTimeFormat('en', { timeZone: city.timeZone }));
  }

  w.HlasJarvis.setActive(true);
  const mapOverlay = document.getElementById('jarvisMapLabels');
  const layer = document.getElementById('jarvisCapitals');
  const countryLayer = document.getElementById('jarvisCountries');
  const countryLabel = (name) =>
    [...countryLayer.children].find((label) => label.textContent === name);
  const canvas = document.getElementById('jarvisAvatar');
  const profileMarker = document.getElementById('jarvisProfileLocation');
  const dialog = document.getElementById('jarvisCountryDialog');
  canvas.getBoundingClientRect = () => ({ left: 40, top: 50, width: 700, height: 600 });
  const wheel = (target, deltaY, x = 350, y = 300) =>
    target.dispatchEvent(
      new w.WheelEvent('wheel', {
        deltaY,
        clientX: x + 40,
        clientY: y + 50,
        bubbles: true,
        cancelable: true,
      }),
    );
  tick();
  assert.equal(layer.hidden, true);
  assert.equal(countryLayer.hidden, true);
  assert.ok(!requests.includes(asset));
  assert.ok(!requests.includes(bordersAsset));
  assert.ok(!requests.includes(countriesAsset));
  assert.ok(!strokes.includes(borderColor));
  assert.ok(requests.includes(magneticAsset));
  assert.equal(profileMarker.hidden, true, 'Wait for the profile location before showing a marker');
  profileRequests[0].resolve({ latitude: 20, longitude: 14.42 });
  await new Promise((resolve) => setImmediate(resolve));
  tick();
  const profilePosition = profileMarker.style.translate;
  assert.equal(profileMarker.hidden, false);
  assert.equal(profileMarker.getAttribute('aria-label'), "I'm here");
  assert.equal(profileMarker.firstElementChild.hidden, true, 'Only the dot is shown below 2×');
  wheel(canvas, 8000);
  tick();
  assert.equal(pixelScale, 600 * 0.94 * 0.1);
  assert.equal(profileMarker.hidden, false, 'The profile marker is visible at minimum zoom');
  assert.notEqual(profileMarker.style.translate, profilePosition);
  w.HlasJarvis.reset();
  tick();
  const changedLocation = () =>
    document.getElementById('staticLocation').dispatchEvent(new w.Event('change'));
  changedLocation();
  changedLocation();
  assert.equal(profileRequests[1].signal.aborted, true);
  profileRequests[2].resolve({ latitude: 0, longitude: -160 });
  profileRequests[1].resolve({ latitude: 20, longitude: 14.42 });
  await new Promise((resolve) => setImmediate(resolve));
  tick();
  assert.equal(profileMarker.hidden, true, 'Hide a far-side marker and ignore the stale position');
  changedLocation();
  profileRequests[3].resolve({ latitude: 20, longitude: 14.42 });
  await new Promise((resolve) => setImmediate(resolve));
  tick();
  assert.equal(profileMarker.hidden, false, 'Changing the profile updates the marker');
  wheel(canvas, -1200);
  tick();
  await new Promise((resolve) => setImmediate(resolve));
  tick();
  const countryOpener = countryLabel('Algeria');
  assert.equal(countryOpener.hidden, false);
  countryOpener.click();
  assert.equal(dialog.open, true);
  assert.equal(countryOpener.getAttribute('aria-expanded'), 'true');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(dialog.querySelector('h2').textContent, `Algeria · ${countries.DZ.capital}`);
  assert.equal(
    dialog.querySelector('[data-country-field="timeZone"]').textContent,
    'Africa/Algiers',
  );
  assert.match(dialog.querySelector('[data-country-field="localTime"]').textContent, /\d+:\d{2}/);
  assert.match(dialog.querySelector('[data-country-field="currency"]').textContent, /DZD/);
  assert.equal(document.activeElement, dialog.querySelector('.popup-close'));
  dialog.querySelector('.popup-close').click();
  assert.equal(dialog.open, false);

  assert.equal(requests.filter((path) => path === bordersAsset).length, 1);
  assert.equal(requests.filter((path) => path === countriesAsset).length, 1);
  assert.ok(strokes.includes(borderColor));
  const marker = (name) =>
    [...layer.querySelectorAll('.jarvis-capital-marker')].find(
      (dot) => dot.textContent.trim() === name,
    );
  const prague = marker('Prague');
  const canberra = marker('Canberra');
  assert.equal(layer.hidden, false);
  assert.equal(countryLayer.hidden, false);
  assert.equal(layer.querySelector('button'), null, 'City markers are passive');
  assert.equal(countryLabel('Australia').hidden, true, 'Countries on the far side are hidden');
  assert.ok(
    countryLayer.querySelector('button:not([hidden])'),
    'The front hemisphere shows countries',
  );
  assert.equal(prague.hidden, false);
  assert.equal(canberra.hidden, true, 'Cities on the far side are hidden');
  assert.ok(layer.querySelector('.jarvis-capital-marker:not([hidden]) span[hidden]'));
  const vienna = marker('Vienna');
  const [pragueX, pragueY] = prague.style.translate.split(' ').map(parseFloat);
  const [viennaX, viennaY] = vienna.style.translate.split(' ').map(parseFloat);
  const separation = Math.max(Math.abs(pragueX - viennaX), Math.abs(pragueY - viennaY));
  assert.ok(separation < 18, 'The fixture projects Prague and Vienna close together');
  const position = prague.style.translate;
  tick();
  assert.equal(prague.style.translate, position, 'Automatic rotation pauses while browsing');
  const visibleCountries = [...countryLayer.querySelectorAll('button:not([hidden])')];
  const countryPositions = visibleCountries.map((label) => label.style.translate);
  const turn = (key) =>
    canvas.dispatchEvent(new w.KeyboardEvent('keydown', { key, cancelable: true }));
  turn('ArrowRight');
  tick();
  assert.ok(
    visibleCountries.some(
      (label, index) => !label.hidden && label.style.translate !== countryPositions[index],
    ),
    'Country labels move with the globe',
  );
  turn('ArrowLeft');
  tick();

  prague.click();
  assert.equal(dialog.open, false, 'Clicking a city never opens the country detail');

  wheel(countryOpener, 1200);
  strokes.length = 0;
  tick();
  assert.equal(layer.hidden, true, 'The wheel still zooms over a country label');
  assert.equal(countryLayer.hidden, true, 'Country labels are hidden below 2×');
  assert.ok(!strokes.includes(borderColor), 'Country borders are hidden below 2×');
  wheel(canvas, -1200);
  tick();
  assert.equal(layer.hidden, false);
  assert.equal(requests.filter((path) => path === asset).length, 1, 'The local asset is reused');

  const point = (button) => button.style.translate.split(' ').map(parseFloat);
  const distance = () => {
    const [x, y] = point(prague);
    const [otherX, otherY] = point(vienna);
    return Math.hypot(x - otherX, y - otherY);
  };
  const initialDistance = distance();
  const initialScale = pixelScale;
  const [x, y] = point(prague);
  wheel(canvas, -8000, x, y);
  tick();
  assert.equal(prague.hidden, false);
  assert.equal(vienna.hidden, false);
  const [zoomedX, zoomedY] = point(prague);
  assert.ok(Math.hypot(zoomedX - x, zoomedY - y) < 0.02, 'The city under the cursor stays put');
  assert.ok(Math.abs(distance() / initialDistance - pixelScale / initialScale) < 0.01);
  assert.equal(pixelScale, 600 * 0.94 * 12, 'Wheel zoom reaches the new upper limit');
  changedLocation();
  profileRequests.at(-1).resolve({ latitude: 50.08804, longitude: 14.42076 });
  await new Promise((resolve) => setImmediate(resolve));
  tick();
  assert.equal(profileMarker.hidden, false);
  const czechia = countryLabel('Czechia');
  assert.equal(czechia.hidden, false, 'The profile marker must not hide the Czech country label');
  const [countryX, countryY] = point(czechia);
  assert.ok(Math.abs(countryX - zoomedX) < 28 && Math.abs(countryY - zoomedY) < 20);
  czechia.click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(dialog.querySelector('h2').textContent, 'Czechia · Prague');
  dialog.querySelector('.popup-close').click();
  document.documentElement.lang = 'cs';
  tick();
  assert.equal(czechia.textContent, 'Česko');
  document.documentElement.lang = 'en';
  tick();
  wheel(canvas, -8000, x, y);
  tick();
  assert.deepEqual(point(prague), [zoomedX, zoomedY], 'Zoom at the limit does not pan the map');

  w.HlasJarvis.reset();
  for (let press = 0; press < 30; press++) {
    canvas.dispatchEvent(new w.KeyboardEvent('keydown', { key: '+', cancelable: true }));
  }
  tick();
  assert.equal(pixelScale, 600 * 0.94 * 12, 'Keyboard zoom uses the same limit');

  w.HlasJarvis.reset();
  wheel(canvas, -1200);
  tick();
  countryOpener.click();
  const toggle = (id, checked) => {
    const checkbox = document.getElementById(id);
    checkbox.checked = checked;
    checkbox.dispatchEvent(new w.Event('change'));
  };
  assert.equal(dialog.open, true);
  assert.equal(mapOverlay.hidden, false);
  toggle('jarvisShowSolarSystem', false);
  assert.equal(dialog.open, false);
  assert.equal(mapOverlay.hidden, true, 'Hide the entire map overlay before the next frame');
  toggle('jarvisShowEffects', false);
  wheel(canvas, -8000);
  strokes.length = 0;
  tick();
  assert.equal(pixelScale, 600 * 0.94 * 12);
  assert.equal(mapOverlay.hidden, true, 'The map overlay stays hidden at maximum zoom');
  assert.equal(w.getComputedStyle(mapOverlay).display, 'none');
  assert.equal(layer.hidden, true, 'City markers are hidden with Earth');
  assert.equal(countryLayer.hidden, true, 'Country labels are hidden with Earth');
  assert.equal(profileMarker.hidden, true, 'The marker is hidden with Earth');
  assert.deepEqual(strokes, [], 'With both layers off, nothing is drawn at maximum zoom');
  assert.equal(requests.filter((path) => path === bordersAsset).length, 1);

  toggle('jarvisShowSolarSystem', true);
  tick();
  assert.equal(mapOverlay.hidden, false, 'Turning Earth back on restores the map overlay');
  assert.equal(layer.hidden, false, 'City markers return at the same zoom');

  w.HlasJarvis.reset();
  tick();
  await new Promise((resolve) => setImmediate(resolve));
  strokes.length = 0;
  const previousGradients = gradients;
  tick();
  assert.deepEqual(
    strokes.filter((stroke) => stroke.startsWith('rgba(132,240,178,')),
    ['rgba(132,240,178,0.125)'],
  );
  assert.equal(gradients, previousGradients, 'Disabled effects do not build any glow');
  wheel(canvas, -1000 * Math.log(1.6));
  strokes.length = 0;
  tick();
  const magneticStroke = strokes.find((stroke) => stroke.startsWith('rgba(132,240,178,'));
  assert.ok(Math.abs(parseFloat(magneticStroke.split(',').at(-1)) - 0.0625) < 0.001);
  wheel(canvas, -1000);
  strokes.length = 0;
  tick();
  assert.ok(!strokes.some((stroke) => stroke.startsWith('rgba(132,240,178,')));
  w.HlasJarvis.reset();
  toggle('jarvisShowSolarSystem', false);
  strokes.length = 0;
  tick();
  assert.deepEqual(strokes, []);
  assert.equal(requests.filter((path) => path === magneticAsset).length, 1);
  w.HlasJarvis.setActive(false);
  assert.equal(layer.hidden, true);
  assert.equal(dialog.open, false);
  w.close();
  console.log('OK: offline Jarvis map labels, capital markers, zoom, hemisphere, and popup.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
