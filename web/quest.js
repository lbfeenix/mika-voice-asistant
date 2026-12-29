import { HeadsetAudio } from './quest-audio.mjs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { avatarPlacement, prepareAvatarRig } from './avatar-placement.mjs';
import { applyArmPose } from './avatar-pose.mjs';
import { QuestConnection, QuestVoice } from './quest-voice.mjs';
import { QuestAvatar } from './quest-avatar.mjs';
import { QuestControls, handleRadius, rimTolerance } from './quest-controls.mjs';
import { QuestTouch } from './quest-touch.mjs';
import { QuestRoom } from './quest-room.mjs';
import { statusPanel } from './quest-panel.mjs';

const form = document.querySelector('form');
const code = document.querySelector('#code');
const button = form.querySelector('button');
const message = document.querySelector('[role="status"]');
let activePanel;

function status(text) {
  message.textContent = window.HlasI18n.t(text);
  activePanel?.show(message.textContent);
}

async function loadAvatar(connection, signal) {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  const gltf = await loader.parseAsync(
    await connection.request('/avatar', null, 60000, signal),
    '',
  );
  try {
    const { vrm, bones } = prepareAvatarRig(gltf);
    applyArmPose(bones);
    vrm.update(0);
    const { offset } = avatarPlacement(vrm);
    vrm.scene.position.add(offset);
    return { vrm, bones };
  } catch (error) {
    VRMUtils.deepDispose(gltf.scene);
    throw error;
  }
}

async function enterRoom(avatar, voice) {
  const session = await navigator.xr.requestSession('immersive-ar', {
    requiredFeatures: ['local-floor'],
    optionalFeatures: ['hand-tracking'],
  });
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  } catch (error) {
    await session.end();
    throw error;
  }
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 30);
  const key = new THREE.DirectionalLight(0xfff4e3, 1.8);
  key.position.set(1, 2, 2);
  const panel = statusPanel(document.createElement('canvas'));
  activePanel = panel;
  camera.add(panel);
  const { root, motion } = avatar;
  voice.motion = motion;
  // A system overlay can take focus while the dancer is still visible in the room.
  const room = new QuestRoom(
    voice,
    () => root.visible && session.visibilityState !== 'hidden',
    () => session.visibilityState === 'visible',
  );
  let avatarNotice = '';
  root.visible = false;
  scene.add(camera, root, key, new THREE.HemisphereLight(0xffffff, 0xaaaacc, 1.8));
  let space;
  let lastTime = 0;
  const touch = new QuestTouch();
  const interact = (part) => room.interact(part);
  const controls = new QuestControls(avatar, voice, interact, (text) => {
    if (text) status(text);
    else panel.show('');
  });
  const viewer = controls.viewer;

  function floorRing(radius, color, halfWidth = 0.015) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(radius - halfWidth, radius + halfWidth, 48),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }),
    );
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  }

  const markers = {
    placement: floorRing(0.17, 0xb8ed93),
    handle: floorRing(handleRadius, 0x65dfff, rimTolerance),
    dot: new THREE.Mesh(
      new THREE.SphereGeometry(0.014, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xffff99 }),
    ),
    beam: new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -6)]),
      new THREE.LineBasicMaterial({ color: 0xb8ed93, transparent: true, opacity: 0.65 }),
    ),
  };
  for (const mesh of Object.values(markers)) {
    mesh.visible = false;
    scene.add(mesh);
  }

  session.addEventListener('selectstart', ({ frame, inputSource, timeStamp }) => {
    if (session.visibilityState !== 'visible') return;
    controls.begin(frame, space, inputSource, timeStamp);
  });
  session.addEventListener('selectend', ({ inputSource, timeStamp }) => {
    const lost =
      session.visibilityState !== 'visible' ||
      !Array.from(session.inputSources).includes(inputSource);
    controls.end(inputSource, timeStamp, lost);
  });
  session.addEventListener('visibilitychange', () => {
    if (session.visibilityState !== 'visible') {
      touch.reset();
      controls.cancel();
      if (voice.activity) voice.interrupt();
    }
  });
  session.addEventListener('inputsourceschange', (event) => {
    if (event.removed.includes(controls.active?.source)) controls.cancel();
  });
  session.addEventListener(
    'end',
    () => {
      controls.cancel();
      motion.endSession();
      activePanel = null;
      currentVoice = null;
      voice.close();
      renderer.setAnimationLoop(null);
      root.removeFromParent();
      for (const mesh of [...Object.values(markers), panel]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      panel.material.map.dispose();
      renderer.dispose();
      button.disabled = false;
      status('Mixed reality ended.');
    },
    { once: true },
  );
  try {
    await Promise.all([voice.prepare(), renderer.xr.setSession(session)]);
    room.start();
    space = renderer.xr.getReferenceSpace();
    avatar.watch(connection, voice.lifetime.signal, (text) => {
      if (text && text !== avatarNotice) panel.show(window.HlasI18n.t(text));
      avatarNotice = text;
    });
    status('Aim with your right hand and pinch or press the trigger.');
    renderer.setAnimationLoop((time, frame) => {
      if (!frame) return;
      const elapsed = time / 1000;
      const dt = Math.min(0.05, elapsed - lastTime);
      lastTime = elapsed;
      const pose = frame.getViewerPose(space);
      if (!pose) {
        controls.cancel();
        touch.reset();
        return;
      }
      viewer.copy(pose.transform.position);
      camera.position.copy(viewer);
      camera.quaternion.copy(pose.transform.orientation);
      if (session.visibilityState === 'visible') {
        controls.update(frame, space, session.inputSources, markers);
      } else {
        for (const mesh of Object.values(markers)) mesh.visible = false;
      }
      if (root.visible) {
        const { vrm } = avatar;
        motion.update(dt, camera, voice);
        vrm.update(dt);
        if (room.ready && session.visibilityState === 'visible') {
          touch.update(
            frame,
            space,
            session.inputSources,
            motion,
            elapsed,
            interact,
            controls.samples,
            controls.active?.source,
          );
        } else touch.reset();
      }
      panel.update(voice.recording);
      renderer.render(scene, camera);
    });
  } catch (error) {
    await session.end();
    throw error;
  }
}

let connection;
let currentVoice;
const connectionStatus = document.querySelector('#connectionStatus');
const notify = (text) => {
  connectionStatus.textContent = window.HlasI18n.t(text);
  document.getElementById('talkHelp').hidden = !connection?.audio.microphone;
};

async function connect(token, language) {
  connection = new QuestConnection(token, status);
  connection.audio = new HeadsetAudio(connection, notify);
  await window.HlasI18n.ready;
  if (language) window.HlasI18n.setLanguage(language);
  code.value = '';
  code.disabled = true;
  code.hidden = true;
  form.querySelector('label').hidden = true;
  button.textContent = window.HlasI18n.t('Retry loading Mika');
  await connection.audio.poll();
  if (connection.audio.language) window.HlasI18n.setLanguage(connection.audio.language);
  // Keep the paired audio session alive if the PC has no VRM selected.
  await loadModel();
}

async function loadModel() {
  status('Loading Mika…');
  await avatar.refresh(connection);
  button.textContent = window.HlasI18n.t('Enter mixed reality');
  status('Mika is ready.');
}

const avatar = new QuestAvatar(loadAvatar);
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  button.disabled = true;
  let voice;
  try {
    connection?.audio.resume();
    if (!window.isSecureContext)
      throw new Error('Secure WebXR is required. Check the connection on the PC.');
    if (!connection) {
      const response = await fetch('/pair', { method: 'POST', body: code.value });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      try {
        localStorage.setItem('mikaHeadset', result.token);
      } catch (error) {
        console.warn('Cannot remember headset pairing.', error);
        notify('Allow site storage to remember this pairing.');
      }
      await connect(result.token, result.language);
    } else if (!avatar.vrm) {
      await loadModel();
    } else {
      if (!navigator.xr) throw Error('Secure WebXR is required. Check the connection on the PC.');
      voice = new QuestVoice(connection, status);
      currentVoice = voice;
      // WebXR requires a fresh user gesture. Prepare audio concurrently with the session.
      await enterRoom(avatar, voice);
      return;
    }
  } catch (error) {
    voice?.close();
    status(error.message);
    if (connection && !avatar.vrm) button.textContent = window.HlasI18n.t('Retry loading Mika');
  }
  button.disabled = false;
});
window.addEventListener('pagehide', () => {
  connection?.audio.close();
  currentVoice?.close();
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});
window.addEventListener('pointerdown', () => connection?.audio.resume());
let saved;
try {
  saved = localStorage.getItem('mikaHeadset');
} catch (error) {
  console.warn('Cannot read headset pairing.', error);
  notify('Allow site storage to remember this pairing.');
}
if (saved) {
  button.disabled = true;
  connect(saved)
    .catch((error) => status(error.message))
    .finally(() => {
      button.disabled = false;
    });
}
