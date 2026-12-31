import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import { QuestConnection, QuestVoice } from '../web/quest-voice.mjs';
import { AvatarPerformance } from '../web/avatar-performance.mjs';
import { systemAnimations } from '../web/avatar-system.mjs';
import { QuestMotion } from '../web/quest-motion.mjs';
import { receiveMusic } from '../web/quest-dance.mjs';
import { QuestRoom } from '../web/quest-room.mjs';
import { statusPanel } from '../web/quest-panel.mjs';
import { QuestAvatar } from '../web/quest-avatar.mjs';
import { sampleRig } from './vrma_fixture.mjs';
import { exportGestureVRMA } from '../web/avatar-vrma.mjs';
import { Object3D, Vector3, Quaternion } from 'three';
import { QuestControls } from '../web/quest-controls.mjs';
import { QuestTouch, trackedHand } from '../web/quest-touch.mjs';

function touchScene() {
  const { vrm, bones } = model();
  const joints = {};
  for (const [name, x, y] of [
    ['hips', 0, 0.9],
    ['head', 0, 1.55],
    ['neck', 0, 1.45],
    ['rightHand', -0.3, 1.45],
    ['rightMiddleProximal', -0.3, 1.54],
  ]) {
    const bone = new Object3D();
    bone.position.set(x, y, 0);
    joints[name] = bone;
  }
  vrm.humanoid.getRawBoneNode = (name) => joints[name];
  const motion = new QuestMotion(vrm, bones);
  const hand = new Map();
  const source = { hand, handedness: 'left' };
  const events = [];
  const touch = new QuestTouch();
  const frame = {
    getJointPose(position) {
      return position && { transform: { position } };
    },
  };
  function sample(time, x, y, z, raised = false) {
    motion.clock = time;
    const axis = raised ? new Vector3(0, 1, 0) : new Vector3(0, 0, -1);
    const palm = new Vector3(x, y, z);
    for (const [name, length] of [
      ['wrist', -0.06],
      ['middle-finger-phalanx-proximal', 0.04],
      ['middle-finger-tip', 0.12],
      ['index-finger-tip', 0.11],
    ])
      hand.set(name, palm.clone().addScaledVector(axis, length));
    touch.update(frame, {}, [source], motion, time, (part) => events.push(part));
  }
  return { motion, sample, events };
}

test('hand tracking ignores missing joints and requires a sustained stroke with travel', () => {
  assert.equal(trackedHand({}, new Map(), {}), null);
  const { sample, events } = touchScene();
  sample(0, -0.05, 1.74, 0);
  sample(0.05, 0.05, 1.74, 0);
  sample(0.1, 0.4, 1.74, 0);
  assert.deepEqual(events, []);
  for (let i = 0; i <= 40; i++) sample(0.2 + i * 0.05, -0.05 + Math.min(i, 5) * 0.02, 1.74, 0);
  assert.deepEqual(events, ['headStroke']);
});

test('raising a hand offers the opposite palm and contact needs an approach', () => {
  const { motion, sample, events } = touchScene();
  sample(0, -0.3, 1.5, 0.4, true);
  assert.equal(motion.gestures.current.highFive, true);
  assert.equal(motion.gestures.current.side, 'right');
  sample(0.5, -0.3, 1.5, 0.06, true);
  sample(0.55, -0.3, 1.5, 0.06, true);
  assert.deepEqual(events, []);
  sample(0.6, -0.3, 1.5, 0.16, true);
  sample(0.65, -0.3, 1.5, 0.04, true);
  assert.deepEqual(events, ['highFive']);
  assert.equal(motion.gestures.current.kind, 'nod');
  assert.equal(motion.gestures.current.touchFeedback, true);
});

function model() {
  const scene = new Object3D();
  const head = new Object3D();
  head.position.y = 1.55;
  scene.add(head);
  const humanoid = { resetNormalizedPose: () => head.quaternion.identity() };
  return { vrm: { scene, humanoid, meta: { metaVersion: '1' } }, bones: { head } };
}

test('desktop routes one formatted camera reaction and waits for the headset receipt', async () => {
  const callbacks = {};
  const timers = new Map();
  const sent = [];
  let packet;
  let interaction;
  const window = {
    HlasSettings: { csrf: 'local' },
    HlasMessageFormat: { format: (line) => line.replace('{name}', 'Ada') },
    addEventListener: (name, callback) => {
      callbacks[name] = callback;
    },
  };
  const controls = {
    communicationLanguage: { value: 'en' },
    reactionVolume: { value: '65' },
  };
  const context = {
    window,
    performance: { now: () => 0 },
    crypto,
    AbortSignal,
    console,
    document: { getElementById: (id) => controls[id] },
    setTimeout: (callback, ms) => timers.set(callback, ms),
    clearTimeout: (callback) => timers.delete(callback),
    fetch: async (path, options) => {
      assert.equal(path, '/api/quest/link');
      const body = JSON.parse(options.body);
      sent.push(body);
      const results = packet ? { [packet.id]: true } : {};
      if (body.enqueue) packet = body.enqueue;
      const part = interaction;
      interaction = null;
      return {
        ok: true,
        json: async () => ({
          interaction: part,
          active: true,
          owner: true,
          ready: true,
          id: 'room',
          source: 'pc',
          accepted: true,
          results,
        }),
      };
    },
  };
  runInNewContext(readFileSync('web/quest-link.js', 'utf8'), context);
  await new Promise(setImmediate);
  assert.equal(window.HlasQuest.available, true);
  const played = window.HlasQuest.reaction('camera', {
    id: 'welcome',
    event: 'person-present',
    enabled: true,
    text: { en: ['Hello {name}'] },
  });
  await new Promise(setImmediate);
  assert.equal(packet.lines[0], 'Hello Ada');
  assert.equal(packet.volume, 0.65);
  assert.equal(window.HlasQuest.available, false);
  assert.equal(sent[1].room, 'room');
  await [...timers.keys()].find((fn) => timers.get(fn) < 2000)();
  assert.equal(await played, true);
  assert.equal(window.HlasQuest.available, true);
  assert.equal(sent.filter((body) => body.enqueue).length, 1);
  callbacks['hlas:music-state']({ detail: { running: true, source: 'microphone' } });
  callbacks['hlas:music-features']({ detail: { features: { bpm: 120 } } });
  await [...timers.keys()].find((fn) => timers.get(fn) < 2000)();
  assert.equal(sent.at(-1).running, true);
  assert.equal(sent.at(-1).features.bpm, 120);
  context.document.hidden = true;
  context.performance.now = () => 80;
  callbacks['hlas:music-features']({ detail: { features: { bpm: 125 } } });
  callbacks['hlas:music-features']({ detail: { features: { bpm: 126 } } });
  await new Promise(setImmediate);
  assert.equal(sent.at(-1).features.bpm, 125, 'A hidden page can send beats without firing timers');
  context.performance.now = () => 160;
  callbacks['hlas:music-features']({ detail: { features: { bpm: 127 } } });
  assert.equal(sent.at(-1).features.bpm, 127);
  window.HlasReactions = {
    click(part) {
      assert.equal(part, 'headStroke');
      return { id: 'stroke', event: 'custom', enabled: true, text: { en: ['Hi'] } };
    },
  };
  await new Promise(setImmediate);
  interaction = 'headStroke';
  await [...timers.keys()].find((fn) => timers.get(fn) < 2000)();
  await new Promise(setImmediate);
  assert.equal(packet.kind, 'interaction');
  assert.equal(packet.definition, 'stroke');
  assert.equal(packet.lines[0], 'Hi');
  window.HlasAvatarSpeech = () => ({ mouth: 0.75, face: null });
  await new Promise(setImmediate);
  callbacks['hlas:speech-state']();
  await new Promise(setImmediate);
  assert.equal(sent.at(-1).speech.mouth, 0.75);
  window.HlasAvatarSpeech = () => null;
  callbacks['hlas:speech-state']();
  await new Promise(setImmediate);
  assert.equal(sent.at(-1).speech, null);
});

test('direct PCM keeps desktop lip sync active when the WebRTC speaker track is off', async () => {
  const callbacks = {};
  const sent = [];
  const audio = { speakers: false, direct: true };
  const window = {
    HlasSettings: { csrf: 'local' },
    HlasHeadset: { signal: {}, update() {} },
    HlasAvatarSpeech: () => ({ mouth: 0.9, face: null }),
    addEventListener: (name, callback) => {
      callbacks[name] = callback;
    },
  };
  const { vrm, bones } = model();
  const motion = new QuestMotion(vrm, bones);
  const voice = { motion, lifetime: new AbortController() };
  const room = new QuestRoom(voice, () => true);
  runInNewContext(readFileSync('web/quest-link.js', 'utf8'), {
    window,
    performance: { now: () => 0 },
    crypto,
    AbortSignal,
    console,
    document: { getElementById: () => null },
    setTimeout() {},
    clearTimeout() {},
    fetch: async (path, options) => {
      sent.push(JSON.parse(options.body));
      return {
        ok: true,
        json: async () => ({ active: true, owner: true, ready: true, audio, results: {} }),
      };
    },
  });
  await new Promise(setImmediate);
  assert.equal(window.HlasQuest.active, true);
  assert.equal(window.HlasQuest.available, true);
  callbacks['hlas:speech-state']();
  await new Promise(setImmediate);
  assert.equal(sent.length, 2);
  room.receive(sent.at(-1));
  motion.update(0.05, null, voice);
  assert.ok(motion.face.mouth > 0.5);

  audio.direct = false;
  callbacks['hlas:speech-state']();
  await new Promise(setImmediate);
  assert.equal(window.HlasQuest.active, false);
  assert.equal(window.HlasQuest.owner, false);
  assert.equal(window.HlasQuest.available, false);
});

function inputScene() {
  const avatar = new QuestAvatar(assert.fail);
  const bones = {
    head: new Object3D(),
    hips: new Object3D(),
    leftLowerLeg: new Object3D(),
    leftFoot: new Object3D(),
  };
  bones.leftLowerLeg.position.set(0, 0.25, 0.42);
  bones.leftFoot.position.set(0, 0, 0.42);
  bones.head.position.y = 1.55;
  bones.hips.position.y = 0.9;
  for (const bone of Object.values(bones)) avatar.root.add(bone);
  avatar.vrm = { humanoid: { getRawBoneNode: (name) => bones[name] } };
  const events = [];
  const voice = {
    connection: { audio: { microphone: true } },
    start() {
      this.recording = true;
      events.push('record');
    },
    stop(cancel) {
      this.recording = false;
      events.push(cancel ? 'cancel' : 'send');
    },
  };
  const picker = {
    raycaster: {},
    pickRay() {
      return this.hit || { part: 'outside' };
    },
  };
  const controls = new QuestControls(
    avatar,
    voice,
    (part) => events.push(part),
    () => {},
    picker,
  );
  const sources = ['left', 'right'].map((handedness) => ({
    handedness,
    hand: new Map(),
    targetRaySpace: {},
  }));
  function hand(source, x, y, z) {
    for (const [name, offset] of [
      ['wrist', 0],
      ['middle-finger-phalanx-proximal', 0.08],
      ['middle-finger-tip', 0.16],
      ['index-finger-tip', 0.15],
    ])
      source.hand.set(name, new Vector3(x, y, z - offset));
  }
  for (const source of sources) hand(source, 0, 1, 0);
  const frame = {
    getPose: (ray) => ray.pose,
    getJointPose: (position) => ({ transform: { position } }),
  };
  function aim(source, x, y, z) {
    const position = new Vector3(0, 1, 0);
    const direction = new Vector3(x, y, z).sub(position).normalize();
    const orientation = new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), direction);
    source.targetRaySpace.pose = { transform: { position, orientation } };
  }
  const markers = Object.fromEntries(
    ['beam', 'placement', 'dot', 'handle'].map((key) => [key, new Object3D()]),
  );
  const begin = (source, now = 0) => controls.begin(frame, {}, source, now);
  const update = () => controls.update(frame, {}, sources, markers);
  return { avatar, controls, events, picker, sources, hand, aim, markers, begin, update, frame };
}

test('aiming tracks the moving rig without touching the skinned mesh until selection', () => {
  const { avatar, controls, events, sources, aim, begin, update, markers, picker } = inputScene();
  const [, right] = sources;
  avatar.place({ x: 0, z: -2 }, controls.viewer);
  aim(right, 0, 1.65, -2);
  let picks = 0;
  picker.pickRay = () => {
    picks++;
    return { part: 'face', point: new Vector3(0, 1.65, -1.9) };
  };
  for (let i = 0; i < 720; i++) update();
  assert.equal(picks, 0);
  assert.ok(markers.dot.visible);
  avatar.root.position.x = 2;
  update();
  assert.equal(markers.dot.visible, false);
  avatar.root.position.x = 0;
  update();
  assert.ok(markers.dot.visible);
  begin(right);
  controls.end(right, 150);
  assert.equal(picks, 1);
  assert.deepEqual(events, ['face']);
  delete right.hand;
  for (let i = 0; i < 720; i++) update();
  assert.equal(picks, 1);
  begin(right, 500);
  assert.equal(picks, 2);
});

test('aiming and direct touch read each hand joint only once per frame', () => {
  const { avatar, controls, sources, aim, update, frame } = inputScene();
  avatar.place({ x: 0, z: -2 }, controls.viewer);
  aim(sources[1], 0, 1.55, -2);
  let reads = 0;
  const pose = frame.getJointPose;
  frame.getJointPose = (joint) => {
    reads++;
    return pose(joint);
  };
  const touch = new QuestTouch();
  const motion = { vrm: avatar.vrm, gestures: { current: null } };
  update();
  touch.update(frame, {}, sources, motion, 0, assert.fail, controls.samples);
  assert.equal(reads, 8);
});

test('only the right input places Mika, and empty space has no cursor or action afterward', () => {
  const { avatar, controls, events, sources, aim, begin, update, markers } = inputScene();
  const [left, right] = sources;
  aim(left, -1, 0, -2);
  begin(left);
  update();
  assert.equal(avatar.root.visible, false);
  assert.equal(markers.placement.visible, false);
  aim(right, 0, 0, -2);
  update();
  assert.ok(markers.placement.visible && markers.beam.visible);
  begin(right);
  controls.end(right, 50);
  assert.ok(avatar.root.visible);
  assert.ok(Math.abs(avatar.root.position.z + 2) < 0.001);
  const initial = avatar.root.position.clone();
  for (const y of [0, 1.5]) {
    aim(right, 3, y, -2);
    update();
    assert.equal(markers.handle.visible, false);
    assert.ok(!markers.placement.visible && !markers.beam.visible && !markers.dot.visible);
    begin(right, 100);
    assert.equal(controls.active, null);
    controls.end(right, 500);
    assert.ok(avatar.root.position.equals(initial));
  }
  assert.deepEqual(events, []);
});

test('only the legs and nearby floor reveal the handle for hands and controllers', () => {
  const { avatar, controls, sources, aim, update, markers, begin } = inputScene();
  const [, right] = sources;
  avatar.place({ x: 0, z: -2 }, controls.viewer);
  for (const controller of [false, true]) {
    if (controller) delete right.hand;
    aim(right, 0, 0.3, -1.58);
    update();
    assert.ok(markers.dot.visible && markers.handle.visible);
    aim(right, 0, 1.55, -2);
    update();
    assert.ok(markers.dot.visible && !markers.handle.visible);
    aim(right, 0.38, 0, -2);
    update();
    assert.ok(markers.handle.visible && !markers.dot.visible && !markers.beam.visible);
    begin(right);
    assert.equal(controls.active, null);
    aim(right, 0.4, 0, -2);
    update();
    assert.equal(markers.handle.visible, false);
    aim(right, 0.26, 0, -2);
    update();
    assert.ok(markers.handle.visible);
    right.targetRaySpace.pose = null;
    update();
    assert.equal(markers.handle.visible, false);
  }
});

test('dragging the disk moves Mika live, keeps the grab offset and ignores intervening hits', () => {
  const { avatar, controls, events, sources, aim, begin, update, markers, picker } = inputScene();
  const [left, right] = sources;
  avatar.place({ x: 0, z: -2 }, controls.viewer);
  avatar.setTurn(0.65);
  aim(right, 0.12, 0, -2);
  picker.hit = { part: 'rightLeg', point: new Vector3(0.12, 0.08, -2) };
  update();
  assert.ok(markers.beam.visible && markers.dot.visible);
  begin(right);
  assert.equal(controls.active?.kind, 'move');
  update();
  assert.ok(Math.abs(avatar.root.position.x) < 1e-6);
  aim(right, 1.12, 0, -3);
  picker.hit = { part: 'head', point: new Vector3(0, 1.5, -2) };
  update();
  assert.ok(markers.beam.visible && markers.handle.visible && !markers.placement.visible);
  assert.ok(Math.abs(avatar.root.position.x - 1) < 1e-6);
  assert.ok(Math.abs(avatar.root.position.z + 3) < 1e-6);
  assert.equal(avatar.root.position.y, 0.05);
  assert.equal(avatar.root.rotation.y, 0.65);
  begin(left, 250);
  controls.end(left, 350);
  assert.equal(controls.active?.kind, 'move');
  const drop = avatar.root.position.clone();
  controls.end(right, 500);
  assert.ok(avatar.root.position.equals(drop));
  assert.deepEqual(events, []);
});

test('pinch locks the original body part, suppresses long clicks and hides the ray near Mika', () => {
  const { avatar, controls, events, sources, hand, aim, begin, update, markers, picker } =
    inputScene();
  avatar.place({ x: 0, z: -2 }, controls.viewer);
  const [left, right] = sources;
  aim(right, 0, 1.5, -2);
  picker.hit = { part: 'head', point: new Vector3(0, 1.5, -2) };
  update();
  assert.ok(markers.dot.visible && markers.beam.visible);
  begin(right);
  picker.hit = { part: 'chest', point: new Vector3(0, 1.2, -2) };
  controls.end(right, 180);
  begin(right, 200);
  controls.end(right, 1200);
  hand(right, 0, 1.7, -1.92);
  hand(left, 0, 1.7, -1.92);
  update(1300);
  assert.ok(!markers.beam.visible && !markers.dot.visible);
  begin(right, 1310);
  controls.end(right, 1400);
  begin(left, 1450);
  assert.deepEqual(events, ['head']);
});

test('vertical movement of the ring and stick input cannot change the floor height', () => {
  const { avatar, controls, sources, hand, aim, begin, update, markers } = inputScene();
  const [, right] = sources;
  avatar.place({ x: 0, z: -2 }, controls.viewer);
  aim(right, 0.26, 0, -2);
  update();
  assert.ok(markers.handle.visible && markers.dot.visible);
  begin(right);
  hand(right, 0, 1.4, 0);
  update();
  assert.equal(avatar.root.position.y, 0.05);
  assert.equal(avatar.root.rotation.y, 0);
  controls.end(right, 400);
  delete right.hand;
  right.gamepad = { axes: [0, 0, 0, -1] };
  update();
  assert.equal(avatar.root.position.y, 0.05);
});

test('the ring turns Mika from the viewer’s perspective and preserves the chosen offset', () => {
  const { avatar, controls, sources, hand, aim, begin, update, markers } = inputScene();
  const [, right] = sources;
  avatar.place({ x: 0, z: -2 }, controls.viewer);
  aim(right, 0.26, 0, -2);
  begin(right);
  hand(right, 0.008, 1.1, 0);
  update();
  assert.equal(avatar.root.rotation.y, 0);
  assert.ok(Math.abs(avatar.root.position.y - 0.05) < 1e-6);
  hand(right, 0.2, 1, 0);
  update();
  assert.ok(Math.abs(avatar.root.rotation.y - Math.PI / 2) < 1e-6);
  assert.ok(markers.handle.visible && markers.dot.visible && markers.dot.position.x > 0.25);
  aim(right, 2, 0, -2);
  update();
  assert.equal(markers.handle.visible, false);
  assert.ok(Math.abs(avatar.root.position.y - 0.05) < 1e-6);
  controls.end(right, 400);
  avatar.place({ x: 2, z: 0 }, controls.viewer);
  assert.ok(Math.abs(avatar.root.rotation.y) < 1e-6);
  aim(right, 2, 0, 0.26);
  begin(right, 500);
  assert.equal(controls.active?.kind, 'ring');
  hand(right, 0.2, 1, -0.2);
  update();
  assert.ok(Math.abs(avatar.root.rotation.y + Math.PI / 2) < 1e-6);
  controls.end(right, 850);
  assert.ok(Math.abs(avatar.turn) < 1e-6);
});

test('tracking loss restores the angle and height saved at the start of the pinch', () => {
  const { avatar, controls, sources, hand, aim, begin, update } = inputScene();
  const [, right] = sources;
  avatar.place({ x: 0, z: -2 }, controls.viewer);
  avatar.setTurn(0.7);
  aim(right, 0.26, 0, -2);
  begin(right);
  hand(right, -0.2, 1.12, 0);
  update();
  assert.ok(avatar.root.rotation.y < 0);
  assert.equal(avatar.root.position.y, 0.05);
  right.hand.clear();
  update();
  assert.equal(avatar.root.rotation.y, 0.7);
  assert.equal(avatar.root.position.y, 0.05);
});

test('only the recording source sends speech and tracking loss cancels a recording', () => {
  const { avatar, controls, events, sources, begin, update } = inputScene();
  const [left, right] = sources;
  avatar.place({ x: 0, z: -2 }, controls.viewer);
  begin(left);
  controls.end(right, 500);
  assert.deepEqual(events, ['record']);
  controls.end(left, 700);
  begin(left, 1000);
  left.hand.clear();
  update(1100);
  controls.end(left, 1300);
  assert.deepEqual(events, ['record', 'send', 'record', 'cancel']);
});

test('an invalid drop, loss of tracking or a change of input cancels a live move', () => {
  for (const loss of ['floor', 'tracking', 'source']) {
    const { avatar, controls, sources, aim, begin, update, markers } = inputScene();
    const [, right] = sources;
    avatar.place({ x: 0, z: -2 }, controls.viewer);
    const anchor = avatar.root.position.clone();
    aim(right, 0, 0, -2);
    begin(right);
    aim(right, -1, 0, -2);
    update();
    assert.ok(avatar.root.position.distanceTo(anchor) > 0.9);
    if (loss === 'floor') aim(right, -1, 1, -2);
    if (loss === 'tracking') right.hand.clear();
    if (loss === 'source') sources.pop();
    update();
    assert.equal(markers.beam.visible, false);
    controls.end(right, 600);
    assert.ok(avatar.root.position.equals(anchor));
    assert.equal(controls.active, null);
  }
});

test('the inside, rim and ground beyond it have distinct targets and only a grab can move Mika', () => {
  const { avatar, controls, sources, aim, begin, update, markers } = inputScene();
  const [, right] = sources;
  avatar.place({ x: 0, z: -2 }, controls.viewer);
  for (const [radius, expected] of [
    [0.21, 'move'],
    [0.24, 'ring'],
    [0.28, 'ring'],
    [0.31, null],
  ]) {
    aim(right, radius, 0, -2);
    update();
    assert.equal(markers.beam.visible, !!expected);
    assert.equal(markers.dot.visible, !!expected);
    assert.equal(markers.placement.visible, false);
    begin(right);
    assert.equal(controls.active?.kind ?? null, expected);
    controls.cancel();
  }
});

test('a hit above the feet takes priority over a floor ring behind the avatar', () => {
  const { avatar, controls, sources, aim, begin, picker, events, update, markers } = inputScene();
  avatar.place({ x: 0, z: -2 }, controls.viewer);
  const [, right] = sources;
  aim(right, 0, 0, -2.26);
  picker.hit = { part: 'leftLeg', point: new Vector3(0, 0.3, -1.58) };
  update();
  assert.ok(markers.dot.visible && markers.dot.position.y > 0.2);
  assert.ok(markers.dot.position.distanceTo(picker.hit.point) < 0.1);
  begin(right);
  controls.end(right, 120);
  assert.deepEqual(events, ['leftLeg']);
});

test('controllers share the same disk, rim, click and voice assignments as hands', () => {
  const { avatar, controls, events, sources, aim, begin, update, picker } = inputScene();
  const [left, right] = sources;
  delete left.hand;
  delete right.hand;
  aim(left, -1, 0, -2);
  begin(left);
  assert.equal(avatar.root.visible, false);
  aim(right, 0, 0, -2);
  begin(right);
  assert.equal(avatar.root.visible, true);
  aim(right, 1, 0, -2);
  begin(right);
  assert.equal(controls.active, null);
  aim(right, 0, 0, -2);
  begin(right);
  aim(right, 1, 0, -2);
  update();
  controls.end(right, 350);
  assert.ok(Math.abs(avatar.root.position.x - 1) < 0.001);
  aim(right, 1.26, 0, -2);
  begin(right, 400);
  assert.equal(controls.active?.kind, 'ring');
  right.targetRaySpace.pose.transform.position.x += 0.25;
  update();
  assert.ok(avatar.turn > 0);
  controls.end(right, 800);
  aim(right, 1, 1.5, -2);
  picker.hit = { part: 'face', point: new Vector3(1, 1.5, -2) };
  begin(right);
  begin(left);
  controls.end(left, 1000);
  assert.deepEqual(events, ['face', 'record', 'send']);
});

test('phone receives desktop beats without a headset and stops when sharing is disabled', async () => {
  const callbacks = {};
  const timers = new Map();
  const updates = [];
  let sharing = true;
  const window = {
    HlasSettings: { csrf: 'local' },
    addEventListener: (name, callback) => {
      callbacks[name] = callback;
    },
  };
  const context = {
    window,
    performance: { now: () => 0 },
    crypto,
    AbortSignal,
    console,
    document: { getElementById: () => null },
    setTimeout: (callback, ms) => timers.set(callback, ms),
    clearTimeout: (callback) => timers.delete(callback),
    fetch: async (_path, options) => {
      updates.push(JSON.parse(options.body));
      return {
        ok: true,
        json: async () => ({ active: false, phoneMusic: sharing, results: {} }),
      };
    },
  };
  runInNewContext(readFileSync('web/quest-link.js', 'utf8'), context);
  await new Promise(setImmediate);
  callbacks['hlas:music-state']({ detail: { running: true } });
  await new Promise(setImmediate);
  const beat = (time) =>
    callbacks['hlas:music-features']({
      detail: { features: { time, energy: 0.8, bpm: 120 } },
    });
  const poll = async () => {
    [...timers.keys()].at(-1)();
    await new Promise(setImmediate);
  };
  beat(1);
  beat(2);
  sharing = false;
  await poll();
  assert.equal(updates.at(-1).phoneFeatures.time, 2);
  assert.equal(updates.at(-1).features, null);
  beat(3);
  await poll();
  assert.equal(updates.at(-1).phoneFeatures, null);
});

test('remote music survives slow polling, drops stale beats and resumes on fresh input', () => {
  const { vrm, bones } = model();
  const motion = new QuestMotion(vrm, bones);
  const voice = { motion, lifetime: new AbortController() };
  motion.configure({ events: {}, motions: [], dance: { intensity: 1 } }, assert.fail);
  const features = {
    time: 1,
    energy: 0.8,
    bands: { bass: 0.4, mid: 0.3, treble: 0.2 },
    bpm: 120,
    confidence: 1,
    phase: 0,
    silent: false,
  };
  const update = (time) =>
    receiveMusic(motion.music, { running: true, features: { ...features, time } });
  for (let frame = 0; frame < 720; frame++) {
    if (frame % 24 === 0) update(frame / 60);
    motion.update(1 / 60, null, voice);
    if (frame > 120) assert.ok(motion.music.dance.weight > 0.3);
  }
  for (let frame = 0; frame < 120; frame++) {
    update(696 / 60);
    motion.update(1 / 60, null, voice);
  }
  assert.equal(motion.music.dance.enabled, false);
  for (let frame = 0; frame < 90; frame++) {
    if (frame % 10 === 0) update(0.01 + frame / 60);
    motion.update(1 / 60, null, voice);
  }
  assert.ok(motion.music.dance.weight > 0.3);
  receiveMusic(motion.music, { running: false });
  assert.equal(motion.music.dance.enabled, false);
});

test('PC features drive MR dancing and stop on expiry', () => {
  const { vrm, bones } = model();
  const motion = new QuestMotion(vrm, bones);
  const voice = { motion, lifetime: new AbortController() };
  let visible = true;
  const room = new QuestRoom(
    voice,
    () => visible,
    () => false,
  );
  assert.equal(room.ready, false, 'An overlay keeps dancing visible but blocks voice events');
  const features = {
    time: 1,
    energy: 0.8,
    bands: { bass: 0.4, mid: 0.3, treble: 0.2 },
    bpm: 120,
    confidence: 1,
    phase: 0,
    silent: false,
  };
  motion.configure({ events: {}, motions: [], dance: { intensity: 1 } }, assert.fail);
  for (let frame = 0; frame < 60; frame++) {
    room.receive({ features: { ...features, time: frame / 60 } });
    motion.update(1 / 60, null, voice);
  }
  assert.ok(motion.music.dance.weight > 0.3);
  visible = false;
  room.receive({ active: false });
  visible = true;
  for (let frame = 0; frame < 60; frame++) {
    room.receive({ running: true, features: null });
    motion.update(1 / 60, null, voice);
  }
  assert.ok(motion.music.dance.weight > 0.3);
  assert.equal(motion.music.dance.enabled, true);
  room.receive({ features: { ...features, time: 2 } });
  room.receive({ running: false });
  assert.equal(motion.music.dance.enabled, false);
  room.receive({ features: { ...features, time: 3 } });
  for (let frame = 0; frame < 100; frame++) motion.update(1 / 60, null, voice);
  assert.equal(motion.music.dance.enabled, false, 'A stalled stream expires');
});

test('an activity waits for the microphone and runs once until acknowledged', async () => {
  const voice = {
    lifetime: new AbortController(),
    motion: { music: { configure: () => {} } },
    recording: true,
    playActivity: async () => true,
  };
  const room = new QuestRoom(voice, () => true);
  const update = { event: { id: 'one', kind: 'reminder' } };
  room.receive(update);
  assert.equal(room.pending, undefined);
  voice.recording = false;
  let count = 0;
  voice.playActivity = async () => ++count === 1;
  room.receive(update);
  room.receive(update);
  await new Promise(setImmediate);
  room.receive(update);
  assert.equal(count, 1);
  assert.deepEqual(room.result, { id: 'one', played: true });
});

test('a camera event can play just its configured animation without requesting audio', async () => {
  const { vrm, bones } = model();
  const motion = new QuestMotion(vrm, bones);
  const voice = Object.create(QuestVoice.prototype);
  Object.assign(voice, {
    motion,
    lifetime: new AbortController(),
    status() {},
    connection: { request: assert.fail },
  });
  const packet = {
    kind: 'camera',
    speech: false,
    reaction: { id: 'welcome', motions: [{ id: 'system-bow', rules: {} }] },
  };
  assert.equal(await voice.playActivity(packet, () => true), true);
  motion.update(1 / 60, null, voice);
  assert.equal(motion.gestures.current.kind, 'bow');
});

test('a remote remark starts its gesture and emotion with the first audio frame', async () => {
  const { vrm, bones } = model();
  const motion = new QuestMotion(vrm, bones);
  const voice = Object.create(QuestVoice.prototype);
  Object.assign(voice, {
    motion,
    lifetime: new AbortController(),
    status() {},
    connection: { request: async () => new ArrayBuffer(4) },
    async play(bytes, begin, cues, volume) {
      assert.equal(volume, 0.5);
      assert.equal(cues[0].emotion, 'happy');
      begin();
      assert.equal(motion.gestures.current.kind, 'nod');
      return true;
    },
  });
  assert.equal(
    await voice.playActivity(
      { id: 'one', speech: true, kind: 'remark', gesture: 'nod', emotion: 'happy', volume: 0.5 },
      () => true,
    ),
    true,
  );
});

test('automatic remarks animate the mouth from the headset audio clock without a question', async () => {
  const { vrm, bones } = model();
  const values = {};
  vrm.expressionManager = { setValue: (key, value) => (values[key] = value) };
  const motion = new QuestMotion(vrm, bones);
  const player = { connect() {}, disconnect() {}, start() {} };
  const context = {
    currentTime: 3,
    createBufferSource: () => player,
    createGain: () => ({ gain: {}, connect() {}, disconnect() {} }),
    decodeAudioData: async () => ({
      duration: 1,
      sampleRate: 16000,
      length: 16000,
      numberOfChannels: 1,
      getChannelData: () => new Float32Array(16000).fill(0.1, 4000, 12000),
    }),
  };
  const voice = Object.assign(Object.create(QuestVoice.prototype), {
    motion,
    context,
    lifetime: new AbortController(),
    connection: { request: async () => new ArrayBuffer(4) },
  });
  const played = voice.playActivity(
    { id: 'one', kind: 'remark', speech: true, emotion: 'happy', gesture: 'nod' },
    () => true,
  );
  await new Promise(setImmediate);
  motion.update(0.05, null, voice);
  assert.equal(values.aa, 0);
  context.currentTime = 3.5;
  motion.update(0.05, null, voice);
  assert.ok(values.aa > 0.4 && values.happy > 0.5);
  assert.equal(motion.gestures.current.kind, 'nod');
  player.onended();
  assert.equal(await played, true);
  motion.update(0.05, null, voice);
  assert.equal(values.aa, 0);
});

test('a desktop utterance drives speech in MR until playback stops or updates expire', () => {
  const { vrm, bones } = model();
  const values = {};
  vrm.expressionManager = { setValue: (key, value) => (values[key] = value) };
  const motion = new QuestMotion(vrm, bones);
  const voice = { motion, lifetime: new AbortController() };
  const room = new QuestRoom(voice, () => true);
  const speech = { mouth: 0.9, face: { emotion: 'happy', weight: 1 } };
  room.receive({ speech });
  motion.update(0.05, null, voice);
  assert.equal(motion.phase, 'speaking');
  assert.ok(values.aa > 0.4 && values.happy > 0.5);
  assert.equal(room.ready, false);
  room.receive({ speech: null });
  motion.update(0.05, null, voice);
  assert.equal(values.aa, 0);
  assert.equal(room.ready, true);
  room.receive({ speech });
  for (let i = 0; i < 10; i++) motion.update(0.05, null, voice);
  assert.equal(values.aa, 0);
  assert.equal(motion.phase, 'idle');
});

test('gaze follows headset height and horizontal position relative to a rotated avatar', () => {
  const { vrm, bones } = model();
  vrm.scene.position.set(1, 0, 2);
  vrm.scene.rotation.y = Math.PI / 2;
  const camera = new Object3D();
  const motion = new QuestMotion(vrm, bones);
  motion.configure({ idle: false, motions: [], events: {} }, assert.fail);
  function look(y) {
    camera.position.set(3, y, 1);
    for (let i = 0; i < 90; i++) motion.update(1 / 60, camera);
    return bones.head.rotation.x;
  }
  assert.ok(look(2.6) < -0.18);
  assert.ok(bones.head.rotation.y > 0.25);
  assert.ok(look(0.7) > 0.18);
  assert.ok(Math.abs(look(1.55)) < 0.002);
  motion.configure({ idle: true, motions: [], events: {} }, assert.fail);
  assert.ok(look(2.6) < -0.15);
  assert.ok(look(0.7) > 0.15);
});

test('the paired avatar updates settings in place and releases the previous skeleton', async () => {
  let selected = 'first';
  let loads = 0;
  let intensity = 1;
  const avatar = new QuestAvatar(async () => {
    loads++;
    return model();
  });
  const connection = {
    request(path) {
      if (path === '/avatar/selection') return { id: selected };
      assert.equal(path, '/animations');
      return { idle: true, events: {}, motions: [], dance: { intensity } };
    },
  };
  await avatar.synchronize(connection);
  const first = avatar.vrm;
  const motion = avatar.motion;
  motion.playGesture('question-end', 0);
  intensity = 0.6;
  await avatar.synchronize(connection);
  assert.equal(avatar.vrm, first);
  assert.equal(loads, 1);
  assert.equal(motion.settings.dance.intensity, intensity);
  assert.ok(motion.gestures.current);
  selected = 'second';
  await avatar.synchronize(connection);
  assert.equal(loads, 2);
  assert.equal(avatar.motion, motion);
  assert.equal(motion.gestures.current, null);
  assert.equal(first.scene.parent, null);
  assert.equal(avatar.root.children.length, 1);
  assert.equal(avatar.id, selected);
});

test('avatar synchronization preserves the floor anchor, ignores stale loads and retries failures', async () => {
  let id = 'first';
  const connection = { request: async () => ({ id }) };
  const loaded = [];
  const abort = new AbortController();
  const avatar = new QuestAvatar(async () => {
    if (id === 'broken') throw new Error('Failed to parse');
    const item = model();
    loaded.push(id);
    if (id === 'second') id = 'third';
    if (id === 'fourth') abort.abort();
    return item;
  });
  await avatar.refresh(connection);
  avatar.root.visible = true;
  avatar.root.position.set(2, 0, -1);
  avatar.root.rotation.y = 1.2;
  const first = avatar.vrm;
  const motion = avatar.motion;
  const viewer = new Object3D();
  viewer.position.set(1, 0, 2);
  motion.update(0.05, viewer);
  assert.ok(motion.gaze.pitch > 0);
  await avatar.refresh(connection);
  assert.deepEqual(loaded, ['first']);
  id = 'broken';
  await assert.rejects(avatar.refresh(connection), /Failed to parse/);
  assert.equal(avatar.vrm, first);
  id = 'second';
  await avatar.refresh(connection);
  assert.equal(avatar.id, 'third');
  assert.equal(first.scene.parent, null);
  assert.deepEqual(avatar.root.children, [avatar.vrm.scene]);
  assert.deepEqual(avatar.root.position.toArray(), [2, 0, -1]);
  assert.equal(avatar.root.rotation.y, 1.2);
  assert.equal(avatar.root.visible, true);
  assert.equal(avatar.motion, motion);
  assert.equal(motion.vrm, avatar.vrm);
  assert.equal(motion.gaze.pitch, 0);
  id = 'fourth';
  await assert.rejects(avatar.refresh(connection, abort.signal), { name: 'AbortError' });
  assert.equal(avatar.id, 'third');
});

test('the headset bows and returns to its idle pose even when the response is silent', async () => {
  const bones = { head: new Object3D(), spine: new Object3D(), chest: new Object3D() };
  const humanoid = {
    resetNormalizedPose() {
      for (const bone of Object.values(bones)) bone.quaternion.identity();
    },
  };
  const motion = new QuestMotion({ meta: { metaVersion: '1' }, humanoid }, bones);
  const start = await motion.prepare([{ id: 'system-bow', rules: {} }], assert.fail);
  start();
  for (let frame = 0; frame < 90; frame++) motion.update(1 / 60, 0);
  assert.ok(bones.spine.rotation.x > 0.3);
  assert.ok(bones.spine.rotation.x < 0.6);
  for (let frame = 0; frame < 150; frame++) motion.update(1 / 60, 0);
  assert.ok(Math.abs(bones.spine.rotation.x) < 0.001);
});

test('the headset uses the playback clock for speech, silence, expressions and blinks', () => {
  const { vrm, bones } = model();
  const values = {};
  vrm.expressionManager = { setValue: (key, value) => (values[key] = value) };
  const motion = new QuestMotion(vrm, bones);
  const clip = globalThis.AvatarLipSync.decoded({
    sampleRate: 16000,
    length: 32000,
    numberOfChannels: 1,
    getChannelData: () => new Float32Array(32000).fill(0.08, 8000, 16000),
  });
  const playback = { clip, start: 10, duration: 2, cues: [{ at: 0.2, emotion: 'wink' }] };
  const voice = { playback, busy: true, responding: true, context: { currentTime: 10.1 } };
  motion.update(0.05, null, voice);
  assert.equal(values.aa, 0);
  assert.equal(values.blinkRight, 0);
  voice.context.currentTime = 10.8;
  motion.update(0.05, null, voice);
  assert.ok(values.aa > 0.4 && values.oh > 0.05);
  assert.ok(values.blinkRight > 0.8 && values.happy > 0.3);
  voice.context.currentTime = 11.5;
  for (let i = 0; i < 10; i++) motion.update(0.05, null, voice);
  assert.ok(values.aa < 0.001);
  motion.update(0.05, null);
  assert.equal(values.oh, 0);
  assert.equal(values.blinkRight, 0);
  assert.equal(values.happy, 0);
  assert.equal(values.relaxed, 0.12);
  let peak = 0;
  for (let i = 0; i < 40; i++) {
    motion.update(0.05, null);
    peak = Math.max(peak, values.blink);
  }
  assert.ok(peak > 0.9);
});

test('idle, thinking and speaking follow desktop rules and yield to explicit gestures', async () => {
  const { vrm, bones } = model();
  const motion = new QuestMotion(vrm, bones);
  const settings = {
    enabled: true,
    idle: true,
    min: 5,
    max: 5,
    events: {
      idle: { animations: ['system-nod'], cooldown: 30 },
      thinking: { animations: ['system-think'], cooldown: 0 },
      speaking: { animations: ['system-explain'], cooldown: 0 },
    },
    motions: ['system-nod', 'system-think', 'system-explain'].map((id) => ({ id, rules: {} })),
  };
  motion.configure(settings, assert.fail);
  const voice = {};
  const frame = () => motion.update(0.05, null, voice);
  const settle = async () => {
    await new Promise(setImmediate);
    frame();
  };
  for (let i = 0; i < 102; i++) frame();
  await settle();
  assert.equal(motion.gestures.current.kind, 'nod');
  assert.ok(Math.abs(bones.head.rotation.y) > 0.02);
  voice.recording = true;
  frame();
  assert.equal(motion.gestures.current, null);
  voice.recording = false;
  voice.busy = true;
  frame();
  await settle();
  assert.equal(motion.gestures.current.kind, 'think');
  voice.responding = true;
  frame();
  await settle();
  assert.equal(motion.gestures.current.kind, 'explain');
  assert.ok(motion.automation.lastPlayed.has('system-explain'));
  voice.busy = voice.responding = false;
  frame();
  voice.activity = { kind: 'remark' };
  voice.responding = true;
  frame();
  await settle();
  assert.equal(motion.gestures.current.kind, 'explain');
  voice.activity = null;
  const bow = await motion.prepare([{ id: 'system-bow', rules: {} }], assert.fail);
  bow();
  voice.busy = voice.responding = false;
  frame();
  assert.equal(motion.gestures.current.kind, 'bow');
  motion.configure({ ...settings, idle: false, enabled: false }, assert.fail);
  for (let i = 0; i < 200; i++) frame();
  assert.equal(motion.occupied, false);
  assert.ok(Math.abs(bones.head.rotation.y) < 0.001);
});

test('ending a recording triggers its cue and an emoji gesture runs only once per reply', async () => {
  const { vrm, bones } = model();
  const motion = new QuestMotion(vrm, bones);
  const event = 'question-input-completed';
  motion.configure(
    {
      idle: true,
      enabled: true,
      emotions: false,
      events: { [event]: { animations: ['system-question-end'], cooldown: 0 } },
      motions: [
        { id: 'system-question-end', rules: {} },
        { id: 'system-nod', rules: {} },
      ],
    },
    assert.fail,
  );
  const voice = { recording: true };
  const frame = () => motion.update(0.05, null, voice);
  frame();
  voice.recording = false;
  voice.busy = true;
  frame();
  await new Promise(setImmediate);
  frame();
  assert.equal(motion.gestures.current.side, 'left');
  voice.responding = true;
  voice.context = { currentTime: 0.65 };
  voice.playback = { start: 0, duration: 3, cues: [{ at: 0.2, animation: 'system-nod' }] };
  frame();
  await new Promise(setImmediate);
  frame();
  assert.equal(motion.gestures.current.kind, 'nod');
  motion.gestures.clear();
  frame();
  await new Promise(setImmediate);
  frame();
  assert.equal(motion.occupied, false);
  voice.playback = null;
  frame();
  assert.equal(motion.occupied, false);
});

function rig() {
  const vrm = sampleRig();
  const bones = Object.fromEntries(
    Object.entries(vrm.humanoid.normalizedHumanBones)
      .filter(([name]) => !['leftEye', 'rightEye', 'jaw'].includes(name))
      .map(([name, { node }]) => [name, node]),
  );
  const face = {};
  vrm.expressionManager = { setValue: (key, value) => (face[key] = value) };
  return { vrm, bones, face };
}

test('every desktop system gesture drives the same bones and expressions in MR', async () => {
  const items = systemAnimations();
  for (const item of items) {
    const pc = rig();
    const xr = rig();
    const desktop = new AvatarPerformance();
    desktop.bind(pc.vrm, pc.bones);
    const headset = new QuestMotion(xr.vrm, xr.bones);
    const rules = { ...item.rules, intensity: 1.5, heightOffsetCm: 2, repeatCount: 2 };
    const catalog = [{ ...item, rules }];
    const start = await headset.prepare(catalog, assert.fail);
    start();
    const dt = 1 / 30;
    desktop.playGesture(item.kind, dt, rules);
    for (let frame = 1; frame <= 45; frame++) {
      const now = headset.clock + dt;
      const gesture = desktop.gestures.sample(now);
      desktop.updateSpeech({
        speech: { playing: false },
        dt,
        gesture,
        emotions: true,
      });
      desktop.updatePose({
        camera: null,
        dt,
        now,
        gesture,
        systemItems: catalog,
        moving: true,
        thinking: false,
        lookAt: true,
      });
      headset.update(dt, null);
      assert.deepEqual(xr.face, pc.face, item.id);
      for (const [name, bone] of Object.entries(xr.bones)) {
        const other = pc.bones[name];
        assert.ok(bone.quaternion.angleTo(other.quaternion) < 1e-6, item.id + ' ' + name);
        assert.ok(bone.position.distanceTo(other.position) < 1e-6, item.id + ' ' + name);
      }
    }
  }
});

test('a configured state holds its pose across a command and releases idle on exit', async () => {
  const { vrm, bones } = rig();
  const motion = new QuestMotion(vrm, bones);
  const state = {
    id: 'hold',
    animation: 'pose',
    startEvents: ['begin'],
    endEvents: ['end'],
    entryDuration: 0.2,
    exitDuration: 0.2,
    disableIdle: true,
  };
  motion.configure(
    {
      idle: true,
      enabled: true,
      emotions: true,
      min: 5,
      max: 5,
      states: [state],
      events: { idle: { animations: ['system-nod'], cooldown: 0 } },
      motions: [
        { id: 'pose', rules: {} },
        { id: 'system-nod', rules: {} },
      ],
    },
    async () => exportGestureVRMA(vrm, 'bow'),
  );
  const step = async () => {
    motion.update(0.05, null);
    await new Promise(setImmediate);
  };
  motion.event('begin');
  for (let i = 0; i < 110; i++) await step();
  assert.ok(motion.stateMotion.playing);
  assert.equal(motion.occupied, false);
  const start = await motion.prepare([{ id: 'system-bow', rules: {} }], assert.fail);
  start();
  await step();
  assert.equal(motion.stateMotion.playing, false);
  for (let i = 0; i < 100; i++) await step();
  assert.ok(motion.stateMotion.playing);
  motion.event('end');
  for (let i = 0; i < 7; i++) await step();
  assert.equal(motion.stateMotion.playing, false);
  assert.ok(motion.automation.nextAt > motion.clock);
});

test('a configured music clip starts on the beat and yields to microphone input', async () => {
  const { vrm, bones } = rig();
  const motion = new QuestMotion(vrm, bones);
  motion.configure(
    {
      enabled: false,
      idle: true,
      min: 5,
      max: 5,
      dance: { tolerance: 10 },
      events: { 'music-dance': { id: 'dance', animations: ['clip'], cooldown: 0 } },
      motions: [{ id: 'clip', rules: { danceEnabled: true, danceBpm: 120, repeatCount: 4 } }],
    },
    async () => exportGestureVRMA(vrm, 'bow'),
  );
  motion.music.configure(true);
  for (let frame = 0; frame < 111; frame++) {
    motion.music.feed({
      time: motion.clock,
      energy: 0.6,
      silent: false,
      bpm: 120,
      confidence: 1,
      phase: (motion.clock * 2) % 1,
      bands: { bass: 0.6, mid: 0.3, treble: 0.1 },
    });
    motion.update(0.05, null);
    await new Promise(setImmediate);
  }
  assert.equal(motion.music.clip, true);
  assert.equal(motion.imported.playing, true);
  const start = motion.imported.start;
  for (let frame = 0; frame < 20; frame++) motion.update(0.05, null);
  assert.equal(motion.imported.start, start, 'The same clip survives a one-second feature gap');
  assert.equal(motion.imported.stopping, null);
  motion.update(0.05, null, { recording: true });
  assert.equal(motion.imported.playing, false);
  assert.equal(motion.music.clip, false);
});

test('an assigned VRMA plays on the headset after the idle interval', async () => {
  const { vrm, bones } = rig();
  const motion = new QuestMotion(vrm, bones);
  const settings = {
    enabled: true,
    idle: true,
    min: 5,
    max: 5,
    events: { idle: { animations: ['clip'], cooldown: 30 } },
    motions: [{ id: 'clip', rules: { repeatCount: 2, heightOffsetCm: 3 } }],
  };
  const request = async (id) => {
    assert.equal(id, 'clip');
    return exportGestureVRMA(vrm, 'bow');
  };
  motion.configure(settings, request);
  for (let i = 0; i < 102; i++) motion.update(0.05, null);
  await new Promise(setImmediate);
  motion.update(0.05, null);
  assert.equal(motion.imported.playing, true);
  assert.equal(motion.imported.heightOffset, 0.03);
  for (let i = 0; i < 30; i++) motion.update(0.05, null);
  assert.ok(Math.abs(bones.spine.rotation.x) > 0.2);
  motion.update(0.05, null, { recording: true });
  assert.equal(motion.imported.playing, false);
});

test('a gesture without a spoken reply starts without requesting audio', async (t) => {
  const reaction = { motions: [{ id: 'system-bow', rules: {} }], timing: 'together' };
  const connection = new QuestConnection('test', () => {});
  const requests = [];
  t.mock.method(connection, 'request', async (path) => {
    requests.push(path);
    if (path === '/status') return { turn: requests.length === 1 ? 0 : 1, count: 0, reaction };
    return {};
  });
  const start = t.mock.fn();
  const motion = {
    prepare: async (items) => {
      assert.deepEqual(items, reaction.motions);
      return start;
    },
  };
  await connection.send(new Int16Array(5000), assert.fail, undefined, motion);
  assert.deepEqual(requests, ['/status', '/turn/1', '/status']);
  assert.equal(start.mock.callCount(), 1);
});

test('a together reaction bows on audio start, or falls back to motion if synthesis fails', async (t) => {
  const connection = new QuestConnection('test', () => {});
  const reaction = { motions: [{ id: 'system-bow', rules: {} }], timing: 'together' };
  const started = t.mock.fn();
  const motion = { prepare: async () => started };
  let turn = 0;
  t.mock.method(connection, 'request', async (path) => {
    if (path === '/status') return { turn, count: 1, reaction };
    if (path.startsWith('/turn/')) turn++;
    if (path === '/audio/2/0') throw new Error('Voice unavailable');
    return {};
  });
  await connection.send(
    new Int16Array(5000),
    async (_, start) => {
      assert.equal(started.mock.callCount(), 0);
      start();
      assert.equal(started.mock.callCount(), 1);
    },
    undefined,
    motion,
  );
  assert.equal(started.mock.callCount(), 1);
  await assert.rejects(
    connection.send(new Int16Array(5000), assert.fail, undefined, motion),
    /Voice unavailable/,
  );
  assert.equal(started.mock.callCount(), 2);
});

test('a trigger release sends only the recorded frames and cancellation discards them', () => {
  let mic;
  const recordings = [];
  runInNewContext(readFileSync('web/quest-mic.js', 'utf8'), {
    AudioWorkletProcessor: class {
      port = { postMessage: (data) => recordings.push([...data]) };
    },
    sampleRate: 48000,
    registerProcessor(name, Processor) {
      assert.equal(name, 'quest-microphone');
      mic = new Processor();
    },
  });
  const capture = (values) => mic.process([[new Float32Array(values)]]);
  const command = (data) => mic.port.onmessage({ data });
  capture([1]);
  command('start');
  capture([2]);
  command('cancel');
  command('stop');
  command('start');
  capture([3, 4]);
  capture([5]);
  command('stop');
  capture([6]);
  assert.deepEqual(recordings, [[3, 4, 5]]);
});

test('retry a lost response using the original turn and play the audio once', async (t) => {
  const pcm = new Int16Array(5000);
  const paths = [];
  const played = [];
  let uploads = 0;
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    paths.push(path);
    if (path === '/turn/2') {
      assert.equal(options.body, pcm);
      if (++uploads === 1) throw new TypeError('Wi-Fi lost after upload');
      return Response.json({ accepted: true });
    }
    if (path === '/status') return Response.json({ turn: uploads ? 2 : 1, busy: false, count: 1 });
    return new Response(new Uint8Array([9]));
  });
  const connection = new QuestConnection('test', () => {});
  await connection.send(pcm, (data) => played.push(...new Uint8Array(data)));
  assert.deepEqual(paths, ['/status', '/turn/2', '/turn/2', '/status', '/audio/2/0']);
  assert.deepEqual(played, [9]);
});

test('ending MR cancels an outstanding recording before upload', async (t) => {
  const controller = new AbortController();
  const connection = new QuestConnection('test', () => {});
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    controller.abort();
    return Response.json({ turn: 0, busy: false });
  });
  await assert.rejects(
    connection.send(new Int16Array(5000), () => {}, controller.signal),
    { name: 'AbortError' },
  );
  assert.equal(fetch.mock.callCount(), 1);
});

test('headset playback works with and without a configurable WebRTC jitter buffer', async (t) => {
  function install(name, value) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
    globalThis[name] = value;
  }
  install('window', {});
  const { HeadsetAudio } = await import('../web/quest-audio.mjs');
  class Peer {
    iceGatheringState = 'complete';
    addTransceiver(track, options) {
      this.direction = options.direction;
      return { sender: {} };
    }
    async createOffer() {
      return { sdp: 'audio' };
    }
    async setLocalDescription(description) {
      this.localDescription = description;
    }
  }
  install('RTCPeerConnection', Peer);
  install('Audio', class {});
  install(
    'MediaStream',
    class {
      constructor(tracks) {
        this.tracks = tracks;
      }
    },
  );
  const audio = new HeadsetAudio({}, assert.fail);
  audio.speakers = true;
  await audio.negotiate();
  for (const receiver of [{ jitterBufferTarget: null }, {}]) {
    const track = {};
    audio.peer.ontrack({ track, receiver });
    assert.equal(audio.output.srcObject.tracks[0], track);
    if ('jitterBufferTarget' in receiver) assert.equal(receiver.jitterBufferTarget, 140);
  }
  const duplex = new HeadsetAudio({}, assert.fail);
  duplex.direct = true;
  duplex.speakers = true;
  duplex.microphone = true;
  duplex.getMicrophone = async () => ({ getAudioTracks: () => [{}] });
  await duplex.negotiate();
  assert.equal(duplex.peer.direction, 'sendonly');
  duplex.peer.ontrack({ track: {}, receiver: {} });
  assert.equal(duplex.output.srcObject, undefined, 'The microphone peer must not echo the mix');
});

test('paired playback uses the headset clock and releases the stream when speakers turn off', async (t) => {
  const globals = {
    window: {},
    Audio: class {},
    Worker: class {
      constructor(path) {
        assert.equal(path, '/quest-stream.js');
      }
      postMessage = t.mock.fn();
      terminate = t.mock.fn();
    },
    AudioContext: class {
      audioWorklet = { addModule: t.mock.fn() };
      destination = {};
      close = t.mock.fn();
      state = 'running';
    },
    AudioWorkletNode: class {
      constructor(context, name, options) {
        assert.equal(name, 'quest-output');
        assert.equal(options.processorOptions.sourceRate, 48000);
        assert.equal(options.processorOptions.channels, 2);
        assert.deepEqual(options.processorOptions.pcmBuffer, { reserveMs: 140, limitMs: 210 });
        this.connect = (output) => assert.equal(output, context.destination);
        this.port = {};
      }
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    });
    globalThis[name] = value;
  }
  const { HeadsetAudio } = await import('../web/quest-audio.mjs');
  const options = { speakers: true, direct: true, microphone: false, epoch: 'one' };
  Object.assign(options, { reserveMs: 140, limitMs: 210 });
  const requests = [];
  const audio = new HeadsetAudio(
    {
      token: 'paired',
      request: async (path, body) => {
        assert.equal(path, '/connect');
        requests.push(JSON.parse(body));
        return options;
      },
    },
    () => {},
  );
  t.after(() => audio.close());
  await audio.poll();
  clearTimeout(audio.timer);
  const { worker, context } = audio.player;
  assert.equal(audio.speakers, true);
  assert.equal(audio.peer, null);
  assert.equal(requests[0].direct, true);
  assert.deepEqual(worker.postMessage.mock.calls[0].arguments[0], {
    client: audio.client,
    token: 'paired',
    epoch: 'one',
  });
  await worker.onmessage({ data: { rate: 48000, channels: 2 } });
  assert.equal(worker.postMessage.mock.callCount(), 2);
  const playback = { incoming: 1000, interruptions: 0 };
  const trace = { stream: 'test', report: 1, arrivals: [[1, 2000, 0]] };
  await worker.onmessage({ data: { playback: { ...playback, trace } } });
  Object.assign(options, { reserveMs: 180, limitMs: 240 });
  await audio.poll();
  assert.deepEqual(requests[1].playback, playback);
  assert.deepEqual(requests[1].measurements, [trace]);
  assert.equal(audio.player.worker, worker);
  assert.deepEqual(worker.postMessage.mock.calls.at(-1).arguments[0], {
    pcmBuffer: { reserveMs: 180, limitMs: 240 },
  });
  options.speakers = false;
  await audio.poll();
  assert.equal(worker.terminate.mock.callCount(), 1);
  assert.equal(context.close.mock.callCount(), 1);
  assert.equal(audio.player, null);
});

test('the headset worker authenticates the direct stream and sanitizes invalid floats', async () => {
  const self = {};
  const received = [];
  const port = { postMessage: (frames) => received.push(...frames) };
  const finished = new Promise((resolve) => {
    self.postMessage = (data) => {
      if (data.error) return resolve(data.error);
      self.onmessage({ data: port });
    };
  });
  runInNewContext(readFileSync('web/quest-stream.js', 'utf8'), {
    self,
    fetch: async (url, options) => {
      assert.equal(url, '/speakers');
      assert.equal(options.headers.Authorization, 'Bearer paired');
      assert.equal(options.headers['X-Quest-Client'], 'headset');
      assert.equal(options.headers['X-Quest-Epoch'], 'one');
      const body = new Float32Array([0.25, -0.5, NaN, 1.25, -2, Infinity]);
      return new Response(body, {
        headers: { 'X-Sample-Rate': '48000', 'X-Channels': '2' },
      });
    },
  });
  self.onmessage({ data: { client: 'headset', token: 'paired', epoch: 'one' } });
  assert.match(await finished, /stopped/);
  assert.deepEqual(received, [0.25, -0.5, 0, 1, -1, 0]);
});

test('the audio worker sends complete stereo frames directly to the worklet', async () => {
  const self = {};
  const samples = new Float32Array([0.25, -0.5, 0.125, -0.25]);
  const bytes = new Uint8Array(samples.buffer);
  const chunks = [bytes.slice(0, 3), bytes.slice(3, 10), bytes.slice(10)];
  const received = [];
  const port = {
    postMessage(data, transfer) {
      assert.equal(data.buffer, transfer[0]);
      received.push(...data);
    },
  };
  const response = {
    ok: true,
    headers: new Headers({ 'X-Sample-Rate': '48000', 'X-Channels': '2', 'X-Output-Id': '39' }),
    body: new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    }),
  };
  const finished = new Promise((resolve) => {
    self.postMessage = (data) => {
      if (data.error) return resolve(data.error);
      assert.equal(data.channels, 2);
      assert.equal(data.id, '39');
      self.onmessage({ data: port });
    };
  });
  runInNewContext(readFileSync('web/quest-stream.js', 'utf8'), {
    self,
    fetch: async (url, options) => {
      assert.equal(url, '/api/quest/pcm');
      assert.equal(options.headers['X-Quest-Page'], 'desktop');
      return response;
    },
  });
  self.onmessage({ data: { page: 'desktop', token: 'local' } });
  assert.match(await finished, /stopped/);
  assert.deepEqual(received, [...samples]);
});

test('PCM timing survives split headers, merged deliveries and an empty playback queue', async () => {
  const self = {};
  const Output = loadOutput();
  const node = new Output({ processorOptions: { channels: 1, sourceRate: 48000, network: true } });
  const packet = new Uint8Array(8 + 480 * 4);
  const view = new DataView(packet.buffer);
  view.setUint32(0, 7, true);
  view.setUint32(4, 480, true);
  new Float32Array(packet.buffer, 8).fill(0.25);
  const next = packet.slice();
  new DataView(next.buffer).setUint32(0, 8, true);
  const bytes = new Uint8Array([...packet, ...next]);
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, 5));
      controller.enqueue(bytes.slice(5, 65));
      controller.enqueue(bytes.slice(65));
      controller.close();
    },
  });
  const finished = new Promise((resolve) => {
    self.postMessage = (data) => {
      if (data.error) return resolve(data.error);
      self.onmessage({
        data: { postMessage: (message) => node.port.onmessage({ data: message }) },
      });
    };
  });
  runInNewContext(readFileSync('web/quest-stream.js', 'utf8'), {
    self,
    performance: { now: () => 123 },
    fetch: async () =>
      new Response(body, {
        headers: { 'X-Sample-Rate': '48000', 'X-Channels': '1', 'X-Quest-Trace': 'test' },
      }),
  });
  self.onmessage({ data: { client: 'headset' } });
  assert.match(await finished, /stopped/);
  const report = node.measurement();
  assert.equal(report.received, 960);
  assert.equal(report.lastPacket, 8);
  assert.equal(JSON.stringify(report.arrivals), '[[7,123000,128],[8,123000,128]]');
  assert.equal(node.buffer[480], 0.25);
  node.port.onmessage({ data: new Float32Array(node.prebuffer) });
  for (let block = 0; block < 110; block++) {
    node.process([], [[new Float32Array(128), new Float32Array(128)]]);
  }
  const empty = node.measurement();
  assert.equal(empty.interruptions, 1);
  assert.ok(empty.underrunFrame >= 128);
  assert.equal(empty.arrivals.length, 0);
});

function loadOutput() {
  let Output;
  class Worklet {
    port = { postMessage() {} };
  }
  runInNewContext(readFileSync('web/quest-output.js', 'utf8'), {
    AudioWorkletProcessor: Worklet,
    sampleRate: 48000,
    currentFrame: 128,
    registerProcessor(name, definition) {
      assert.equal(name, 'quest-output');
      Output = definition;
    },
  });
  return Output;
}

test('lowering the PCM limit trims queued audio on the next render', () => {
  const Output = loadOutput();
  const node = new Output({
    processorOptions: {
      channels: 1,
      sourceRate: 44100,
      network: true,
      pcmBuffer: { reserveMs: 120, limitMs: 320 },
    },
  });
  assert.equal(node.prebuffer, 5292);
  assert.equal(node.maxReserve, 14112);
  node.port.onmessage({ data: new Float32Array(13230).fill(0.5) });
  const output = [[new Float32Array(128), new Float32Array(128)]];
  node.process([], output);
  assert.equal(node.skippedFrames, 0);
  node.port.onmessage({ data: { pcmBuffer: { reserveMs: 100, limitMs: 150 } } });
  node.process([], output);
  assert.equal(node.prebuffer, 4410);
  assert.equal(node.maxReserve, 6615);
  assert.ok(node.skippedFrames > 8000);
  node.port.onmessage({ data: { pcmBuffer: { reserveMs: 200, limitMs: 205 } } });
  assert.equal(node.prebuffer, 4410);
});

function playbackFixture(sourceRate = 48000, network = false) {
  const Output = loadOutput();
  const node = new Output({ processorOptions: { channels: 1, sourceRate, network } });
  const reports = [];
  node.port.postMessage = (data) => reports.push(data);
  const send = (frames) => node.port.onmessage({ data: new Float32Array(frames).fill(0.25) });
  const render = (blocks) => {
    let silent = 0;
    for (let i = 0; i < blocks; i++) {
      const stereo = [new Float32Array(128), new Float32Array(128)];
      node.process([], [stereo]);
      if (stereo[0].includes(0)) silent++;
    }
    return silent;
  };
  return { send, render, reports };
}

test('a drained stream fades out and resumes without an abrupt step', () => {
  const Output = loadOutput();
  const node = new Output({ processorOptions: { channels: 1 } });
  const block = () => {
    const stereo = [new Float32Array(128), new Float32Array(128)];
    node.process([], [stereo]);
    return stereo[0];
  };
  node.port.onmessage({ data: new Float32Array(7680).fill(0.5) });
  for (let i = 0; i < 59; i++) block();
  const ending = block();
  assert.ok(ending.at(-1) < 0.01);
  assert.equal(node.buffering, true);
  node.port.onmessage({ data: new Float32Array(node.prebuffer).fill(-0.5) });
  const beginning = block();
  assert.ok(Math.abs(beginning[0]) < 0.01);
  assert.ok(beginning.at(-1) < -0.2);
  assert.equal(block().at(-1), -0.5);
});

test('native stereo samples survive packet boundaries and buffer wraps bit for bit', () => {
  const Output = loadOutput();
  const node = new Output({ processorOptions: { channels: 2, sourceRate: 48000 } });
  const samples = new Float32Array(2 * 480 * 320);
  for (let i = 0; i < samples.length; i++) samples[i] = ((i % 251) - 125) / 128;
  let written = 0;
  const send = () => {
    node.port.onmessage({ data: samples.subarray(written, written + 960) });
    written += 960;
  };
  for (let i = 0; i < 16; i++) send();
  for (let block = 0; block < 1125; block++) {
    if (block && Math.floor((block * 128) / 480) > Math.floor(((block - 1) * 128) / 480)) send();
    const stereo = [new Float32Array(128), new Float32Array(128)];
    node.process([], [stereo]);
    for (let frame = 0; frame < 128; frame++) {
      const offset = (block * 128 + frame) * 2;
      assert.equal(stereo[0][frame], samples[offset]);
      assert.equal(stereo[1][frame], samples[offset + 1]);
    }
  }
  assert.equal(node.interruptions, 0);
});

test('a late Firefox batch increases the reserve and repeated gaps no longer emit silence', () => {
  const { send, render, reports } = playbackFixture();
  send(7680);
  // 156 render blocks at 48 kHz correspond to a 416 ms delay.
  assert.ok(render(156) > 0);
  send(156 * 128);
  render(6);
  send(6 * 128 + 960);
  for (let burst = 0; burst < 30; burst++) {
    assert.equal(render(156), 0);
    send(156 * 128);
  }
  assert.equal(reports.at(-1).interruptions, 1);
  assert.equal(reports.at(-1).gap, 416);
  assert.equal(reports.at(-1).reserve, 450);
});

test('short consecutive gaps can drain the reserve together even at a steady input rate', () => {
  const { send, render, reports } = playbackFixture();
  send(7680);
  const delayedPair = () => {
    const first = render(56);
    send(480);
    const second = render(56);
    send(112 * 128 - 480);
    return first + second;
  };
  assert.ok(delayedPair() > 0);
  for (let cycle = 0; cycle < 30; cycle++) {
    for (let packet = 0; packet < 10; packet++) {
      render(4);
      send(512);
    }
    assert.equal(delayedPair(), 0);
  }
  const last = reports.at(-1);
  assert.equal(last.interruptions, 1);
  assert.equal(last.overflows, 0);
  assert.equal(last.gap, 149);
  assert.ok(last.reserve > 290);
});

test('WASAPI capture and native Firefox output can use different rates', () => {
  for (const rate of [44100, 96000]) {
    const { send, render, reports } = playbackFixture(rate);
    send(rate * 0.16);
    for (let i = 0; i < 600; i++) {
      send(rate / 100);
      assert.equal(render(i % 4 === 0 ? 3 : 4), 0);
    }
    assert.equal(reports.at(-1).interruptions, 0);
    assert.ok(Math.abs(reports.at(-1).incoming - 1000) <= 10);
  }
});

test('direct output resumes at live position after repeated multi-chunk stalls', () => {
  const Output = loadOutput();
  const node = new Output({ processorOptions: { channels: 1, network: true } });
  const stereo = [new Float32Array(128), new Float32Array(128)];
  const send = (frames, sample) => {
    node.port.onmessage({ data: new Float32Array(frames).fill(sample) });
  };
  const render = () => node.process([], [stereo]);
  send(9472, 0.25);
  render();
  assert.equal(node.started, false);
  send(128, 0.25);
  render();
  assert.equal(stereo[0][0], 0.25);
  for (let repeat = 1; repeat <= 3; repeat++) {
    for (let block = 0; block < 360; block++) render();
    assert.equal(node.buffering, true);
    for (let part = 0; part < 5; part++) send(7680, 0.125);
    send(9600, 0.375);
    render();
    assert.equal(node.buffering, false);
    assert.ok(stereo[0][0] < 0.01);
    render();
    assert.equal(stereo[0].at(-1), 0.375);
    assert.equal(node.prebuffer, 9600);
    assert.equal(node.write - node.read, 9600 - 256);
    assert.equal(node.interruptions, repeat);
    assert.equal(node.overflows, 0);
    assert.equal(node.speed, 1);
  }
  assert.ok(node.skippedFrames > 3 * 38000);
});

test('direct PCM bounds a live backlog with a stereo crossfade at the ring wrap', () => {
  for (const rate of [44100, 48000, 96000]) {
    const Output = loadOutput();
    const node = new Output({ processorOptions: { channels: 2, sourceRate: rate, network: true } });
    const stereo = [new Float32Array(128), new Float32Array(128)];
    const send = (frames, value) => {
      const samples = new Float32Array(2 * frames);
      for (let i = 0; i < samples.length; i += 2) {
        samples[i] = value;
        samples[i + 1] = -value;
      }
      node.port.onmessage({ data: samples });
    };
    node.write = node.read = node.buffer.length - 2 * node.prebuffer - 128;
    send(node.prebuffer, 0.25);
    node.process([], [stereo]);
    send(node.prebuffer, 0.5);
    node.process([], [stereo]);
    assert.ok(node.skippedFrames >= rate * 0.06);
    assert.ok((node.write - node.read) / 2 <= node.prebuffer);
    assert.ok(Math.abs(stereo[0][0] - 0.25) < 0.005);
    for (let block = 0; block < 3; block++) {
      for (let i = 0; i < stereo[0].length; i++) {
        assert.equal(stereo[0][i], -stereo[1][i]);
        assert.ok(stereo[0][i] >= 0.25 && stereo[0][i] <= 0.5);
      }
      node.process([], [stereo]);
    }
    assert.equal(stereo[0].at(-1), 0.5);
    assert.equal(node.interruptions, 0);
    assert.equal(node.speed, node.ratio);
  }
});

test('direct PCM keeps a recoverable late marker inside the 250 ms limit', () => {
  const Output = loadOutput();
  const node = new Output({ processorOptions: { channels: 1, network: true } });
  const stereo = [new Float32Array(128), new Float32Array(128)];
  node.port.onmessage({ data: new Float32Array(9600).fill(0.25) });
  for (let block = 0; block < 80; block++) node.process([], [stereo]);
  const late = new Float32Array(11040).fill(0.375);
  late.fill(0.125, 0, 3840);
  node.port.onmessage({ data: late });
  node.process([], [stereo]);
  node.process([], [stereo]);
  assert.equal(stereo[0].at(-1), 0.125);
  assert.equal(node.skippedFrames, 0);
});

test('delivery bursts do not change the rate or skip music inside the reserve', () => {
  const Output = loadOutput();
  const node = new Output({ processorOptions: { channels: 1, network: true } });
  let input = 0;
  let output = 0;
  const send = (frames) => {
    const data = new Float32Array(frames);
    for (let i = 0; i < frames; i++) data[i] = ((input++ % 257) - 128) / 128;
    node.port.onmessage({ data });
  };
  const stereo = [new Float32Array(128), new Float32Array(128)];
  send(9600);
  let held = 0;
  for (let block = 0; block < 375 * 30; block++) {
    // Change the delivery pattern every five seconds, with a burst twice per second.
    const gap = Math.floor(block / 1875) % 2 ? 52 : 14;
    if (block % 187 >= gap) {
      send(held + 128);
      held = 0;
    } else held += 128;
    node.process([], [stereo]);
    for (const sample of stereo[0]) assert.equal(sample, ((output++ % 257) - 128) / 128);
  }
  assert.equal(node.interruptions, 0);
});

test('direct output does not depend on a startup burst to cover real capture drift', () => {
  for (const rate of [998, 1000, 1002]) {
    const { send, render, reports } = playbackFixture(48000, true);
    send(9600);
    let captured = 0;
    for (let block = 0; block < 375 * 60; block++) {
      captured += 128 * (rate / 1000);
      if (block % 375 >= 49 && captured >= 480) {
        const frames = Math.floor(captured / 480) * 480;
        send(frames);
        captured -= frames;
      }
      render(1);
    }
    const last = reports.at(-1);
    assert.equal(last.interruptions, 0);
    assert.equal(last.reserve, 200);
    assert.equal(last.overflows, 0);
  }
});

test('977 and 985 ms of input per second stay continuous through recurring delivery gaps', () => {
  for (const rate of [977, 985]) {
    const { send, render, reports } = playbackFixture(48000, true);
    // Keep the original 240 ms startup burst for this 2.3% clock mismatch.
    send(11520);
    let captured = 0;
    for (let block = 0; block < 375 * 120; block++) {
      captured += 128 * (rate / 1000);
      // Hold source packets for 139 or 149 ms, then deliver the entire batch.
      if (block % 375 >= (rate === 977 ? 52 : 56) && captured >= 480) {
        const frames = Math.floor(captured / 480) * 480;
        send(frames);
        captured -= frames;
      }
      render(1);
    }
    const last = reports.at(-1);
    assert.ok(Math.abs(last.incoming - rate) <= 2);
    assert.equal(last.overflows, 0);
    assert.equal(last.interruptions, 0);
  }
});

test('capture clock drift in either direction keeps the output queue bounded', () => {
  const Output = loadOutput();
  const packet = new Float32Array(480).fill(0.5);
  const stereo = [new Float32Array(128), new Float32Array(128)];
  for (const rate of [47880, 48120]) {
    const node = new Output({ processorOptions: { channels: 1 } });
    for (let i = 0; i < 16; i++) node.port.onmessage({ data: packet });
    let captured = 0;
    for (let i = 0; i < 375 * 60; i++) {
      captured += (128 * rate) / 48000;
      if (captured >= 480) {
        node.port.onmessage({ data: packet });
        captured -= 480;
      }
      node.process([], [stereo]);
      assert.equal(node.buffering, false);
      assert.ok(node.write - node.read < 9600);
    }
  }
});

test('headset output keeps stereo frames aligned and prebuffers after an underrun', () => {
  const Output = loadOutput();
  const worklet = new Output({ processorOptions: { channels: 2 } });
  const samples = new Float32Array(960);
  for (let i = 0; i < samples.length; i += 2) {
    samples[i] = 0.25;
    samples[i + 1] = -0.5;
  }
  const render = () => {
    const stereo = [new Float32Array(128), new Float32Array(128)];
    assert.equal(worklet.process([], [stereo]), true);
    return stereo.map((channel) => channel[0]);
  };
  for (let i = 0; i < 15; i++) worklet.port.onmessage({ data: samples });
  assert.deepEqual(render(), [0, 0]);
  worklet.port.onmessage({ data: samples });
  assert.deepEqual(render(), [0.25, -0.5]);
  // Repeat 120 ms delivery gaps followed by the corresponding burst of Windows packets.
  for (let burst = 0; burst < 20; burst++) {
    for (let i = 0; i < 45; i++) assert.deepEqual(render(), [0.25, -0.5]);
    for (let i = 0; i < 12; i++) worklet.port.onmessage({ data: samples });
  }
  for (let i = 0; i < 65; i++) render();
  assert.equal(worklet.buffering, true);
  worklet.port.onmessage({ data: samples });
  assert.deepEqual(render(), [0, 0]);
});

test('MR hints expire and only a dot stays visible throughout trigger recording', (t) => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const context = {
    clearRect() {},
    beginPath() {},
    roundRect() {},
    fill() {},
    stroke() {},
    arc: t.mock.fn(),
    fillText: t.mock.fn(),
    measureText: () => ({ width: 100 }),
  };
  const panel = statusPanel({ getContext: () => context });
  panel.update(false);
  assert.equal(panel.visible, false);
  panel.show('Point at the floor and press the trigger');
  panel.update(false);
  assert.equal(panel.visible, true);
  now = 4000;
  panel.update(false);
  assert.equal(panel.visible, false);

  panel.show('Point the controller down at the floor.');
  panel.update(true);
  now += 10000;
  panel.update(true);
  assert.equal(panel.visible, true);
  assert.equal(context.arc.mock.callCount(), 1);
  assert.equal(context.fillText.mock.callCount(), 1);
  panel.update(false);
  assert.equal(panel.visible, false);
});

test('the headset page offers pairing and MR without an audio file picker', () => {
  const html = readFileSync('web/quest.html', 'utf8');
  assert.match(html, /id="code"/);
  assert.match(html, /Pinch with your left hand or hold the left trigger to speak/);
  assert.match(html, /right hand to place Mika/);
  assert.match(html, /blue ring/);
  assert.doesNotMatch(html, /type="file"|accept="audio|<select/);
  const scripts = readFileSync('web/quest.js', 'utf8');
  assert.doesNotMatch(scripts, /togglePlayer|playerHelp|danceFile/);
});
