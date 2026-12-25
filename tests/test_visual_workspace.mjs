import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Workspace, clampPosition } from '../web/visual-workspace.mjs';
import {
  knowledgeNodes,
  projectNode,
  rotatePoint,
  sphereDirections,
  linkEndpoints,
} from '../web/knowledge-map.mjs';
import { createWorldMap, mapLayersFromHash } from '../web/world-map.mjs';
import { JSDOM } from 'jsdom';
import { disableEmbeddedVoice } from '../scripts/world-map-voice.mjs';

const voiceSource = disableEmbeddedVoice(
  'export function createVoiceCommands(options = {}) { return { standalone: true }; }',
).replace('export function', 'function');
const makeVoiceController = new Function(
  'window',
  'location',
  `${voiceSource}\nreturn createVoiceCommands;`,
);
const mapVoice = makeVoiceController({ parent: {} }, { search: '?embed=1' });
let runnerDisposals = 0;
const runner = Object.assign((action) => action, { dispose: () => runnerDisposals++ });
const voiceLifetime = new AbortController();
const controller = mapVoice({ runner, signal: voiceLifetime.signal });
assert.equal(controller.session, undefined);
assert.equal(controller.runner('show'), 'show');
assert.equal(controller.signal.aborted, false);
voiceLifetime.abort();
controller.stop();
assert.equal(controller.signal.aborted, true);
assert.equal(runnerDisposals, 1);
const standaloneWindow = {};
standaloneWindow.parent = standaloneWindow;
assert.deepEqual(makeVoiceController(standaloneWindow, { search: '' })(), { standalone: true });

const workspace = new Workspace();
const first = workspace.open('knowledge', { branch: 'topic' });
const disposed = [];
first.renderer = { dispose: () => disposed.push('knowledge') };
assert.equal(workspace.open('knowledge', { branch: 'project' }), first);
assert.equal(first.parameters.branch, 'project');
assert.deepEqual(disposed, []);
const world = workspace.open('world', { latitude: 50 });
world.renderer = { dispose: () => disposed.push('world') };
assert.equal(workspace.active, world);
assert.deepEqual(disposed, ['knowledge']);
const astronomy = workspace.open('astronomy');
astronomy.renderer = { dispose: () => disposed.push('astronomy') };
assert.equal(workspace.active, astronomy);
assert.equal(workspace.close(), undefined);
assert.equal(workspace.active, undefined);
assert.deepEqual(disposed, ['knowledge', 'world', 'astronomy']);
assert.equal(workspace.close(), undefined);
assert.deepEqual(disposed, ['knowledge', 'world', 'astronomy']);
assert.deepEqual(clampPosition(-1, 3), { x: 0, y: 1 });
const data = {
  memory: [],
  project: [],
  topic: Array.from({ length: 14 }, (_, id) => ({ id, title: `Topic ${id}` })),
};
const nodes = knowledgeNodes(data);
assert.equal(nodes.length, 18);
assert.equal(nodes.find((node) => node.id === 'topic').count, 14);
assert.equal(nodes.filter((node) => node.parent === 'topic').length, 14);
assert.deepEqual(
  nodes.filter((node) => node.parent === 'root').map((node) => node.id),
  ['memory', 'project', 'topic'],
);
assert.equal(new Set(nodes.map((node) => node.id)).size, nodes.length);
const shell = sphereDirections(6);
assert.ok(shell.every(({ x, y, z }) => Math.abs(Math.hypot(x, y, z) - 1) < 1e-10));
assert.ok(shell.some((point) => point.z > 0) && shell.some((point) => point.z < 0));
const vector = (a, b) => [b.x - a.x, b.y - a.y, b.z - a.z];
const [a, b, c] = shell.slice(1, 4).map((point) => vector(shell[0], point));
const determinant =
  a[0] * (b[1] * c[2] - b[2] * c[1]) -
  a[1] * (b[0] * c[2] - b[2] * c[0]) +
  a[2] * (b[0] * c[1] - b[1] * c[0]);
assert.ok(Math.abs(determinant) > 0.01, 'Spherical children are not coplanar');
const complete = knowledgeNodes({
  ...data,
  memory: [{ id: 'm', title: 'Memory item' }],
  project: [{ id: 'p', title: 'Project item' }],
});
assert.equal(complete.length, 20);
for (const node of complete.filter((node) => node.item))
  assert.ok(complete.some((category) => category.id === node.parent));
const camera = { yaw: 0, pitch: 0, scale: 30, extent: 5, center: { x: 200, y: 200 } };
const bubble = { x: 0, y: 0, z: 2, radius: 0.46 };
const front = projectNode(bubble, camera);
const rear = projectNode(bubble, { ...camera, yaw: Math.PI });
assert.ok(front.radius > rear.radius);
assert.ok(front.opacity > rear.opacity);
assert.equal(projectNode(bubble, { ...camera, scale: 60 }).radius, front.radius * 2);
const pivot = { x: 1.5, y: -1, z: 0.6, radius: 0.6 };
const anchor = rotatePoint(pivot, camera);
const rotationCamera = { ...camera, pivot, anchor };
assert.deepEqual(
  projectNode(pivot, rotationCamera),
  projectNode(pivot, { ...rotationCamera, yaw: 1.1, pitch: 0.7 }),
);
assert.notDeepEqual(
  projectNode(bubble, rotationCamera),
  projectNode(bubble, { ...rotationCamera, yaw: 1.1, pitch: 0.7 }),
);
assert.deepEqual(linkEndpoints({ x: 10, y: 20, radius: 5 }, { x: 40, y: 20, radius: 8 }), [
  [15, 20],
  [32, 20],
]);
assert.equal(linkEndpoints({ x: 10, y: 20, radius: 5 }, { x: 20, y: 20, radius: 8 }), null);
assert.deepEqual(mapLayersFromHash('#v=2&l=f.e.s'), ['flights', 'earthquakes', 'satellites']);
assert.deepEqual(mapLayersFromHash('#v=2&l='), []);
assert.equal(mapLayersFromHash('#v=2&lat=50'), null);
const dom = new JSDOM('<body></body>', { url: 'http://127.0.0.1:8765' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
const notices = [];
window.HlasSettings = { csrf: 'test', notify: (...args) => notices.push(args) };
const previousFetch = globalThis.fetch;
globalThis.fetch = async () => ({
  ok: true,
  json: async () => ({
    settings: {
      requiredKeys: { 'ais-live-vessels': 'aisstream' },
      providerStatus: { keys: [{ id: 'aisstream', set: false }] },
    },
  }),
});
const worldMap = createWorldMap({});
document.body.append(worldMap.toolbar, worldMap.element);
await worldMap.show();
assert.equal(worldMap.element.querySelector('[role="status"]'), null);
const frame = worldMap.element.querySelector('iframe');
assert.deepEqual([...worldMap.element.children], [frame]);
const choices = worldMap.toolbar.querySelector('select[aria-label="Select the intended place."]');
assert.equal(choices.hidden, true);
assert.equal(worldMap.toolbar.querySelector('input, button'), null);
assert.equal(worldMap.settingsPanel, undefined);
const messages = [];
frame.contentWindow.postMessage = (message) => messages.push(message);
const report = (data) =>
  window.dispatchEvent(
    new window.MessageEvent('message', {
      source: frame.contentWindow,
      origin: 'http://127.0.0.1:4173',
      data,
    }),
  );
assert.equal(worldMap.toolbar.querySelectorAll('input[type=checkbox]').length, 0);
assert.equal(worldMap.element.querySelectorAll('input[type=checkbox]').length, 0);
report({ type: 'gev:ready' });
report({ type: 'mika:world-state', hash: '#v=2&lat=50&lon=14&alt=100000&l=f.e.s.k' });
assert.equal(messages.at(-1).type, 'mika:connect');
report({ type: 'mika:world-state', hash: '#v=2&lat=50&lon=14&alt=100000&l=e.s.k' });
assert.deepEqual(worldMap.context().layers, ['earthquakes', 'satellites', 'wind']);
assert.equal(worldMap.control('layer-flights'), false);
const searchRequests = [];
const captureSearch = async (_, options) => {
  searchRequests.push(JSON.parse(options.body));
  return { ok: true, json: async () => ({}) };
};
globalThis.fetch = captureSearch;
worldMap.update({ place: 'Riverton', placeType: 'city' });
await worldMap.show();
assert.deepEqual(searchRequests.at(-1), { place: 'Riverton', placeType: 'city' });
worldMap.update({ place: 'Riverton', nearView: true });
await worldMap.show();
assert.deepEqual(searchRequests.at(-1), {
  place: 'Riverton',
  near: { latitude: 50, longitude: 14 },
});
globalThis.fetch = async () => ({
  ok: true,
  json: async () => ({
    place: 'Prague',
    view: { camera: { lat: 50, lon: 14, altitude_m: 15000 }, annotations: [] },
  }),
});
worldMap.update({ place: 'Prague', layers: ['rail', 'ais-live-vessels'] });
await worldMap.show();
const automatic = messages.at(-1);
assert.deepEqual(automatic.view.layers, ['earthquakes', 'satellites', 'wind', 'rail']);
assert.deepEqual(notices.at(-1), ['This map layer requires an access key.', true]);
report({ type: 'gev:view-applied', id: automatic.id, ok: true });
assert.equal(worldMap.context().place, 'Prague');
report({ type: 'mika:manual-navigation' });
report({ type: 'mika:world-state', hash: '#v=2&lat=48&lon=17&alt=100000&l=e.s.k' });
assert.equal(worldMap.context().place, '');
const candidates = [
  { label: 'Springfield, Illinois', source: 'Photon', latitude: 39.8, longitude: -89.6 },
  { label: 'Springfield, Missouri', source: 'Photon', latitude: 37.2, longitude: -93.3 },
];
globalThis.fetch = async (_, options) => {
  const { selection } = JSON.parse(options.body);
  const target = selection ?? candidates[0];
  return {
    ok: true,
    json: async () => ({
      choices: selection ? undefined : candidates,
      place: target.label,
      view: {
        camera: { lat: target.latitude, lon: target.longitude, altitude_m: 15000 },
        annotations: [target],
      },
    }),
  };
};
worldMap.update({ place: 'Springfield', layers: ['flights'], confirm: true });
let completed = false;
const opening = worldMap.show().then(() => {
  completed = true;
});
await new Promise((resolve) => setImmediate(resolve));
assert.equal(completed, false);
assert.equal(worldMap.toolbar.querySelectorAll('select').length, 1);
assert.equal(worldMap.toolbar.querySelector('span, button'), null);
assert.equal(choices.hidden, false);
assert.deepEqual(
  [...choices.options].map((option) => option.textContent),
  candidates.map((item) => `${item.label} (${item.source})`),
);
assert.equal(choices.disabled, true);
const selected = messages.at(-1);
assert.equal(selected.type, 'gev:view');
assert.equal(selected.view.camera.lon, candidates[0].longitude);
assert.ok(selected.view.layers.includes('flights'));
report({ type: 'gev:view-applied', id: selected.id, ok: true });
await opening;
assert.equal(choices.disabled, false);
assert.equal(choices.selectedIndex, 0);
assert.equal(worldMap.context().place, candidates[0].label);
choices.selectedIndex = 1;
choices.dispatchEvent(new window.Event('change'));
assert.equal(choices.disabled, true);
await new Promise((resolve) => setImmediate(resolve));
const alternative = messages.at(-1);
assert.deepEqual(alternative.view.annotations, [candidates[1]]);
assert.ok(alternative.view.layers.includes('flights'));
report({ type: 'gev:view-applied', id: alternative.id, ok: true });
await new Promise((resolve) => setImmediate(resolve));
assert.equal(worldMap.context().place, candidates[1].label);
assert.equal(choices.selectedIndex, 1);
assert.equal(choices.disabled, false);
choices.selectedIndex = 0;
choices.dispatchEvent(new window.Event('change'));
await new Promise((resolve) => setImmediate(resolve));
assert.equal(messages.at(-1).view.camera.lon, candidates[0].longitude);
report({ type: 'gev:view-applied', id: messages.at(-1).id, ok: false });
await new Promise((resolve) => setImmediate(resolve));
assert.equal(choices.selectedIndex, 1);
assert.equal(choices.disabled, false);
assert.equal(worldMap.context().place, candidates[1].label);
worldMap.update({ place: 'Springfield', confirm: true });
const failedOpening = worldMap.show();
await new Promise((resolve) => setImmediate(resolve));
report({ type: 'gev:view-applied', id: messages.at(-1).id, ok: false });
await assert.rejects(failedOpening, /The map could not display the requested view/);
assert.equal(worldMap.context().place, candidates[1].label);
assert.equal(choices.disabled, false);
assert.equal(choices.selectedIndex, -1);
report({ type: 'mika:world-state', hash: '#v=2&lat=37.2&lon=-93.3&alt=15000&l=f' });
globalThis.fetch = async () => ({
  ok: true,
  json: async () => ({
    place: 'Japan',
    view: { camera: { lat: 36.7, lon: 138, altitude_m: 1500000 }, annotations: [] },
  }),
});
worldMap.update({ place: 'Japonsko', layers: ['earthquakes'], confirm: true });
const japanConfirmation = worldMap.show();
await new Promise((resolve) => setImmediate(resolve));
const japan = messages.at(-1);
assert.equal(japan.type, 'gev:view');
assert.equal(japan.view.camera.lon, 138);
assert.deepEqual(japan.view.layers, ['flights', 'earthquakes']);
report({ type: 'gev:view-applied', id: japan.id, ok: true });
await japanConfirmation;
assert.equal(choices.hidden, true);
assert.equal(choices.options.length, 0);
assert.equal(worldMap.context().place, 'Japan');
globalThis.fetch = async () => ({ ok: false, json: async () => ({ error: 'Place not found' }) });
worldMap.update({ place: 'Unknown place' });
await assert.rejects(worldMap.show(), /Place not found/);
worldMap.hide();
dom.window.close();
globalThis.fetch = previousFetch;
const bridgeHost = new JSDOM('', { url: 'http://127.0.0.1:8765/' });
const bridgeMap = new JSDOM('<body></body>', {
  url: 'http://127.0.0.1:4173/?embed=1',
  runScripts: 'outside-only',
});
const bridgeWindow = bridgeMap.window;
const bridgeMessages = [];
Object.defineProperty(bridgeWindow, 'parent', { value: bridgeHost.window });
bridgeHost.window.postMessage = (message) => bridgeMessages.push(message);
bridgeWindow.Response = Response;
let bridgeTick;
bridgeWindow.setInterval = (callback) => {
  bridgeTick = callback;
};
let visibilityGuard;
bridgeWindow.mikaMapApplication = {
  data: {
    dataManager: {
      getAll: () => [{ id: 'rail', enabled: true }],
      addVisibilityGuard: (guard) => {
        visibilityGuard = guard;
      },
    },
  },
};
bridgeWindow.eval(readFileSync(new URL('../scripts/world-map-bridge.js', import.meta.url), 'utf8'));
const sendToBridge = (data) =>
  bridgeWindow.dispatchEvent(
    new bridgeWindow.MessageEvent('message', {
      source: bridgeHost.window,
      origin: 'http://127.0.0.1:8765',
      data,
    }),
  );
const keyStatusRequest = bridgeWindow.mikaProviderFetch('/api/setup/status');
sendToBridge({
  type: 'mika:connect',
  requiredKeys: { 'local-firms': 'firms' },
  portableLayers: ['rail', 'local-firms'],
  status: { keys: [{ id: 'firms', set: false }] },
});
const providerMessage = bridgeMessages.find((message) => message.type === 'mika:provider-request');
assert.equal(providerMessage.action, 'settings');
sendToBridge({
  type: 'mika:provider-response',
  id: providerMessage.id,
  status: { keys: [{ id: 'firms', set: false }] },
});
assert.equal((await (await keyStatusRequest).json()).keys[0].set, false);
bridgeTick();
assert.equal(bridgeWindow.document.body.classList.contains('ui-embed'), false);
assert.equal(bridgeWindow.document.body.classList.contains('ui-clean-view'), false);
assert.equal(bridgeWindow.mikaMapLayerDisabled('local-firms'), true);
assert.equal(
  visibilityGuard({ layerId: 'local-firms', enabled: true }),
  'This map layer requires an access key.',
);
assert.equal(visibilityGuard({ layerId: 'rail', enabled: true }), null);
const keySaveRequest = bridgeWindow.mikaProviderFetch('/api/setup/keys', {
  method: 'POST',
  body: JSON.stringify({ FIRMS_MAP_KEY: 'test-key' }),
});
const keySaveMessage = bridgeMessages
  .filter((message) => message.type === 'mika:provider-request')
  .at(-1);
assert.equal(keySaveMessage.action, 'keys');
assert.equal(keySaveMessage.keys.FIRMS_MAP_KEY, 'test-key');
sendToBridge({
  type: 'mika:provider-response',
  id: keySaveMessage.id,
  status: { keys: [{ id: 'firms', set: true }] },
  saved: ['FIRMS_MAP_KEY'],
});
assert.equal((await (await keySaveRequest).json()).ok, true);
assert.equal(visibilityGuard({ layerId: 'local-firms', enabled: true }), null);
bridgeMap.window.close();
bridgeHost.window.close();
const layout = new JSDOM(readFileSync(new URL('../web/index.html', import.meta.url), 'utf8'), {
  runScripts: 'outside-only',
});
globalThis.window = layout.window;
globalThis.document = layout.window.document;
const originalCustomEvent = globalThis.CustomEvent;
globalThis.CustomEvent = window.CustomEvent;
window.matchMedia = () => ({ matches: true });
globalThis.ResizeObserver = class {
  observe() {}
  disconnect() {}
};
window.HlasSettings = { get: () => ({ x: 0, y: 1 }) };
await import('../web/visual-workspace.mjs?layout');
const panel = document.getElementById('visualWorkspace');
const toolbar = document.getElementById('workspaceToolbar');
const close = document.getElementById('workspaceClose');
const reset = document.getElementById('workspaceResetView');
const gear = document.getElementById('workspaceSettings');
const popup = document.getElementById('workspaceSettingsDialog');
const popupContent = document.getElementById('workspaceSettingsContent');
popup.close = () => popup.removeAttribute('open');
window.eval(readFileSync(new URL('../web/dialogs.js', import.meta.url), 'utf8'));
window.HlasDialogs = {
  ...window.HlasDialogs,
  closeFrom(dialog) {
    if (!dialog.open) return false;
    dialog.close();
    return true;
  },
  show: (dialog) => dialog.setAttribute('open', ''),
};
const content = document.getElementById('workspaceContent');
assert.equal(close.textContent.trim(), '');
assert.equal(close.title, 'Close');
assert.equal(close.getAttribute('aria-label'), 'Close');
assert.ok(close.querySelector('.ph-x'));
assert.equal(reset.textContent.trim(), '');
assert.equal(reset.title, 'Reset view');
assert.equal(reset.getAttribute('aria-label'), 'Reset view');
assert.ok(reset.querySelector('.ph-arrow-clockwise'));
assert.equal(reset.nextElementSibling, gear);
assert.equal(gear.nextElementSibling, close);
assert.equal(gear.title, 'Settings');
assert.ok(gear.querySelector('.ph-gear'));
assert.equal(gear.getAttribute('aria-controls'), popup.id);
assert.equal(panel.querySelector('header, h2, #workspaceResetAvatar'), null);
const workspaceButtons = [...document.querySelectorAll('[data-workspace-toggle]')];
assert.equal(workspaceButtons.length, 3);
function assertActiveWorkspaceButton(type) {
  for (const button of workspaceButtons) {
    assert.equal(button.getAttribute('aria-controls'), panel.id);
    assert.equal(
      button.getAttribute('aria-pressed'),
      String(button.dataset.workspaceToggle === type),
    );
  }
}
assertActiveWorkspaceButton();
const resets = [];
for (const type of ['astronomy', 'knowledge', 'world']) {
  const control = document.createElement('div');
  const view = document.createElement('div');
  window.HlasWorkspace.register(type, {
    label: type,
    create: () => ({
      toolbar: type === 'world' ? control : undefined,
      settingsPanel: type === 'astronomy' ? document.createElement('div') : undefined,
      element: view,
      resetView: type === 'world' ? undefined : () => resets.push(type),
    }),
  });
  await window.HlasWorkspace.open(type);
  assertActiveWorkspaceButton(type);
  assert.deepEqual([...toolbar.children], type === 'world' ? [control] : []);
  assert.deepEqual([...content.children], [view]);
  assert.equal(toolbar.parentElement, close.parentElement.parentElement);
  assert.equal(reset.hidden, type === 'world');
  assert.equal(gear.hidden, type !== 'astronomy');
  assert.equal(popup.open, false);
  if (!gear.hidden) {
    gear.click();
    assert.equal(popup.open, true);
    assert.equal(
      popupContent.firstElementChild,
      window.HlasWorkspace.active.renderer.settingsPanel,
    );
  }
  if (!reset.hidden) reset.click();
  assert.equal(panel.hidden, false);
}
assert.deepEqual(resets, ['astronomy', 'knowledge']);
close.click();
assertActiveWorkspaceButton();
assert.equal(panel.hidden, true);
assert.equal(reset.hidden, true);
assert.equal(gear.hidden, true);
assert.equal(popup.open, false);
assert.equal(popupContent.childElementCount, 0);
assert.equal(toolbar.childElementCount, 0);
assert.equal(content.childElementCount, 0);
for (const button of workspaceButtons) {
  const type = button.dataset.workspaceToggle;
  button.click();
  assertActiveWorkspaceButton(type);
  await window.HlasWorkspace.open(type);
  assertActiveWorkspaceButton(type);
  button.click();
  assertActiveWorkspaceButton();
  assert.equal(panel.hidden, true);
}
workspaceButtons[0].click();
workspaceButtons[1].click();
assertActiveWorkspaceButton(workspaceButtons[1].dataset.workspaceToggle);
window.HlasWorkspace.close();
assertActiveWorkspaceButton();
Object.defineProperty(document, 'hidden', { value: false, configurable: true });
let mapShows = 0;
let mapHides = 0;
const retainedMap = document.createElement('iframe');
window.HlasWorkspace.register('world', {
  label: 'World map',
  keepAliveWhenHidden: true,
  create: () => ({
    element: retainedMap,
    show() {
      mapShows++;
      retainedMap.src = 'about:blank';
    },
    hide() {
      mapHides++;
      retainedMap.removeAttribute('src');
    },
  }),
});
await window.HlasWorkspace.open('world');
const mapWindow = retainedMap.contentWindow;
Object.defineProperty(document, 'hidden', { value: true });
document.dispatchEvent(new window.Event('visibilitychange'));
Object.defineProperty(document, 'hidden', { value: false });
document.dispatchEvent(new window.Event('visibilitychange'));
assert.equal(mapShows, 1);
assert.equal(mapHides, 0);
assert.equal(retainedMap.contentWindow, mapWindow);
window.HlasResources = { active: true };
window.dispatchEvent(new window.Event('hlas:resource-state'));
assert.equal(mapHides, 1, 'Explicit resource saving still releases the map');
window.HlasResources.active = false;
window.dispatchEvent(new window.Event('hlas:resource-state'));
assert.equal(mapShows, 2);
window.HlasWorkspace.close();
delete window.HlasResources;
const astronomyModes = [];
let astronomyPreference = { mode: 'earth', magnetic: false, satellites: false, solarSystem: true };
window.HlasSettings.get = (id) =>
  id === 'workspaceAstronomy' ? astronomyPreference : { x: 0, y: 1 };
window.HlasSettings.saveWorkspaceAstronomy = async (preference) => {
  astronomyPreference = preference;
};
window.HlasAstronomy = {
  mount: (_stage, mode, layers) => astronomyModes.push({ mode, ...layers }),
  setMode: (mode, layers) => astronomyModes.push({ mode, ...layers }),
  snapshot: () => ({}),
  setActive() {},
};
await import('../web/astronomy-workspace.mjs');
await window.HlasWorkspace.open('astronomy');
assert.equal(toolbar.childElementCount, 0);
gear.click();
const modeButtons = [...popupContent.querySelectorAll('[role="tab"]')];
const earthPanel = document.getElementById('astronomyEarthPanel');
const earthLayers = [...earthPanel.querySelectorAll('input[type="checkbox"]')];
assert.equal(modeButtons.length, 2);
assert.equal(earthLayers.length, 3);
assert.equal(modeButtons[0].getAttribute('aria-selected'), 'true');
assert.deepEqual(
  earthLayers.map((box) => box.checked),
  [false, false, true],
);
for (const box of earthLayers) box.click();
const selectedLayers = { magnetic: true, satellites: true, solarSystem: false };
assert.deepEqual(astronomyModes.at(-1), { mode: 'earth', ...selectedLayers });
modeButtons[1].click();
assert.equal(earthPanel.hidden, true);
assert.equal(modeButtons[0].getAttribute('aria-selected'), 'false');
assert.equal(modeButtons[1].getAttribute('aria-selected'), 'true');
assert.deepEqual(window.HlasWorkspace.context(), { type: 'astronomy', mode: 'solar' });
modeButtons[0].click();
assert.equal(earthPanel.hidden, false);
assert.deepEqual(
  earthLayers.map((box) => box.checked),
  [true, true, false],
);
assert.deepEqual(window.HlasWorkspace.context(), {
  type: 'astronomy',
  mode: 'earth',
  ...selectedLayers,
});
window.HlasWorkspace.close();
assert.equal(popup.open, false);
await window.HlasWorkspace.open('astronomy');
assert.deepEqual(window.HlasWorkspace.context(), {
  type: 'astronomy',
  mode: 'earth',
  ...selectedLayers,
});
gear.click();
popupContent.querySelector('[data-mode="solar"]').click();
window.HlasWorkspace.close();
await window.HlasWorkspace.open('astronomy');
assert.deepEqual(window.HlasWorkspace.context(), { type: 'astronomy', mode: 'solar' });
assert.deepEqual(astronomyModes.at(-1), { mode: 'solar', ...selectedLayers });
window.HlasWorkspace.close();
const originalMutationObserver = globalThis.MutationObserver;
globalThis.MutationObserver = window.MutationObserver;
window.HlasReactions = { registerOperation() {} };
window.HlasSettings.notify = (...args) => notices.push(args);
globalThis.fetch = async () => ({ ok: true, json: async () => ({ branches: data }) });
await import('../web/knowledge-map.mjs?layout');
await window.HlasWorkspace.open('knowledge');
assert.ok(content.querySelector('.workspace-bubble-root'));
assert.equal(content.querySelector('[role="status"]'), null);
const graph = content.querySelector('.workspace-graph');
Object.defineProperties(graph, {
  clientWidth: { value: 800 },
  clientHeight: { value: 600 },
});
graph.getBoundingClientRect = () => ({ left: 40, top: 60, width: 800, height: 600 });
const canvasContext = Object.fromEntries(
  [
    'setTransform',
    'clearRect',
    'beginPath',
    'moveTo',
    'lineTo',
    'stroke',
    'arc',
    'fill',
    'save',
    'clip',
    'restore',
  ].map((method) => [method, () => {}]),
);
canvasContext.createRadialGradient = () => ({ addColorStop() {} });
graph.querySelector('canvas').getContext = () => canvasContext;
const originalGetComputedStyle = globalThis.getComputedStyle;
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
reset.click();
const rootBubble = graph.querySelector('.workspace-bubble-root');
const topicBubble = graph.querySelector('[aria-label="Topics"]');
const position = (button) => ({
  x: parseFloat(button.style.left),
  y: parseFloat(button.style.top),
});
const assertZoomPosition = (button, before, target, factor) => {
  const after = position(button);
  for (const axis of ['x', 'y']) {
    assert.ok(
      Math.abs(after[axis] - (target[axis] + (before[axis] - target[axis]) * factor)) < 1e-8,
    );
  }
};
const wheel = (target, factor) =>
  graph.dispatchEvent(
    new window.WheelEvent('wheel', {
      clientX: target.x + 40,
      clientY: target.y + 60,
      deltaY: -Math.log(factor) * 1000,
      cancelable: true,
    }),
  );
const cursor = { x: 120, y: 180 };
let before = position(rootBubble);
wheel(cursor, 1.25);
assertZoomPosition(rootBubble, before, cursor, 1.25);
before = position(rootBubble);
window.HlasWorkspace.control('zoom-in');
assertZoomPosition(rootBubble, before, { x: 400, y: 300 }, 1.25);
topicBubble.click();
const selectedPosition = position(topicBubble);
before = position(rootBubble);
window.HlasWorkspace.control('zoom-in');
assertZoomPosition(topicBubble, selectedPosition, selectedPosition, 1.25);
assertZoomPosition(rootBubble, before, selectedPosition, 1.25);
topicBubble.dispatchEvent(
  new window.KeyboardEvent('keydown', { key: '-', bubbles: true, cancelable: true }),
);
assertZoomPosition(topicBubble, selectedPosition, selectedPosition, 0.8);
wheel(cursor, 0.8);
assertZoomPosition(topicBubble, selectedPosition, cursor, 0.8);
wheel(cursor, 1e6);
before = position(topicBubble);
wheel(cursor, 1.25);
assertZoomPosition(topicBubble, before, cursor, 1);
reset.click();
globalThis.getComputedStyle = originalGetComputedStyle;
globalThis.fetch = async () => ({
  ok: false,
  json: async () => ({ error: 'Knowledge unavailable' }),
});
const previousNotices = notices.length;
for (let i = 0; i < 2; i++) {
  window.dispatchEvent(new window.Event('hlas:knowledge-changed'));
  await new Promise((resolve) => setImmediate(resolve));
}
assert.deepEqual(notices.slice(previousNotices), [['Knowledge unavailable', true]]);
window.HlasWorkspace.close();
globalThis.fetch = previousFetch;
globalThis.MutationObserver = originalMutationObserver;
layout.window.close();
globalThis.CustomEvent = originalCustomEvent;
delete globalThis.ResizeObserver;
delete globalThis.window;
delete globalThis.document;
console.log('Visual workspace state and knowledge map OK');
