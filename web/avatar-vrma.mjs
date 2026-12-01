import * as THREE from 'three';
import { VRMHumanBoneParentMap } from '@pixiv/three-vrm';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  VRMAnimationLoaderPlugin,
  createVRMAnimationHumanoidTracks,
} from '@pixiv/three-vrm-animation';
import { applyArmPose, applyGesturePose } from './avatar-pose.mjs';
import { AvatarTest } from './avatar-test.mjs';
import { AvatarGestures, gestureDuration } from './avatar-gestures.mjs';
import { estimateMotionTempo } from './avatar-motion-tempo.mjs';
import { vroidPoseDocument } from './avatar-vroid-pose.mjs';
import { readMixamoFBX } from './avatar-fbx.mjs';

const motionSources = new WeakMap();

export async function estimateVRMABpm(animation) {
  const source = motionSources.get(animation);
  if (!source) throw Error('Reload the animation before estimating its BPM.');
  if (source.result) return source.result;
  source.result = estimateMotionTempo(await sampleVRMAMotion(animation));
  return source.result;
}

export async function sampleVRMAMotion(animation) {
  const source = motionSources.get(animation);
  if (!source) throw Error('Reload the animation before estimating its BPM.');
  if (source.signals) return source.signals;
  const { scene, clip, nodes, mapping } = source;
  const hips = nodes[mapping.hips.node];
  const names = ['hips', 'leftFoot', 'rightFoot', 'leftHand', 'rightHand'];
  const joints = names
    .filter((name) => nodes[mapping[name]?.node])
    .map((name) => ({
      name,
      node: nodes[mapping[name].node],
      previous: null,
      values: [],
      positions: [],
      weight: name.endsWith('Hand') ? 1 : 2,
    }));
  const mixer = new THREE.AnimationMixer(scene);
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const fps = 60;
  const frames = Math.floor(Math.min(animation.duration, 60) * fps);
  const scale = Math.max(0.01, animation.restHipsPosition.y);
  try {
    for (let frame = 0; frame <= frames; frame++) {
      mixer.setTime(frame / fps);
      scene.updateMatrixWorld(true);
      const root = hips.getWorldPosition(new THREE.Vector3());
      for (const joint of joints) {
        const position = joint.node.getWorldPosition(new THREE.Vector3());
        // Remove horizontal travel, but retain the pelvis's vertical bounce.
        position.x -= root.x;
        position.z -= root.z;
        if (joint.name !== 'hips') position.y -= root.y;
        position.divideScalar(scale);
        joint.positions.push(position.toArray());
        if (joint.previous) joint.values.push(position.distanceTo(joint.previous) * fps);
        joint.previous = position;
      }
      if (frame % 240 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
  } finally {
    mixer.stopAllAction();
    mixer.uncacheRoot(scene);
  }
  source.signals = joints.map(({ name, values, positions, weight }) => ({
    name,
    weight,
    values: values.slice(1, -1).map((value, i) => (values[i] + value + values[i + 2]) / 3),
    axes: [0, 1, 2].map((axis) => positions.slice(2, -1).map((position) => position[axis])),
  }));
  return source.signals;
}

export const MAX_VRMA_BYTES = 10 * 1024 * 1024;

// Pose Maker exports normalized local motion without a scene or a rest skeleton.
// Resolve that skeleton at upload time so the stored clip remains self-contained.
export function prepareVRMAUpload(buffer, vrm, filename = '') {
  if (/\.fbx$/i.test(filename)) {
    const output = encodeHumanoidVRMA(readMixamoFBX(buffer));
    inspectVRMA(output);
    return output;
  }
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength > MAX_VRMA_BYTES)
    throw Error('Select .vrma or .vroidpose files up to 10 MiB.');
  if (buffer.byteLength >= 4 && new DataView(buffer).getUint32(0, true) === 0x46546c67)
    return normalizeVRMA(buffer);
  let doc = JSON.parse(new TextDecoder().decode(buffer));
  const vroid = !!doc?.BoneDefinition;
  if (vroid) doc = vroidPoseDocument(doc, vrm);
  const mapping = doc.extensions?.VRMC_vrm_animation?.humanoid?.humanBones;
  if (
    (!vroid && doc.asset?.generator !== 'VRM Pose Editor') ||
    doc.asset?.version !== '2.0' ||
    doc.extensions?.VRMC_vrm_animation?.specVersion !== '1.0' ||
    !mapping?.hips ||
    !Array.isArray(doc.nodes) ||
    doc.nodes.length > 512 ||
    doc.nodes.some((node) => Object.keys(node).some((key) => key !== 'name')) ||
    doc.scenes ||
    doc.scene !== undefined
  )
    throw Error('Unsupported text VRMA export. Use a binary VRMA or a VRM Pose Maker export.');
  if (!vrm?.humanoid)
    throw Error('Load the original avatar before importing a text pose or animation.');
  const buffers = doc.buffers;
  const prefix = 'data:application/octet-stream;base64,';
  if (buffers?.length !== 1 || !buffers[0].uri?.startsWith(prefix))
    throw Error('Pose Maker VRMA must contain one embedded binary buffer.');
  const raw = atob(buffers[0].uri.slice(prefix.length));
  if (raw.length !== buffers[0].byteLength) throw Error('Incomplete embedded VRMA buffer.');
  const binary = Uint8Array.from(raw, (character) => character.charCodeAt(0));
  delete buffers[0].uri;
  const rest = vrm.humanoid.normalizedRestPose;
  const indices = new Set();
  for (const [name, bone] of Object.entries(mapping)) {
    if (
      !Object.hasOwn(VRMHumanBoneParentMap, name) ||
      !Number.isInteger(bone.node) ||
      bone.node < 0 ||
      bone.node >= doc.nodes.length ||
      indices.has(bone.node)
    )
      throw Error('Invalid Pose Maker humanoid mapping.');
    indices.add(bone.node);
    const position = new THREE.Vector3().fromArray(rest[name]?.position || [0, 0, 0]);
    let parent = VRMHumanBoneParentMap[name];
    while (parent && !mapping[parent]) {
      if (rest[parent]?.position)
        position.add(new THREE.Vector3().fromArray(rest[parent].position));
      parent = VRMHumanBoneParentMap[parent];
    }
    if (vrm.meta?.metaVersion === '0') {
      position.x *= -1;
      position.z *= -1;
    }
    doc.nodes[bone.node].translation = position.toArray();
    if (parent) (doc.nodes[mapping[parent].node].children ??= []).push(bone.node);
  }
  if (!rest.hips?.position || Math.abs(rest.hips.position[1]) < 0.001)
    throw Error('The loaded avatar has no usable rest skeleton.');
  const children = new Set(doc.nodes.flatMap((node) => node.children || []));
  doc.scene = 0;
  doc.scenes = [
    { nodes: doc.nodes.map((_, index) => index).filter((index) => !children.has(index)) },
  ];
  const result = encodeVRMAGlb(doc, [binary]);
  inspectVRMA(result);
  return result;
}

function encodeVRMAGlb(doc, chunks) {
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const jsonSize = (json.length + 3) & ~3;
  const binaryLength = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const binarySize = (binaryLength + 3) & ~3;
  if (28 + jsonSize + binarySize > MAX_VRMA_BYTES) throw Error('VRMA must not exceed 10 MiB.');
  const result = new ArrayBuffer(28 + jsonSize + binarySize);
  const view = new DataView(result);
  const bytes = new Uint8Array(result);
  [0x46546c67, 2, result.byteLength, jsonSize, 0x4e4f534a].forEach((value, index) =>
    view.setUint32(index * 4, value, true),
  );
  bytes.fill(32, 20, 20 + jsonSize);
  bytes.set(json, 20);
  view.setUint32(20 + jsonSize, binarySize, true);
  view.setUint32(24 + jsonSize, 0x004e4942, true);
  let offset = 28 + jsonSize;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export function inspectVRMA(buffer, allowMissingVersion = false) {
  if (
    !(buffer instanceof ArrayBuffer) ||
    buffer.byteLength < 20 ||
    buffer.byteLength > MAX_VRMA_BYTES
  )
    throw Error('VRMA must not exceed 10 MiB.');
  const view = new DataView(buffer);
  if (
    view.getUint32(0, true) !== 0x46546c67 ||
    view.getUint32(4, true) !== 2 ||
    view.getUint32(8, true) !== buffer.byteLength
  )
    throw Error('The file is not binary VRMA/glTF 2.0.');
  const size = view.getUint32(12, true);
  if (
    size > 2 * 1024 * 1024 ||
    size % 4 ||
    20 + size > buffer.byteLength ||
    view.getUint32(16, true) !== 0x4e4f534a
  )
    throw Error('Invalid VRMA JSON chunk.');
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, size)));
  const ext = doc.extensions?.VRMC_vrm_animation;
  if (
    doc.asset?.version !== '2.0' ||
    (ext?.specVersion !== '1.0' &&
      !(allowMissingVersion && ext && !Object.hasOwn(ext, 'specVersion'))) ||
    !ext.humanoid?.humanBones?.hips
  )
    throw Error('The file must contain humanoid VRMA 1.0.');
  if (
    !Array.isArray(doc.nodes) ||
    !doc.nodes.length ||
    doc.nodes.length > 512 ||
    !Array.isArray(doc.animations) ||
    !doc.animations.length ||
    doc.animations.length > 20
  )
    throw Error('Invalid number of VRMA nodes or clips.');
  if (doc.meshes?.length || doc.images?.length || doc.textures?.length)
    throw Error('Select a standalone animation without a model or textures.');
  const visiting = new Set(),
    visited = new Set(),
    parents = new Set();
  const visit = (index, depth = 0) => {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= doc.nodes.length ||
      visiting.has(index) ||
      depth > 128
    )
      throw Error('Invalid or cyclic VRMA skeleton.');
    if (visited.has(index)) return;
    visiting.add(index);
    const children = doc.nodes[index].children || [];
    if (!Array.isArray(children)) throw Error('Invalid VRMA skeleton.');
    for (const child of children) {
      if (parents.has(child)) throw Error('A bone has multiple parents.');
      parents.add(child);
      visit(child, depth + 1);
    }
    visiting.delete(index);
    visited.add(index);
  };
  doc.nodes.forEach((_, i) => visit(i));
  const walk = (value, depth = 0) => {
    if (depth > 64) throw Error('VRMA structure is too complex.');
    if (value && typeof value === 'object') {
      if (Object.hasOwn(value, 'uri')) throw Error('VRMA must not reference external files.');
      Object.values(value).forEach((item) => walk(item, depth + 1));
    }
  };
  walk(doc);
  return doc;
}

export function normalizeVRMA(buffer) {
  const doc = inspectVRMA(buffer, true),
    ext = doc.extensions.VRMC_vrm_animation;
  if (Object.hasOwn(ext, 'specVersion')) return buffer;
  ext.specVersion = '1.0';
  const json = new TextEncoder().encode(JSON.stringify(doc)),
    size = Math.ceil(json.length / 4) * 4;
  const oldSize = new DataView(buffer).getUint32(12, true),
    tail = new Uint8Array(buffer, 20 + oldSize);
  const result = new ArrayBuffer(20 + size + tail.length),
    view = new DataView(result),
    bytes = new Uint8Array(result);
  bytes.set(new Uint8Array(buffer, 0, 20));
  view.setUint32(8, result.byteLength, true);
  view.setUint32(12, size, true);
  bytes.fill(32, 20, 20 + size);
  bytes.set(json, 20);
  bytes.set(tail, 20 + size);
  inspectVRMA(result);
  return result;
}

function exportRig(vrm) {
  const root = new THREE.Object3D(),
    bones = {},
    source = vrm.humanoid.normalizedHumanBones;
  for (const [name] of Object.entries(source)) {
    if (['leftEye', 'rightEye', 'jaw'].includes(name)) continue;
    const node = new THREE.Object3D();
    node.name = name;
    node.position.fromArray(vrm.humanoid.normalizedRestPose[name].position);
    bones[name] = node;
  }
  const sourceNames = new Map(Object.entries(source).map(([name, { node }]) => [node, name]));
  for (const [name, node] of Object.entries(bones)) {
    const parentName = sourceNames.get(source[name].node.parent);
    (bones[parentName] || root).add(node);
  }
  return { root, bones };
}

// Bake only the authored pose, never the live avatar's idle, camera, speech or springs.
export function exportGestureVRMA(vrm, kind = 'bow', intensity = 1) {
  const { root, bones } = exportRig(vrm),
    names = Object.keys(bones),
    indices = new Map(names.map((name, i) => [name, i]));
  const flip = vrm.meta?.metaVersion === '0';
  const nodes = names.map((name) => {
    const bone = bones[name],
      position = bone.position.toArray();
    if (flip) {
      position[0] *= -1;
      position[2] *= -1;
    }
    const node = { name, translation: position };
    const children = bone.children.map((child) => indices.get(child.name));
    if (children.length) node.children = children;
    return node;
  });
  const gestures = new AvatarGestures(),
    demo = new AvatarTest();
  if (kind === 'test') demo.start(0, gestures);
  else gestures.request(kind, 0);
  const duration =
    kind === 'test'
      ? 6.8
      : gestureDuration(['wake', 'question-end', 'stop'].includes(kind) ? 'wave' : kind);
  const frames = Math.ceil(duration * 30) + 1,
    times = new Float32Array(frames);
  const values = names.map(() => new Float32Array(frames * 4));
  for (let frame = 0; frame < frames; frame++) {
    const t = frame === frames - 1 ? duration : frame / 30;
    times[frame] = t;
    for (const bone of Object.values(bones)) bone.quaternion.identity();
    if (kind === 'test') demo.update(t, gestures);
    const gesture = gestures.sample(t);
    applyArmPose(bones, gesture?.kind === 'wave' ? gesture.age : null, gesture?.side, intensity);
    applyGesturePose(bones, gesture, intensity);
    for (let i = 0; i < names.length; i++) {
      const q = bones[names[i]].quaternion.toArray();
      // Authored rotations already use VRMA / VRM 1 axes, regardless of
      // the source model. Only the rig positions above need conversion.
      values[i].set(q, frame * 4);
    }
  }
  return encodeHumanoidVRMA({
    nodes,
    roots: root.children.map((node) => indices.get(node.name)),
    tracks: values.map((values, node) => ({ node, path: 'rotation', times, values })),
    name: kind,
  });
}

function encodeHumanoidVRMA({ nodes, roots, tracks, name }) {
  const chunks = [],
    bufferViews = [],
    accessors = [];
  let byteLength = 0;
  const accessor = (array, type, range) => {
    const index = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: array.byteLength });
    chunks.push(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
    byteLength += array.byteLength;
    accessors.push({
      bufferView: index,
      componentType: 5126,
      count: array.length / { SCALAR: 1, VEC3: 3, VEC4: 4 }[type],
      type,
      ...range,
    });
    return accessors.length - 1;
  };
  const inputs = new Map();
  const samplers = tracks.map(({ path, times, values }) => {
    if (!inputs.has(times)) {
      inputs.set(times, accessor(times, 'SCALAR', { min: [times[0]], max: [times.at(-1)] }));
    }
    return {
      input: inputs.get(times),
      output: accessor(values, path === 'rotation' ? 'VEC4' : 'VEC3'),
      interpolation: 'LINEAR',
    };
  });
  const channels = tracks.map(({ node, path }, sampler) => ({ sampler, target: { node, path } }));
  const doc = {
    asset: { version: '2.0', generator: 'Mika voice avatar' },
    scene: 0,
    scenes: [{ nodes: roots }],
    nodes,
    extensionsUsed: ['VRMC_vrm_animation'],
    extensions: {
      VRMC_vrm_animation: {
        specVersion: '1.0',
        humanoid: {
          humanBones: Object.fromEntries(nodes.map(({ name }, node) => [name, { node }])),
        },
      },
    },
    animations: [{ name, samplers, channels }],
    buffers: [{ byteLength }],
    bufferViews,
    accessors,
  };
  return encodeVRMAGlb(doc, chunks);
}

// Some authoring exports store relaxed arms as the skeleton's rest pose instead
// of VRMA's T-pose. Preserve that pose when converting their animation deltas.
async function normalizeArmRestPose(animation, gltf, doc) {
  const mapping = doc.extensions.VRMC_vrm_animation.humanoid.humanBones;
  const nodes = await gltf.parser.getDependencies('node');
  const position = (name) => {
    const node = nodes[mapping[name]?.node];
    if (!node) return null;
    node.updateWorldMatrix(true, false);
    return node.getWorldPosition(new THREE.Vector3());
  };
  const explicit = new Map();
  for (const side of ['left', 'right']) {
    const shoulder = position(side + 'UpperArm'),
      elbow = position(side + 'LowerArm'),
      hand = position(side + 'Hand');
    if (!shoulder || !elbow || !hand) continue;
    const upper = elbow.clone().sub(shoulder).normalize(),
      lower = hand.clone().sub(elbow).normalize();
    if (upper.y > -0.45 && lower.y > -0.45) continue;
    const axis = new THREE.Vector3(side === 'left' ? 1 : -1, 0, 0);
    explicit.set(side + 'UpperArm', new THREE.Quaternion().setFromUnitVectors(axis, upper));
    explicit.set(side + 'LowerArm', new THREE.Quaternion().setFromUnitVectors(axis, lower));
  }
  if (!explicit.size) return;
  const cache = new Map(),
    identity = new THREE.Quaternion();
  const correction = (name) => {
    if (!name) return identity;
    if (!cache.has(name))
      cache.set(name, explicit.get(name) || correction(VRMHumanBoneParentMap[name]));
    return cache.get(name);
  };
  for (const name of Object.keys(mapping)) {
    const parent = correction(VRMHumanBoneParentMap[name]),
      current = correction(name);
    if (parent.angleTo(identity) < 1e-8 && current.angleTo(identity) < 1e-8) continue;
    const track = animation.humanoidTracks.rotation.get(name);
    const transform = (q) => parent.clone().invert().multiply(q).multiply(current).normalize();
    if (track) {
      const values = new Float32Array(track.values.length);
      for (let i = 0; i < values.length; i += 4)
        transform(new THREE.Quaternion().fromArray(track.values, i)).toArray(values, i);
      const adjusted = track.clone();
      adjusted.values = values;
      animation.humanoidTracks.rotation.set(name, adjusted);
    } else {
      const q = transform(new THREE.Quaternion());
      if (q.angleTo(identity) > 1e-6)
        animation.humanoidTracks.rotation.set(
          name,
          new THREE.QuaternionKeyframeTrack(
            name + '.quaternion',
            [0, animation.duration],
            [...q.toArray(), ...q.toArray()],
          ),
        );
    }
  }
}

export async function loadVRMA(buffer) {
  buffer = normalizeVRMA(buffer);
  const doc = inspectVRMA(buffer);
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
  const gltf = await loader.parseAsync(buffer, '');
  const animation = gltf.userData.vrmAnimations?.[0];
  if (
    !animation ||
    !Number.isFinite(animation.duration) ||
    animation.duration < 0 ||
    animation.duration > 300
  )
    throw Error('Animation duration must be 0–300 seconds.');
  if (!animation.humanoidTracks.rotation.size) throw Error('VRMA neobsahuje pohyb kostry.');
  if (
    [...animation.humanoidTracks.translation.values()].length &&
    animation.restHipsPosition.y < 0.001
  )
    throw Error('VRMA has an invalid initial hip height.');
  for (const track of [
    ...animation.humanoidTracks.rotation.values(),
    ...animation.humanoidTracks.translation.values(),
  ]) {
    if (![...track.values, ...track.times].every(Number.isFinite))
      throw Error('The animation contains invalid numbers.');
  }
  await normalizeArmRestPose(animation, gltf, doc);
  motionSources.set(animation, {
    scene: gltf.scene,
    clip: gltf.animations[0],
    nodes: await gltf.parser.getDependencies('node'),
    mapping: doc.extensions.VRMC_vrm_animation.humanoid.humanBones,
  });
  return animation;
}

export class VRMAPlayback {
  constructor(onEnd = null) {
    this.clear();
    this.onEnd = onEnd;
  }
  clear() {
    const wasPlaying = typeof this.start === 'number';
    this.tracks = [];
    this.start = null;
    this.duration = 0;
    this.stopping = null;
    if (wasPlaying) this.onEnd?.();
  }
  stop(now, duration = 1) {
    if (this.playing && !this.stopping)
      this.stopping = {
        at: now,
        time: Math.max(0, now - this.start),
        duration: Number.isFinite(duration) ? Math.max(0.1, Math.min(5, duration)) : 1,
      };
  }
  get playing() {
    return this.start !== null;
  }
  play(animation, vrm, now, repeatCount = 1, heightOffsetCm = 0, rate = 1) {
    const converted = createVRMAnimationHumanoidTracks(
      animation,
      vrm.humanoid,
      vrm.meta.metaVersion,
    );
    this.tracks = [];
    for (const [name, track] of converted.rotation) {
      if (['leftEye', 'rightEye', 'jaw'].includes(name)) continue;
      const bone = vrm.humanoid.getNormalizedBoneNode(name);
      if (bone) this.tracks.push({ bone, rotation: true, interpolant: track.createInterpolant() });
    }
    for (const [name, track] of converted.translation) {
      if (name !== 'hips') continue;
      const bone = vrm.humanoid.getNormalizedBoneNode(name);
      if (bone)
        this.tracks.push({
          bone,
          rotation: false,
          rest: new THREE.Vector3().fromArray(vrm.humanoid.normalizedRestPose[name].position),
          interpolant: track.createInterpolant(),
        });
    }
    this.hips = vrm.humanoid.getNormalizedBoneNode('hips');
    this.restHips = this.hips
      ? new THREE.Vector3().fromArray(vrm.humanoid.normalizedRestPose.hips.position)
      : null;
    this.heightOffset = heightOffsetCm / 100;
    this.rate = Number.isFinite(rate) ? Math.max(0.25, Math.min(4, rate)) : 1;
    this.clipDuration = animation.duration;
    // A single-frame pose still needs a finite preview envelope.
    const playbackDuration = animation.duration || 1;
    this.duration = (playbackDuration * repeatCount) / this.rate;
    this.start = now;
    this.stopping = null;
    // Repeated short clips share one envelope across the entire series.
    // Keep at least half a second when the series has enough time for both ramps.
    this.fadeDuration =
      repeatCount > 1
        ? Math.min(1, this.duration / 2, Math.max(0.5, this.duration / 4))
        : Math.min(1, this.duration / 4);
  }
  apply(now, liveIdle = null, blendFromDance = false) {
    if (this.start === null) return false;
    const elapsed = this.stopping ? this.stopping.time : Math.max(0, now - this.start);
    const t = this.clipDuration > 0 ? (elapsed * this.rate) % this.clipDuration : 0;
    if (this.stopping && now - this.stopping.at >= this.stopping.duration) {
      this.clear();
      return false;
    }
    if (elapsed > this.duration) {
      this.clear();
      return false;
    }
    // Blend against the live idle pose, rather than stopping it at the center.
    const fade = this.fadeDuration,
      ramp = Math.max(0, Math.min(1, elapsed / fade, (this.duration - elapsed) / fade));
    const stopRamp = this.stopping
      ? Math.max(0, 1 - (now - this.stopping.at) / this.stopping.duration)
      : 1;
    const weight = ramp * ramp * (3 - 2 * ramp) * stopRamp * stopRamp * (3 - 2 * stopRamp);
    const baseHeight = this.hips?.position.y;
    // Fade the procedural pelvis offset with the authored pose, including clips
    // without a translation track. At zero weight the live dance stays intact.
    if (blendFromDance && this.hips) this.hips.position.lerp(this.restHips, weight);
    const identity = new THREE.Quaternion();
    if (liveIdle) {
      const animated = new Set(
        this.tracks.filter((item) => item.rotation).map((item) => item.bone),
      );
      // Untracked torso bones get the same half-strength idle during the clip.
      for (const [bone, idle] of liveIdle)
        if (!animated.has(bone)) bone.quaternion.copy(identity).slerp(idle, 1 - 0.5 * weight);
    }
    for (const item of this.tracks) {
      const values = item.interpolant.evaluate(t);
      if (item.rotation) {
        const motion = new THREE.Quaternion().fromArray(values).normalize();
        const idle = liveIdle?.get(item.bone);
        // Add local micro-motion around the authored pose, including held poses.
        if (idle) motion.multiply(identity.clone().slerp(idle, 0.5));
        item.bone.quaternion.slerp(motion, weight);
      } else
        item.bone.position.y = THREE.MathUtils.lerp(
          blendFromDance ? baseHeight : item.rest.y,
          values[1],
          weight,
        );
    }
    if (this.hips) this.hips.position.y += this.heightOffset * weight;
    return true;
  }
}
