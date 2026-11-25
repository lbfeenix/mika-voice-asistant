import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { mountReactions } from '../web/reactions.mjs';
import { mountMusicPanel } from '../web/music-ui.mjs';

const distributionDefaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8'));
const html = fs.readFileSync('web/index.html', 'utf8'),
  settings = fs.readFileSync('web/settings.js', 'utf8');
const settle = async () => {
  for (let i = 0; i < 4; i++) await new Promise((resolve) => setImmediate(resolve));
};
const catalog = {
  sources: [
    {
      id: 'windows-loopback',
      label: 'Windows',
      available: true,
      devices: [{ id: 'speakers', name: 'Test speakers' }],
    },
    {
      id: 'linux-monitor',
      label: 'Test monitor',
      available: true,
      devices: [{ id: 'sink', name: 'Test sink' }],
    },
  ],
};
let values = { assistantAddress: 'Miko' };
async function page(device = null, { blocked = false, conversation = false } = {}) {
  const dom = new JSDOM(
      conversation ? html.replace('<body>', '<body class="conversation-page">') : html,
      { url: 'http://localhost:8765', runScripts: 'outside-only' },
    ),
    w = dom.window,
    d = w.document;
  Object.defineProperty(d, 'hidden', { value: false, configurable: true });
  if (device) w.localStorage.setItem('hlas.device.v1', device);
  if (blocked)
    Object.defineProperty(w, 'localStorage', {
      get() {
        throw Error('Storage unavailable');
      },
    });
  w.fetch = async (path, options = {}) => {
    if (options.method) values = { ...values, ...JSON.parse(options.body).values };
    return {
      ok: true,
      json: async () => ({
        version: 1,
        values,
        defaults: distributionDefaults.settings,
        deviceDefaults: distributionDefaults.device,
        csrf: 'test-token',
      }),
    };
  };
  w.requestAnimationFrame = () => 1;
  w.cancelAnimationFrame = () => {};
  w.eval(settings);
  await w.HlasSettings.ready;
  mountReactions(d, w);
  if (conversation) w.eval(fs.readFileSync('web/conversation.js', 'utf8'));
  const input = {
    running: false,
    calls: [],
    catalog: async () => catalog,
    async start(source, options) {
      this.calls.push([source, options]);
      this.running = true;
      return true;
    },
    stop() {
      this.running = false;
    },
    sample() {
      return null;
    },
  };
  const dispose = mountMusicPanel(d, w, input);
  await settle();
  const el = (id) => d.getElementById(id);
  const change = (id, value) => {
    const node = el(id);
    if (node.type === 'checkbox') node.checked = value;
    else node.value = value;
    node.dispatchEvent(new w.Event('change'));
  };
  return {
    w,
    el,
    input,
    change,
    close() {
      dispose();
      dom.window.close();
    },
  };
}
{
  const first = await page();
  assert.equal(first.el('musicDanceRhythm').value, 'every', 'Fresh settings default to every beat');
  assert.equal(first.input.calls.length, 0);
  first.change('musicDanceRhythm', 'auto');
  await settle();
  const automaticReload = await page();
  assert.equal(automaticReload.el('musicDanceRhythm').value, 'auto');
  assert.equal(automaticReload.input.calls.length, 0);
  automaticReload.close();
  assert.equal(first.el('musicDanceRandomTurning').checked, false);
  let randomTurning;
  first.w.addEventListener('hlas:music-state', (event) => {
    randomTurning = event.detail.randomTurning;
  });
  first.change('musicDanceRandomTurning', true);
  assert.equal(randomTurning, true, 'Turning changes reach the running avatar immediately');
  first.change('musicSource', 'windows-loopback');
  await settle();
  first.change('musicOutput', 'speakers');
  first.change('musicDance', true);
  first.change('musicDanceIntensity', '1.5');
  first.change('musicDanceRhythm', 'half');
  first.change('musicBpmTolerance', '15');
  first.change('communicationLanguage', 'en');
  const events = first.w.HlasReactions.library;
  const phrases = {
    'music-start': ['analyze music', 'listen to music'],
    'music-stop': ['stop music', 'end analysis'],
    'dance-start': ['dance to music', 'start dancing'],
    'dance-stop': [],
  };
  for (const [kind, lines] of Object.entries(phrases))
    events.find((item) => item.event === kind).phrases = { cs: [], en: lines };
  await first.w.HlasSettings.saveEventReactions(events);
  const timing = {
    musicTempoHold: 12.5,
    musicTempoFade: 4.2,
    musicDanceAttack: 0.6,
    musicDanceRelease: 10,
  };
  let latestTiming;
  first.w.addEventListener('hlas:music-state', (event) => {
    latestTiming = event.detail.timing;
  });
  for (const [id, value] of Object.entries(timing)) {
    first.el(id).value = String(value);
    first.el(id).dispatchEvent(new first.w.Event('input'));
  }
  await first.w.HlasSettings.flush();
  assert.equal(latestTiming.release, 10, 'Typing a stop time updates the dance before blur');
  assert.equal(values.musicDance, true);
  assert.equal(values.musicDanceRandomTurning, true);
  assert.equal(values.musicDanceIntensity, '1.5');
  assert.equal(values.musicDanceRhythm, 'half');
  assert.equal(values.musicBpmTolerance, 15);
  for (const [id, value] of Object.entries(timing)) assert.equal(values[id], value);
  first.change('musicDanceRelease', '61');
  await first.w.HlasSettings.flush();
  assert.equal(values.musicDanceRelease, 10, 'An invalid stop time preserves the saved value');
  assert.equal(first.el('settingsToast').hidden, false, 'Invalid stop times show save feedback');
  assert.equal(first.el('settingsToast').classList.contains('error'), true);
  assert.equal(latestTiming.release, 10, 'An invalid draft cannot change the running dance');
  first.change('musicDanceRelease', '10');
  first.change('musicBpmTolerance', '');
  await first.w.HlasSettings.flush();
  assert.equal(values.musicBpmTolerance, 15, 'An unfinished empty field does not become zero');
  assert.equal(values.musicSource, undefined);
  assert.equal(values.musicOutput, undefined);
  const device = first.w.localStorage.getItem('hlas.device.v1');
  first.close();
  const reloaded = await page(device, { conversation: true });
  assert.ok(
    reloaded.el('musicSource').closest('#conversationSettings'),
    'Saved laboratory choices are available in conversation settings',
  );
  assert.equal(reloaded.el('musicSource').value, 'windows-loopback');
  assert.equal(reloaded.el('musicOutput').value, 'speakers');
  assert.equal(reloaded.el('musicDance').checked, true);
  assert.equal(reloaded.el('musicDanceRandomTurning').checked, true);
  reloaded.change('musicDanceRandomTurning', false);
  await reloaded.w.HlasSettings.flush();
  assert.equal(values.musicDanceRandomTurning, false, 'Explicit opt-out is preserved');
  assert.equal(reloaded.el('musicDanceIntensity').value, '1.5');
  assert.equal(
    reloaded.el('musicDanceRhythm').value,
    'half',
    'An explicitly saved slower rhythm survives the new default',
  );
  assert.equal(reloaded.el('musicBpmTolerance').value, '15');
  assert.ok(reloaded.el('musicBpmTolerance').closest('#musicPanel'));
  for (const [id, value] of Object.entries(timing)) {
    assert.equal(reloaded.el(id).value, String(value));
    assert.ok(reloaded.el(id).closest('#musicPanel'));
  }
  assert.equal(
    reloaded.input.calls.length,
    0,
    'Restoring an enabled dance never starts audio capture',
  );
  for (const [id, value] of Object.entries({
    musicStartPhrase: 'analyze music\nlisten to music',
    musicStopPhrase: 'stop music\nend analysis',
    musicDanceStartPhrase: 'dance to music\nstart dancing',
    musicDanceStopPhrase: '',
  }))
    assert.equal(
      reloaded.el(id).value,
      value,
      'Command phrases persist, including disabled empty phrases',
    );
  reloaded.el('musicAnalysis').click();
  await settle();
  assert.deepEqual(reloaded.input.calls, [['windows-loopback', { outputId: 'speakers' }]]);
  reloaded.el('musicDance').checked = false;
  reloaded.el('musicDance').dispatchEvent(new reloaded.w.Event('change', { bubbles: true }));
  await reloaded.w.HlasSettings.flush();
  assert.equal(values.musicDance, false, 'Disabling music movement persists the preference');
  reloaded.close();
  const anotherBrowser = await page();
  assert.equal(
    anotherBrowser.el('musicSource').value,
    'microphone',
    'Device selection stays in its browser',
  );
  assert.equal(anotherBrowser.el('musicDanceIntensity').value, '1.5');
  assert.equal(anotherBrowser.el('musicDance').checked, false);
  assert.equal(anotherBrowser.el('musicBpmTolerance').value, '15');
  anotherBrowser.close();
}
{
  const device = JSON.stringify({
    version: 1,
    values: { musicSource: 'linux-monitor', musicOutput: 'sink' },
  });
  const dynamic = await page(device);
  assert.equal(
    dynamic.el('musicSource').value,
    'linux-monitor',
    'A saved provider is restored after asynchronous discovery',
  );
  assert.equal(dynamic.el('musicOutput').value, 'sink');
  assert.equal(dynamic.input.calls.length, 0);
  dynamic.close();
  const missing = await page(
    JSON.stringify({
      version: 1,
      values: { musicSource: 'windows-loopback', musicOutput: 'disconnected' },
    }),
  );
  assert.equal(
    missing.el('musicOutput').value,
    '',
    'A missing output falls back to the system default',
  );
  assert.equal(
    missing.w.HlasSettings.get('musicOutput'),
    'disconnected',
    'Discovery does not erase the remembered device',
  );
  assert.equal(missing.input.calls.length, 0);
  missing.close();
}
{
  values = {
    assistantAddress: 'Miko',
    musicDance: 'true',
    musicDanceIntensity: '9',
    musicDanceRhythm: 'invalid',
    musicBpmTolerance: 99,
  };
  const corrupt = await page('{broken');
  assert.equal(corrupt.el('musicDance').checked, false);
  assert.equal(corrupt.el('musicDanceIntensity').value, '1');
  assert.equal(corrupt.el('musicDanceRhythm').value, 'every');
  assert.equal(corrupt.input.calls.length, 0);
  assert.equal(corrupt.el('musicBpmTolerance').value, '10');
  corrupt.close();
  const blocked = await page(null, { blocked: true });
  assert.equal(blocked.el('musicDanceRhythm').value, 'every');
  blocked.change('musicDanceIntensity', '2');
  await blocked.w.HlasSettings.flush();
  blocked.change('musicBpmTolerance', '0');
  await blocked.w.HlasSettings.flush();
  assert.equal(values.musicBpmTolerance, 0, 'Zero tolerance is a valid saved preference');
  assert.equal(values.musicDanceIntensity, '2', 'Server preferences work without browser storage');
  blocked.close();
}
console.log(
  'OK: music preference persistence, every-beat default, async devices, missing outputs, saved stop, validation and no capture on restore.',
);
