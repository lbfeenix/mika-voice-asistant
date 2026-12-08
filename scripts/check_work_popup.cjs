// Isolated Chromium check: synthetic camera, real image clipboard and screenshots.
const electron = require('electron');
if (typeof electron === 'string') {
  const { spawn } = require('node:child_process');
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(process.env.MIKA_TEST_ELECTRON || electron, [__filename], {
    env,
    windowsHide: true,
    stdio: 'inherit',
  });
  child.on('error', (error) => {
    console.error(error);
    process.exitCode = 1;
  });
  child.on('exit', (code) => {
    process.exitCode = code ?? 1;
  });
  return;
}
const { app, BrowserWindow, clipboard, ClipboardItem, ipcMain, nativeImage } = electron;
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { registerClipboard } = require('./desktop/clipboard.cjs');
const { trustedSender } = require('./desktop/policy.cjs');
const breakpoints = require('../web/styles/breakpoints.json');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'test-output', 'work-popup');
fs.mkdirSync(output, { recursive: true });
app.setPath('userData', path.join(output, 'profile'));
const server = http.createServer((request, response) => {
  const route = new URL(request.url, 'http://localhost').pathname;
  if (route === '/api/settings') {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(
      JSON.stringify({
        defaults: JSON.parse(fs.readFileSync(path.join(root, 'config.defaults.json'))).settings,
      }),
    );
    return;
  }
  const target = path.resolve(root, 'web', '.' + route);
  if (!target.startsWith(path.join(root, 'web') + path.sep)) {
    response.writeHead(404);
    response.end();
    return;
  }
  try {
    let data = fs.readFileSync(target);
    if (route.startsWith('/styles/')) {
      data = data.toString().replace(/--breakpoint-([a-z][a-z0-9-]*)\b/g, (_, name) => {
        assert.ok(Object.hasOwn(breakpoints, name), `Unknown viewport breakpoint: ${name}`);
        return `${breakpoints[name]}px`;
      });
    }
    if (route === '/camera-photo.mjs')
      data = Buffer.from(
        data
          .toString()
          .replace("if (typeof window !== 'undefined') mountPhotoCamera(document, window);", ''),
      );
    if (route === '/index.html')
      data = Buffer.from(data.toString().replace('<script src="/boot.js"></script>', ''));
    const extension = path.extname(target);
    response.writeHead(200, {
      'Content-Type':
        {
          '.html': 'text/html',
          '.js': 'text/javascript',
          '.mjs': 'text/javascript',
          '.css': 'text/css',
          '.json': 'application/json',
        }[extension] || 'application/octet-stream',
    });
    response.end(data);
  } catch {
    response.writeHead(404);
    response.end();
  }
});
app
  .whenReady()
  .then(async () => {
    let window;
    const originalClipboard = await Promise.all(
      (await clipboard.read()).map(
        async (item) =>
          new ClipboardItem(
            Object.fromEntries(
              await Promise.all(item.types.map(async (type) => [type, await item.getType(type)])),
            ),
          ),
      ),
    );
    try {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      window = new BrowserWindow({
        width: 1320,
        height: 980,
        show: false,
        webPreferences: {
          backgroundThrottling: false,
          preload: path.join(root, 'scripts/desktop/preload.cjs'),
          contextIsolation: true,
          sandbox: true,
        },
      });
      window.webContents.session.setPermissionRequestHandler((_contents, permission, callback) =>
        callback(permission === 'clipboard-sanitized-write'),
      );
      const pageURL = `http://127.0.0.1:${server.address().port}/index.html`;
      registerClipboard(ipcMain, (event) => trustedSender(event, window.webContents, pageURL), {
        clipboard,
        ClipboardItem,
        nativeImage,
      });
      await window.loadURL(pageURL);
      await window.webContents.executeJavaScript(`(async () => {
      const script = (src) => new Promise((resolve, reject) => {
        const item = document.createElement('script'); item.src = src; item.onload = resolve; item.onerror = reject; document.body.append(item);
      });
      await script('/i18n.js'); await HlasI18n.ready;
      const settings = await fetch('/settings.html');
      if (!settings.ok) throw Error('Unable to load /settings.html');
      document.getElementById('sharedSettings').innerHTML = await settings.text();
      const defaults = (await (await fetch('/api/settings')).json()).defaults;
      window.HlasSettings = { defaults, get: key => defaults[key], updateBrand() {}, notify(message) { throw Error(message); } };
      await script('/dialogs.js'); await script('/conversation.js'); await script('/topics.js'); await script('/attachments.js');
      document.documentElement.dataset.appState = 'ready'; document.querySelector('main').removeAttribute('inert'); document.getElementById('appStartup').hidden = true;
      await import('/reactions.mjs');
      const { mountPhotoCamera } = await import('/camera-photo.mjs');
      const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 480;
      const context = canvas.getContext('2d'); context.fillStyle = '#307f9a'; context.fillRect(0,0,640,480);
      context.fillStyle = 'white'; context.font = '40px sans-serif'; context.fillText('Synthetic camera',100,240);
      const stream = canvas.captureStream(1);
      window.photo = mountPhotoCamera(document, window, { acquire: async () => ({ stream, release() {} }) });
      window.HlasWorkPopup.close();
      return true;
    })()`);
      for (const [width, height, fullscreen] of [
        [1320, 720, false],
        [1320, 720, true],
        [520, 720, false],
      ]) {
        window.setContentSize(width, height);
        const dialogSizes = await window.webContents.executeJavaScript(`(() => {
          document.body.classList.toggle('display-fullscreen', ${fullscreen});
          return ['conversationSettings', 'helpDialog', 'knowledgeDialog'].map(id => {
            const dialog = document.getElementById(id);
            window.HlasDialogs.show(dialog);
            const { width, height } = dialog.getBoundingClientRect();
            dialog.close();
            return { width, height };
          });
        })()`);
        const layout = await window.webContents.executeJavaScript(`(async () => {
          const details = document.getElementById('supplementMenu');
          const trigger = details.querySelector('summary');
          const menu = details.querySelector('.supplement-options');
          const nextPaint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          trigger.scrollIntoView({ block: 'end' });
          trigger.click();
          await nextPaint();
          const anchor = trigger.getBoundingClientRect();
          const bounds = menu.getBoundingClientRect();
          const buttons = [...menu.querySelectorAll('button')].map(button => {
            const rect = button.getBoundingClientRect();
            return button.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
          });
          menu.firstElementChild.focus();
          menu.firstElementChild.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await nextPaint();
          return {
            visible: bounds.left >= 0 && bounds.top >= 0 && bounds.right <= innerWidth && bounds.bottom <= innerHeight,
            anchored: Math.abs(bounds.left - anchor.left) < 1 &&
              (Math.abs(bounds.top - anchor.bottom - 4) < 1 || Math.abs(anchor.top - bounds.bottom - 4) < 1),
            buttons,
            dismissed: !details.open && !menu.getBoundingClientRect().width && document.activeElement === trigger
          };
        })()`);
        const mode = `${width}x${height}${fullscreen ? ' fullscreen' : ''}`;
        const [settingsSize, helpSize, knowledgeSize] = dialogSizes;
        assert.deepEqual(knowledgeSize, helpSize, `Knowledge must match Help in ${mode}`);
        assert.deepEqual(knowledgeSize, settingsSize, `Knowledge must match Settings in ${mode}`);
        assert.ok(
          layout.visible && layout.anchored,
          `Supplement menu must fit next to its trigger in ${mode}`,
        );
        assert.deepEqual(layout.buttons, [true, true], `Both options must be clickable in ${mode}`);
        assert.ok(layout.dismissed, `Escape must close the menu and focus its trigger in ${mode}`);
      }
      window.setContentSize(1320, 980);
      await window.webContents.executeJavaScript(`(async () => {
        const trigger = document.querySelector('#supplementMenu > summary');
        trigger.scrollIntoView({ block: 'end' });
        trigger.click();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      })()`);
      fs.writeFileSync(
        path.join(output, 'menu.png'),
        (await window.webContents.capturePage()).toPNG(),
      );
      const dictation = await window.webContents.executeJavaScript(
        `(async () => {
      document.getElementById('supplementMenu').open = false;
      await HlasWorkPopup.open('dictation');
      HlasWorkPopup.routeTranscript('Toto je ukázkový diktát. Text lze upravovat a zkopírovat do libovolné aplikace.');
      await HlasWorkPopup.execute('work-copy');
      return { value: document.getElementById('dictationText').value, active: HlasWorkPopup.active, copy: document.getElementById('work-copy').disabled };
    })()`,
        true,
      );
      assert.equal(dictation.active, 'dictation');
      assert.equal(dictation.copy, false);
      assert.equal(await clipboard.readText(), dictation.value);
      fs.writeFileSync(
        path.join(output, 'dictation.png'),
        (await window.webContents.capturePage()).toPNG(),
      );
      const photo = await window.webContents.executeJavaScript(
        `(async () => {
      await photo.open();
      await new Promise(resolve => document.getElementById('cameraPhotoVideo').readyState >= 2 ? resolve() : document.getElementById('cameraPhotoVideo').addEventListener('loadeddata', resolve, { once: true }));
      await photo.capture();
      await document.getElementById('cameraPhotoResult').decode();
      await HlasWorkPopup.execute('work-copy');
      return { active: HlasWorkPopup.active, result: photo.result.type, attached: HlasAttachments.hasFiles(), visible: !document.getElementById('cameraPhotoResult').hidden };
    })()`,
        true,
      );
      assert.equal(photo.active, 'photo');
      assert.equal(photo.result, 'image/jpeg');
      assert.equal(photo.attached, false);
      assert.equal(photo.visible, true);
      assert.equal(await clipboard.has('image/png'), true);
      fs.writeFileSync(
        path.join(output, 'photo.png'),
        (await window.webContents.capturePage()).toPNG(),
      );
      console.log(
        'OK: Chromium layout, Czech dictation, native text and PNG clipboard, retained photo and no automatic attachment.',
      );
    } catch (error) {
      console.error(error);
      process.exitCode = 1;
    } finally {
      if (originalClipboard.length) await clipboard.write(originalClipboard);
      else clipboard.clear();
      window?.destroy();
      server.close();
      app.exit(process.exitCode || 0);
    }
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
