const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const policy = require('../scripts/desktop/policy.cjs');
const resize = require('../scripts/desktop/resize.cjs');

(async () => {
  const app = new EventEmitter();
  Object.assign(app, {
    setName() {},
    setPath() {},
    requestSingleInstanceLock: () => true,
    whenReady: () => Promise.resolve(),
    quit() {},
  });
  const ipcMain = new EventEmitter();
  const handlers = new Map();
  ipcMain.handle = (name, handler) => handlers.set(name, handler);
  let cursor = { x: 100, y: 100 };
  let tick;
  let desktop;
  const windowIcons = [];
  const trayIcons = [];
  class Window extends EventEmitter {
    constructor(options) {
      super();
      desktop = this;
      windowIcons.push(options.icon);
      this.ignoring = false;
      this.bounds = { x: options.x, y: options.y, width: options.width, height: options.height };
      this.webContents = new EventEmitter();
      Object.assign(this.webContents, {
        mainFrame: { url: 'http://127.0.0.1:45678/' },
        send() {},
        setWindowOpenHandler() {},
        session: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} },
      });
      this.loads = 0;
    }
    getBounds() {
      return { ...this.bounds };
    }
    getContentBounds() {
      return this.getBounds();
    }
    setBounds(bounds) {
      this.bounds = { ...bounds };
    }
    setAlwaysOnTop(value) {
      this.onTop = value;
    }
    setIcon(icon) {
      windowIcons.push(icon);
    }
    setIgnoreMouseEvents(value) {
      this.ignoring = value;
    }
    isDestroyed() {
      return false;
    }
    isMinimized() {
      return false;
    }
    isVisible() {
      return true;
    }
    setMenu() {}
    show() {}
    focus() {}
    async loadURL() {
      this.loads++;
    }
  }
  class Tray extends EventEmitter {
    constructor(icon) {
      super();
      trayIcons.push(icon);
    }
    setImage(icon) {
      trayIcons.push(icon);
    }
    setToolTip() {}
    setContextMenu() {}
  }
  const screen = new EventEmitter();
  const area = { x: 0, y: 0, width: 1920, height: 1080 };
  let workArea = area;
  Object.assign(screen, {
    getPrimaryDisplay: () => ({ workArea: area }),
    getDisplayMatching: () => ({ workArea }),
    getCursorScreenPoint: () => ({ ...cursor }),
  });
  const backend = new EventEmitter();
  backend.stdin = new PassThrough();
  backend.stdout = new PassThrough();
  backend.stderr = new PassThrough();
  const electron = {
    app,
    BrowserWindow: Window,
    ipcMain,
    screen,
    Tray,
    Menu: { buildFromTemplate: (items) => items },
    shell: {},
    dialog: {},
  };
  const context = vm.createContext({
    require(name) {
      if (name === 'electron') return electron;
      if (name === './policy.cjs')
        return {
          ...policy,
          readOptions: () => JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).desktop,
        };
      if (name === './resize.cjs') return resize;
      if (name === './clipboard.cjs') return require('../scripts/desktop/clipboard.cjs');
      if (name === 'node:fs')
        return {
          ...fs,
          mkdirSync() {},
          existsSync: () => true,
          readFileSync: () => '{}',
          createWriteStream: () => new PassThrough(),
        };
      if (name === 'node:child_process')
        return {
          spawn() {
            setImmediate(() =>
              backend.stdout.write('MIKA_DESKTOP_READY http://127.0.0.1:45678/\n'),
            );
            return backend;
          },
        };
      return require(name);
    },
    __dirname: path.resolve('scripts/desktop'),
    process,
    setTimeout,
    clearTimeout,
    setInterval(callback) {
      tick = callback;
      return 1;
    },
    clearInterval() {},
  });
  vm.runInContext(fs.readFileSync('scripts/desktop/main.cjs', 'utf8'), context);
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  assert.ok(desktop);
  const event = { sender: desktop.webContents, senderFrame: desktop.webContents.mainFrame };
  const foreign = { ...event, sender: {} };
  let bridge;
  vm.runInNewContext(fs.readFileSync('scripts/desktop/preload.cjs', 'utf8'), {
    require: () => ({
      contextBridge: { exposeInMainWorld: (_name, api) => (bridge = api) },
      ipcRenderer: { send: (channel, ...args) => ipcMain.emit(channel, event, ...args) },
    }),
  });
  const avatarIcon = path.resolve('web/assets/favicon/favicon-avatar.ico');
  const jarvisIcon = path.resolve('web/assets/favicon/favicon-jarvis.ico');
  for (const icon of [avatarIcon, jarvisIcon]) assert.ok(fs.existsSync(icon));
  bridge.setIcon('avatar');
  ipcMain.emit('mika:desktop-icon', foreign, 'jarvis');
  bridge.setIcon('../jarvis');
  assert.deepEqual(windowIcons, [avatarIcon]);
  assert.deepEqual(trayIcons, windowIcons);
  bridge.setIcon('jarvis');
  bridge.setIcon('jarvis');
  bridge.setIcon('avatar');
  assert.deepEqual(windowIcons, [avatarIcon, jarvisIcon, avatarIcon]);
  assert.deepEqual(trayIcons, windowIcons);
  const command = (name) => handlers.get('mika:desktop-command')(event, name);
  const initial = desktop.getBounds();
  desktop.setBounds({ x: 120, y: 80, width: 820, height: 610 });
  const normal = desktop.getBounds();
  assert.equal(command('maximize').maximized, true);
  assert.deepEqual(desktop.getBounds(), area);
  ipcMain.emit('mika:desktop-resize', event, 'se');
  cursor = { x: 50, y: 50 };
  tick();
  assert.deepEqual(desktop.getBounds(), area);
  for (const available of [
    { x: 0, y: 40, width: 1920, height: 1080 },
    { x: 60, y: 0, width: 1860, height: 1120 },
    { x: 0, y: 0, width: 1860, height: 1120 },
    area,
  ]) {
    workArea = available;
    screen.emit('display-metrics-changed');
    assert.deepEqual(desktop.getBounds(), available, 'Keep the taskbar clear on every edge.');
  }
  assert.equal(command('maximize').maximized, false);
  assert.deepEqual(desktop.getBounds(), normal);
  desktop.setBounds(initial);
  command('maximize');
  command('maximize');
  assert.deepEqual(desktop.getBounds(), initial, 'Each toggle saves the latest window bounds.');
  desktop.setBounds(normal);
  command('maximize');
  assert.equal(command('companion').maximized, false);
  const original = desktop.getBounds();
  const corner = { x: original.x + original.width - 1, y: original.y + original.height - 1 };
  cursor = corner;
  ipcMain.emit('mika:desktop-resize', event, 'se');
  cursor = { x: corner.x - 40, y: corner.y - 80 };
  tick();
  assert.equal(desktop.bounds.width, original.width - 40);
  assert.equal(desktop.bounds.height, original.height - 80);
  assert.equal(desktop.ignoring, false);
  ipcMain.emit('mika:desktop-resize', event, null);
  const resized = desktop.getBounds();
  cursor = corner;
  tick();
  assert.deepEqual(desktop.getBounds(), resized, 'Releasing the pointer ends resizing.');
  command('maximize');
  command('top');
  assert.deepEqual(desktop.getBounds(), area);
  command('maximize');
  assert.deepEqual(
    desktop.getBounds(),
    resized,
    'Toggling always-on-top retains the resized window.',
  );
  command('window');
  assert.deepEqual(desktop.getBounds(), normal);
  command('companion');
  assert.deepEqual(desktop.getBounds(), resized);
  assert.equal(desktop.loads, 1, 'Switching and resizing keep the same page.');
  ipcMain.emit('mika:desktop-resize', foreign, 'w');
  cursor = { x: corner.x - 200, y: corner.y };
  tick();
  assert.deepEqual(desktop.getBounds(), resized, 'Foreign renderers cannot resize the window.');
  console.log('OK: desktop IPC for native icons, resize polling, release and per-mode sizes.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
