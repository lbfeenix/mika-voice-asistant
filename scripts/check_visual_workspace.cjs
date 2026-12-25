const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const electron = require('electron');
if (typeof electron === 'string') {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(electron, [__filename, ...process.argv.slice(2)], {
    env,
    stdio: 'inherit',
    windowsHide: true,
  });
  process.exit(result.status ?? 1);
}
const { app, BrowserWindow, ipcMain } = electron;
const world = process.argv.includes('--world');
const root = path.join(__dirname, '..');
const output = path.join(root, 'test-output');
fs.mkdirSync(output, { recursive: true });
const testDirectory = fs.mkdtempSync(path.join(output, 'visual-workspace-'));
app.setPath('userData', path.join(testDirectory, 'profile'));
let backend;
async function run() {
  const script = `
import sys, threading
from mika import server
server.DATA = server.Store(sys.argv[1])
server.DATA.patch_settings({'uiLanguage':'en','avatarModel':'builtin-jarvis','llmEnabled':False,'speechEnabled':False,'onlineAccess':'${world ? 'adult' : 'local'}'})
server.DATA.change_knowledge({'action':'save','kind':'project','title':'Example project'})
server.DATA.change_knowledge({'action':'save','kind':'memory','title':'Camera notes','content':'Example memory'})
http = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
print('READY ' + str(http.server_port), flush=True)
def stop():
    sys.stdin.read()
    http.shutdown()
threading.Thread(target=stop, daemon=True).start()
try:
    http.serve_forever()
finally:
    server.WORLD_MAP.close()
`;
  backend = spawn(
    path.join(root, '.venv/Scripts/python.exe'),
    ['-u', '-c', script, path.join(testDirectory, 'store')],
    { cwd: root, windowsHide: true },
  );
  const log = fs.createWriteStream(path.join(root, 'logs', 'visual-workspace-browser.log'), {
    flags: 'a',
  });
  backend.stderr.pipe(log);
  const port = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Backend did not start')), 30000);
    backend.stdout.on('data', (chunk) => {
      const match = /READY (\d+)/.exec(chunk.toString());
      if (match) {
        clearTimeout(timeout);
        resolve(match[1]);
      }
    });
    backend.once('exit', (code) => {
      clearTimeout(timeout);
      reject(Error(`Backend exited: ${code}`));
    });
  });
  const win = new BrowserWindow({
    show: false,
    width: 1250,
    height: 900,
    webPreferences: {
      backgroundThrottling: false,
      preload: path.join(__dirname, 'desktop/preload.cjs'),
    },
  });
  let desktop = { mode: 'window', clickThrough: true, alwaysOnTop: true };
  ipcMain.handle('mika:desktop-state', () => desktop);
  ipcMain.handle('mika:desktop-command', (_event, mode) => {
    desktop = { ...desktop, mode };
    win.setSize(...(mode === 'companion' ? [400, 600] : [1250, 900]));
    return desktop;
  });
  win.webContents.on('console-message', (entry) => {
    if (entry.level === 'error') log.write(`${entry.message}\n`);
  });
  await win.loadURL(`http://127.0.0.1:${port}/`);
  const evalJs = (code) => win.webContents.executeJavaScript(code);
  async function waitFor(condition, label) {
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline) {
      if (await evalJs(condition)) return;
      if (await evalJs("document.documentElement.dataset.appState === 'error'"))
        throw Error(await evalJs("document.getElementById('appStartupMessage').textContent"));
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw Error(`Timed out: ${label}`);
  }
  await waitFor("document.documentElement.dataset.appState === 'ready'", 'app startup');
  console.log('Live app ready.');
  // Compare each presentation against the normal conversation with the same settings.
  const layout = () =>
    evalJs(`(() => {
    const bounds = node => { const r = node.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round); };
    const active = !document.getElementById('visualWorkspace').hidden;
    const stage = document.getElementById(active ? 'visualWorkspace' : 'avatarStage');
    const visual = getComputedStyle(stage);
    const side = id => {const node=document.getElementById(id); return [bounds(node),getComputedStyle(node.firstElementChild).transform, node.hidden];};
    return { visual:bounds(stage),background:visual.backgroundImage,border:visual.borderTopWidth, tools:side('companionTools'),chat:side('companionChat') };
  })()`);
  const selectMode = (mode) =>
    evalJs(`(() => {
    const node=document.getElementById('avatarDisplayMode'); node.value=${JSON.stringify(mode)}; node.dispatchEvent(new Event('change', {bubbles:true}));
  })()`);
  const finishTransition = () =>
    evalJs("document.getElementById('avatarStage').getAnimations().forEach(a=>a.finish())");
  async function checkControls() {
    assert.equal(
      await evalJs(`(() => {
        const panel = document.getElementById('visualWorkspace');
        const toolbar = document.getElementById('workspaceToolbar');
        const close = document.getElementById('workspaceClose');
        const reset = document.getElementById('workspaceResetView');
        const gear = document.getElementById('workspaceSettings');
        const type = HlasWorkspace.active.type;
        const left = toolbar.getBoundingClientRect();
        const right = close.getBoundingClientRect();
        const resetRect = reset.getBoundingClientRect();
        return !toolbar.querySelector('input, button') &&
          close.textContent.trim() === '' && close.title === 'Close' && !!close.querySelector('.ph-x') &&
          gear.hidden === (type !== 'astronomy') && !!gear.querySelector('.ph-gear') &&
          reset.hidden === (type === 'world') &&
          (reset.hidden || (reset.title === 'Reset view' && !!reset.querySelector('.ph-arrow-clockwise') &&
            resetRect.right <= right.left && Math.abs(resetRect.top - right.top) < 1)) &&
          !panel.querySelector('header, h2, #workspaceResetAvatar') &&
          right.left >= left.right && Math.abs(right.top - left.top) < 1;
      })()`),
      true,
      'Visualization controls and Close share a single toolbar',
    );
  }
  async function checkFullscreenSurface() {
    assert.equal(
      await evalJs(`(() => {
        const panel = document.getElementById('visualWorkspace').getBoundingClientRect();
        const selector = { astronomy: '.workspace-astronomy-stage', knowledge: '.workspace-graph', world: '.workspace-world iframe' }[HlasWorkspace.active.type];
        const surface = document.querySelector(selector).getBoundingClientRect();
        const content = document.getElementById('workspaceContent').getBoundingClientRect();
        return [content, surface].every(rect => ['left', 'top', 'right', 'bottom'].every(edge =>
          Math.abs(rect[edge] - panel[edge]) < 1));
      })()`),
      true,
      'Fullscreen visualization uses the intended surface',
    );
  }
  async function checkWorldHeaderBackground() {
    assert.equal(
      await evalJs(`(() => {
        const root = document.documentElement;
        const theme = root.getAttribute('data-theme');
        const groups = [...document.querySelectorAll('.companion-header > *')];
        try {
          return ['dark', 'light'].every(value => {
            root.dataset.theme = value;
            const backgrounds = groups.map(group => getComputedStyle(group).backgroundColor);
            return backgrounds[0] !== 'rgba(0, 0, 0, 0)' && backgrounds.every(color => color === backgrounds[0]);
          });
        } finally {
          if (theme === null) root.removeAttribute('data-theme');
          else root.setAttribute('data-theme', theme);
        }
      })()`),
      true,
      'World map header controls use the theme background in both themes',
    );
  }
  const normalLayouts = new Map();
  for (const width of [1250, 3440]) {
    win.setSize(width, 900);
    await new Promise((resolve) => setTimeout(resolve, 300));
    for (const mode of ['application', 'image', 'fullscreen', 'transparent']) {
      await selectMode(mode);
      const before = await layout();
      if (width === 1250) normalLayouts.set(mode, before);
      await evalJs("HlasWorkspace.open('astronomy',{mode:'earth'})");
      await finishTransition();
      await checkControls();
      assert.deepEqual(
        await layout(),
        before,
        `${mode} at ${width}: workspace keeps the conversation layout`,
      );
      if (mode === 'fullscreen') {
        await checkFullscreenSurface();
        assert.equal(
          await evalJs(`(() => {
          const button=document.getElementById('workspaceClose');const r=button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        })()`),
          true,
          'Fullscreen close button remains accessible',
        );
        if (width === 3440) {
          await win.webContents.capturePage();
          await new Promise((resolve) => setTimeout(resolve, 300));
          fs.writeFileSync(
            path.join(testDirectory, 'fullscreen-astronomy.png'),
            (await win.webContents.capturePage()).toPNG(),
          );
        }
      }
      await evalJs('HlasWorkspace.close()');
      await finishTransition();
      assert.deepEqual(await layout(), before, `${mode} at ${width}: conversation restored`);
    }
  }
  win.setSize(1250, 900);
  await selectMode('application');
  await new Promise((resolve) => setTimeout(resolve, 300));
  await evalJs("HlasWorkspace.open('astronomy',{mode:'earth'})");
  await finishTransition();
  await selectMode('fullscreen');
  await checkFullscreenSurface();
  await evalJs("document.getElementById('toggleChat').click()");
  assert.equal(
    await evalJs(
      "document.getElementById('companionTools').hidden && document.getElementById('companionChat').hidden",
    ),
    true,
  );
  assert.equal(
    await evalJs("getComputedStyle(document.getElementById('visualWorkspace')).display"),
    'flex',
  );
  await checkFullscreenSurface();
  await evalJs("document.getElementById('toggleChat').click()");
  assert.equal(
    await evalJs("getComputedStyle(document.getElementById('visualWorkspace')).display"),
    'grid',
  );
  await selectMode('transparent');
  assert.equal(
    await evalJs("getComputedStyle(document.getElementById('visualWorkspace')).backgroundColor"),
    'rgba(0, 0, 0, 0)',
  );
  await evalJs('HlasWorkspace.close()');
  await finishTransition();
  await selectMode('application');
  console.log('All four display modes preserve the side panels at desktop and ultrawide widths.');
  if (!world) {
    // The local-only fixture also checks the world panel when its provider is unavailable.
    await evalJs("HlasWorkspace.open('world').catch(()=>false)");
    await finishTransition();
    for (const mode of ['application', 'image', 'fullscreen', 'transparent']) {
      await selectMode(mode);
      assert.deepEqual(
        await layout(),
        normalLayouts.get(mode),
        `${mode}: unavailable world map keeps the conversation layout`,
      );
      if (mode === 'fullscreen') {
        await checkFullscreenSurface();
        await checkWorldHeaderBackground();
      }
    }
    await evalJs('HlasWorkspace.close()');
    await finishTransition();
    await selectMode('application');
  }
  await evalJs("HlasWorkspace.open('knowledge')");
  await checkControls();
  await selectMode('fullscreen');
  await checkFullscreenSurface();
  await selectMode('application');
  await waitFor(
    "[...document.querySelectorAll('.workspace-bubble')].some(b=>b.textContent.includes('Projects (1)'))",
    'knowledge counts',
  );
  const rootView = await evalJs(
    `({ active: HlasWorkspace.active.type, stage: document.getElementById('avatarStage').classList.contains('workspace-avatar'), jarvis: !document.getElementById('jarvisAssistant').hidden })`,
  );
  assert.deepEqual(rootView, { active: 'knowledge', stage: true, jarvis: true });
  const allNodes = await evalJs(
    "[...document.querySelectorAll('.workspace-bubble')].map(b=>b.textContent.trim())",
  );
  assert.ok(
    allNodes.includes('Knowledge') &&
      allNodes.includes('Example project') &&
      allNodes.includes('Camera notes'),
    'Root, branches and saved items are visible together',
  );
  assert.equal(
    await evalJs("document.querySelectorAll('.workspace-bubble > .ph-light').length"),
    allNodes.length,
  );
  const rootWidth = () =>
    evalJs("parseFloat(document.querySelector('.workspace-bubble-root').style.width)");
  const initialWidth = await rootWidth();
  await evalJs("HlasWorkspace.control('zoom-in')");
  assert.ok(Math.abs((await rootWidth()) / initialWidth - 1.25) < 0.01, 'Zoom scales the bubbles');
  const rootFontSize = () =>
    evalJs(
      "parseFloat(getComputedStyle(document.querySelector('.workspace-bubble-root .project-orb-label')).fontSize)",
    );
  const rem = await evalJs('parseFloat(getComputedStyle(document.documentElement).fontSize)');
  for (let i = 0; i < 10; i++) await evalJs("HlasWorkspace.control('zoom-out')");
  assert.equal(await rootFontSize(), rem * 0.5, 'Distant bubble text reaches the lower limit');
  for (let i = 0; i < 25 && (await rootWidth()) < rem * 6; i++)
    await evalJs("HlasWorkspace.control('zoom-in')");
  assert.equal(await rootFontSize(), rem * 0.5, 'Medium bubbles retain smaller text');
  for (let i = 0; i < 25 && (await rootWidth()) < rem * 21; i++)
    await evalJs("HlasWorkspace.control('zoom-in')");
  assert.equal(await rootFontSize(), rem, 'Close bubble text reaches the upper limit');
  await evalJs("document.getElementById('workspaceResetView').click()");
  assert.ok(Math.abs((await rootWidth()) / initialWidth - 1) < 0.01, 'Reset restores zoom');
  const projectDepth = () =>
    evalJs(
      "(() => {const node=[...document.querySelectorAll('.workspace-bubble')].find(b=>b.textContent.trim()==='Example project');return [parseFloat(node.style.width),parseFloat(node.style.getPropertyValue('--orb-depth-opacity'))]})()",
    );
  const initialDepth = await projectDepth();
  await evalJs(
    "(() => {const graph=document.querySelector('.workspace-graph');for(let i=0;i<31;i++) graph.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));})()",
  );
  assert.notDeepEqual(
    await projectDepth(),
    initialDepth,
    'Turning the graph changes bubble size and transparency',
  );
  await evalJs(
    "document.querySelector('.workspace-graph').dispatchEvent(new KeyboardEvent('keydown',{key:'Home'}))",
  );
  await evalJs(
    "[...document.querySelectorAll('.workspace-bubble')].find(b=>b.textContent.includes('Projects (1)')).click()",
  );
  assert.deepEqual(
    await evalJs(
      "[...document.querySelectorAll('.workspace-bubble')].map(b=>b.textContent.trim())",
    ),
    allNodes,
    'Selecting a branch keeps every bubble displayed',
  );
  const selectedPosition = () =>
    evalJs(
      "(() => {const node=document.querySelector('.workspace-bubble-selected');return [node.style.left,node.style.top,node.style.width]})()",
    );
  const pivotPosition = await selectedPosition();
  await evalJs(
    "document.querySelector('.workspace-graph').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}))",
  );
  assert.deepEqual(
    await selectedPosition(),
    pivotPosition,
    'Selected sphere remains the rotation pivot',
  );
  await evalJs(
    "document.querySelector('.workspace-graph').dispatchEvent(new KeyboardEvent('keydown',{key:'Home'}))",
  );
  win.setSize(3440, 1100);
  await new Promise((resolve) => setTimeout(resolve, 300));
  await win.webContents.capturePage();
  await new Promise((resolve) => setTimeout(resolve, 300));
  fs.writeFileSync(
    path.join(testDirectory, 'knowledge-map-wide.png'),
    (await win.webContents.capturePage()).toPNG(),
  );
  win.setSize(1250, 900);
  await new Promise((resolve) => setTimeout(resolve, 300));
  await waitFor(
    "[...document.querySelectorAll('.workspace-bubble')].some(b=>b.textContent.trim()==='Example project')",
    'project bubble',
  );
  await evalJs(
    "[...document.querySelectorAll('.workspace-bubble')].find(b=>b.textContent.trim()==='Example project').click()",
  );
  assert.equal(
    await evalJs("document.getElementById('knowledgeBubbleDialog').open"),
    false,
    'First click selects the item',
  );
  assert.equal(
    await evalJs("document.querySelector('.workspace-bubble-selected').textContent.trim()"),
    'Example project',
  );
  await evalJs("document.querySelector('.workspace-bubble-selected').click()");
  await waitFor("document.getElementById('knowledgeBubbleDialog').open", 'project detail');
  await evalJs("document.getElementById('closeKnowledgeBubble').click()");
  await evalJs("HlasWorkspace.open('astronomy',{sun:true})");
  await waitFor(
    "HlasWorkspace.active.type === 'astronomy' && !document.getElementById('jarvisAvatar').hidden",
    'independent astronomy',
  );
  assert.equal(await evalJs("HlasWorkspace.commandAvailable('visual-zoom-in')"), false);
  assert.equal(await evalJs("HlasWorkspace.commandAvailable('visual-close')"), false);
  await evalJs('HlasWorkspace.close()');
  await waitFor(
    "!HlasWorkspace.active && document.getElementById('visualWorkspace').hidden",
    'close switched visualization',
  );
  await evalJs("HlasWorkspace.open('knowledge')");
  await evalJs("document.getElementById('avatarStage').getAnimations().forEach(a=>a.finish())");
  await win.webContents.capturePage();
  await new Promise((resolve) => setTimeout(resolve, 300));
  const position = await evalJs(
    `(() => { const r = document.getElementById('avatarStage').getBoundingClientRect(); const s=getComputedStyle(document.getElementById('avatarStage')); return { x:r.left,y:r.top,bottom:r.bottom, height:innerHeight, css:[s.position,s.left,s.top,s.width,s.height,s.transform], classes:document.getElementById('avatarStage').className };  })()`,
  );
  assert.ok(
    Math.abs(position.x) < 2 && Math.abs(position.bottom - position.height) < 2,
    JSON.stringify(position),
  );
  assert.equal(
    await evalJs(`(() => {
    const handle = document.getElementById('workspaceAvatarHandle');
    const r = handle.getBoundingClientRect();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    if (!handle.contains(document.elementFromPoint(x, y))) return false;
    // The hidden test window cannot receive OS mouse input. Exercise its pointer handlers.
    handle.setPointerCapture = () => {};
    handle.dispatchEvent(new PointerEvent('pointerdown', {button:0, clientX:x, clientY:y}));
    handle.dispatchEvent(new PointerEvent('pointermove', {clientX:x+320, clientY:y-190}));
    handle.dispatchEvent(new PointerEvent('lostpointercapture'));
    delete handle.setPointerCapture;
    return true;
  })()`),
    true,
    'Assistant handle receives pointer input',
  );
  await waitFor("HlasSettings.get('workspaceAvatarPosition').x > 0.1", 'drag position persisted');
  win.setSize(800, 700);
  await waitFor(
    "(() => { const r = document.getElementById('avatarStage').getBoundingClientRect(); return r.left>=0 && r.top>=0 && r.right<=innerWidth+2 && r.bottom<=innerHeight+2; })()",
    'assistant within narrow viewport',
  );
  win.setSize(1250, 900);
  const savedPosition = await evalJs("HlasSettings.get('workspaceAvatarPosition')");
  fs.writeFileSync(
    path.join(testDirectory, 'knowledge-map.png'),
    (await win.webContents.capturePage()).toPNG(),
  );
  await evalJs('HlasWorkspace.close()');
  assert.equal(
    await evalJs(
      "document.getElementById('visualWorkspace').hidden && !document.getElementById('avatarStage').classList.contains('workspace-avatar')",
    ),
    true,
  );
  await evalJs('HlasDesktop.showCompanion()');
  await waitFor('HlasDesktop.companion', 'desktop mode');
  await evalJs("HlasWorkspace.open('knowledge')");
  assert.equal(await evalJs('HlasDesktop.companion'), false);
  assert.deepEqual(await evalJs("HlasSettings.get('workspaceAvatarPosition')"), savedPosition);
  await evalJs('HlasWorkspace.close()');
  await waitFor('HlasDesktop.companion', 'desktop mode restored');
  console.log('Desktop transition restored.');
  await evalJs('HlasDesktop.showWindow()');
  await evalJs(
    "(() => { const select = document.getElementById('visualizationMode'); select.value = 'avatar'; select.dispatchEvent(new Event('change')); })()",
  );
  await waitFor(
    "document.getElementById('avatarStage').dataset.avatarRenderer === 'vrm' && !document.getElementById('avatarCanvas').hidden",
    'VRM model',
  );
  await evalJs(
    "window.testAvatarCanvas = document.getElementById('avatarCanvas'); HlasWorkspace.open('knowledge')",
  );
  await waitFor("document.querySelector('.workspace-bubble-root')", 'VRM with knowledge map');
  await evalJs("document.getElementById('avatarStage').getAnimations().forEach(a=>a.finish())");
  await win.webContents.capturePage();
  await new Promise((resolve) => setTimeout(resolve, 300));
  fs.writeFileSync(
    path.join(testDirectory, 'vrm-knowledge-map.png'),
    (await win.webContents.capturePage()).toPNG(),
  );
  assert.equal(
    await evalJs("window.testAvatarCanvas === document.getElementById('avatarCanvas')"),
    true,
  );
  console.log('VRM workspace ready.');
  if (world) {
    await evalJs("HlasWorkspace.open('world', {place: '50.0875, 14.4213', confirm: true})");
    await finishTransition();
    await checkControls();
    for (const mode of ['application', 'image', 'fullscreen', 'transparent']) {
      await selectMode(mode);
      assert.deepEqual(
        await layout(),
        normalLayouts.get(mode),
        `${mode}: world map keeps the conversation layout`,
      );
      if (mode === 'fullscreen') {
        await checkFullscreenSurface();
        await checkWorldHeaderBackground();
      }
    }
    await selectMode('application');
    const child = () =>
      win.webContents.mainFrame.frames.find((frame) =>
        frame.url.startsWith('http://127.0.0.1:4173/'),
      );
    assert.ok(child(), 'World map embedded in the same workspace');
    assert.equal(
      await child().executeJavaScript(`typeof window.__gevVoiceCommands === 'undefined' &&
        !document.querySelector('#gev-voice-button, .omnibar-mic') &&
        !!document.querySelector('#gev-omnibar-input')`),
      true,
      'Embedded map keeps search and does not initialize its voice assistant',
    );
    const mapHash = await child().executeJavaScript('location.hash');
    assert.ok(mapHash.includes('lat=50.'), mapHash);
    await evalJs("HlasWorkspace.control('zoom-in')");
    await new Promise((resolve) => setTimeout(resolve, 1600));
    const zoomed = await child().executeJavaScript('location.hash');
    assert.notEqual(zoomed, mapHash);
    await evalJs(
      "HlasWorkspace.open('world', {place: 'Japonsko', layers: ['earthquakes'], confirm: true})",
    );
    await waitFor(
      `(() => {
        const context = HlasWorkspace.context();
        return context.place === 'Japan' && context.layers.includes('earthquakes') &&
          Math.abs(context.latitude - 36.7) < 0.1 && Math.abs(context.longitude - 138) < 0.1;
      })()`,
      'Japan displayed with the earthquake layer enabled',
    );
    const japanHash = new URLSearchParams(
      (await child().executeJavaScript('location.hash')).slice(1),
    );
    assert.ok(Math.abs(Number(japanHash.get('lat')) - 36.7) < 0.1);
    assert.ok(Math.abs(Number(japanHash.get('lon')) - 138) < 0.1);
    assert.equal(
      await child().executeJavaScript(
        "document.body.classList.contains('ui-embed') || document.body.classList.contains('ui-clean-view')",
      ),
      false,
    );
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await win.webContents.capturePage();
    await new Promise((resolve) => setTimeout(resolve, 2000));
    fs.writeFileSync(
      path.join(testDirectory, 'world-map.png'),
      (await win.webContents.capturePage()).toPNG(),
    );
    console.log('World map camera, zoom, and layers OK');
    console.log(
      'Renderer process memory and CPU:',
      JSON.stringify(
        app
          .getAppMetrics()
          .filter((metric) => ['Tab', 'GPU'].includes(metric.type))
          .map(({ type, memory, cpu }) => ({ type, memory, cpu })),
      ),
    );
    await evalJs("HlasWorkspace.open('knowledge')");
    assert.equal(await evalJs("!!document.querySelector('.workspace-world iframe')"), false);
    await evalJs('HlasWorkspace.close()');
    await waitFor(
      "!HlasWorkspace.active && document.getElementById('visualWorkspace').hidden",
      'close knowledge after world map',
    );
  }
  await evalJs('HlasWorkspace.close()');
  assert.equal(
    await evalJs("window.testAvatarCanvas === document.getElementById('avatarCanvas')"),
    true,
  );
  console.log('Desktop transition and VRM canvas preserved.');
  win.destroy();
  log.end();
  console.log(
    `OK: live browser visual workspace, knowledge detail, astronomy and return. Screenshot: ${testDirectory}`,
  );
}
fs.mkdirSync(path.join(root, 'logs'), { recursive: true });
app
  .whenReady()
  .then(run)
  .then(
    async () => {
      await stopBackend();
      app.quit();
    },
    async (error) => {
      console.error(error);
      await stopBackend();
      app.exit(1);
    },
  );
async function stopBackend() {
  if (!backend || backend.exitCode !== null) return;
  backend.stdin.end();
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      backend.kill();
      resolve();
    }, 10000);
    backend.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}
