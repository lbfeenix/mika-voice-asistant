const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const electron = require('electron');

if (typeof electron === 'string') {
  const { spawnSync } = require('node:child_process');
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(electron, [__filename], { env, stdio: 'inherit', windowsHide: true });
  if (result.error) console.error(result.error);
  process.exit(result.status ?? 1);
}

const { app, BrowserWindow } = electron;
const web = path.join(__dirname, '../web');
const profile = path.join(__dirname, '../test-output/display-layout-profile');
const breakpoints = require('../web/styles/breakpoints.json');
fs.mkdirSync(profile, { recursive: true });
app.setPath('userData', profile);

async function checkLayout() {
  const window = new BrowserWindow({ show: false });
  const styles = ['style.css', 'theme.css', 'components.css', 'desktop.css']
    .map((file) => fs.readFileSync(path.join(web, 'styles', file), 'utf8'))
    .join('\n')
    .replace(/--breakpoint-([a-z][a-z0-9-]*)\b/g, (_, name) => {
      assert.ok(Object.hasOwn(breakpoints, name), `Unknown viewport breakpoint: ${name}`);
      return `${breakpoints[name]}px`;
    });
  const page = fs
    .readFileSync(path.join(web, 'index.html'), 'utf8')
    .replace(
      '<head>',
      '<head><meta http-equiv="Content-Security-Policy" content="script-src \'none\'">',
    )
    .replace('</head>', () => `<style>${styles}</style></head>`);
  const { debugger: viewport } = window.webContents;
  viewport.attach();
  await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(page)}`);

  for (const width of [breakpoints.big - 1, breakpoints.big, 3840]) {
    await viewport.sendCommand('Emulation.setDeviceMetricsOverride', {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    for (const fullscreen of [false, true]) {
      const { chat, tools, visual, viewportWidth } = await window.webContents.executeJavaScript(`
        document.body.classList.toggle('display-fullscreen', ${fullscreen});
        function bounds(id) {
          const { left, right, width } = document.getElementById(id).getBoundingClientRect();
          return { left, right, width };
        }
        ({
          chat: bounds('companionChat'),
          tools: bounds('companionTools'),
          visual: bounds('companionVisual'),
          viewportWidth: innerWidth,
        });
      `);
      const context = `${width}px, ${fullscreen ? 'fullscreen' : 'regular display'}`;
      assert.equal(viewportWidth, width);
      for (const panel of [tools, chat]) {
        assert.ok(panel.width > 0 && panel.left >= 0 && panel.right <= width, context);
      }
      if (fullscreen) {
        assert.equal(visual.left, 0, context);
        assert.equal(visual.right, width, context);
      } else {
        assert.ok(tools.right < visual.left && visual.right < chat.left, context);
      }
    }
  }
  window.destroy();
  console.log('OK: side panels and avatar layout across the widest breakpoint.');
}

app
  .whenReady()
  .then(checkLayout)
  .then(
    () => app.quit(),
    (error) => {
      console.error(error);
      app.exit(1);
    },
  );
