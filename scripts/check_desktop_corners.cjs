const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  const environment = { ...process.env };
  delete environment.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(require('electron'), [__filename], {
    cwd: root,
    env: environment,
    stdio: 'inherit',
    windowsHide: true,
  });
  if (result.error) console.error(result.error.message);
  process.exit(result.status ?? 1);
}

const { app, BrowserWindow } = require('electron');
const profile = path.join(root, 'test-output', 'desktop-corners-profile');
fs.mkdirSync(profile, { recursive: true });
app.setPath('userData', profile);

app
  .whenReady()
  .then(async () => {
    const window = new BrowserWindow({
      width: 400,
      height: 300,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      webPreferences: { offscreen: true, backgroundThrottling: false },
    });
    const styles = ['style.css', 'theme.css', 'desktop.css']
      .map((name) => fs.readFileSync(path.join(root, 'web', 'styles', name), 'utf8'))
      .join('\n');
    const page = `<!doctype html><html data-desktop="window"><meta charset="utf-8">
      <style>${styles}</style><body><nav class="desktop-toolbar"></nav>
      <main style="height: 120vh"></main></body></html>`;
    await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(page)}`);

    async function checkPixels(expected, label) {
      await window.webContents.executeJavaScript(
        'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))',
      );
      const image = await new Promise((resolve, reject) => {
        const contents = window.webContents;
        const timeout = setTimeout(() => {
          contents.removeListener('paint', onPaint);
          reject(new Error(`No offscreen frame received for ${label}.`));
        }, 5000);
        const onPaint = (_event, _dirtyRect, frame) => {
          if (frame.isEmpty()) return;
          contents.removeListener('paint', onPaint);
          clearTimeout(timeout);
          resolve(frame);
        };
        contents.on('paint', onPaint);
        contents.invalidate();
      });
      const [scaleFactor] = image.getScaleFactors();
      const { width, height } = image.getSize(scaleFactor);
      const pixels = image.toBitmap({ scaleFactor });
      assert.equal(pixels.length, width * height * 4, `Invalid bitmap for ${label}`);
      const alpha = (x, y) => pixels[(y * width + x) * 4 + 3];
      const middle = Math.floor(width / 2);
      const bottom = height - 1;
      const right = width - 1;
      assert.deepEqual(
        [
          alpha(0, 0),
          alpha(middle, 0),
          alpha(right, 0),
          alpha(0, bottom),
          alpha(middle, bottom),
          alpha(right, bottom),
        ],
        expected,
        label,
      );
    }

    await checkPixels([0, 255, 0, 0, 255, 0], 'Dark window');
    const scrollPosition = await window.webContents.executeJavaScript(
      "document.documentElement.dataset.theme = 'light'; window.scrollTo(0, 60); window.scrollY",
    );
    assert.ok(scrollPosition > 0);
    await checkPixels([0, 255, 0, 0, 255, 0], 'Scrolled light window');
    await window.webContents.executeJavaScript(
      "document.documentElement.dataset.desktop = 'companion'",
    );
    await checkPixels([0, 255, 0, 0, 0, 0], 'Desktop companion');
    await window.webContents.executeJavaScript('delete document.documentElement.dataset.desktop');
    await checkPixels([255, 255, 255, 255, 255, 255], 'Browser page');
    console.log('OK: desktop corner transparency, scrolling, theme and mode switching.');
    app.exit(0);
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
