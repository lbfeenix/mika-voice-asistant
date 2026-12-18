import { AvatarPicker, bindAvatarDoubleClick } from './avatar-picking.mjs';
import { AvatarGaze } from './avatar-gaze.mjs';
import { systemGestureIntensity } from './avatar-system.mjs';
import { AnimationAutomation } from './avatar-automation.mjs';
import { StateAnimation } from './state-runtime.mjs';
import { StateMotion } from './avatar-state-motion.mjs';
import {
  exportGestureVRMA,
  loadVRMA,
  prepareVRMAUpload,
  estimateVRMABpm,
  VRMAPlayback,
} from './avatar-vrma.mjs';
import { VRMAUI } from './avatar-vrma-ui.mjs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { applyArmPose, applyGesturePose, AvatarPoseFrame } from './avatar-pose.mjs';
import { avatarPlacement } from './avatar-placement.mjs';
import {
  measureAvatarPortrait,
  fitAvatarPortrait,
  PORTRAIT_DISTANCE_SCALE,
} from './avatar-portrait.mjs';
import { AvatarGestures, gestureDuration } from './avatar-gestures.mjs';
import { AvatarLibraryUI } from './avatar-library.mjs';
import { AvatarTest } from './avatar-test.mjs';
import { MusicDance, applyMusicPose, bindMusicDance } from './avatar-music.mjs';
import { MusicLegs } from './avatar-music-legs.mjs';
import { MusicAnimations } from './music-animations.mjs';

import { AvatarCamera, AvatarHeadView, blockShiftLeftDrag } from './avatar-camera.mjs';
import { AvatarRenderLoop } from './avatar-render-loop.mjs';
import { releaseAvatarRenderBuffers } from './avatar-render-resources.mjs';
import { AvatarLighting } from './avatar-lighting.mjs';
import { AvatarShadows } from './avatar-shadows.mjs';
import { AvatarGround } from './avatar-ground.mjs';
import { AvatarGroundUI } from './avatar-ground-ui.mjs';

const el = (id) => document.getElementById(id),
  player = el('speechPlayer'),
  stage = el('avatarStage');
let lighting, shadows, ground, groundUI, applyLighting;
let systemAvatar = false;
let graphicsPromise = null;
let vrm,
  renderer,
  controls,
  camera,
  scene,
  clip = null,
  clipUrl = '',
  clipVersion = 0,
  faceCues = [];
const playedEmojiCues = new Set();
let emojiPending = false,
  emojiMotion = false;
let thinking = false,
  listening = false,
  mouth = 0,
  time = 0,
  nextBlink = 2,
  blinkStart = -10;
const gestures = new AvatarGestures(),
  gestureTime = () => performance.now() / 1000;

const demo = new AvatarTest(),
  gaze = new AvatarGaze();
let manualUntil = 0,
  manualPlayback = null,
  resourceSnapshot = null,
  resourcePaused = false;
let importedOrigin = null,
  musicAnimations;
const stateMotion = new StateMotion();
let stateAnimation;
const importedMotion = new VRMAPlayback(() => {
    vrmaUI?.setPlaying(null);
    importedOrigin = null;
  }),
  restPositions = {};
let vrmaUI,
  automation,
  lastPick = '';
const dance = new MusicDance();
const musicTurnRoot = new THREE.Group();
const musicLegs = new MusicLegs();
const releaseMusic = bindMusicDance(window, dance, gestureTime, () => {
  if (dance.running) automation?.activity();
});
window.addEventListener('beforeunload', releaseMusic, { once: true });
let microphoneBusy = false,
  manualAudioBusy = false,
  speechBusy = false,
  remarkSpeech = false,
  reactionSpeech = false;
let visible = true,
  resourceContextLost = false,
  failed = false,
  modelHeight = 1.6,
  portraitFrame = null;
let viewWidth = 0,
  viewHeight = 0;
let cameraState = null;
const headView = new AvatarHeadView();
window.addEventListener('hlas:camera-head-offset', ({ detail }) => {
  headView.sample(detail, performance.now());
});
window.addEventListener('hlas:camera-pixy-offset', ({ detail }) => {
  headView.samplePixy(detail, performance.now());
});
window.addEventListener('hlas:camera-image-motion', ({ detail }) => {
  headView.sampleImageMotion(detail, performance.now());
});
const orbitAnchor = new THREE.Vector3();
const orbitVertex = new THREE.Vector3();
const orbitCamera = new THREE.Matrix4();
const orbitHeadLocal = new THREE.Vector3();
const orbitHeadRest = new THREE.Vector3();
const orbitHeadWorld = new THREE.Vector3();
const orbitHead = { offset: [0, 0, 0], layout: 0 };
let orbitHeadBone;
let orbitUnit = 1;
let orbitBodyDistance = 1;
let orbitDepthOffset = 0;
let orbitRevision = 0;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
if (reduced.matches && !window.HlasSettings?.has('avatarIdle')) el('avatarIdle').checked = false;
const bones = {};
const poseFrame = new AvatarPoseFrame();
const status = (text, error = false) => {
  el('avatarStatus').textContent = text;
  el('avatarStatus').className = error ? 'hint error' : 'hint';
};
const active = () =>
  el('avatarEnabled').checked &&
  !systemAvatar &&
  visible &&
  !document.hidden &&
  !failed &&
  !resourceContextLost &&
  !window.HlasResources?.active;
const renderLoop = new AvatarRenderLoop({
  active: () => active() && !!vrm,
  frame: animate,
  suspend: () => {
    stateAnimation?.reset();
    animate(0, 0);
    if (renderer) releaseAvatarRenderBuffers(renderer, scene);
    viewWidth = 0;
    viewHeight = 0;
  },
  limited: () => el('avatarLimitFps').checked,
  requestFrame: (callback) => window.requestAnimationFrame(callback),
  cancelFrame: (id) => window.cancelAnimationFrame(id),
});
document.addEventListener('visibilitychange', () => renderLoop.wake());
// Capture the snapshot before voice and music listeners clear transient motion.
window.addEventListener(
  'hlas:resource-state',
  () => {
    const paused = !!window.HlasResources?.active;
    if (paused && !resourcePaused) {
      const now = gestureTime();
      resourceSnapshot = {
        idleRemaining: automation?.nextAt == null ? null : Math.max(0, automation.nextAt - now),
        itemId:
          manualUntil > now && (importedMotion.playing || gestures.sample(now))
            ? manualPlayback
            : null,
      };
      vrmaUI?.cancelPendingPlayback();
      demo.clear();
      gestures.clear();
      importedMotion.clear();
      manualUntil = 0;
    }
    resourcePaused = paused;
    if (
      renderer &&
      window.HlasResources?.active &&
      !resourceContextLost &&
      renderer.extensions.has('WEBGL_lose_context')
    ) {
      renderLoop.wake();
      resourceContextLost = true;
      renderer.forceContextLoss();
    } else if (renderer && !window.HlasResources?.active && resourceContextLost) {
      renderer.forceContextRestore();
    }
    renderLoop.wake();
  },
  { capture: true },
);
el('avatarLimitFps').addEventListener('change', () => renderLoop.wake());

// Decode only the assistant clip. Playback time remains the source of truth,
// including seeking, replay, pauses and the sentence queue's source changes.
window.addEventListener('hlas:speech-clip', async (event) => {
  if (!remarkSpeech) cameraState?.requestReframe();
  playedEmojiCues.clear();
  const version = ++clipVersion;
  clip = null;
  clipUrl = event.detail.url;
  faceCues = event.detail.cues || [];
  if (event.detail.streaming) return;
  try {
    const data = window.AvatarLipSync.envelope(await event.detail.blob.arrayBuffer());
    if (version === clipVersion) clip = data;
  } catch (error) {
    status(`The avatar works, but lip movement is unavailable: ${error.message}`, true);
  }
});
window.addEventListener('hlas:chat-state', (event) => {
  thinking = !!event.detail.busy && !event.detail.localCommand;
  if (thinking) automation?.activity();
});
window.addEventListener('hlas:speech-state', (event) => {
  speechBusy = !!event.detail.busy;
  remarkSpeech = !!event.detail.remark;
  reactionSpeech = !!event.detail.reaction;
  if (speechBusy) automation?.activity();
});
for (const [name, set] of [
  [
    'hlas:listener-activity',
    (value) => {
      microphoneBusy = value;
    },
  ],
  [
    'hlas:manual-audio-state',
    (value) => {
      manualAudioBusy = value;
    },
  ],
])
  window.addEventListener(name, (event) => {
    set(!!event.detail.busy);
    if (event.detail.busy) automation?.activity({ interrupt: name !== 'hlas:listener-activity' });
  });
window.addEventListener('hlas:listener-start', () => {
  listening = true;
});
window.addEventListener('hlas:interrupt', (event) => {
  resourceSnapshot = null;
  if (event.detail?.source === 'listener') automation?.activity();
  else {
    automation?.cancel();
  }
  if (!event.detail?.preserveMusic || importedOrigin !== 'music') importedMotion.clear();
});
window.addEventListener('hlas:listener-stop', () => {
  listening = false;
  automation?.cancel();
  demo.clear();
  gestures.clear();
  importedMotion.clear();
});
window.addEventListener('hlas:avatar-cue', (event) => {
  window.HlasReactions?.run(event.detail?.kind, { silent: event.detail?.silent });
});
let remarkGesture = null;
window.HlasAvatarRemarks = {
  get busy() {
    return (
      el('avatarEnabled').checked &&
      !!vrm &&
      (!active() ||
        !!gestures.sample(gestureTime()) ||
        importedMotion.playing ||
        demo.startTime !== null ||
        gestureTime() < manualUntil ||
        vrmaUI?.busy ||
        automation?.pending ||
        dance.enabled ||
        dance.running)
    );
  },
  get initiativeBusy() {
    if (systemAvatar) return false;
    if (!el('avatarEnabled').checked) return false;
    return (
      !vrm ||
      failed ||
      demo.startTime !== null ||
      gestureTime() < manualUntil ||
      vrmaUI?.busy ||
      dance.enabled ||
      dance.running ||
      (automation?.origin !== 'idle' &&
        (!!gestures.sample(gestureTime()) || importedMotion.playing || automation?.pending))
    );
  },
  prepare() {
    if (this.initiativeBusy) return false;
    automation?.activity();
    return true;
  },
  play(kind) {
    if (!active() || !vrm || !kind || this.busy) return;
    automation?.activity();
    gestures.request(kind, gestureTime());
    remarkGesture = gestures.current;
  },
  stop() {
    if (remarkGesture && gestures.current === remarkGesture) gestures.clear();
    remarkGesture = null;
  },
};
for (const type of ['keydown', 'input'])
  document.addEventListener(
    type,
    () => {
      if (resourceSnapshot) resourceSnapshot.idleRemaining = null;
      automation?.activity();
      if (window.HlasReactions?.activeEvent === 'idle') window.HlasReactions.cancel();
    },
    true,
  );
window.addEventListener('hlas:animation-rules', () => {
  resourceSnapshot = null;
  musicAnimations?.cancel();
  automation?.cancel();
  if (automation) automation.seen = { thinking: false, speaking: false };
});
el('avatarRandomIdle').addEventListener('change', () => {
  if (resourceSnapshot) resourceSnapshot.idleRemaining = null;
  if (
    !el('avatarRandomIdle').checked &&
    ['idle', 'thinking', 'speaking'].includes(window.HlasReactions?.activeEvent)
  )
    window.HlasReactions.cancel();
  if (!el('avatarRandomIdle').checked) automation?.suspend();
  else {
    automation?.cancel();
    if (automation) automation.seen = { thinking: false, speaking: false };
  }
});
for (const id of ['avatarIdleMin', 'avatarIdleMax'])
  el(id).addEventListener('change', () => {
    if (resourceSnapshot) resourceSnapshot.idleRemaining = null;
    automation?.activity();
  });
window.addEventListener('hlas:stop-all', () => {
  resourceSnapshot = null;
});
window.addEventListener('hlas:before-animation-play', () => {
  resourceSnapshot = null;
});

function cameraFrame(view, direction, aspect) {
  const portrait = view === 'portrait';
  if (portrait && portraitFrame)
    return fitAvatarPortrait(portraitFrame, {
      fov: camera.fov,
      aspect,
      direction,
    });
  const target = new THREE.Vector3(0, modelHeight * (portrait ? 0.83 : 0.51), 0);
  const span = modelHeight * (portrait ? 0.333 : 1.1128);
  let distance =
    (span / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))) * Math.max(1, 1 / aspect);
  if (portrait) distance *= PORTRAIT_DISTANCE_SCALE;
  return { target, distance };
}
function frameOrbit() {
  if (!stage.clientWidth || !stage.clientHeight) return;
  const aspect = stage.clientWidth / stage.clientHeight;
  const direction = new THREE.Vector3(0, 0, 1);
  const { target, distance } = cameraFrame('portrait', direction, aspect);
  orbitAnchor.copy(target);
  orbitBodyDistance = cameraFrame('body', direction, aspect).distance;
  orbitUnit =
    distance * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.min(aspect, 1) * 0.94;
  orbitHead.layout++;
  orbitRevision++;
}
function frameCamera(
  view = window.HlasDesktop?.companion || el('avatarView').value === 'body' ? 'body' : 'portrait',
  direction = cameraState?.state.direction || [0, 0, 1],
) {
  if (!camera) return;
  const aspect = stage.clientWidth / Math.max(1, stage.clientHeight);
  const cameraDirection = new THREE.Vector3().fromArray(direction).normalize();
  const { target, distance } = cameraFrame(view, cameraDirection, aspect);
  controls.target.copy(target);
  camera.position.copy(target).addScaledVector(cameraDirection, distance);
  controls.minDistance = Math.min(modelHeight * 0.35, distance * 0.5);
  controls.maxDistance = Math.max(modelHeight * 5, distance * 1.2);
  controls.update();
}
function resize() {
  if (!renderer || !active() || !vrm) return;
  const w = stage.clientWidth,
    h = stage.clientHeight;
  if (!w || !h || (w === viewWidth && h === viewHeight)) return;
  viewWidth = w;
  viewHeight = h;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  frameOrbit();
  if (cameraState) cameraState.resize();
  else frameCamera();
}
function updateOrbitFraming(view = camera) {
  const portraitDistance = cameraFrame(
    'portrait',
    orbitVertex.setFromMatrixColumn(view.matrixWorld, 2),
    view.aspect,
  ).distance;
  const cameraDistance = camera.position.distanceTo(controls.target);
  const zoomRange = Math.max(0, orbitBodyDistance - portraitDistance);
  const zoomWithinRange = THREE.MathUtils.clamp(cameraDistance - portraitDistance, 0, zoomRange);
  // Cancel changes in depth within the preset range, keeping each bubble's relative depth.
  const anchorDepth = -orbitVertex.copy(orbitAnchor).applyMatrix4(view.matrixWorldInverse).z;
  const depthOffset = zoomRange > 0 ? cameraDistance - zoomWithinRange - anchorDepth : 0;
  if (!orbitCamera.equals(view.matrixWorld) || depthOffset !== orbitDepthOffset) {
    orbitCamera.copy(view.matrixWorld);
    orbitDepthOffset = depthOffset;
    orbitRevision++;
  }
}
function projectOrbitVertex([x, y, z], view = camera) {
  orbitVertex
    .set(x * orbitUnit, -y * orbitUnit, z * orbitUnit)
    .add(orbitAnchor)
    .applyMatrix4(view.matrixWorldInverse);
  const distance = -orbitVertex.z;
  if (distance <= view.near || distance >= view.far) return null;
  const projectionScale = (view.projectionMatrix.elements[5] * viewHeight * orbitUnit) / 2;
  const bubbleDistance = Math.max(view.near, distance + orbitDepthOffset);
  orbitVertex.applyMatrix4(view.projectionMatrix);
  return {
    x: ((1 + orbitVertex.x) * viewWidth) / 2,
    y: ((1 - orbitVertex.y) * viewHeight) / 2,
    scale: projectionScale / distance,
    bubbleScale: projectionScale / bubbleDistance,
    depth: -distance,
  };
}
function pose(name, x = 0, y = 0, z = 0) {
  if (bones[name]) bones[name].rotation.set(x, y, z);
}
function expression(name, value) {
  vrm.expressionManager?.setValue(name, value);
}
function musicStatus(text) {
  if (window.HlasSettings?.renderOutput)
    window.HlasSettings.renderOutput('avatarMusicStatus', () => paintMusicStatus(text));
  else paintMusicStatus(text);
}
function paintMusicStatus(text) {
  const node = el('avatarMusicStatus'),
    translated = window.HlasI18n?.t(text) || text;
  if (node && node.textContent !== translated) node.textContent = translated;
}
function animate(now, dt) {
  // RAF supplies the frame-start time, before music callbacks may receive new
  // features. Use the same current clock as event handlers to avoid treating
  // audio received earlier in this frame as future data.
  now = gestureTime() * 1000;
  if (!active() || !vrm) {
    musicAnimations?.cancel();
    dance.pause();
    musicTurnRoot.rotation.y = 0;
    musicStatus(
      !dance.enabled
        ? 'Music movement is off.'
        : !vrm || failed
          ? 'Music movement is waiting for the avatar.'
          : 'Music movement is paused while the avatar is hidden.',
    );
    automation?.activity();
    return;
  }
  resize();
  if (resourceSnapshot && !resourcePaused) {
    const snapshot = resourceSnapshot;
    resourceSnapshot = null;
    if (snapshot.idleRemaining !== null && automation)
      automation.nextAt = now / 1000 + snapshot.idleRemaining;
    const item = snapshot.itemId && vrmaUI?.findItem(snapshot.itemId);
    if (item && !vrmaUI.busy) void vrmaUI.play(item, { valid: () => active() && !resourcePaused });
  }
  time += dt;
  controls.update();
  musicAnimations?.tick(now / 1000);
  // Keep idle time and its base pose running for seamless VRMA transitions.
  automation?.tick(now / 1000);
  stateAnimation?.tick();
  const moving = el('avatarIdle').checked && !window.HlasStates?.active?.disableIdle;
  if (demo.update(now / 1000, gestures))
    status('Test complete. Smile, right and left hand, and nod.');
  const streamed = window.HlasSpeech?.streamFrame?.();
  const playing = streamed
    ? streamed.playing
    : !player.paused && !player.ended && player.readyState >= 2;

  const gesture = gestures.sample(now / 1000),
    intensity = systemGestureIntensity(vrmaUI?.systemItems || [], gesture);
  // Raw listening activity may be the music itself, before any address is confirmed.
  // Accepted gestures/questions, response playback and explicit recording retain priority.
  const musicClip = importedMotion.playing && importedOrigin === 'music';
  const music = dance.sample(now / 1000, {
    blocked:
      !!gesture ||
      (importedMotion.playing && !musicClip) ||
      demo.startTime !== null ||
      now / 1000 < manualUntil ||
      thinking ||
      speechBusy ||
      playing ||
      manualAudioBusy ||
      vrmaUI?.busy,
  });
  if (musicTurnRoot.rotation.y !== music.heading) {
    musicTurnRoot.rotation.y = music.heading;
    musicTurnRoot.updateWorldMatrix(true, true);
  }
  poseFrame.capture();
  const target = streamed
    ? window.AvatarLipSync.sample(streamed.clip, streamed.time, streamed.playing)
    : window.AvatarLipSync.sample(clip, player.currentTime, playing && player.src === clipUrl);
  mouth = playing ? THREE.MathUtils.lerp(mouth, target, 1 - Math.exp(-dt * 24)) : 0;
  expression('aa', mouth * 0.85);
  expression('oh', mouth * 0.12);
  const emojiStream = streamed,
    emojiCues = emojiStream?.cues || faceCues;
  const emojiElapsed = emojiStream ? emojiStream.elapsed : player.currentTime,
    emojiDuration = emojiStream ? emojiStream.duration : clip?.duration;
  const emojiPlaying = emojiStream ? emojiStream.playing : playing && player.src === clipUrl;
  if (!emojiPlaying && emojiMotion) {
    gestures.clear();
    importedMotion.clear();
    manualUntil = 0;
    emojiMotion = false;
  }
  if (emojiPlaying && Number.isFinite(emojiDuration))
    for (const cue of emojiCues) {
      const start = Math.min(cue.at * emojiDuration, Math.max(0, emojiDuration - 0.9));
      if (!cue.animation || playedEmojiCues.has(cue) || emojiElapsed < start) continue;
      playedEmojiCues.add(cue);
      if (
        emojiElapsed - start > 0.5 ||
        emojiPending ||
        !active() ||
        !vrm ||
        gestures.sample(now / 1000) ||
        importedMotion.playing ||
        demo.startTime !== null ||
        now / 1000 < manualUntil ||
        vrmaUI?.busy ||
        dance.running ||
        dance.enabled
      )
        continue;
      const item = vrmaUI?.findItem(cue.animation);
      if (!item) continue;
      const version = clipVersion;
      emojiPending = true;
      vrmaUI
        .play(item, {
          reaction: true,
          origin: 'emoji',
          valid: () =>
            version === clipVersion &&
            active() &&
            (emojiStream ? window.HlasSpeech?.streamFrame?.()?.playing : !player.paused) &&
            gestureTime() >= manualUntil,
        })
        .then((ok) => {
          if (ok) emojiMotion = true;
        })
        .finally(() => {
          emojiPending = false;
        });
    }
  const face = el('avatarEmotions').checked
    ? window.AvatarExpressions?.sample(
        streamed?.cues || faceCues,
        streamed ? streamed.elapsed : player.currentTime,
        streamed ? streamed.duration : clip?.duration,
        streamed ? streamed.playing : playing && player.src === clipUrl,
      )
    : null;
  for (const name of ['happy', 'sad', 'angry', 'surprised', 'relaxed'])
    expression(name, face?.emotion === name ? face.weight * 0.65 : name === 'relaxed' ? 0.12 : 0);
  expression('blinkRight', face?.emotion === 'wink' ? face.weight * 0.9 : 0);
  if (face?.emotion === 'wink') expression('happy', face.weight * 0.4);
  if (gesture?.face) {
    for (const name of ['happy', 'sad', 'angry', 'surprised', 'relaxed'])
      expression(name, name === 'happy' && gesture.face === 'smile' ? gesture.weight * 0.65 : 0);
    expression('blinkRight', 0);
  }
  const danceFace =
    el('avatarEmotions').checked &&
    !face &&
    !gesture &&
    !playing &&
    !streamed?.playing &&
    !importedMotion.playing &&
    !stateMotion.playing
      ? music.face
      : null;
  if (danceFace) expression('happy', danceFace.smile);
  let blink = 0;
  if (time >= nextBlink) {
    blinkStart = time;
    nextBlink = time + 2.7 + Math.random() * 3;
  }
  const b = (time - blinkStart) / 0.17;
  if (b >= 0 && b < 1) blink = Math.sin(Math.PI * b);
  expression('blink', Math.max(blink, danceFace?.eyes || 0));
  for (const { name, bone } of poseFrame.entries) {
    bone.quaternion.identity();
    bone.position.copy(restPositions[name]);
  }
  const idleScale = (gesture?.kind === 'bow' ? 1 - 0.5 * gesture.weight : 1) * (1 - music.weight);
  const sway = moving ? Math.sin(time * 0.85) : 0;
  pose('spine', 0, 0, sway * 0.03 * idleScale);
  pose('chest', moving ? Math.sin(time * 1.8) * 0.018 * idleScale : 0, 0, 0);
  pose('neck');
  pose(
    'head',
    moving ? ((thinking ? 0.055 : 0) + Math.sin(time * 0.7) * 0.045) * idleScale : 0,
    moving ? Math.sin(time * 0.45) * 0.075 * idleScale : 0,
    moving ? sway * 0.035 * idleScale : 0,
  );
  const liveIdle = poseFrame.captureIdle();
  pose('leftShoulder');
  pose('rightShoulder');
  applyArmPose(bones, gesture?.kind === 'wave' ? gesture.age : null, gesture?.side, intensity);
  applyGesturePose(bones, gesture, intensity);
  applyMusicPose(bones, music.rotations);
  musicStatus(music.reason);
  musicLegs.applyRoot(music.lowerBody);
  if (gesture && bones.hips)
    bones.hips.position.y += ((gesture.heightOffsetCm ?? 0) / 100) * gesture.weight;
  poseFrame.convertToModelAxes(vrm.meta.metaVersion);
  // Solve the moving dance base before blending in authored legs. Solving after
  // playback would overwrite the clip's legs and prevent a full-body crossfade.
  if (musicClip) musicLegs.solve(music.lowerBody);
  const imported = importedMotion.playing || stateMotion.playing;
  stateMotion.apply(now / 1000, liveIdle);
  importedMotion.apply(now / 1000, musicClip ? null : liveIdle, musicClip);
  gaze.update({
    vrm,
    bones,
    camera,
    enabled: el('avatarLookAt').checked,
    gesture,
    imported,
    dance: music.gaze,
    dt,
  });
  // Let standalone clips follow fast keyframes with less inter-frame lag.
  const smoothingRate = importedMotion.playing && !musicClip ? 24 : 14;
  const blend = 1 - Math.exp(-dt * smoothingRate * (music.rate || 1));
  if (!stateMotion.playing) poseFrame.blend(blend);
  if (!musicClip) musicLegs.solve(music.lowerBody);
  // Music clips already crossfade against the live dance through their envelope.
  // Keep one source so the common transition does not freeze it for another ramp.
  const motionSource =
    importedMotion.playing && !musicClip
      ? `clip:${importedMotion.start}`
      : stateMotion.playing
        ? `state:${stateMotion.start}`
        : gesture
          ? gestures.current
          : demo.startTime !== null
            ? `test:${demo.startTime}`
            : music.rotations
              ? 'music'
              : 'idle';
  if (stateMotion.playing) {
    poseFrame.source = motionSource;
    poseFrame.transitionAt = null;
  } else poseFrame.transition(motionSource, now / 1000);
  const conversational =
    (!!remarkGesture && gestures.current === remarkGesture) ||
    ['speaking', 'thinking', 'wake', 'question-input-completed', 'stop'].includes(
      importedMotion.playing ? importedOrigin : automation?.origin,
    );
  const animationDuration = !conversational
    ? importedMotion.playing
      ? importedMotion.duration
      : demo.startTime !== null
        ? 6.8
        : gesture && gestures.current
          ? (gestures.current.framingDuration ??=
              gestureDuration(gesture.kind) * (gesture.remaining ?? 1))
          : 0
    : 0;
  const commandActivity =
    dance.enabled ||
    (importedMotion.playing && importedOrigin === 'idle') ||
    (!!window.HlasReactions?.activeEvent &&
      !['speaking', 'thinking', 'wake', 'question-input-completed', 'stop', 'idle'].includes(
        window.HlasReactions.activeEvent,
      ));
  const answerActive =
    thinking || ((speechBusy || playing) && !remarkSpeech && !(reactionSpeech && commandActivity));
  cameraState?.updateAutomatic(now / 1000, {
    dancing: dance.enabled,
    animationDuration,
    animationKey: importedMotion.playing
      ? 'clip:' + importedMotion.start
      : demo.startTime !== null
        ? 'test:' + demo.startTime
        : gestures.current,
    minAnimationSeconds: window.HlasSettings?.get?.('avatarAutoMinDuration') ?? 4,
    answerActive,
    conversation:
      answerActive ||
      manualAudioBusy ||
      (!!window.HlasListener?.conversationActive && !commandActivity),
  });
  vrm.update(dt);
  const settings = window.HlasSettings;
  const viewCamera = headView.update(
    camera,
    controls.target,
    now,
    dt,
    settings?.get?.('cameraHeadTurnStrength') ?? 0,
    settings?.get?.('cameraPixyInvertX'),
    settings?.get?.('cameraPixyInvertY'),
  );
  shadows?.updateDirection(viewCamera);
  const desktopSurfaces = window.HlasDesktop?.companion
    ? [ground?.floor, ground?.pedestal, ground?.custom, shadows?.floor]
        .filter(Boolean)
        .map((object) => [object, object.visible])
    : [];
  for (const [object] of desktopSurfaces) object.visible = false;
  try {
    renderer.render(scene, viewCamera);
  } finally {
    for (const [object, wasVisible] of desktopSurfaces) object.visible = wasVisible;
  }
  const orbit = window.HlasProjectOrbit;
  if (orbit?.active) {
    updateOrbitFraming(viewCamera);
    orbitHeadBone.localToWorld(orbitHeadWorld.copy(orbitHeadLocal)).sub(orbitHeadRest);
    orbitHead.offset[0] = orbitHeadWorld.x / orbitUnit;
    orbitHead.offset[1] = -orbitHeadWorld.y / orbitUnit;
    orbitHead.offset[2] = orbitHeadWorld.z / orbitUnit;
    orbit.paint(
      'avatar',
      viewWidth,
      viewHeight,
      orbitRevision,
      (point) => projectOrbitVertex(point, viewCamera),
      orbitHead,
    );
  }
  const state = playing
    ? 'I am speaking'
    : thinking
      ? 'Preparing response'
      : listening
        ? 'Listening is on'
        : 'I am here';
  const stateText =
    state + (lastPick ? ' · Double-click: ' + (window.HlasI18n?.t(lastPick) || lastPick) : '');
  const translatedState = window.HlasI18n?.t(stateText) || stateText;
  if (el('avatarState').textContent !== translatedState)
    el('avatarState').textContent = translatedState;
}
function syncAvatarType() {
  stage.dataset.avatarRenderer = systemAvatar ? 'jarvis' : 'vrm';
  el('jarvisSettingsFields').hidden = !systemAvatar;
  el('avatarStatus').hidden = systemAvatar;
  el('avatarCanvas').hidden = systemAvatar || !el('avatarEnabled').checked;
  for (const id of [
    'avatarView',
    'avatarAutoMinDuration',
    'avatarLightingStyle',
    'avatarLightingBrightness',
    'avatarShadows',
    'avatarShadowContrast',
    'avatarLookAt',
    'avatarEmotions',
    'avatarGround',
    'avatarGroundColor',
    'avatarGroundModel',
    'avatarIdle',
    'avatarAnimationMenuButton',
    'avatarResetPosition',
  ]) {
    const node = el(id);
    if (node) node.disabled = systemAvatar;
  }
  for (const button of document.querySelectorAll('#avatarAnimationMenu button'))
    button.disabled = systemAvatar;
  if (controls)
    controls.enabled =
      !systemAvatar && !(window.HlasDesktop?.companion && window.HlasDesktop.clickThrough);
}
async function ensureGraphics() {
  graphicsPromise ||= initGraphics().catch((error) => {
    graphicsPromise = null;
    throw error;
  });
  return graphicsPromise;
}
async function loadModel(url, item) {
  if (item.renderer === 'jarvis') {
    await cameraState?.flush();
    window.HlasAvatarReactions?.stop();
    stateAnimation?.reset();
    if (vrm) {
      vrm.scene.removeFromParent();
      VRMUtils.deepDispose(vrm.scene);
      vrm = null;
    }
    shadows?.setModel(null);
    systemAvatar = true;
    failed = false;
    lastPick = '';
    resourceSnapshot = null;
    vrmaUI?.setReady(false);
    window.HlasJarvis.setActive(true);
    syncAvatarType();
    for (const button of document.querySelectorAll('[data-avatar-action]')) button.disabled = true;
    renderLoop.wake();
    return;
  }
  await ensureGraphics();
  resourceSnapshot = null;
  status('Loading avatar model…');
  let candidateScene = null;
  try {
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));
    const gltf = await loader.loadAsync(url);
    candidateScene = gltf.scene;
    const candidate = gltf.userData.vrm;
    if (!candidate) throw new Error('The model does not contain a VRM humanoid.');
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    VRMUtils.rotateVRM0(candidate);
    const nextBones = {};
    for (const [name, { node }] of Object.entries(candidate.humanoid.normalizedHumanBones))
      if (!['leftEye', 'rightEye', 'jaw'].includes(name)) nextBones[name] = node;
    if (!nextBones.hips || !nextBones.head)
      throw new Error('The model has no valid humanoid skeleton.');
    candidate.scene.traverse((o) => {
      o.frustumCulled = false;
    });
    const { height, offset, ignoredMeshes } = avatarPlacement(candidate);
    if (ignoredMeshes.length)
      console.warn('Detached avatar meshes excluded from automatic framing:', ignoredMeshes);
    candidate.scene.position.add(offset);
    candidate.scene.updateMatrixWorld(true);
    const nextPortraitFrame = measureAvatarPortrait(candidate, { ignoredMeshes });
    await cameraState.flush();
    cameraState.prepareSwitch();
    const old = vrm;
    if (old) old.scene.removeFromParent();
    stateAnimation?.reset();
    vrm = candidate;
    lastPick = '';
    gaze.reset();
    dance.pause();
    musicTurnRoot.rotation.y = 0;
    scene.add(musicTurnRoot);
    musicTurnRoot.add(vrm.scene);
    candidateScene = null;
    shadows.setModel(vrm.scene);
    ground.setHeight(height);
    applyLighting();
    for (const name of Object.keys(bones)) delete bones[name];
    Object.assign(bones, nextBones);
    poseFrame.bind(bones);
    for (const name of Object.keys(restPositions)) delete restPositions[name];
    for (const [name, bone] of Object.entries(bones)) restPositions[name] = bone.position.clone();
    musicLegs.bind(bones, candidate.meta?.metaVersion === '0' ? -1 : 1);
    automation?.cancel();
    importedMotion.clear();
    vrmaUI?.setReady(true);
    modelHeight = height;
    portraitFrame = nextPortraitFrame;
    orbitHeadBone = candidate.humanoid.getRawBoneNode('head') ?? bones.head;
    if (portraitFrame) orbitHeadRest.copy(portraitFrame.focus);
    else {
      orbitHeadBone.getWorldPosition(orbitHeadRest);
      orbitHeadRest.y += height * 0.04;
    }
    orbitHeadBone.worldToLocal(orbitHeadLocal.copy(orbitHeadRest));
    frameOrbit();
    demo.clear();
    gestures.clear();
    mouth = 0;
    failed = false;
    camera.far = Math.max(30, height * 20);
    camera.updateProjectionMatrix();
    cameraState.activate(item.id, item.camera);
    resize();
    if (old) VRMUtils.deepDispose(old.scene);
    for (const id of [
      'avatarAnimationMenuButton',
      'avatarWave',
      'avatarNod',
      'avatarShake',
      'avatarThink',
      'avatarExplain',
      'avatarShrug',
      'avatarExplainBoth',
      'avatarBow',
      'avatarWelcome',
      'avatarAmused',
      'avatarCurious',
      'avatarReset',
      'avatarTest',
      'avatarResetPosition',
    ])
      el(id).disabled = false;
    for (const button of document.querySelectorAll('[data-avatar-action]')) button.disabled = false;
    systemAvatar = false;
    window.HlasJarvis.setActive(false);
    syncAvatarType();
    manualUntil = 0;
    status('The avatar is ready. Try gestures, expressions or a voice sample.');
    renderLoop.wake();
  } catch (error) {
    if (candidateScene) VRMUtils.deepDispose(candidateScene);
    status(
      'Could not load the new model. ' +
        (vrm ? 'The previous avatar remains active. ' : '') +
        error.message,
      true,
    );
    throw error;
  }
}
async function initGraphics() {
  renderer = new THREE.WebGLRenderer({
    canvas: el('avatarCanvas'),
    antialias: true,
    alpha: true,
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(28, 1, 0.01, 30);
  lighting = new AvatarLighting(scene);
  shadows = new AvatarShadows(scene, renderer, window.HlasSettings.get('avatarShadowQuality'));
  ground = new AvatarGround(scene, window.HlasSettings.get('avatarGroundAppearance'));
  const updateGround = () => {
    ground.setMode(el('avatarGround').value);
    const visible = ground.pedestal.visible || ground.floor.visible || ground.custom?.visible;
    shadows.floor.visible = !!(!visible && shadows.enabled && shadows.key && shadows.bounds);
    renderLoop.wake();
  };
  groundUI = new AvatarGroundUI({ document, fetch, ground, update: updateGround });
  ground.setColor(el('avatarGroundColor').value);
  applyLighting = () => {
    lighting.apply(
      window.HlasSettings.get('avatarLightingProfiles'),
      el('avatarLightingStyle').value,
      Number(el('avatarLightingBrightness').value),
    );
    const side = el('avatarShadows').value;
    shadows.apply(lighting, side !== 'none', Number(el('avatarShadowContrast').value), side);
    shadows.updateDirection(camera);
    updateGround();
  };
  applyLighting();
  el('avatarLightingStyle').addEventListener('change', applyLighting);
  el('avatarShadows').addEventListener('change', applyLighting);
  el('avatarLightingBrightness').addEventListener('input', () => {
    lighting.setBrightness(Number(el('avatarLightingBrightness').value));
    renderLoop.wake();
  });
  el('avatarShadowContrast').addEventListener('input', () => {
    shadows.setStrength(Number(el('avatarShadowContrast').value));
    renderLoop.wake();
  });
  const releaseShiftGuard = blockShiftLeftDrag(renderer.domElement);
  window.addEventListener('beforeunload', releaseShiftGuard, { once: true });
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.maxPolarAngle = Math.PI * 0.72;
  cameraState = new AvatarCamera({
    camera,
    controls,
    view: () => (window.HlasDesktop?.companion ? 'body' : el('avatarView').value),
    frame: frameCamera,
    notify: (text, error) => window.HlasSettings?.notify(text, error),
    persist: async (pose) => {
      const response = await fetch('/api/avatars/view', {
        method: 'POST',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          'X-Local-Token': window.HlasSettings.csrf,
        },
        body: JSON.stringify({ camera: pose }),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Save failed.');
    },
  });
  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver(
    (entries) => {
      visible = entries[0].isIntersecting;
      renderLoop.wake();
    },
    { rootMargin: '0px' },
  ).observe(stage);
  renderLoop.start();
  await groundUI.start();
}
async function init() {
  try {
    await new AvatarLibraryUI({ document, fetch, loadModel }).start();
  } catch (error) {
    failed = true;
    el('avatarState').textContent = 'Avatar is unavailable';
    status(
      `Could not load the avatar library or model: ${error.message} Check the server and reload the page. Voice remains available.`,
      true,
    );
  }
}

{
  const picker = new AvatarPicker();
  window.HlasAvatarDesktopHit = (x, y) =>
    systemAvatar
      ? window.HlasJarvis.hitTest(x, y)
      : active() &&
        vrm &&
        picker.pick(x, y, el('avatarCanvas'), vrm, headView.view ?? camera)?.part !== 'outside';
  const disposePicking = bindAvatarDoubleClick(el('avatarCanvas'), {
    window,
    pick: (x, y) =>
      vrm && el('avatarEnabled').checked
        ? picker.pick(x, y, el('avatarCanvas'), vrm, headView.view ?? camera)
        : null,
    show: (result) => {
      if (result) {
        lastPick = result.label;
        el('avatarState').textContent = 'Double-click: ' + lastPick;
        window.dispatchEvent(new CustomEvent('hlas:avatar-double-click', { detail: result }));
      }
    },
  });
  window.addEventListener('beforeunload', disposePicking);
  const disposeJarvisPicking = bindAvatarDoubleClick(el('jarvisAvatar'), {
    window,
    pick: (x, y) =>
      systemAvatar && el('avatarEnabled').checked
        ? { part: window.HlasJarvis.hitTest(x, y) ? 'any' : 'outside', label: 'Jarvis' }
        : null,
    show: (result) => {
      if (result)
        window.dispatchEvent(new CustomEvent('hlas:avatar-double-click', { detail: result }));
    },
  });
  window.addEventListener('beforeunload', disposeJarvisPicking);
}
for (const button of document.querySelectorAll('[data-avatar-action]'))
  button.onclick = () => el(button.dataset.avatarAction).click();
el('avatarView').onchange = () => cameraState?.changeView();
let desktopCompanion = false;
window.addEventListener('hlas:desktop-mode', () => {
  const companion = !!window.HlasDesktop?.companion;
  if (controls) controls.enabled = !systemAvatar && !(companion && window.HlasDesktop.clickThrough);
  if (companion !== desktopCompanion) cameraState?.changeView();
  desktopCompanion = companion;
  renderLoop.wake();
});
el('avatarResetPosition').onclick = () => cameraState?.reset();
el('jarvisResetPosition').onclick = () => window.HlasJarvis.reset();
const manual = (kind, label) => {
  resourceSnapshot = null;
  window.HlasReactions?.cancel();
  if (!el('avatarEnabled').checked) {
    status('Enable the avatar display before testing.');
    return;
  }
  emojiMotion = false;
  automation?.cancel();
  demo.clear();
  gestures.clear();
  importedMotion.clear();
  manualUntil = gestureTime() + 5;
  if (kind) gestures.request(kind, gestureTime());
  status(label);
};
for (const [id, kind, label] of [
  ['avatarWave', 'wake', 'Test: right-hand wave with a smile.'],
  ['avatarNod', 'nod', 'Test: nod.'],
  ['avatarShake', 'shake', 'Test: head shake.'],
  ['avatarThink', 'think', 'Test: thinking.'],
  ['avatarExplain', 'explain', 'Test: explaining gesture.'],
  ['avatarShrug', 'shrug', 'Test: shrug with palms up.'],
  ['avatarExplainBoth', 'explainBoth', 'Test: explaining with both hands.'],
  ['avatarBow', 'bow', 'Test: bow.'],
  ['avatarWelcome', 'welcome', 'Test: welcome with a smile and open arms.'],
  ['avatarAmused', 'amused', 'Test: amusement with a smile and shoulder motion.'],
  ['avatarCurious', 'curious', 'Test: curiosity with a forward lean and head tilt.'],
  ['avatarReset', null, 'Returning to idle pose.'],
])
  el(id).onclick = () => manual(kind, label);
el('avatarTest').onclick = () => {
  resourceSnapshot = null;
  window.HlasReactions?.cancel();
  if (!el('avatarEnabled').checked) {
    status('Enable the avatar display before testing.');
    return;
  }
  automation?.cancel();
  importedMotion.clear();
  gestures.clear();
  demo.start(gestureTime(), gestures);
  status('Testing: right hand with smile → left hand → nod.');
};
el('avatarEnabled').onchange = () => {
  resourceSnapshot = null;
  if (!el('avatarEnabled').checked) {
    demo.clear();
    window.HlasAvatarReactions.stop();
    emojiPending = false;
    emojiMotion = false;
  }
  el('avatarCanvas').hidden = systemAvatar || !el('avatarEnabled').checked;
  el('avatarState').textContent = el('avatarEnabled').checked ? 'I am here' : 'Avatar is disabled';
  renderLoop.wake();
};
el('avatarCanvas').hidden = systemAvatar || !el('avatarEnabled').checked;
el('avatarCanvas').addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  if (resourceContextLost) return;
  failed = true;
  status('The graphics context was lost. Reload the page to restore the avatar.', true);
});
el('avatarCanvas').addEventListener('webglcontextrestored', () => {
  if (!resourceContextLost) return;
  resourceContextLost = false;
  if (window.HlasResources?.active) {
    resourceContextLost = true;
    renderer.forceContextLoss();
    return;
  }
  renderLoop.wake();
});
window.addEventListener('pagehide', () => cameraState?.flush());
window.addEventListener('beforeunload', () => {
  renderLoop.stop();
  cameraState?.flush();
  controls?.dispose();
  stateAnimation?.reset();
  if (vrm) VRMUtils.deepDispose(vrm.scene);
  shadows?.dispose();
  groundUI?.dispose();
  ground?.dispose();
  renderer?.dispose();
});
vrmaUI = new VRMAUI({
  document,
  fetch,
  exportGesture: (kind) =>
    exportGestureVRMA(vrm, kind, systemGestureIntensity(vrmaUI?.systemItems || [], { kind })),
  loadAnimation: loadVRMA,
  prepareUpload: (data, filename) => prepareVRMAUpload(data, vrm, filename),
  estimateBpm: estimateVRMABpm,
  playSystem: (item, options = {}) => {
    if (!vrm || !el('avatarEnabled').checked) throw Error('Nejprve zapni avatara.');
    if (options.origin !== 'emoji') emojiMotion = false;
    manualPlayback =
      !options.automatic && !options.reaction && (item.rules.repeatCount ?? 1) > 1 ? item.id : null;
    if (!options.automatic) {
      automation?.cancel();
      automation?.notePlayed(item, gestureTime());
    }
    demo.clear();
    importedMotion.clear();
    gestures.clear();
    gestures.request(
      item.kind,
      gestureTime(),
      item.rules.repeatCount ?? 1,
      item.rules.heightOffsetCm ?? 0,
    );
    manualUntil = options.automatic
      ? 0
      : gestureTime() + item.duration * (item.rules.repeatCount ?? 1) + 0.5;
  },
  playAnimation: (animation, options = {}) => {
    if (!vrm || !el('avatarEnabled').checked) throw Error('Nejprve zapni avatara.');
    if (options.origin !== 'emoji') emojiMotion = false;
    manualPlayback =
      !options.automatic && !options.reaction && (options.item?.rules?.repeatCount ?? 1) > 1
        ? options.item.id
        : null;
    demo.clear();
    gestures.clear();
    if (!options.automatic) {
      automation?.cancel();
      if (options.item) automation?.notePlayed(options.item, gestureTime());
    }
    const repeats = options.item?.rules?.repeatCount ?? 1,
      now = gestureTime();
    let start = now,
      rate = 1;
    if (options.origin === 'music') {
      const tempo = dance.tempoMemory.read(now),
        phase = ((tempo.phase % 1) + 1) % 1;
      rate =
        (tempo.bpm / options.item.rules.danceBpm) * (dance.effectiveRhythm === 'half' ? 0.5 : 1);
      if (Number.isFinite(phase) && phase > 0.04) start += ((1 - phase) * 60) / tempo.bpm;
    }
    importedMotion.play(
      animation,
      vrm,
      start,
      repeats,
      options.item?.rules?.heightOffsetCm ?? 0,
      rate,
    );
    importedOrigin = options.origin || 'manual';
    if (options.origin === 'music') automation.lastPlayed.set(options.item.id, start);
    manualUntil = options.automatic ? 0 : now + animation.duration * repeats + 0.5;
  },
  stopAnimation: (smooth = false) => {
    resourceSnapshot = null;
    manualPlayback = null;
    automation?.cancel();
    manualUntil = 0;
    if (smooth) importedMotion.stop(gestureTime());
    else importedMotion.clear();
  },
});
stateAnimation = new StateAnimation({
  state: () => window.HlasStates?.active,
  allowed: () =>
    !!vrm &&
    active() &&
    vrmaUI.ready &&
    !vrmaUI.busy &&
    !window.HlasReactions?.busy &&
    !thinking &&
    !speechBusy &&
    !microphoneBusy &&
    !manualAudioBusy &&
    !dance.enabled &&
    !importedMotion.playing &&
    !gestures.sample(gestureTime()) &&
    demo.startTime === null &&
    gestureTime() >= manualUntil,
  play: async (id, valid, phase) => {
    const item = vrmaUI.findItem(id);
    if (!item) {
      status('State animation is unavailable: ' + id, true);
      return false;
    }
    try {
      let animation;
      if (item.system)
        animation = await loadVRMA(exportGestureVRMA(vrm, item.kind, item.rules.intensity ?? 1));
      else {
        animation = vrmaUI.cache.get(id);
        if (!animation) {
          animation = await loadVRMA(await vrmaUI.buffer(item.url));
          vrmaUI.cache.set(id, animation);
        }
      }
      if (!valid()) return false;
      stateMotion.playState(animation, vrm, gestureTime(), phase, item.rules.heightOffsetCm ?? 0);
      return { duration: animation.duration };
    } catch (error) {
      status('Playback failed: ' + error.message, true);
      return false;
    }
  },
  transition: (duration) => stateMotion.returnToIdle(gestureTime(), duration),
  stop: () => {
    stateMotion.clear();
  },
});
window.addEventListener('hlas:companion-state', () => {
  stateAnimation.tick();
  if (window.HlasStates?.active?.disableIdle) {
    automation?.activity();
    if (window.HlasReactions?.activeEvent === 'idle') window.HlasReactions.cancel();
  }
});
window.addEventListener('hlas:local-commands-changed', () => stateAnimation.reset());
automation = new AnimationAutomation({
  items: (event) =>
    window.HlasReactions?.animationItems([...vrmaUI.systemItems, ...vrmaUI.items], event) || [],
  state: () => ({
    active: !!vrm && active(),
    occupied: importedMotion.playing || !!gestures.sample(gestureTime()) || demo.startTime !== null,
    manual: gestureTime() < manualUntil,
    dancing: dance.enabled,
    musicAnalyzing: dance.running,
    thinking,
    speaking: !player.paused && !player.ended,
    speechBusy,
    reaction: !!window.HlasReactions?.busy,
    microphone: microphoneBusy || manualAudioBusy,
    uiBusy: vrmaUI.busy,
    editing: !!document.activeElement?.closest('.vrma-rules'),
    enabled: el('avatarRandomIdle').checked,
    disableIdle: !!window.HlasStates?.active?.disableIdle,
    min: Number(el('avatarIdleMin').value),
    max: Number(el('avatarIdleMax').value),
  }),
  play: (item, options) => {
    const definition = window.HlasReactions?.definition(options.origin);
    if (!definition) return false;
    window.HlasReactions.run(options.origin, {
      definition: {
        ...definition,
        animations: definition.selection === 'sequence' ? definition.animations : [item.id],
      },
      automatic: true,
      valid: () => el('avatarRandomIdle').checked && active(),
    });
    return true;
  },
  stop: () => {
    importedMotion.clear();
    gestures.clear();
  },
});
musicAnimations = new MusicAnimations({
  items: () => window.HlasReactions?.animationItems(vrmaUI.items, 'music-dance') || [],
  lastPlayed: automation.lastPlayed,
  state: () => {
    const now = gestureTime(),
      tempo = dance.tempoMemory.read(now),
      playerActive = !player.paused && !player.ended && player.readyState >= 2,
      ownMusicReaction = window.HlasReactions?.activeEvent === 'music-dance';
    const tolerance = el('musicBpmTolerance'),
      toleranceValue = tolerance.validity.valid
        ? Number(tolerance.value)
        : (window.HlasSettings?.get?.('musicBpmTolerance') ?? 10);
    return {
      enabled: dance.enabled && !!vrm && active(),
      bpm: tempo.bpm,
      confidence: tempo.confidence,
      phase: tempo.phase,
      quiet: tempo.quiet || now - dance.received > 0.65,
      blocked:
        !!gestures.sample(now) ||
        demo.startTime !== null ||
        now < manualUntil ||
        thinking ||
        (speechBusy && !ownMusicReaction) ||
        (playerActive && !ownMusicReaction) ||
        manualAudioBusy ||
        vrmaUI.busy ||
        (importedMotion.playing && importedOrigin !== 'music') ||
        !!document.activeElement?.closest('.vrma-rules'),
      playing: importedMotion.playing && importedOrigin === 'music',
      rhythm: dance.effectiveRhythm,
      tolerance: toleranceValue,
      min: Number(el('avatarIdleMin').value),
      max: Number(el('avatarIdleMax').value),
    };
  },
  play: (item) => {
    const definition = window.HlasReactions?.definition('music-dance');
    if (!definition) return false;
    const generation = musicAnimations.generation,
      projected = window.HlasReactions.animationItems(vrmaUI.items, 'music-dance');
    const ids =
      definition.selection === 'sequence'
        ? definition.animations.filter((id) => {
            const candidate = projected.find((item) => item.id === id);
            return candidate && musicAnimations.matches(candidate, musicAnimations.state());
          })
        : [item.id];
    window.HlasReactions.run('music-dance', {
      definition: { ...definition, animations: ids },
      automatic: true,
      origin: 'music',
      valid: () => generation === musicAnimations.generation && dance.enabled && active(),
    });
    return true;
  },
  stop: () => {
    if (importedOrigin !== 'music') return;
    const now = gestureTime(),
      priority =
        thinking ||
        speechBusy ||
        manualAudioBusy ||
        !!gestures.sample(now) ||
        demo.startTime !== null ||
        now < manualUntil ||
        (!player.paused && !player.ended);
    if (active() && !priority) importedMotion.stop(now, dance.enabled ? 1 : dance.timing.release);
    else importedMotion.clear();
  },
});
const commandItems = () =>
  window.HlasReactions?.library
    .filter(
      (item) =>
        item.enabled &&
        window.HlasWorkPopup?.commandAvailable(item.event) !== false &&
        !['knowledge-changed', 'reminder-created', 'reminder-cancelled', 'reminder-fired'].includes(
          item.event,
        ),
    )
    .map((item) => ({
      ...item,
      name: window.HlasReactions.label(item),
      rules: {
        commands: item.phrases[el('communicationLanguage').value].map(
          (text) => window.HlasMessageFormat?.format(text) ?? text,
        ),
        events: [],
      },
    })) || [];
async function playEventAnimations(ids, valid = () => true, options = {}) {
  if (!Array.isArray(ids)) throw Error('Event animations must be an array.');
  if (systemAvatar) return true;
  for (let index = 0; index < ids.length; index++) {
    if (!valid()) return;
    if (!el('avatarEnabled').checked) return true;
    // Hidden motion is optional; voice reactions must not turn into rejection speech.
    if (!visible || document.hidden || window.HlasResources?.active) return true;
    const item = vrmaUI.findItem(ids[index]);
    if (!item) throw Error('The reaction animation is unavailable.');
    if (!active() || !vrmaUI.ready || vrmaUI.busy)
      throw Object.assign(Error('The avatar is not available for this request.'), {
        kind: 'rejection',
      });
    const ok = await vrmaUI.play(item, { ...options, valid, reaction: true });
    if (!el('avatarEnabled').checked || !visible || document.hidden) return true;
    if (!ok && valid()) throw Error('Unable to play the event animation.');
    const deadline = gestureTime() + item.duration * (item.rules.repeatCount ?? 1);
    while (valid() && active() && gestureTime() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return true;
}
window.HlasAvatarReactions = {
  playList: playEventAnimations,
  items: () => [...vrmaUI.systemItems, ...vrmaUI.items],
  play: (animations, valid) => playEventAnimations(animations, valid),
  playEvent: (event, animations, valid) =>
    playEventAnimations(animations, valid, { origin: event }),
  stop({ preserveMusic = !!window.HlasReactions?.preservingMusic } = {}) {
    // Listener shutdown also cancels reactions while entering resource saving.
    if (!resourcePaused) resourceSnapshot = null;
    vrmaUI?.cancelPendingPlayback();
    automation?.cancel();
    manualUntil = 0;
    gestures.clear();
    demo.clear();
    if (!preserveMusic || importedOrigin !== 'music') importedMotion.clear();
  },
  preview(item, animations, valid) {
    return playEventAnimations(animations, valid, { origin: item.event });
  },
};
window.addEventListener('hlas:command-catalog', (event) => {
  event.detail.items.push(...commandItems());
  event.detail.ready = true;
});
window.addEventListener('hlas:avatar-double-click', (event) => {
  const definition = window.HlasReactions?.click(event.detail.part);
  if (definition) window.HlasReactions.request(definition.event, { definition });
});
window.addEventListener('hlas:animation-vocabulary', (event) => {
  event.detail.phrases.push(
    ...new Set(commandItems().flatMap((item) => item.rules?.commands || [])),
  );
});
window.addEventListener('hlas:animation-command', (event) => {
  const definition = window.HlasReactions?.match(event.detail.text, {
    allowSimilar: !!event.detail.allowSimilar,
    peek: !!event.detail.probe,
  });
  if (!definition) return;
  event.preventDefault();
  event.detail.status = 'Event: ' + window.HlasReactions.label(definition) + '.';
  if (!event.detail.probe) window.HlasReactions.request(definition.event, { definition });
});
vrmaUI.start();
window.HlasAvatarReady = init();
