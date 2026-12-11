const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  vm = require('node:vm');
const scripts = [];
let release;
let releaseAvatar;
let releaseFragment;
const window = {
  HlasSettings: { ready: new Promise((r) => (release = r)) },
  HlasAvatarReady: new Promise((r) => (releaseAvatar = r)),
  dispatchEvent() {},
};
const elements = Object.fromEntries(
  ['appStartup', 'appStartupMessage', 'appStartupReload', 'sharedSettings'].map((id) => [
    id,
    { hidden: false, addEventListener() {} },
  ]),
);
const main = {
  inert: true,
  removeAttribute() {
    this.inert = false;
  },
};
const document = {
  documentElement: { dataset: { appState: 'loading' } },
  querySelector: () => main,
  createElement: () => ({}),
  body: {
    append(node) {
      scripts.push(node);
      setImmediate(() => node.onload());
    },
  },
  getElementById: (id) => elements[id],
};
const settle = async () => {
  for (let i = 0; i < 60; i++) await new Promise((r) => setImmediate(r));
};
(async () => {
  vm.runInNewContext(fs.readFileSync('web/boot.js', 'utf8'), {
    window,
    document,
    CustomEvent: class {},
    fetch(path) {
      assert.equal(path, '/settings.html');
      return new Promise((resolve) => (releaseFragment = resolve));
    },
  });
  await settle();
  assert.deepEqual(
    scripts.map((s) => s.src),
    ['/library-order.mjs', '/i18n.js'],
  );
  assert.equal(scripts[0].type, 'module');
  const fragment = fs.readFileSync('web/settings.html', 'utf8');
  releaseFragment({ ok: true, text: async () => fragment });
  await settle();
  assert.equal(elements.sharedSettings.innerHTML, fragment);
  assert.deepEqual(
    scripts.map((s) => s.src),
    ['/library-order.mjs', '/i18n.js', '/message-format.js', '/settings.js'],
    'No microphone/chat controller may start before restored settings',
  );
  release();
  await settle();
  const sceneIndex = scripts.findIndex((s) => s.src === '/jarvis-scene.js');
  const astronomyIndex = scripts.findIndex((s) => s.src === '/jarvis-astronomy.js');
  const satellitesIndex = scripts.findIndex((s) => s.src === '/jarvis-satellites.js');
  const gpuIndex = scripts.findIndex((s) => s.src === '/jarvis-webgl.js');
  const locationIndex = scripts.findIndex((s) => s.src === '/location.js');
  assert.ok(sceneIndex < gpuIndex && gpuIndex < scripts.findIndex((s) => s.src === '/jarvis.js'));
  assert.ok(
    sceneIndex < astronomyIndex &&
      astronomyIndex < scripts.findIndex((s) => s.src === '/jarvis.js'),
  );
  assert.ok(!scripts.some((s) => s.src === '/vendor/astronomy.browser.min.js'));
  assert.ok(sceneIndex < satellitesIndex && satellitesIndex < gpuIndex);
  assert.ok(!scripts.some((s) => s.src === '/vendor/satellite.min.js'));
  assert.ok(
    sceneIndex >= 0 && sceneIndex < scripts.findIndex((s) => s.src === '/jarvis.js'),
    'The 3D scene must load before the Jarvis avatar controller',
  );
  assert.ok(
    locationIndex >= 0 && locationIndex < scripts.findIndex((s) => s.src === '/jarvis.js'),
    'Profile location must be ready when Jarvis is activated',
  );
  assert.ok(
    scripts.findIndex((s) => s.src === '/settings.js') <
      scripts.findIndex((s) => s.src === '/listen.js'),
  );
  assert.ok(
    scripts.findIndex((s) => s.src === '/microphone-indicator.js') <
      scripts.findIndex((s) => s.src === '/listen.js'),
  );
  assert.ok(
    scripts.findIndex((s) => s.src === '/expressions.js') <
      scripts.findIndex((s) => s.src === '/speech.js'),
  );
  assert.equal(scripts.at(-1).src, '/vendor/avatar.bundle.js');
  assert.equal(scripts.at(-1).type, 'module');
  assert.equal(scripts.find((s) => s.src === '/music-ui.mjs').type, 'module');
  assert.equal(document.documentElement.dataset.appState, 'loading');
  assert.equal(main.inert, true);
  assert.equal(elements.appStartup.hidden, false);
  releaseAvatar();
  await settle();
  assert.equal(document.documentElement.dataset.appState, 'ready');
  assert.equal(main.inert, false);
  assert.equal(elements.appStartup.hidden, true);

  elements.appStartup.hidden = false;
  elements.appStartupReload.hidden = true;
  main.inert = true;
  document.documentElement.dataset.appState = 'loading';
  scripts.length = 0;
  vm.runInNewContext(fs.readFileSync('web/boot.js', 'utf8'), {
    window,
    document,
    fetch: async () => ({ ok: false }),
  });
  await settle();
  assert.deepEqual(
    scripts.map((s) => s.src),
    ['/library-order.mjs', '/i18n.js'],
  );
  assert.equal(document.documentElement.dataset.appState, 'error');
  assert.match(elements.appStartupMessage.textContent, /Unable to load \/settings\.html/);
  assert.equal(main.inert, true);

  elements.appStartupReload.hidden = true;
  document.documentElement.dataset.appState = 'loading';
  document.body.append = (node) => setImmediate(() => node.onerror());
  vm.runInNewContext(fs.readFileSync('web/boot.js', 'utf8'), { window, document });
  await settle();
  assert.equal(document.documentElement.dataset.appState, 'error');
  assert.match(elements.appStartupMessage.textContent, /Unable to load/);
  assert.equal(elements.appStartupReload.hidden, false);
  assert.equal(elements.appStartup.hidden, false);
  assert.equal(main.inert, true);
  console.log('OK: settings restoration completes before voice/chat controllers and avatar start.');
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
