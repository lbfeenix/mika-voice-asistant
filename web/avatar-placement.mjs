import { VRMUtils } from '@pixiv/three-vrm';
import { Box3, Vector3 } from 'three';

// Use the rendered vertices, since cached bounds can include unused morph ranges.
// Detached geometry outside the humanoid's vertical range must not set the zoom.
export function avatarPlacement(vrm) {
  vrm.scene.updateMatrixWorld(true);
  const bonePosition = (name) => vrm.humanoid.getRawBoneNode(name)?.getWorldPosition(new Vector3());
  const head = bonePosition('head'),
    feet = ['leftFoot', 'rightFoot'].map(bonePosition).filter(Boolean);
  const footY = feet.length ? Math.min(...feet.map((foot) => foot.y)) : NaN;
  const stature = head?.y - footY;
  const hasBodyRange = Number.isFinite(stature) && stature > 0;
  const box = new Box3(),
    ignoredMeshes = [],
    vertex = new Vector3();
  vrm.scene.traverse((object) => {
    if (!object.isMesh) return;
    // Measure this mesh alone; child meshes are checked independently.
    const bounds = new Box3(),
      positions = object.geometry?.attributes.position;
    if (!positions) return;
    for (let index = 0; index < positions.count; index++) {
      object.getVertexPosition(index, vertex).applyMatrix4(object.matrixWorld);
      bounds.expandByPoint(vertex);
    }
    if (bounds.isEmpty()) return;
    if (
      hasBodyRange &&
      (bounds.min.y > head.y + stature * 0.3 || bounds.max.y < footY - stature * 0.2)
    ) {
      ignoredMeshes.push(object.name || object.uuid);
      return;
    }
    box.union(bounds);
  });
  const height = box.max.y - box.min.y;
  if (!Number.isFinite(height) || height <= 0) throw new Error('The model has no valid geometry.');
  const hips = vrm.humanoid.getRawBoneNode('hips');
  const center = hips ? hips.getWorldPosition(new Vector3()) : box.getCenter(new Vector3());
  return { height, offset: new Vector3(-center.x, -box.min.y, -center.z), ignoredMeshes };
}

// Expressions drive the eyes and jaw independently of body motion on both displays.
export function prepareAvatarRig(gltf) {
  const vrm = gltf.userData.vrm;
  if (!vrm?.humanoid) throw new Error('The model does not contain a VRM humanoid.');
  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  VRMUtils.combineSkeletons(gltf.scene);
  VRMUtils.rotateVRM0(vrm);
  const bones = {};
  for (const [name, { node }] of Object.entries(vrm.humanoid.normalizedHumanBones))
    if (!['leftEye', 'rightEye', 'jaw'].includes(name)) bones[name] = node;
  if (!bones.hips || !bones.head) throw new Error('The model has no valid humanoid skeleton.');
  vrm.scene.traverse((o) => {
    o.frustumCulled = false;
  });
  return { vrm, bones };
}
