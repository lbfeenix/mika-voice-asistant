import * as THREE from 'three';
import { VRMHumanBoneParentMap } from '@pixiv/three-vrm';
import hands from './vroid-hand-presets.json' with { type: 'json' };

// VRoid's Unity pose uses VRM 0 facing. Canonical VRMA uses VRM 1 facing,
// so conversion reflects X for positions and negates Y/Z for quaternion axes.
// Finger templates are already authored in canonical normalized VRM space.
export function vroidPoseDocument(pose, vrm) {
  if (pose.Version !== 1 || !pose.BoneDefinition || typeof pose.BoneDefinition !== 'object')
    throw Error('Unsupported VRoid pose version or missing bone definitions.');
  const rotations = new Map();
  const components = (value, keys) => {
    const result = keys.map((key) => value?.[key]);
    if (!result.every((component) => typeof component === 'number' && Number.isFinite(component)))
      throw Error('The VRoid pose contains invalid bone values.');
    return result;
  };
  for (const [key, value] of Object.entries(pose.BoneDefinition)) {
    const name = key.charAt(0).toLowerCase() + key.slice(1);
    if (!Object.hasOwn(VRMHumanBoneParentMap, name)) continue;
    const [x, y, z, w] = components(value, ['x', 'y', 'z', 'w']);
    const rotation = new THREE.Quaternion(x, -y, -z, w);
    if (!Number.isFinite(rotation.lengthSq()) || rotation.lengthSq() < 1e-8)
      throw Error('The VRoid pose contains invalid bone values.');
    rotations.set(name, rotation.normalize().toArray());
  }
  if (!rotations.has('hips')) throw Error('The VRoid pose has no hip rotation.');
  const hip = components(pose.BoneDefinition.HipsPosition, ['x', 'y', 'z']);
  hip[0] *= -1;
  // VRoid's optional editor metadata reveals the source avatar's neutral hip
  // height. Scale translations to the selected avatar without flattening a crouch.
  const delta = pose.VRoidCustomData?.HipPositionDelta?.y;
  const sourceHeight = hip[1] - delta;
  const targetHeight = vrm?.humanoid?.normalizedRestPose.hips?.position?.[1];
  if (Number.isFinite(delta) && sourceHeight > 0.001 && targetHeight > 0.001) {
    const scale = targetHeight / sourceHeight;
    for (let index = 0; index < hip.length; index++) hip[index] *= scale;
  }
  for (const [side, prefix] of [
    ['left', 'L_'],
    ['right', 'R_'],
  ]) {
    const key = side.charAt(0).toUpperCase() + side.slice(1);
    const name = pose[key + 'HandAnimationName'];
    if (name === undefined || name === null || name === '') continue;
    const weight = pose[key + 'HandAnimationWeight'];
    if (typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0 || weight > 1)
      throw Error('VRoid hand intensity must be between 0 and 1.');
    if (
      typeof name !== 'string' ||
      !name.startsWith(prefix) ||
      !Object.hasOwn(hands.presets, name.slice(2))
    )
      throw Error('Unsupported VRoid hand preset: ' + name);
    for (const [finger, joints] of Object.entries(hands.presets[name.slice(2)])) {
      for (const [index, angles] of joints.entries()) {
        const [x, y, z] = angles.map((angle) => THREE.MathUtils.degToRad(angle) * weight);
        const sign = side === 'left' ? 1 : -1;
        const rotation = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(x, y * sign, z * sign),
        );
        rotations.set(side + finger + hands.joints[finger][index], rotation.toArray());
      }
    }
  }
  const nodes = [],
    humanBones = {},
    channels = [],
    samplers = [],
    accessors = [],
    bufferViews = [];
  const chunks = [];
  let byteLength = 0;
  const accessor = (values, type) => {
    const data = new Float32Array(values);
    const bufferView =
      bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: data.byteLength }) - 1;
    chunks.push(new Uint8Array(data.buffer));
    byteLength += data.byteLength;
    return (
      accessors.push({
        bufferView,
        componentType: 5126,
        type,
        count: values.length / (type === 'VEC4' ? 4 : type === 'VEC3' ? 3 : 1),
      }) - 1
    );
  };
  const time = accessor([0, 1], 'SCALAR');
  const track = (node, path, value) => {
    const output = accessor([...value, ...value], path === 'rotation' ? 'VEC4' : 'VEC3');
    const sampler = samplers.push({ input: time, output, interpolation: 'STEP' }) - 1;
    channels.push({ sampler, target: { node, path } });
  };
  for (const [name, rotation] of rotations) {
    const node = nodes.push({ name }) - 1;
    humanBones[name] = { node };
    track(node, 'rotation', rotation);
    if (name === 'hips') track(node, 'translation', hip);
  }
  const binary = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    binary.set(chunk, offset);
    offset += chunk.length;
  }
  return {
    asset: { version: '2.0', generator: 'Mika VRoid pose importer' },
    extensionsUsed: ['VRMC_vrm_animation'],
    extensions: { VRMC_vrm_animation: { specVersion: '1.0', humanoid: { humanBones } } },
    nodes,
    animations: [{ name: 'VRoid pose', samplers, channels }],
    buffers: [
      {
        byteLength,
        uri: 'data:application/octet-stream;base64,' + btoa(String.fromCharCode(...binary)),
      },
    ],
    bufferViews,
    accessors,
  };
}
