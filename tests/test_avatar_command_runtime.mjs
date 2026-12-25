import readPageHtml from './page-fixture.cjs';
import { AnimationClicks } from '../web/avatar-clicks.mjs';
import { AvatarPicker, bindAvatarDoubleClick } from '../web/avatar-picking.mjs';
import { AvatarGaze } from '../web/avatar-gaze.mjs';
import { AvatarPoseFrame } from '../web/avatar-pose.mjs';
import { AvatarRenderLoop } from '../web/avatar-render-loop.mjs';
import { AvatarHeadView } from '../web/avatar-camera.mjs';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { AvatarGestures, gestureDuration } from '../web/avatar-gestures.mjs';
import { AnimationCommands } from '../web/avatar-commands.mjs';
import { systemGestureIntensity } from '../web/avatar-system.mjs';
import { AnimationAutomation } from '../web/avatar-automation.mjs';
import { StateAnimation } from '../web/state-runtime.mjs';
import { StateMotion } from '../web/avatar-state-motion.mjs';
import { VRMAPlayback, estimateVRMABpm, exportGestureVRMA, loadVRMA } from '../web/avatar-vrma.mjs';
import { sampleRig } from './vrma_fixture.mjs';
import { VRMAUI } from '../web/avatar-vrma-ui.mjs';
import { AvatarTest } from '../web/avatar-test.mjs';
import { MusicDance, applyMusicPose, bindMusicDance } from '../web/avatar-music.mjs';
import { MusicLegs } from '../web/avatar-music-legs.mjs';
import { MusicAnimations } from '../web/music-animations.mjs';
import { mountMusicPanel } from '../web/music-ui.mjs';
import { mountReactions } from '../web/reactions.mjs';
const dom = new JSDOM(readPageHtml(), {
  url: 'http://127.0.0.1:8765',
  runScripts: 'outside-only',
  pretendToBeVisual: true,
});
const w = dom.window;
Object.assign(w, { AvatarHeadView, AvatarPoseFrame, AvatarRenderLoop });
Object.assign(w, {
  THREE,
  MusicAnimations,
  MusicLegs,
  MusicDance,
  applyMusicPose,
  bindMusicDance,
  AnimationClicks,
  AvatarPicker,
  bindAvatarDoubleClick,
  AvatarGaze,
  AvatarGestures,
  gestureDuration,
  AnimationCommands,
  systemGestureIntensity,
  AnimationAutomation,
  StateAnimation,
  StateMotion,
  VRMAPlayback,
  estimateVRMABpm,
  VRMAUI,
  AvatarTest,
  HlasSettings: { has: () => false, csrf: 'test' },
  matchMedia: () => ({ matches: false }),
  loadVRMA,
  exportGestureVRMA,
  testRig: sampleRig(),
});
globalThis.ProgressEvent ??= class {
  constructor(type, options) {
    Object.assign(this, { type }, options);
  }
};
w.fetch = async (path) => ({
  ok: true,
  json: async () =>
    path === '/api/settings'
      ? {
          values: {
            assistantAddress: 'Miko',
            systemAnimationRules: { nod: { heightOffsetCm: 12.5 } },
          },
        }
      : { items: [] },
});
w.eval(fs.readFileSync('web/jarvis-scene.js', 'utf8'));
w.eval(fs.readFileSync('web/jarvis.js', 'utf8'));
w.HTMLCanvasElement.prototype.getContext = () =>
  new Proxy(
    {},
    {
      get: (_, key) => (key === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}),
    },
  );
w.eval(fs.readFileSync('web/jarvis-assistant.js', 'utf8'));
let source = fs
  .readFileSync('web/avatar.js', 'utf8')
  .replace(/\r\n/g, '\n')
  .replace(/^import\b[\s\S]*?;\r?\n/gm, '');
source = source.replace(
  'vrmaUI.start();\nwindow.HlasAvatarReady = init();',
  `window.testReady=vrmaUI.start().then(()=>{vrm=window.testRig;vrmaUI.setReady(true);});window.testThinking=()=>thinking;window.testDance=()=>dance;window.testSample=()=>gestures.sample(gestureTime());window.testTick=()=>automation.tick(gestureTime());window.testAutomation=automation;`,
);
const framing = source
  .slice(source.search(/^\s*const commandActivity\s*=/m), source.search(/^\s*vrm\.update\(dt\);/m))
  .replace(/cameraState\?\.updateAutomatic\(now\s*\/\s*1000,\s*\{/, 'return ({');
source +=
  '\nwindow.testCameraActivity=()=>{const animationDuration=6,now=0,playing=false;' +
  framing +
  '};';
source +=
  '\nwindow.testMusicClipGuard=()=>{importedOrigin="music";const clear=importedMotion.clear;let clears=0;importedMotion.clear=()=>{clears++;};return()=>{importedMotion.clear=clear;return clears;};};';

source +=
  '\nwindow.testStateTick=()=>stateAnimation.tick();window.testStateSample=()=>stateMotion.playing?stateMotion.phase:null;';
source += `
window.testUseJarvis = async () => {
  vrm = null;
  await loadModel('', { id: 'builtin-jarvis', renderer: 'jarvis' });
  return { systemAvatar, ready: vrmaUI.ready };
};`;
source += `
window.testDesktopCamera = () => {
  const previousControls = controls, previousCamera = cameraState;
  let reframes = 0;
  controls = { enabled: true };
  cameraState = { changeView: () => { reframes++; } };
  const states = [];
  for (const state of [
    { companion: true, clickThrough: true },
    { companion: true, clickThrough: false },
    { companion: true, clickThrough: true },
    { companion: false, clickThrough: true },
  ]) {
    window.HlasDesktop = state;
    window.dispatchEvent(new CustomEvent('hlas:desktop-mode'));
    states.push(controls.enabled);
  }
  controls = previousControls;
  cameraState = previousCamera;
  delete window.HlasDesktop;
  return { states, reframes };
};`;
w.eval(source);
await w.testReady;
assert.equal(
  JSON.stringify(w.testDesktopCamera()),
  JSON.stringify({
    states: [false, true, false, true],
    reframes: 2,
  }),
  'Desktop click-through unlocks all camera controls without resetting the view on each toggle.',
);
w.HlasStates = { active: { id: 'authored', animation: 'system-nod', disableIdle: true } };
w.testStateTick();
await new Promise((resolve) => setImmediate(resolve));
assert.equal(
  w.testStateSample(),
  'hold',
  'The actual avatar starts its background state animation',
);
assert.equal(w.testSample(), null, 'A state loop does not occupy foreground gestures');
w.dispatchEvent(new w.CustomEvent('hlas:chat-state', { detail: { busy: true } }));
w.testStateTick();
assert.equal(w.testStateSample(), null, 'Foreground work suspends the background loop');
w.dispatchEvent(new w.CustomEvent('hlas:chat-state', { detail: { busy: false } }));
w.testStateTick();
await new Promise((resolve) => setImmediate(resolve));
assert.equal(w.testStateSample(), 'hold', 'The actual state loop resumes afterward');
w.HlasStates.active = null;
w.testStateTick();
await new Promise((resolve) => setImmediate(resolve));
assert.equal(w.testStateSample(), 'hold', 'Ending a state starts a smooth return');
delete w.HlasStates;
w.dispatchEvent(new w.CustomEvent('hlas:chat-state', { detail: { busy: true } }));
assert.equal(w.testThinking(), true);
w.dispatchEvent(
  new w.CustomEvent('hlas:chat-state', { detail: { busy: true, localCommand: true } }),
);
assert.equal(
  w.testThinking(),
  false,
  'A recognized local command releases the conversational camera and thinking animation',
);
w.dispatchEvent(new w.CustomEvent('hlas:chat-state', { detail: { busy: false } }));

w.dispatchEvent(
  new w.CustomEvent('hlas:music-state', { detail: { running: true, dance: true, intensity: 0.5 } }),
);
w.dispatchEvent(
  new w.CustomEvent('hlas:music-features', {
    detail: {
      features: { energy: 0.5, silent: false, bands: { bass: 0.6, mid: 0.3, treble: 0.1 } },
    },
  }),
);
assert.equal(
  w.testDance().enabled,
  true,
  'The actual avatar controller receives the laboratory music state',
);
w.HlasListener = { conversationActive: true };
assert.equal(
  w.testCameraActivity().conversation,
  false,
  'Dancing overrides the follow-up listening window',
);
w.dispatchEvent(new w.CustomEvent('hlas:speech-state', { detail: { busy: true, reaction: true } }));
assert.equal(
  w.testCameraActivity().answerActive,
  false,
  'Command acknowledgment does not force portrait framing',
);
w.dispatchEvent(
  new w.CustomEvent('hlas:speech-state', { detail: { busy: true, reaction: false } }),
);
assert.equal(
  w.testCameraActivity().answerActive,
  true,
  'A normal spoken answer keeps conversational framing',
);
w.dispatchEvent(new w.CustomEvent('hlas:speech-state', { detail: { busy: false } }));
w.HlasListener = { conversationActive: false };

assert.equal(w.testDance().features.energy, 0.5);
assert.equal(w.testDance().intensity, 0.5);
w.dispatchEvent(new w.CustomEvent('hlas:music-state', { detail: { running: false, dance: true } }));
assert.equal(
  w.testDance().enabled,
  false,
  'Stopping analysis disables the actual avatar music layer',
);
w.eval(fs.readFileSync('web/voice-routing.js', 'utf8') + '\nwindow.testRouter=new VoiceRouting();');
const requests = [];
let chatPhase = 'idle';
w.fetch = async (path) => {
  requests.push(path);
  if (path === '/api/app')
    return {
      ok: true,
      json: async () => ({
        csrf: 'test',
        auth: { connected: false, plan_enabled: false, accounts: [] },
      }),
    };
  if (path === '/api/chat/interrupt') {
    chatPhase = 'cancelled';
    return { ok: true, json: async () => ({ phase: 'cancelled' }) };
  }
  if (path === '/api/chat/status')
    return {
      ok: true,
      json: async () => ({ phase: chatPhase, history: [], saved_messages: [], turn: 0 }),
    };
  throw Error('Unexpected network request: ' + path);
};
w.VoiceRouting = w.testRouter.constructor;
const musicInput = {
  running: false,
  starts: 0,
  async start() {
    this.starts++;
    this.running = true;
    return true;
  },
  stop() {
    this.running = false;
  },
  sample() {
    return null;
  },
};
const disposeMusic = mountMusicPanel(w.document, w, musicInput);
w.eval(fs.readFileSync('web/listen.js', 'utf8'));
w.eval(fs.readFileSync('web/chat.js', 'utf8'));
for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
const llm = w.document.getElementById('llmEnabled');
llm.checked = false;
llm.dispatchEvent(new w.Event('change'));
assert.equal(w.HlasLLM.ready(), false);
assert.equal(w.document.getElementById('reloadModels').disabled, true);
const question = w.document.getElementById('question'),
  send = w.document.getElementById('sendQuestion');
const musicText = async (text) => {
  question.value = text;
  question.oninput();
  assert.equal(send.disabled, false);
  await send.onclick();
  await new Promise((resolve) => setImmediate(resolve));
};
// The production event controller owns commands, speech and animation selection.
const eventDefaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings;
let eventAudio,
  eventActions = 0;
w.HlasSettings = {
  ...w.HlasSettings,
  get: (key) => structuredClone(eventDefaults[key]),
  notify: () => {},
};
w.HlasSpeech = {
  previewRemark(options) {
    eventAudio = options;
    return true;
  },
  stopRemark() {
    eventAudio?.onEnd({ cancelled: true });
  },
};
const events = mountReactions(w.document, w);
disposeMusic();
const disposeUnifiedMusic = mountMusicPanel(w.document, w, musicInput);
const greeting = events.definition('wake');
greeting.animations = ['system-bow'];
greeting.cooldown = 0;
const previousPlay = w.testAutomation.play;
w.testAutomation.play = (...args) => {
  eventActions++;
  return previousPlay(...args);
};
w.dispatchEvent(new w.CustomEvent('hlas:avatar-cue', { detail: { kind: 'wake' } }));
eventAudio.onPlay();
eventAudio.onPlay();
await new Promise((resolve) => setImmediate(resolve));
assert.equal(w.testSample()?.kind, 'bow');
assert.equal(eventActions, 0, 'A system event cannot also trigger a legacy animation assignment');
eventAudio.onEnd();
w.document.getElementById('avatarRandomIdle').checked = true;
w.testAutomation.origin = 'idle';
let pointerCancellations = 0;
w.HlasReactions = { activeEvent: 'idle', cancel: () => pointerCancellations++ };
for (const target of [
  w.document.body,
  w.document.getElementById('question'),
  w.document.getElementById('avatarCanvas'),
]) {
  w.testAutomation.nextAt = 999;
  target.dispatchEvent(new w.Event('pointerdown', { bubbles: true }));
  assert.equal(
    w.testSample()?.kind,
    'bow',
    'Pointer activity must preserve an already playing idle animation',
  );
  assert.equal(
    w.testAutomation.nextAt,
    999,
    'Pointer activity must leave the next idle animation timer unchanged',
  );
  assert.equal(
    w.testAutomation.origin,
    'idle',
    'Pointer activity preserves ownership of the running animation',
  );
}
assert.equal(
  pointerCancellations,
  0,
  'Pointer activity must preserve a running unified idle reaction',
);
w.HlasReactions = events;
w.dispatchEvent(new w.CustomEvent('hlas:listener-activity', { detail: { busy: true } }));
w.testTick();
assert.equal(
  w.testSample()?.kind,
  'bow',
  'Actual microphone activity handler must preserve ongoing idle gesture',
);
w.dispatchEvent(new w.CustomEvent('hlas:listener-activity', { detail: { busy: false } }));
w.testAutomation.activity();
assert.equal(w.testSample(), null, 'Confirmed interaction still clears idle gesture');

const custom = events.library.find(
  (item) => item.event === 'custom' && item.animations.includes('system-bow'),
);
custom.phrases.cs = ['custom bow'];
custom.text.cs = ['Authored acceptance'];
custom.timing = 'before';
w.dispatchEvent(
  new w.CustomEvent('hlas:animation-command', { cancelable: true, detail: { text: 'custom bow' } }),
);
assert.equal(eventAudio.text, 'Authored acceptance');
eventAudio.onPlay();
eventAudio.onEnd();
await new Promise((resolve) => setImmediate(resolve));
assert.equal(w.testSample()?.kind, 'bow');
const musicStart = events.definition('music-start');
musicStart.animations = ['system-nod'];
musicStart.cooldown = 0;
await musicText('Miko poslouchej hudbu');
eventAudio.onPlay();
eventAudio.onEnd();
await new Promise((resolve) => setImmediate(resolve));
assert.equal(musicInput.running, true);
assert.equal(w.testSample()?.kind, 'nod');
assert.equal(eventActions, 0);
w.dispatchEvent(new w.Event('hlas:stop-all'));
assert.equal(musicInput.running, false);
musicStart.clickParts = ['face'];
w.dispatchEvent(new w.CustomEvent('hlas:avatar-double-click', { detail: { part: 'face' } }));
eventAudio.onPlay();
eventAudio.onEnd();
await new Promise((resolve) => setImmediate(resolve));
assert.equal(
  musicInput.running,
  true,
  'A system event performs the same registered operation when activated by a double-click',
);
w.dispatchEvent(new w.Event('hlas:stop-all'));
assert.equal(musicInput.running, false);
// The stop action interrupts local animation and LLM work while keeping music enabled.
const danceTicket = events.request('dance-start');
eventAudio.onPlay();
eventAudio.onEnd();
await danceTicket.done;
await new Promise((resolve) => setImmediate(resolve));
assert.equal(musicInput.running, true);
assert.equal(w.document.getElementById('musicDance').checked, true);
const musicClipGuard = w.testMusicClipGuard();
const stopEvent = new w.CustomEvent('hlas:text-command', {
  cancelable: true,
  detail: { text: 'Miko, stop' },
});
w.dispatchEvent(stopEvent);
await new Promise((resolve) => setImmediate(resolve));
assert.equal(stopEvent.defaultPrevented, true);
assert.equal(
  musicClipGuard(),
  0,
  'Stop preserves an already playing music animation through reaction cancellation',
);
assert.equal(w.testSample(), null, 'Stop clears the active non-music gesture');
assert.equal(musicInput.running, true, 'Stop preserves music capture');
assert.equal(w.document.getElementById('musicDance').checked, true, 'Stop preserves music dancing');
assert.ok(requests.includes('/api/chat/interrupt'), 'Stop requests backend cancellation');
assert.equal(requests.includes('/api/chat/send'), false, 'The stop command never reaches the LLM');
w.dispatchEvent(new w.Event('hlas:stop-all'));
// Disabling presentation must not reject events or their registered operations.
w.document.getElementById('avatarEnabled').checked = false;
w.document.getElementById('avatarEnabled').onchange();
assert.equal(w.HlasAvatarRemarks.busy, false);
assert.equal(w.HlasAvatarRemarks.initiativeBusy, false);
assert.equal(w.HlasAvatarRemarks.prepare(), true);
assert.equal(
  await w.HlasAvatarReactions.playList(['missing-animation']),
  true,
  'Disabled presentation skips animation lookup',
);
const hiddenTicket = events.request('music-start');
const hiddenAudio = eventAudio;
hiddenAudio.onPlay();
hiddenAudio.onEnd();
assert.equal(await hiddenTicket.done, true);
await new Promise((resolve) => setImmediate(resolve));
assert.equal(eventAudio, hiddenAudio, 'Hidden avatar does not produce a failure reaction');
assert.equal(musicInput.running, true, 'Event operations still run with the avatar hidden');
w.dispatchEvent(new w.Event('hlas:stop-all'));
console.log(
  'OK: actual unified events own custom commands, system actions and animation selection without legacy triggers.',
);
console.log(
  'OK: actual text chat, local start/stop/animation commands without ChatGPT and no LLM requests.',
);
console.log(
  'OK: actual avatar controller receives addressed command and plays with automatic animations disabled.',
);
disposeUnifiedMusic();
w.HTMLCanvasElement.prototype.getContext = () =>
  new Proxy(
    {},
    {
      get: (_, key) => (key === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}),
    },
  );
w.document.getElementById('avatarEnabled').checked = true;
assert.deepEqual(JSON.parse(JSON.stringify(await w.testUseJarvis())), {
  systemAvatar: true,
  ready: false,
});
assert.equal(w.document.getElementById('avatarCanvas').hidden, true);
assert.equal(w.document.getElementById('jarvisAssistant').hidden, false);
assert.equal(w.document.getElementById('avatarStage').dataset.avatarRenderer, 'jarvis');
assert.equal(w.document.getElementById('avatarResetPosition').disabled, true);
assert.equal(w.document.getElementById('jarvisSettingsFields').hidden, false);
assert.equal(await w.HlasAvatarReactions.playList(['missing-animation']), true);
assert.equal(w.HlasAvatarRemarks.initiativeBusy, false);
assert.equal(w.HlasAvatarRemarks.prepare(), true, 'System avatars retain automatic voice remarks');
console.log('OK: Jarvis selection loads without WebGL or VRM and skips skeletal animation lookup.');
dom.window.close();
