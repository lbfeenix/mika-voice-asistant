import * as THREE from 'three';
import { AnimationClicks } from './avatar-clicks.mjs';
import { AvatarPicker } from './avatar-picking.mjs';
import { bindMobileAvatar } from './mobile-avatar-controls.mjs';
import { MusicAnalysis } from './music-analysis.mjs';
import { QuestAvatar } from './quest-avatar.mjs';
import { receiveMusic } from './quest-dance.mjs';
import { AnimationAutomation } from './avatar-automation.mjs';

const portrait = location.hash === '#portrait';
const canvas = document.getElementById('avatar');
const status = document.getElementById('status');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xdde8ff, 0x4a3855, 2.2));
const key = new THREE.DirectionalLight(0xffe6d3, 2.5);
key.position.set(-2, 5, 4);
scene.add(key);
const camera = new THREE.PerspectiveCamera(29, 1, 0.01, 30);
const controls = bindMobileAvatar(canvas, camera, tapAvatar);
const picker = new AvatarPicker();
const reply = document.getElementById('reply');
let replyTimer;

const avatar = new QuestAvatar();
avatar.root.visible = true;
avatar.root.position.y = 0;
scene.add(avatar.root);
let visible = true;
let talking = false;
let thinking = false;
let frameScheduled = false;
let soloDance = false;
let lastFrame = 0;
let analysis = new MusicAnalysis();
let settings = {};
const touches = new AnimationClicks({ items: () => settings.touches ?? [] });
let loadingScene;
let pendingCommand = null;
let revision = 0;
let retry;
let lastMusic = null;
let commandNumber = 0;
let lastBeat = -1;
let source = '';
let lastSequence = null;

function resize() {
  const width = Math.max(1, canvas.clientWidth);
  const height = Math.max(1, canvas.clientHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);
resize();

async function read(path, signal) {
  const response = await fetch(path, { cache: 'no-store', signal });
  if (!response.ok) throw Error('Could not load ' + path);
  return response;
}

// Offline installs may still have the snapshot saved by the previous APK.
function offlineSettings(settings) {
  const idle = settings.idle;
  const motions = Object.entries(settings.animations || {}).map(([id, rules]) => ({ id, rules }));
  return {
    idle: settings.moving !== false,
    enabled: settings.randomIdle === true,
    min: settings.min,
    max: settings.max,
    events: idle ? { idle: { ...idle, id: 'idle', cooldown: 0 } } : {},
    motions,
    emotions: true,
  };
}

// The headset reads these resources over the network. Android keeps the same data offline.
function offlineConnection(settings) {
  return {
    async request(path, _body, _timeout, signal) {
      signal?.throwIfAborted();
      if (path === '/avatar/selection') return { id: settings.model ?? 'builtin' };
      if (path === '/animations') return settings.performance ?? offlineSettings(settings);
      const id =
        path === '/avatar' ? settings.model : decodeURIComponent(path.slice('/animation/'.length));
      const file = settings.assets?.[id];
      const url = file ? 'scene/' + file : 'assets/avatars/avatar.vrm';
      if (!file && path !== '/avatar') throw Error('Animation is not available offline.');
      const response = await read(url, signal);
      signal?.throwIfAborted();
      return response.arrayBuffer();
    },
  };
}

function frameCamera() {
  const { bones } = avatar.motion;
  const head = bones.head.getWorldPosition(new THREE.Vector3());
  const height = portrait ? Math.max(0.78, head.y * 0.53) : Math.max(1, head.y * 1.28);
  const target = portrait ? head.y - height * 0.18 : head.y * 0.55;
  const distance = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  controls.target.set(head.x, target, head.z);
  controls.minDistance = Math.max(0.1, head.y * 0.12);
  controls.maxDistance = distance * 3;
  camera.position.set(head.x, target, head.z + distance);
  controls.update();
}

function refreshScene() {
  clearTimeout(retry);
  const token = ++revision;
  synchronize(token).catch((error) => {
    if (token !== revision) return;
    report(error);
    if (visible) retry = setTimeout(refreshScene, 5000);
  });
}

async function synchronize(token) {
  const next = await (await read('scene/settings.json')).json();
  if (token !== revision) return;
  if (avatar.motion && settings.version && settings.version === next.version) {
    status.hidden = portrait;
    return;
  }
  const previous = avatar.vrm;
  const connection = offlineConnection(next);
  loadingScene?.abort();
  loadingScene = new AbortController();
  await avatar.synchronize(connection, loadingScene.signal);
  if (token !== revision) return;
  commandNumber++;
  settings = next;
  if (previous !== avatar.vrm) frameCamera();
  status.hidden = portrait;
  if (pendingCommand !== null) play(pendingCommand);
  if (!previous && lastMusic) receiveMusic(avatar.motion.music, lastMusic);
  scheduleFrame();
}

function report(error) {
  status.hidden = false;
  status.textContent = error.message;
}

function play(index) {
  const motion = avatar.motion;
  const reaction = settings.commands?.[index];
  if (!motion || !reaction) {
    pendingCommand = index;
    return;
  }
  pendingCommand = null;
  playReaction(reaction);
}

function tapAvatar(x, y) {
  if (!visible || !avatar.vrm || !settings.touches?.length) return;
  const hit = picker.pick(x, y, canvas, avatar.vrm, camera);
  const reaction = touches.match(hit.part);
  if (!reaction) return;
  clearTimeout(replyTimer);
  const lines = reaction.text;
  reply.hidden = !lines.length;
  if (lines.length) {
    reply.textContent = lines[Math.floor(Math.random() * lines.length)];
    window.MikaSpeech?.reply(reply.textContent);
    replyTimer = setTimeout(() => (reply.hidden = true), 5000);
  }
  playReaction(reaction);
}

function playReaction(reaction) {
  const motion = avatar.motion;
  const ids = reaction.animations;
  if (!ids?.length) {
    motion.event(reaction.id);
    return;
  }
  const chosen = ids[Math.floor(Math.random() * ids.length)];
  const selection = AnimationAutomation.selection(reaction, { id: chosen });
  const token = ++commandNumber;
  const current = () => token === commandNumber && motion === avatar.motion;
  motion.automation.cancel();
  motion.playConfigured(selection, current, reaction.id).then((ok) => {
    if (!ok && current()) report(Error('Could not play the requested animation.'));
  });
}

function scheduleFrame() {
  if (!visible || !avatar.motion || frameScheduled) return;
  frameScheduled = true;
  requestAnimationFrame(frame);
}

function frame() {
  frameScheduled = false;
  if (!visible || !avatar.motion) return;
  const now = performance.now() / 1000;
  const dt = lastFrame ? Math.min(0.2, now - lastFrame) : 1 / 60;
  lastFrame = now;
  const motion = avatar.motion;
  if (soloDance) {
    const beat = now * 2;
    receiveMusic(motion.music, {
      running: true,
      features: {
        time: now,
        energy: 0.5,
        silent: false,
        bands: { bass: 0.6, mid: 0.45, treble: 0.2 },
        bpm: 120,
        confidence: 1,
        phase: beat % 1,
        onset: Math.floor(beat) !== lastBeat,
        onsetStrength: 0.65,
      },
    });
    lastBeat = Math.floor(beat);
  }
  const voice = {
    busy: thinking && !talking,
    desktopSpeech: talking
      ? {
          mouth: 0.35 + Math.sin(now * 23) * 0.28,
          until: motion.clock + 1,
        }
      : null,
  };
  motion.update(dt, camera, voice);
  avatar.vrm.update(dt);
  renderer.render(scene, camera);
  scheduleFrame();
}

function feed(packet) {
  if (!visible || soloDance) return;
  lastMusic = packet;
  if (avatar.motion) receiveMusic(avatar.motion.music, packet);
}

window.MikaDance = {
  theme(mode, color) {
    document.documentElement.dataset.theme = mode;
    document.documentElement.dataset.color = color;
  },
  play,
  refresh() {
    refreshScene();
  },
  thinking(value) {
    thinking = !!value;
  },
  speaking(value) {
    talking = !!value;
  },
  onPCFrame(frame) {
    if (!frame) {
      source = '';
      lastSequence = null;
      return feed({ running: false });
    }
    if (frame.features) {
      source = 'desktop';
      return feed({ features: frame.features, running: true });
    }
    if (frame.sequence === lastSequence && source === 'native' && frame.time === analysis.lastTime)
      return;
    if (source !== 'native' || frame.time <= analysis.lastTime) analysis = new MusicAnalysis();
    source = 'native';
    lastSequence = frame.sequence;
    const features = analysis.updateFeatures(
      frame.rms,
      frame.spectrum,
      frame.sampleRate,
      frame.time,
    );
    feed({ features, running: true });
  },
  onFeatures(features) {
    feed({ features: { ...features, time: performance.now() / 1000 }, running: true });
  },
  onStatus(message) {
    status.textContent = message;
  },
  setVisible(nextVisible) {
    visible = !!nextVisible;
    lastFrame = 0;
    if (visible) scheduleFrame();
    else {
      clearTimeout(retry);
      this.setSoloDance(false);
      window.MikaNativeDance?.stop();
    }
  },
  setSoloDance(enabled) {
    soloDance = !!enabled && visible;
    lastBeat = -1;
    lastMusic = null;
    source = '';
    lastSequence = null;
    analysis = new MusicAnalysis();
    if (avatar.motion) receiveMusic(avatar.motion.music, { running: false });
    scheduleFrame();
  },
};

refreshScene();

document.addEventListener('visibilitychange', () => {
  window.MikaDance.setVisible(!document.hidden);
});
window.addEventListener('pagehide', () => window.MikaDance.setVisible(false));
