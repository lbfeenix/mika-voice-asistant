const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

const dom = new JSDOM(readPageHtml(), {
  url: 'http://localhost:8765',
  runScripts: 'outside-only',
});
const w = dom.window;
const el = (id) => w.document.getElementById(id);
const settle = () => new Promise((resolve) => setImmediate(resolve));
let devices = [{ kind: 'audioinput', deviceId: '', label: '' }];
let opened = 0;
let stopped = 0;
let deviceChange;
let mediaError;
let enumerationError;
let pendingEnumeration;
let savedSelection = 'usb';
const namedDevices = [
  { kind: 'audioinput', deviceId: 'usb', label: 'USB microphone' },
  { kind: 'audioinput', deviceId: 'built-in', label: 'Built-in microphone' },
];
w.HlasSettings = {
  restoreSelect(id) {
    if ([...el(id).options].some((option) => option.value === savedSelection))
      el(id).value = savedSelection;
  },
};
Object.defineProperty(w.navigator, 'mediaDevices', {
  value: {
    async enumerateDevices() {
      if (enumerationError) throw enumerationError;
      if (pendingEnumeration) return pendingEnumeration;
      return devices;
    },
    async getUserMedia(constraints) {
      opened++;
      assert.equal(constraints.audio, true);
      if (mediaError) throw mediaError;
      devices = namedDevices;
      return { getTracks: () => [{ stop: () => stopped++ }] };
    },
    addEventListener(name, callback) {
      if (name === 'devicechange') deviceChange = callback;
    },
  },
});

(async () => {
  w.eval(fs.readFileSync('web/app.js', 'utf8'));
  await settle();
  assert.equal(opened, 0, 'Opening the page does not activate the microphone');
  assert.equal(el('microphone').options.length, 1, 'Anonymous input uses only the system default');
  assert.doesNotMatch(el('microphone').textContent, /Microphone 1/);

  const loading = el('refreshMicrophones').onclick();
  assert.equal(el('refreshMicrophones').disabled, true);
  assert.equal(el('continuousListen').disabled, true);
  await el('refreshMicrophones').onclick();
  await loading;
  assert.equal(opened, 1, 'Concurrent refreshes share the in-progress request');
  assert.equal(stopped, 1, 'Permission stream is released after enumeration');
  assert.deepEqual(
    [...el('microphone').options].map((option) => option.text),
    ['System default microphone', 'Built-in microphone', 'USB microphone'],
  );
  assert.equal(el('microphone').value, 'usb', 'Saved device returns when labels become available');

  savedSelection = '';
  devices = [{ kind: 'audioinput', deviceId: '', label: '' }];
  await deviceChange();
  devices = namedDevices;
  w.dispatchEvent(new w.Event('hlas:microphone-connected'));
  await settle();
  assert.equal(el('microphone').options.length, 3, 'Continuous listening refreshes device labels');
  assert.equal(opened, 1, 'Continuous listening refresh does not open another stream');

  let finishOldEnumeration;
  pendingEnumeration = new Promise((resolve) => {
    finishOldEnumeration = resolve;
  });
  const oldRefresh = deviceChange();
  pendingEnumeration = null;
  await deviceChange();
  finishOldEnumeration([{ kind: 'audioinput', deviceId: '', label: '' }]);
  await oldRefresh;
  assert.equal(
    el('microphone').options.length,
    3,
    'An older anonymous result cannot replace names',
  );

  enumerationError = new Error('Enumeration failed');
  await el('refreshMicrophones').onclick();
  assert.equal(stopped, 2, 'Permission stream is released even when enumeration fails');
  assert.equal(el('refreshMicrophones').disabled, false);
  enumerationError = null;
  mediaError = new w.DOMException('Permission denied', 'NotAllowedError');
  await el('refreshMicrophones').onclick();
  assert.match(el('recordingStatus').textContent, /Allow microphone access/);
  assert.equal(el('microphone').options.length, 3, 'Denied access preserves the existing list');
  assert.equal(el('refreshMicrophones').disabled, false);
  console.log(
    'OK: microphone permissions, real device names, refresh ordering and stream cleanup.',
  );
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => dom.window.close());
