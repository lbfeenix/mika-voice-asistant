import fs from 'node:fs';
import * as THREE from 'three';
import { VRMHumanoid } from '@pixiv/three-vrm';
export function sampleRig(metaVersion = '1', modelPath = 'web/assets/avatars/avatar.vrm') {
  const buffer = fs.readFileSync(modelPath);
  const gltf = JSON.parse(buffer.subarray(20, 20 + buffer.readUInt32LE(12)).toString());
  const nodes = gltf.nodes.map((n) => {
    const node = new THREE.Object3D();
    if (n.translation) node.position.fromArray(n.translation);
    if (n.rotation) node.quaternion.fromArray(n.rotation);
    if (n.scale) node.scale.fromArray(n.scale);
    if (metaVersion === '0') {
      node.position.x *= -1;
      node.position.z *= -1;
      node.quaternion.x *= -1;
      node.quaternion.z *= -1;
    }
    return node;
  });
  gltf.nodes.forEach((n, i) => (n.children || []).forEach((child) => nodes[i].add(nodes[child])));
  const scene = new THREE.Scene();
  gltf.scenes[gltf.scene || 0].nodes.forEach((i) => scene.add(nodes[i]));
  scene.updateMatrixWorld(true);
  const humanBones = Object.fromEntries(
    Object.entries(gltf.extensions.VRMC_vrm.humanoid.humanBones).map(([name, b]) => [
      name,
      { node: nodes[b.node] },
    ]),
  );
  const humanoid = new VRMHumanoid(humanBones);
  scene.add(humanoid.normalizedHumanBonesRoot);
  if (metaVersion === '0') scene.rotation.y = Math.PI;
  return { humanoid, scene, meta: { metaVersion } };
}
