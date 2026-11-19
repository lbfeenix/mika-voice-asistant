// Exercise Chromium permissions with synthetic streams or read-only hardware enumeration.
const fs = require('node:fs');
const path = require('node:path');

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  const environment = { ...process.env };
  delete environment.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(require('electron'), [__filename, ...process.argv.slice(2)], {
    cwd: path.resolve(__dirname, '..'),
    env: environment,
    stdio: 'inherit',
    windowsHide: true,
  });
  if (result.error) console.error(result.error.message);
  process.exit(result.status ?? 1);
}

const { app, BrowserWindow, session } = require('electron');
const { permissionAllowed } = require('./desktop/policy.cjs');
const assert = require('node:assert/strict');
const http = require('node:http');
const profile = path.resolve(__dirname, '../test-output/desktop-media-profile');
fs.mkdirSync(profile, { recursive: true });
app.setPath('userData', profile);
const hardwareList = process.argv.includes('--hardware-list');
if (!hardwareList) app.commandLine.appendSwitch('use-fake-device-for-media-stream');
const server = http.createServer((_request, response) => {
  response.writeHead(200, { 'Content-Type': 'text/html' });
  response.end('<!doctype html><title>Mika synthetic media check</title>');
});

app
  .whenReady()
  .then(async () => {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}/`;
    const window = new BrowserWindow({
      show: false,
      webPreferences: {
        session: session.fromPartition('synthetic-media'),
        backgroundThrottling: false,
      },
    });
    const contents = window.webContents;
    const records = [];
    const legacy = process.argv.includes('--legacy');
    contents.session.setPermissionRequestHandler((sender, permission, callback, details) => {
      const allowed = legacy
        ? sender === contents && details.requestingUrl === url && permission === 'media'
        : permissionAllowed(sender, contents, url, permission, details);
      records.push({ type: 'request', permission, requestingUrl: details.requestingUrl, allowed });
      callback(allowed);
    });
    contents.session.setPermissionCheckHandler((sender, permission, origin, details) => {
      const allowed = legacy
        ? sender === contents && origin === new URL(url).origin && permission === 'media'
        : permissionAllowed(sender, contents, url, permission, details, origin);
      records.push({ type: 'check', permission, origin, ...details, allowed });
      return allowed;
    });
    await window.loadURL(url);
    const result = await contents.executeJavaScript(`(async () => {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const report = { inputs: devices.filter(d => d.kind === 'audioinput').length,
      cameras: devices.filter(d => d.kind === 'videoinput').length,
      namedInputs: devices.filter(d => d.kind === 'audioinput' && d.deviceId && d.label).length,
      namedCameras: devices.filter(d => d.kind === 'videoinput' && d.deviceId && d.label).length,
      namedOutputs: devices.filter(d => d.kind === 'audiooutput' && d.deviceId && d.label).length };
    for (const kind of ${hardwareList ? '[]' : "['audio', 'video']"}) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ [kind]: true });
        report[kind] = stream.getTracks().length;
        stream.getTracks().forEach(track => track.stop());
      } catch (error) { report[kind] = error.name; }
    }
    return report;
  })()`);
    console.log(
      JSON.stringify(
        { source: hardwareList ? 'hardware-list' : 'synthetic', result, records },
        null,
        2,
      ),
    );
    if (legacy) {
      assert.equal(result.namedInputs, 0);
      assert.equal(result.namedCameras, 0);
    } else {
      assert.ok(result.namedInputs > 0, 'Microphone IDs and labels must be available.');
      assert.ok(result.namedCameras > 0, 'Camera IDs and labels must be available.');
      assert.ok(result.namedOutputs > 0, 'Output IDs and labels must be available.');
      if (!hardwareList) {
        assert.equal(result.audio, 1);
        assert.equal(result.video, 1);
      }
    }
    window.destroy();
    server.close();
    app.quit();
  })
  .catch((error) => {
    console.error(error);
    server.close();
    app.exit(1);
  });
