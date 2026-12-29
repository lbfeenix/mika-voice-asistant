import readPageHtml from './page-fixture.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { JSDOM } from 'jsdom';
import { sampleRig } from './vrma_fixture.mjs';
import { mountReactions } from '../web/reactions.mjs';
import { mountMusicPanel } from '../web/music-ui.mjs';
import { MusicDance, bindMusicDance } from '../web/avatar-music.mjs';
import { MusicLegs } from '../web/avatar-music-legs.mjs';
import { MusicAnimations } from '../web/music-animations.mjs';
import { AvatarRenderLoop } from '../web/avatar-render-loop.mjs';
import { AvatarHeadView } from '../web/avatar-camera.mjs';
import { releaseAvatarRenderBuffers } from '../web/avatar-render-resources.mjs';
import { gestureDuration } from '../web/avatar-gestures.mjs';
import { AvatarTest } from '../web/avatar-test.mjs';
import { AvatarPerformance } from '../web/avatar-performance.mjs';
import { AvatarPicker, bindAvatarDoubleClick } from '../web/avatar-picking.mjs';
import { AnimationClicks } from '../web/avatar-clicks.mjs';
import { AnimationCommands } from '../web/avatar-commands.mjs';
import { AnimationAutomation } from '../web/avatar-automation.mjs';
import { systemGestureIntensity } from '../web/avatar-system.mjs';
import { loadVRMA, exportGestureVRMA, estimateVRMABpm } from '../web/avatar-vrma.mjs';
import { VRMAUI } from '../web/avatar-vrma-ui.mjs';

// Real conversation layout, panel, avatar frame loop and humanoid; synthetic audio/GPU only.
const html = readPageHtml();
const dom = new JSDOM(html, {
  url: 'http://localhost:8765/conversation',
  runScripts: 'outside-only',
  pretendToBeVisual: true,
});
const w = dom.window,
  el = (id) => w.document.getElementById(id),
  callbacks = new Map();
let serial = 0,
  clock = 0;
if (!globalThis.ProgressEvent)
  globalThis.ProgressEvent = class {
    constructor(type, options) {
      Object.assign(this, { type }, options);
    }
  };
Object.defineProperty(w.performance, 'now', { value: () => clock });
w.requestAnimationFrame = (callback) => {
  callbacks.set(++serial, callback);
  return serial;
};
w.cancelAnimationFrame = (id) => callbacks.delete(id);
const rig = sampleRig();
rig.update = () => rig.humanoid.update();
Object.assign(w, {
  AvatarPerformance,
  AvatarHeadView,
  AvatarRenderLoop,
  releaseAvatarRenderBuffers,
});
const runtimeErrors = [];
w.addEventListener('error', (event) => {
  runtimeErrors.push(event.error);
});
Object.assign(w, {
  THREE,
  testRig: rig,
  MusicDance,
  bindMusicDance,
  MusicLegs,
  MusicAnimations,
  gestureDuration,
  AvatarTest,
  AvatarPicker,
  bindAvatarDoubleClick,
  AnimationClicks,
  AnimationCommands,
  AnimationAutomation,
  systemGestureIntensity,
  loadVRMA,
  estimateVRMABpm,
  exportGestureVRMA,
  VRMAUI,
  HlasSettings: {
    has: () => false,
    get: (key) => (key === 'avatarAutoMinDuration' ? 8.5 : undefined),
    updateBrand() {},
    restoreSelect() {},
    csrf: 'test',
  },
  HlasListener: { conversationActive: false },
  AvatarLipSync: { sample: () => 0 },
  matchMedia: () => ({ matches: false }),
});
let danceFile = null;
w.fetch = async (path) =>
  path === '/test-dance.vrma'
    ? { ok: true, arrayBuffer: async () => danceFile }
    : {
        ok: true,
        json: async () =>
          path === '/api/settings' ? { values: { assistantAddress: 'Miko' } } : { items: [] },
      };
w.eval(fs.readFileSync('web/conversation.js', 'utf8'));
w.eval(fs.readFileSync('web/jarvis-scene.js', 'utf8'));
w.eval(fs.readFileSync('web/jarvis.js', 'utf8'));
let source = fs
  .readFileSync('web/avatar.js', 'utf8')
  .replace(/\r\n/g, '\n')
  .replace(/^import\b[\s\S]*?;\r?\n/gm, '');
source = source.replace(
  'vrmaUI.start();\nwindow.HlasAvatarReady = init();',
  `window.testReady=vrmaUI.start().then(()=>{
  vrm=window.testRig;scene=new THREE.Scene();scene.add(musicTurnRoot);musicTurnRoot.add(vrm.scene);
  camera=new THREE.PerspectiveCamera();camera.position.set(0,1.5,3);
  renderer={render(){},setSize(){},renderLists:{dispose(){}},shadowMap:{},extensions:{has(){return false;}}};controls={update(){}};
  cameraState={requestReframe(){window.testReframeRequests=(window.testReframeRequests||0)+1;},updateAutomatic(now,activity){window.testFraming=activity;}};
  Object.assign(bones,Object.fromEntries(Object.entries(vrm.humanoid.normalizedHumanBones).map(([name,{node}])=>[name,node])));
  actor.bind(vrm,bones);
  musicLegs.bind(bones,1);vrmaUI.setReady(true);
  window.testAnimations=vrmaUI;window.testImported=importedMotion;window.testAutomation=automation;
  window.testPoseFrame=actor.frame;
  const sample=dance.sample.bind(dance);dance.sample=(...args)=>{window.testMusic=sample(...args);return window.testMusic;};
  renderLoop.start();
});`,
);
w.eval(source);
await w.testReady;
const eventDefaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings;
const eventLibrary = structuredClone(eventDefaults.eventReactions);
for (const item of eventLibrary) {
  item.text = { cs: [], en: [] };
  item.cooldown = 0;
}
w.HlasSettings = {
  ...w.HlasSettings,
  get: (key) =>
    key === 'eventReactions'
      ? eventLibrary
      : key === 'avatarAutoMinDuration'
        ? 8.5
        : eventDefaults[key],
  notify: () => {},
};
const events = mountReactions(w.document, w);

el('avatarEnabled').checked = true;
el('avatarRandomIdle').checked = false;
let musicBpm = 120;
const input = {
  running: false,
  async start() {
    this.running = true;
    return true;
  },
  stop() {
    this.running = false;
  },
  sample() {
    return {
      time: clock / 1000,
      rms: 0.15,
      energy: 0.6,
      silent: false,
      bands: { bass: 0.6, mid: 0.3, treble: 0.1 },
      bpm: musicBpm,
      confidence: 1,
      phase: ((clock * musicBpm) / 60000) % 1,
    };
  },
};
const dispose = mountMusicPanel(w.document, w, input);
const event = (name, detail = {}) => w.dispatchEvent(new w.CustomEvent(name, { detail }));
// Two display frames allow one avatar update at the 30 fps rendering limit.
const frames = (count, { callbackSkew = false, reverse = false } = {}) => {
  for (let i = 0; i < count; i++) {
    clock += 1000 / 60;
    const frameTime = clock,
      pending = [...callbacks.values()];
    callbacks.clear();
    if (reverse) pending.reverse();
    for (const callback of pending) {
      if (callbackSkew) clock += 0.75;
      callback(frameTime);
    }
  }
};
el('musicDance').checked = true;
el('musicDance').dispatchEvent(new w.Event('change'));
el('musicAnalysis').click();
await new Promise((resolve) => setImmediate(resolve));
event('hlas:listener-start');
event('hlas:listener-activity', { busy: true });
frames(120);
// RAF callbacks share the frame-start timestamp, while performance.now() keeps
// advancing. Music may publish before the avatar callback within that frame.
for (const limited of [true, false]) {
  el('avatarLimitFps').checked = limited;
  el('avatarLimitFps').dispatchEvent(new w.Event('change'));
  for (let i = 0; i < 120; i++) {
    frames(1, { callbackSkew: true, reverse: i % 2 === 0 });
    assert.notEqual(
      w.testMusic.reason,
      'Music movement is waiting for audible music.',
      'Fresh audio received during the current display frame must remain audible',
    );
    assert.ok(
      w.testMusic.weight > 0.99,
      'Callback order and processing time must not alternate dance and idle',
    );
  }
}
el('avatarLimitFps').checked = true;
el('avatarLimitFps').dispatchEvent(new w.Event('change'));
const stateNode = el('avatarState').firstChild;
frames(2);
assert.equal(
  el('avatarState').firstChild,
  stateNode,
  'Unchanged avatar state must retain its text node across frames',
);
assert.ok(
  w.testMusic.rotations && w.testMusic.weight > 0.9,
  'Background sound in the listening microphone must not suppress conversation music movement',
);
assert.equal(w.testFraming.dancing, true, 'Music mode requests a wide automatic view');
assert.equal(w.testFraming.minAnimationSeconds, 8.5, 'The saved threshold reaches the camera');
assert.ok(
  w.testMusic.lowerBody.drop > 0.01,
  'The real conversation render loop lowers the hips to music',
);
assert.ok(
  Math.abs(rig.humanoid.getNormalizedBoneNode('leftHand').rotation.x) > 0.1,
  'The actual wrist receives the dance pose',
);
el('musicDanceRandomTurning').checked = true;
el('musicDanceRandomTurning').dispatchEvent(new w.Event('change'));
let maxHeading = 0;
for (let frame = 0; frame < 1200; frame++) {
  frames(1);
  maxHeading = Math.max(maxHeading, Math.abs(w.testMusic.heading));
  assert.equal(
    rig.scene.parent.rotation.y,
    w.testMusic.heading,
    'The whole model receives the heading without accumulating rotation',
  );
}
assert.ok(maxHeading > 0.05 && maxHeading <= Math.PI / 6);
el('musicDanceRandomTurning').checked = false;
el('musicDanceRandomTurning').dispatchEvent(new w.Event('change'));
frames(480);
assert.equal(rig.scene.parent.rotation.y, 0, 'Turning releases while the dance continues');
assert.ok(w.testMusic.rotations);
for (const name of ['hlas:chat-state', 'hlas:speech-state', 'hlas:manual-audio-state']) {
  event(name, { busy: true });
  frames(2);
  assert.equal(w.testMusic.rotations, null, `${name} retains priority over dancing`);
  assert.equal(w.testFraming.conversation, true, `${name} requests portrait framing`);
  event(name, { busy: false });
  frames(90);
  assert.ok(w.testMusic.rotations, `Dancing resumes after ${name}`);
}
const player = el('speechPlayer');
for (const [name, value] of Object.entries({ paused: false, ended: false, readyState: 4 }))
  Object.defineProperty(player, name, { value, configurable: true });
frames(2);
assert.equal(w.testMusic.rotations, null, 'Actual answer playback retains priority');
Object.defineProperty(player, 'paused', { value: true, configurable: true });
frames(90);
assert.ok(w.testMusic.rotations, 'Dancing resumes after answer playback');
const command = new w.CustomEvent('hlas:animation-command', {
  cancelable: true,
  detail: { text: 'ukloň se' },
});
w.dispatchEvent(command);
await new Promise((resolve) => setImmediate(resolve));
frames(2);
assert.equal(command.defaultPrevented, true);
assert.equal(w.testMusic.rotations, null, 'An addressed animation command retains priority');
frames(360);
assert.ok(
  w.testMusic.rotations,
  'Dancing resumes after the command while background microphone activity continues',
);
el('musicAnalysis').click();
await new Promise((resolve) => setImmediate(resolve));
frames(300);
assert.equal(w.testMusic.rotations, null);
assert.equal(input.running, false);
danceFile = exportGestureVRMA(rig, 'bow');
musicBpm = 126;
w.testAnimations.items = [
  {
    id: 'dance-test',
    name: 'Dance test',
    url: '/test-dance.vrma',
    rules: { danceBpm: 120, repeatCount: 2 },
  },
];
events.definition('music-dance').animations = ['dance-test'];
el('avatarIdleMin').value = '5';
el('avatarIdleMax').value = '5';
el('musicAnalysis').click();
await new Promise((resolve) => setImmediate(resolve));
frames(319);
for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
assert.equal(
  w.testImported.playing,
  true,
  'The real avatar starts a matching uploaded dance after the shared idle interval',
);
assert.ok(
  Math.abs(w.testImported.rate - 1.05) < 1e-6,
  'A 120 BPM clip follows 126 BPM music at 1.05 speed',
);
assert.ok(
  w.testImported.start >= clock / 1000 - 1e-8 && w.testImported.start <= clock / 1000 + 0.5,
  'Loaded clips align to the next beat',
);
if (w.testImported.start - clock / 1000 > 0.05) {
  frames(2);
  assert.ok(w.testMusic.rotations, 'Procedural dancing continues while waiting for the start beat');
}
frames(40);
assert.ok(
  w.testMusic.rotations && w.testMusic.weight > 0.99,
  'The procedural dance stays warm underneath uploaded music clips',
);
assert.equal(w.testPoseFrame.source, 'music', 'Clip entry uses only the dance crossfade');
assert.equal(w.testPoseFrame.transitionAt, null, 'Clip entry must not freeze the outgoing pose');
const clipPosition = clock / 1000 - w.testImported.start;
function switchTab(hidden) {
  Object.defineProperty(w.document, 'hidden', { configurable: true, value: hidden });
  w.document.dispatchEvent(new w.Event('visibilitychange'));
}
switchTab(true);
clock += 10000;
event('hlas:music-features', { features: input.sample() });
switchTab(false);
frames(1);
assert.ok(w.testImported.playing, 'Returning to the tab preserves the active music clip');
assert.ok(Math.abs(clock / 1000 - w.testImported.start - clipPosition) < 0.03);
assert.ok(w.testMusic.weight > 0.99, 'Returning preserves the dance pose');
assert.equal(
  w.testFraming.dancing,
  true,
  'Music clips keep a wide view during the dance crossfade',
);
frames(Math.ceil((w.testImported.start + w.testImported.duration - clock / 1000) * 60) + 2);
assert.equal(w.testImported.playing, false, 'The complete music clip finishes normally');
assert.ok(
  w.testMusic.rotations && w.testMusic.weight > 0.99,
  'The first frame after clip completion already has full dance strength',
);
assert.equal(w.testPoseFrame.source, 'music');
assert.equal(w.testPoseFrame.transitionAt, null, 'Clip exit must not add another startup ramp');
frames(319);
for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
frames(40);
assert.equal(w.testImported.playing, true, 'The next music clip still starts normally');
el('musicDanceRelease').value = '2';
el('musicDanceRelease').dispatchEvent(new w.Event('change'));
el('musicAnalysis').click();
await new Promise((resolve) => setImmediate(resolve));
frames(2);
assert.equal(
  w.testImported.stopping.duration,
  2,
  'Stopping music forwards the configured fade to music-owned clips',
);
frames(60);
assert.equal(w.testImported.playing, true, 'A longer configured music stop keeps fading');
event('hlas:chat-state', { busy: true });
frames(2);
assert.equal(
  w.testImported.playing,
  false,
  'A priority response can still preempt a long stop fade',
);
event('hlas:chat-state', { busy: false });
el('musicAnalysis').click();
await new Promise((resolve) => setImmediate(resolve));
frames(319);
for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
frames(40);
el('musicBpmTolerance').value = '3';
frames(2);
assert.equal(w.testImported.playing, true, 'A BPM mismatch starts a smooth release');
assert.equal(w.testImported.stopping.duration, 1, 'A BPM mismatch fades for one second');
frames(66);
assert.equal(w.testImported.playing, false, 'The mismatched clip ends after its fade');
el('musicBpmTolerance').value = '10';
el('musicDanceRhythm').value = 'half';
el('musicDanceRhythm').dispatchEvent(new w.Event('change'));
frames(2);
assert.equal(
  w.testImported.playing,
  false,
  'Changing dance style releases the old music clip without jumping its time',
);
frames(319);
for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
assert.ok(
  Math.abs(w.testImported.rate - 0.525) < 1e-6,
  'The every-other-beat style also slows matching uploaded dances',
);
frames(40);
event('hlas:chat-state', { busy: true });
frames(2);
assert.equal(w.testImported.playing, false, 'A response preempts music-owned VRMA');
event('hlas:chat-state', { busy: false });
frames(90);
assert.ok(w.testMusic.rotations, 'Procedural dancing resumes after the interaction');
await w.testAnimations.play({
  id: 'manual-test',
  name: 'Manual test',
  url: '/test-dance.vrma',
  rules: { repeatCount: 1 },
});
frames(2);
assert.equal(w.testImported.playing, true);
assert.equal(w.testImported.rate, 1, 'Manual playback retains the authored speed');
el('musicAnalysis').click();
await new Promise((resolve) => setImmediate(resolve));
frames(2);
assert.equal(w.testImported.playing, true, 'Stopping music cannot cancel a manually started clip');

w.testAnimations.stopAnimation();
event('hlas:listener-activity', { busy: false });
event('hlas:listener-stop');
w.testAnimations.items = [
  { id: 'idle-test', name: 'Idle test', url: '/test-dance.vrma', rules: {} },
];
events.definition('idle').animations = ['idle-test'];
const automaticOrigins = [],
  play = w.testAnimations.play.bind(w.testAnimations);
w.testAnimations.play = (item, options = {}) => {
  if (options.automatic) automaticOrigins.push(options.origin);
  return play(item, options);
};
el('avatarRandomIdle').checked = true;
el('musicAnalysis').click();
await new Promise((resolve) => setImmediate(resolve));
frames(660);
await new Promise((resolve) => setImmediate(resolve));
assert.deepEqual(automaticOrigins, [], 'Music movement cannot trigger an unrelated idle clip');
el('musicDance').checked = false;
el('musicDance').dispatchEvent(new w.Event('change'));
frames(660);
await new Promise((resolve) => setImmediate(resolve));
assert.deepEqual(
  automaticOrigins,
  [],
  'Running analysis blocks idle clips even when music movement is disabled',
);
const audibleSample = input.sample;
input.sample = () => ({ ...audibleSample(), rms: 0, energy: 0, silent: true });
el('musicDance').checked = true;
el('musicDance').dispatchEvent(new w.Event('change'));
frames(660);
await new Promise((resolve) => setImmediate(resolve));
assert.deepEqual(automaticOrigins, [], 'Silence during running analysis cannot start idle clips');
assert.equal(
  w.testFraming.dancing,
  true,
  'Music mode keeps full-body framing even when silence stops all movement',
);
assert.equal(
  w.testFraming.conversation,
  false,
  'Standby background microphone activity does not count as conversation',
);
w.HlasListener.conversationActive = true;
frames(2);
assert.equal(
  w.testFraming.conversation,
  false,
  'Follow-up listening preserves full-body framing during dancing',
);
w.HlasListener.conversationActive = false;
event('hlas:speech-state', { busy: true, remark: true });
frames(2);
assert.equal(w.testFraming.conversation, false, 'A spontaneous remark preserves music framing');
event('hlas:speech-state', { busy: false });

el('musicAnalysis').click();
await new Promise((resolve) => setImmediate(resolve));
frames(319);
for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
assert.deepEqual(
  automaticOrigins,
  ['idle'],
  'Stopping analysis starts a fresh idle interval and restores idle playback',
);
assert.equal(w.testImported.playing, true, 'Idle playback still works after analysis stops');
assert.equal(
  w.HlasAvatarRemarks.initiativeBusy,
  false,
  'A random idle clip must not starve spontaneous remarks',
);
assert.equal(w.HlasAvatarRemarks.prepare(), true);
frames(2);
assert.equal(w.testImported.playing, false, 'Remarks can release an idle-owned animation');

el('musicAnalysis').click();
await new Promise((resolve) => setImmediate(resolve));
frames(2);
assert.equal(
  w.testImported.playing,
  false,
  'Starting analysis also stops an already playing idle clip',
);
el('musicAnalysis').click();
await new Promise((resolve) => setImmediate(resolve));
w.testAnimations.stopAnimation();
event('hlas:listener-stop');
el('avatarRandomIdle').checked = false;
frames(180);
assert.equal(w.HlasAvatarRemarks.busy, false, 'An idle avatar accepts a remark gesture');
Object.defineProperty(w.document, 'hidden', { configurable: true, value: true });
assert.equal(
  w.HlasAvatarRemarks.initiativeBusy,
  false,
  'A background tab does not block spontaneous speech',
);
assert.equal(
  w.HlasAvatarRemarks.prepare(),
  true,
  'A background avatar can prepare spontaneous speech',
);
Object.defineProperty(w.document, 'hidden', { configurable: true, value: false });

w.HlasAvatarRemarks.play('explain');
frames(15);
assert.equal(
  w.testFraming.animationDuration,
  0,
  'A long remark gesture alone does not widen the view',
);
assert.equal(w.HlasAvatarRemarks.busy, true, 'The remark uses the real gesture controller');
w.HlasAvatarRemarks.stop();
frames(2);
assert.equal(w.HlasAvatarRemarks.busy, false, 'Cancelling a remark releases its gesture');
w.HlasAvatarRemarks.play('nod');
el('avatarThink').disabled = false;
el('avatarThink').click();
frames(2);
w.HlasAvatarRemarks.stop();
assert.equal(
  w.HlasAvatarRemarks.busy,
  true,
  'Remark cleanup preserves a newer manually started gesture',
);
assert.equal(
  w.HlasAvatarRemarks.initiativeBusy,
  true,
  'Manual gestures retain priority over automatic remarks',
);
await w.testAnimations.play({
  id: 'long-test',
  name: 'Long test',
  url: '/test-dance.vrma',
  rules: { repeatCount: 2 },
});
frames(2);
assert.ok(w.testFraming.animationDuration >= 4, 'Long manual animations request full-body framing');
const manualItem = {
  id: 'long-test',
  name: 'Long test',
  url: '/test-dance.vrma',
  rules: { repeatCount: 2 },
};
w.testAnimations.items.push(manualItem);
w.HlasResources = { active: true };
event('hlas:resource-state');
assert.equal(w.testImported.playing, false, 'Saving releases active animation playback');
event('hlas:listener-stop');
clock += 60000;
w.HlasResources.active = false;
event('hlas:resource-state');
frames(2);
await new Promise(setImmediate);
assert.equal(w.testImported.playing, true, 'Manual repeated animation restarts after saving');
w.HlasResources.active = true;
event('hlas:resource-state');
event('hlas:stop-all');
w.HlasResources.active = false;
event('hlas:resource-state');
frames(2);
await new Promise(setImmediate);
assert.equal(w.testImported.playing, false, 'Stop all cancels the saved manual animation');
w.testAnimations.stopAnimation();
el('avatarRandomIdle').checked = true;
w.testAutomation.nextAt = clock / 1000 + 15;
w.HlasResources.active = true;
event('hlas:resource-state');
event('hlas:listener-stop');
clock += 60000;
w.HlasResources.active = false;
event('hlas:resource-state');
frames(2);
assert.ok(
  w.testAutomation.nextAt > clock / 1000 + 14,
  'Random animation countdown excludes time spent saving',
);
el('avatarRandomIdle').checked = false;
const onceItem = { ...manualItem, id: 'once-test', rules: { repeatCount: 1 } };
w.testAnimations.items.push(onceItem);
await w.testAnimations.play(onceItem);
w.HlasResources.active = true;
event('hlas:resource-state');
w.HlasResources.active = false;
event('hlas:resource-state');
frames(2);
await new Promise(setImmediate);
assert.equal(w.testImported.playing, false, 'One-shot animations do not resume');
await w.testAnimations.play(
  { id: 'speech-test', name: 'Speech test', url: '/test-dance.vrma', rules: { repeatCount: 2 } },
  { automatic: true, origin: 'speaking' },
);
frames(2);
assert.equal(
  w.testFraming.animationDuration,
  0,
  'Conversation animations keep the portrait even for longer clips',
);
dispose();
assert.deepEqual(runtimeErrors, [], 'Resource transitions do not raise browser event errors');
dom.window.close();
console.log(
  'OK: conversation header → music features → real avatar render, background microphone tolerance and interaction priorities.',
);
