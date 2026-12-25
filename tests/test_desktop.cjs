const { readTemplates } = require('./page-fixture.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { resizeBounds, chromeHit } = require('../scripts/desktop/resize.cjs');
const {
  readOptions,
  fitBounds,
  trustedSender,
  externalURL,
  permissionAllowed,
} = require('../scripts/desktop/policy.cjs');

assert.deepEqual(
  fitBounds(
    { x: -1800, y: 1200, width: 440, height: 640 },
    { x: 0, y: 0, width: 1280, height: 720 },
  ),
  { x: 0, y: 80, width: 440, height: 640 },
);
assert.deepEqual(
  fitBounds(
    { x: 0, y: 0, width: 1200, height: 850 },
    { x: -1024, y: -200, width: 1024, height: 768 },
  ),
  { x: -1024, y: -200, width: 1024, height: 768 },
);
const contents = { mainFrame: { url: 'http://127.0.0.1:1234/' } };
const area = { x: -1280, y: 0, width: 1280, height: 1024 };
const bounds = { x: -1000, y: 100, width: 440, height: 640 };
for (const [edge, expected] of Object.entries({
  n: { x: -1000, y: 120, width: 440, height: 620 },
  ne: { x: -1000, y: 120, width: 470, height: 620 },
  e: { x: -1000, y: 100, width: 470, height: 640 },
  se: { x: -1000, y: 100, width: 470, height: 660 },
  s: { x: -1000, y: 100, width: 440, height: 660 },
  sw: { x: -970, y: 100, width: 410, height: 660 },
  w: { x: -970, y: 100, width: 410, height: 640 },
  nw: { x: -970, y: 120, width: 410, height: 620 },
}))
  assert.deepEqual(resizeBounds(bounds, edge, 30, 20, area), expected);
assert.deepEqual(resizeBounds(bounds, 'nw', 10000, 10000, area), {
  x: -920,
  y: 500,
  width: 360,
  height: 240,
});
assert.deepEqual(resizeBounds(bounds, 'se', 10000, 10000, area), {
  x: -1000,
  y: 100,
  width: 1000,
  height: 924,
});
assert.equal(chromeHit({ x: -999, y: 400 }, bounds), true);
assert.equal(chromeHit({ x: -700, y: 739 }, bounds), true);
assert.equal(chromeHit({ x: -700, y: 400 }, bounds), false);
assert.equal(chromeHit({ x: -1001, y: 100 }, bounds), false);
assert.throws(() => resizeBounds(bounds, 'invalid', 0, 0, area), /Invalid resize edge/);
const event = { sender: contents, senderFrame: contents.mainFrame };
const appURL = contents.mainFrame.url;
const details = { isMainFrame: true, requestingUrl: appURL, securityOrigin: appURL };
for (const permission of ['media', 'speaker-selection', 'clipboard-sanitized-write']) {
  assert.equal(permissionAllowed(contents, contents, appURL, permission, details, appURL), true);
  assert.equal(
    permissionAllowed(contents, contents, appURL, permission, details, new URL(appURL).origin),
    true,
  );
}
for (const permission of ['display-capture', 'geolocation', 'notifications', 'unknown'])
  assert.equal(permissionAllowed(contents, contents, appURL, permission, details, appURL), false);
assert.equal(permissionAllowed({}, contents, appURL, 'media', details, appURL), false);
assert.equal(
  permissionAllowed(
    contents,
    contents,
    appURL,
    'media',
    { ...details, isMainFrame: false },
    appURL,
  ),
  false,
);
for (const origin of ['https://example.com', 'http://127.0.0.1:9876/', 'null', 'invalid']) {
  assert.equal(permissionAllowed(contents, contents, appURL, 'media', details, origin), false);
  assert.equal(
    permissionAllowed(
      contents,
      contents,
      appURL,
      'media',
      { ...details, securityOrigin: origin },
      appURL,
    ),
    false,
  );
}
assert.equal(trustedSender(event, contents, contents.mainFrame.url), true);
assert.equal(trustedSender({ ...event, sender: {} }, contents, contents.mainFrame.url), false);
assert.equal(
  trustedSender(
    { ...event, senderFrame: { url: contents.mainFrame.url } },
    contents,
    contents.mainFrame.url,
  ),
  false,
);
assert.equal(trustedSender(event, contents, 'https://example.com/'), false);
for (const value of [
  'file:///C:/secret',
  'javascript:alert(1)',
  'http://127.0.0.1:1234/api/settings',
])
  assert.equal(externalURL(value, 'http://127.0.0.1:1234'), false);
assert.equal(
  externalURL('http://127.0.0.1:1234/auth/launch?ticket=test', 'http://127.0.0.1:1234'),
  true,
);
assert.equal(externalURL('https://example.com/', 'http://127.0.0.1:1234'), true);

fs.mkdirSync('test-output', { recursive: true });
const directory = fs.mkdtempSync(path.resolve('test-output/desktop-'));
try {
  fs.copyFileSync('config.defaults.json', path.join(directory, 'config.defaults.json'));
  assert.equal(readOptions(directory).clickThrough, true);
  fs.mkdirSync(path.join(directory, '.local'));
  const configPath = path.join(directory, '.local/config.json');
  fs.writeFileSync(
    configPath,
    JSON.stringify({ desktop: { clickThrough: false, alwaysOnTop: false } }),
  );
  assert.equal(readOptions(directory).clickThrough, false);
  assert.equal(readOptions(directory).alwaysOnTop, false);
  fs.writeFileSync(configPath, JSON.stringify({ desktop: { companionWidth: '' } }));
  assert.throws(() => readOptions(directory), /Invalid desktop size/);
} finally {
  fs.rmSync(directory, { recursive: true });
}

(async () => {
  const dom = new JSDOM(
    '<main><input id="draft" value="Unsent message"><dialog id="conversationSettings"></dialog>' +
      '<div id="avatarStage"></div>' +
      '<canvas id="jarvisAvatar" role="img"></canvas><button id="orb">Project</button>' +
      '<dialog id="knowledgeDialog" open><p id="projectText">Project details</p></dialog></main>',
    {
      runScripts: 'outside-only',
      pretendToBeVisual: true,
    },
  );
  const w = dom.window;
  const styles = w.document.createElement('style');
  styles.textContent = fs.readFileSync('web/styles/desktop.css', 'utf8');
  w.document.head.append(styles);
  let state = { mode: 'window', maximized: false, alwaysOnTop: true, clickThrough: true };
  let onState, onPointer, hit;
  const commands = [];
  const resizeCommands = [];
  let cameraUpdates = 0;
  w.addEventListener('hlas:desktop-mode', () => {
    cameraUpdates++;
  });
  w.MikaDesktop = {
    command: async (name) => {
      commands.push(name);
      if (name === 'maximize') state = { ...state, maximized: !state.maximized };
      if (name === 'companion' || name === 'window') state = { ...state, mode: name };
      if (name === 'top') state = { ...state, alwaysOnTop: !state.alwaysOnTop };
      if (name === 'click-through') state = { ...state, clickThrough: !state.clickThrough };
      return state;
    },
    state: async () => state,
    onState: (callback) => {
      onState = callback;
    },
    onPointer: (callback) => {
      onPointer = callback;
    },
    hit: (value) => {
      hit = value;
    },
    resize: (edge) => {
      resizeCommands.push(edge);
    },
  };
  w.HlasAvatarDesktopHit = (x) => x === 100;
  w.document.elementFromPoint = (x) => {
    if (x === 0) return w.document.querySelector('.desktop-toolbar');
    return w.document.getElementById({ 25: 'jarvisAvatar', 35: 'orb', 45: 'projectText' }[x]);
  };
  w.document.body.insertAdjacentHTML(
    'beforeend',
    readTemplates('desktopToolbarTemplate', 'desktopResizeHandleTemplate'),
  );
  w.eval(fs.readFileSync('web/desktop.js', 'utf8'));
  await new Promise(setImmediate);
  const icons = w.document.querySelectorAll('.desktop-drag img');
  const visible = (element) => w.getComputedStyle(element).display !== 'none';
  assert.deepEqual(
    [...icons].map((icon) => [icon.getAttribute('src'), visible(icon)]),
    [
      ['/assets/favicon/favicon-avatar.png', true],
      ['/assets/favicon/favicon-jarvis.png', false],
    ],
  );
  w.document.getElementById('avatarStage').dataset.avatarRenderer = 'jarvis';
  assert.deepEqual([...icons].map(visible), [false, true]);
  w.document.getElementById('avatarStage').dataset.avatarRenderer = 'vrm';
  assert.deepEqual([...icons].map(visible), [true, false]);
  const modeButton = w.document.getElementById('desktopMode');
  const modeIcons = modeButton.querySelectorAll('.ph-light');
  const maximize = w.document.getElementById('desktopMaximize');
  assert.equal(modeButton.getAttribute('aria-label'), 'Desktop companion');
  assert.deepEqual([...modeIcons].map(visible), [true, false]);
  const handle = w.document.querySelector('[data-edge="se"]');
  assert.equal(maximize.disabled, false);
  assert.equal(maximize.title, 'Maximize');
  maximize.click();
  await new Promise(setImmediate);
  assert.equal(maximize.getAttribute('aria-label'), 'Restore window');
  assert.ok(maximize.querySelector('.ph-copy-simple'));
  assert.equal(visible(handle), false);
  maximize.click();
  await new Promise(setImmediate);
  assert.equal(maximize.title, 'Maximize');
  assert.ok(maximize.querySelector('.ph-square'));
  assert.equal(visible(handle), true);
  const draft = w.document.getElementById('draft');
  modeButton.click();
  await new Promise(setImmediate);
  assert.equal(modeButton.getAttribute('aria-label'), 'Open main window');
  assert.deepEqual([...modeIcons].map(visible), [false, true]);
  assert.equal(w.HlasDesktop.companion, true);
  assert.equal(w.document.documentElement.dataset.desktop, 'companion');
  assert.equal(w.HlasDesktop.clickThrough, true);
  assert.equal(w.document.querySelectorAll('.desktop-resize-edge').length, 8);
  const top = w.document.getElementById('desktopTop');
  const clicks = w.document.getElementById('desktopClicks');
  assert.equal(top.getAttribute('aria-pressed'), 'true');
  top.click();
  await new Promise(setImmediate);
  assert.equal(top.getAttribute('aria-pressed'), 'false');
  assert.equal(top.title, 'Always on top: off');
  top.click();
  clicks.click();
  await new Promise(setImmediate);
  assert.equal(top.getAttribute('aria-pressed'), 'true');
  assert.equal(clicks.getAttribute('aria-pressed'), 'false');
  assert.equal(w.HlasDesktop.clickThrough, false);
  assert.equal(clicks.title, 'Pass clicks outside the character: off');
  clicks.click();
  await new Promise(setImmediate);
  onPointer({ x: 100, y: 50 });
  assert.equal(hit, true);
  onPointer({ x: 50, y: 50 });
  assert.equal(hit, false);
  onPointer({ x: 25, y: 50 });
  assert.equal(hit, false, 'The empty area of the Jarvis canvas passes clicks through');
  onPointer({ x: 35, y: 50 });
  assert.equal(hit, true, 'An orbit button remains clickable');
  onPointer({ x: 45, y: 50 });
  assert.equal(hit, true, 'The open project editor holds input for scrolling and links');
  handle.setPointerCapture = () => {};
  handle.dispatchEvent(new w.MouseEvent('pointerdown', { button: 0, bubbles: true }));
  assert.equal(resizeCommands.at(-1), 'se');
  w.dispatchEvent(new w.Event('pointerup'));
  assert.equal(resizeCommands.at(-1), null);
  assert.equal(
    cameraUpdates,
    4,
    'Mode and click-through changes update camera interaction; top changes do not.',
  );
  onPointer({ x: 0, y: 10 });
  assert.equal(hit, true);
  w.dispatchEvent(new w.Event('pointerdown'));
  onPointer({ x: 50, y: 50 });
  assert.equal(hit, true);
  w.dispatchEvent(new w.Event('pointerup'));
  onPointer({ x: 50, y: 50 });
  assert.equal(hit, false);
  await w.HlasDesktop.showWindow();
  assert.equal(w.HlasDesktop.companion, false);
  assert.deepEqual([...modeIcons].map(visible), [true, false]);
  assert.equal(top.hidden, true);
  assert.equal(clicks.hidden, true);
  assert.equal(w.document.getElementById('draft'), draft);
  assert.equal(draft.value, 'Unsent message');
  assert.deepEqual(commands, [
    'maximize',
    'maximize',
    'companion',
    'top',
    'top',
    'click-through',
    'click-through',
    'window',
  ]);
  dom.window.close();

  const browser = new JSDOM('<main></main>', { runScripts: 'outside-only' });
  browser.window.eval(fs.readFileSync('web/desktop.js', 'utf8'));
  assert.equal(browser.window.document.querySelector('.desktop-toolbar'), null);
  browser.window.close();
  console.log('OK: desktop security, bounds, options, mode switching and click-through.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
