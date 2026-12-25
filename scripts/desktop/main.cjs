const {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  Tray,
  nativeImage,
  clipboard,
  ClipboardItem,
  screen,
  shell,
  dialog,
} = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {
  readOptions,
  fitBounds,
  trustedSender,
  externalURL,
  permissionAllowed,
} = require('./policy.cjs');
const { EDGES, chromeHit, resizeBounds } = require('./resize.cjs');
const { registerClipboard } = require('./clipboard.cjs');

const root = path.resolve(__dirname, '../..');
const profile = path.join(root, '.local/desktop-profile');
fs.mkdirSync(profile, { recursive: true });
app.setName('Mika desktop');
app.setPath('userData', profile);
let window, backend, tray, pointerTimer, options, appURL;
let quitting = false;
let stopped = false;
let mode = 'window';
let maximized = false;
let normalBounds, companionBounds;
let ignoring = false;
let resizing = null;
let lastPointerPoll = 0;

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => showWindow());
  app.whenReady().then(start).catch(fail);
}

function state() {
  return {
    mode,
    maximized,
    alwaysOnTop: options.alwaysOnTop,
    clickThrough: options.clickThrough,
  };
}

function publishState() {
  window.webContents.send('mika:desktop-state', state());
}

function showWindow() {
  if (!window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

function ignore(value) {
  if (!window || window.isDestroyed() || value === ignoring) return;
  ignoring = value;
  window.setIgnoreMouseEvents(value, { forward: true });
}

function rememberBounds() {
  if (mode === 'window') normalBounds = window.getBounds();
  else companionBounds = window.getBounds();
}

function applyBounds() {
  const saved = mode === 'window' ? normalBounds : companionBounds;
  const bounds = maximized ? window.getBounds() : saved;
  const { workArea } = screen.getDisplayMatching(bounds);
  window.setBounds(maximized ? workArea : fitBounds(saved, workArea));
}

function setMode(next) {
  resizing = null;
  if (!maximized) rememberBounds();
  if (next !== mode) {
    mode = next;
    maximized = false;
    ignore(false);
  }
  applyBounds();
  window.setAlwaysOnTop(mode === 'companion' && options.alwaysOnTop);
  publishState();
  showWindow();
}

function command(name) {
  if (name === 'window' || name === 'companion') setMode(name);
  else if (name === 'maximize') {
    resizing = null;
    if (!maximized) rememberBounds();
    maximized = !maximized;
    applyBounds();
  } else if (name === 'top') {
    options.alwaysOnTop = !options.alwaysOnTop;
    setMode(mode);
  } else if (name === 'click-through') {
    options.clickThrough = !options.clickThrough;
    ignore(false);
    setMode(mode);
  } else if (name === 'minimize') window.minimize();
  else if (name === 'quit') app.quit();
  else throw Error('Unknown desktop command.');
  return state();
}

async function startBackend() {
  const python = path.join(root, '.venv/Scripts/python.exe');
  if (!fs.existsSync(python)) throw Error('Python environment missing. Run setup.cmd first.');
  fs.mkdirSync(path.join(root, 'logs'), { recursive: true });
  const log = fs.createWriteStream(path.join(root, 'logs/desktop.log'), { flags: 'a' });
  log.on('error', (error) => process.stderr.write(error.message + '\n'));
  backend = spawn(python, ['-u', '-m', 'mika.server', '--port', '0', '--desktop-stdio'], {
    cwd: root,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  backend.stdin.on('error', () => {});
  backend.stderr.pipe(log, { end: false });
  backend.stdout.pipe(log, { end: false });
  backend.on('exit', () => {
    stopped = true;
    log.end();
    if (!quitting && window) fail(Error('The local backend stopped. See logs/desktop.log.'));
  });
  return new Promise((resolve, reject) => {
    let pending = '';
    const timer = setTimeout(
      () => reject(Error('Backend startup timed out. See logs/desktop.log.')),
      90000,
    );
    const done = (error, url) => {
      clearTimeout(timer);
      backend.stdout.removeListener('data', onData);
      if (error) reject(error);
      else resolve(url);
    };
    const onData = (chunk) => {
      pending += chunk.toString();
      const lines = pending.split('\n');
      pending = lines.pop().slice(-8192);
      for (const line of lines) {
        if (!line.startsWith('MIKA_DESKTOP_READY ')) continue;
        const url = line.slice('MIKA_DESKTOP_READY '.length).trim();
        if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(url))
          return done(Error('Invalid backend address.'));
        done(null, url);
      }
    };
    backend.stdout.on('data', onData);
    backend.once('error', (error) => {
      stopped = true;
      done(error);
    });
    backend.once('exit', () => done(Error('Backend exited during startup. See logs/desktop.log.')));
  });
}

async function start() {
  options = readOptions(root);
  appURL = await startBackend();
  if (quitting) return;
  const area = screen.getPrimaryDisplay().workArea;
  normalBounds = fitBounds(
    { x: area.x + 40, y: area.y + 40, width: options.windowWidth, height: options.windowHeight },
    area,
  );
  companionBounds = fitBounds(
    {
      x: area.x + area.width - options.companionWidth - 20,
      y: area.y + area.height - options.companionHeight - 20,
      width: options.companionWidth,
      height: options.companionHeight,
    },
    area,
  );
  const icons = new Map(
    ['avatar', 'jarvis'].map((variant) => [
      variant,
      path.join(root, 'web/assets/favicon', `favicon-${variant}.ico`),
    ]),
  );
  let currentIcon = icons.get('avatar');
  window = new BrowserWindow({
    ...normalBounds,
    title: 'Mika',
    icon: currentIcon,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    maximizable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  window.setMenu(null);
  window.on('focus', () => ignore(false));
  window.on('blur', () => {
    resizing = null;
  });
  const contents = window.webContents;
  const trusted = (event) => trustedSender(event, contents, appURL);
  registerClipboard(ipcMain, trusted, { clipboard, ClipboardItem, nativeImage });
  ipcMain.handle('mika:desktop-state', (event) => (trusted(event) ? state() : null));
  ipcMain.handle('mika:desktop-command', (event, name) => {
    if (!trusted(event)) throw Error('Untrusted desktop command.');
    return command(name);
  });
  ipcMain.on('mika:desktop-icon', (event, variant) => {
    if (!trusted(event)) return;
    const icon = icons.get(variant);
    if (!icon || icon === currentIcon) return;
    window.setIcon(icon);
    tray.setImage(icon);
    currentIcon = icon;
  });
  ipcMain.on('mika:desktop-hit', (event, hit) => {
    if (!trusted(event) || typeof hit !== 'boolean') return;
    ignore(
      mode === 'companion' &&
        options.clickThrough &&
        !hit &&
        !resizing &&
        !chromeHit(screen.getCursorScreenPoint(), window.getContentBounds()),
    );
  });
  ipcMain.on('mika:desktop-resize', (event, edge) => {
    if (!trusted(event)) return;
    if (edge === null) {
      resizing = null;
      return;
    }
    if (!EDGES.has(edge) || window.isMinimized() || maximized) return;
    const bounds = window.getBounds();
    resizing = {
      edge,
      bounds,
      point: screen.getCursorScreenPoint(),
      area: screen.getDisplayMatching(bounds).workArea,
    };
    ignore(false);
  });
  const openExternal = (url) => {
    if (externalURL(url, new URL(appURL).origin)) shell.openExternal(url).catch(fail);
  };
  contents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    event.preventDefault();
    openExternal(url);
  });
  contents.session.setPermissionRequestHandler((webContents, permission, callback, details) => {
    callback(permissionAllowed(webContents, contents, appURL, permission, details));
  });
  contents.session.setPermissionCheckHandler((webContents, permission, origin, details) =>
    permissionAllowed(webContents, contents, appURL, permission, details, origin),
  );
  contents.on('render-process-gone', () =>
    fail(Error('The desktop renderer stopped. Restart Mika.')),
  );
  window.once('ready-to-show', showWindow);
  window.on('close', (event) => {
    if (!quitting) {
      event.preventDefault();
      app.quit();
    }
  });
  tray = new Tray(currentIcon);
  tray.setToolTip('Mika');
  const settingsPath = path.join(root, '.local/config.json');
  const language = fs.existsSync(settingsPath)
    ? JSON.parse(fs.readFileSync(settingsPath, 'utf8')).values?.uiLanguage || 'cs'
    : 'cs';
  const catalog = JSON.parse(
    fs.readFileSync(
      path.join(root, 'web/locales', language === 'en' ? 'en.json' : 'cs.json'),
      'utf8',
    ),
  );
  const t = (key) => catalog[key] || key;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: t('Open main window'), click: () => setMode('window') },
      { label: t('Desktop companion'), click: () => setMode('companion') },
      { type: 'separator' },
      { label: t('Quit Mika'), click: () => app.quit() },
    ]),
  );
  tray.on('double-click', () => setMode('window'));
  pointerTimer = setInterval(() => {
    if (resizing) {
      const point = screen.getCursorScreenPoint();
      const next = resizeBounds(
        resizing.bounds,
        resizing.edge,
        point.x - resizing.point.x,
        point.y - resizing.point.y,
        resizing.area,
      );
      const current = window.getBounds();
      if (Object.keys(next).some((key) => next[key] !== current[key])) window.setBounds(next);
      return;
    }
    if (
      mode !== 'companion' ||
      !options.clickThrough ||
      !window.isVisible() ||
      window.isMinimized()
    )
      return;
    const point = screen.getCursorScreenPoint();
    const bounds = window.getContentBounds();
    if (chromeHit(point, bounds)) {
      ignore(false);
      return;
    }
    if (Date.now() - lastPointerPoll < 100) return;
    lastPointerPoll = Date.now();
    contents.send('mika:desktop-pointer', { x: point.x - bounds.x, y: point.y - bounds.y });
  }, 16);
  screen.on('display-removed', () => setMode(mode));
  screen.on('display-metrics-changed', () => setMode(mode));
  await window.loadURL(appURL);
}

function fail(error) {
  if (quitting) return;
  dialog.showErrorBox('Mika desktop', error.message);
  app.quit();
}

app.on('before-quit', (event) => {
  if (stopped || !backend) {
    quitting = true;
    return;
  }
  event.preventDefault();
  if (quitting) return;
  quitting = true;
  clearInterval(pointerTimer);
  ignore(false);
  window?.hide();
  backend.stdin.end('stop\n');
  const timer = setTimeout(() => {
    const killer = spawn('taskkill.exe', ['/PID', String(backend.pid), '/T', '/F'], {
      windowsHide: true,
    });
    killer.once('exit', () => app.exit(1));
    killer.once('error', () => app.exit(1));
  }, 15000);
  backend.once('exit', () => {
    clearTimeout(timer);
    app.quit();
  });
});
