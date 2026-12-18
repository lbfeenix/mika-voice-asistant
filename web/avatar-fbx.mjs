import { VRMHumanBoneParentMap, VRMRequiredHumanBoneName } from '@pixiv/three-vrm';
import { Loader, LoadingManager, Quaternion, Texture, Vector3 } from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

export const MAX_FBX_BYTES = 32 * 1024 * 1024;

const mixamoBones = new Map([
  ['Head', 'head'],
  ['Hips', 'hips'],
  ['Neck', 'neck'],
  ['Spine', 'spine'],
  ['Spine1', 'chest'],
  ['Spine2', 'upperChest'],
]);
const limbs = {
  Arm: 'UpperArm',
  Foot: 'Foot',
  ForeArm: 'LowerArm',
  Hand: 'Hand',
  Leg: 'LowerLeg',
  Shoulder: 'Shoulder',
  ToeBase: 'Toes',
  UpLeg: 'UpperLeg',
};
const fingers = { Index: 'Index', Middle: 'Middle', Pinky: 'Little', Ring: 'Ring', Thumb: 'Thumb' };
for (const side of ['Left', 'Right']) {
  const prefix = side.toLowerCase();
  for (const [source, target] of Object.entries(limbs)) {
    mixamoBones.set(side + source, prefix + target);
  }
  for (const [source, target] of Object.entries(fingers)) {
    const joints =
      source === 'Thumb'
        ? ['Metacarpal', 'Proximal', 'Distal']
        : ['Proximal', 'Intermediate', 'Distal'];
    joints.forEach((joint, index) => {
      mixamoBones.set(side + 'Hand' + source + (index + 1), prefix + target + joint);
    });
  }
}

class IgnoredFBXTextures extends Loader {
  load(url) {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    return new Texture();
  }
}

export function readMixamoFBX(buffer) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength > MAX_FBX_BYTES)
    throw Error('Select a Mixamo FBX file up to 32 MiB.');
  const manager = new LoadingManager();
  manager.addHandler(/./, new IgnoredFBXTextures(manager));
  const loader = new FBXLoader(manager);
  loader.trimAnimationClips = true;
  let asset;
  try {
    asset = loader.parse(buffer, '');
  } catch (cause) {
    throw Error('The FBX file could not be read.', { cause });
  }

  const clip = asset.animations[0];
  if (!clip || !Number.isFinite(clip.duration) || clip.duration < 0 || clip.duration > 300)
    throw Error('The FBX must contain an animation up to 300 seconds.');
  asset.updateMatrixWorld(true);

  const rig = new Map();
  asset.traverse((bone) => {
    if (!bone.isBone || !bone.name.startsWith('mixamorig')) return;
    // FBXLoader strips colons from node names. Mixamo exports sometimes number the prefix.
    const name = mixamoBones.get(bone.name.replace(/^mixamorig\d*/, ''));
    if (!name) return;
    if (rig.has(name)) throw Error('The FBX must contain a single Mixamo skeleton.');
    rig.set(name, bone);
  });
  if (Object.values(VRMRequiredHumanBoneName).some((name) => !rig.has(name)))
    throw Error('The FBX does not contain a supported Mixamo skeleton.');

  const unitScale = (asset.userData.unitScaleFactor ?? 1) * 0.01;
  const indices = new Map([...rig.keys()].map((name, index) => [name, index]));
  const nodes = [...rig.keys()].map((name) => ({ name }));
  for (const [name, bone] of rig) {
    const index = indices.get(name);
    const position = bone.getWorldPosition(new Vector3());
    let parent = VRMHumanBoneParentMap[name];
    while (parent && !rig.has(parent)) parent = VRMHumanBoneParentMap[parent];
    if (parent) {
      const expectedParent = rig.get(parent);
      if (bone.parent !== expectedParent)
        throw Error('The FBX does not contain a supported Mixamo skeleton.');
      position.sub(expectedParent.getWorldPosition(new Vector3()));
      (nodes[indices.get(parent)].children ??= []).push(index);
    }
    nodes[index].translation = position.multiplyScalar(unitScale).toArray();
  }

  const sources = new Map([...rig].map(([name, bone]) => [bone.name, name]));
  const tracks = [];
  const quaternion = new Quaternion();
  const position = new Vector3();
  for (const track of clip.tracks) {
    const [source, property] = track.name.split('.');
    const name = sources.get(source);
    if (!name || (property !== 'quaternion' && !(name === 'hips' && property === 'position')))
      continue;

    const bone = rig.get(name);
    const node = indices.get(name);
    const values = new Float32Array(track.values.length);
    if (property === 'quaternion') {
      const parentRotation = bone.parent.getWorldQuaternion(new Quaternion());
      const inverseRest = bone.getWorldQuaternion(new Quaternion()).invert();
      for (let i = 0; i < values.length; i += 4) {
        quaternion
          .fromArray(track.values, i)
          .premultiply(parentRotation)
          .multiply(inverseRest)
          .normalize()
          .toArray(values, i);
      }
      tracks.push({ node, path: 'rotation', times: track.times, values });
    } else {
      const [x, , z] = nodes[node].translation;
      for (let i = 0; i < values.length; i += 3) {
        position.fromArray(track.values, i).applyMatrix4(bone.parent.matrixWorld);
        position.set(x, position.y * unitScale, z).toArray(values, i);
      }
      tracks.push({ node, path: 'translation', times: track.times, values });
    }
  }
  if (!tracks.some(({ path }) => path === 'rotation'))
    throw Error('The FBX animation does not contain Mixamo bone rotations.');

  return { nodes, roots: [indices.get('hips')], tracks, name: clip.name };
}
