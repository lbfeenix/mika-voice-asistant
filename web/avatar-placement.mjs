import {Box3,Vector3} from 'three';

// Accessories can make the geometry bounds asymmetric. Anchor the body to
// its hips instead, while retaining the full geometry height and floor level.
export function avatarPlacement(vrm){
  const box=new Box3().setFromObject(vrm.scene),height=box.max.y-box.min.y;
  if(!Number.isFinite(height)||height<=0)throw new Error('The model has no valid geometry.');
  const hips=vrm.humanoid.getRawBoneNode('hips');
  const center=hips?hips.getWorldPosition(new Vector3()):box.getCenter(new Vector3());
  return {height,offset:new Vector3(-center.x,-box.min.y,-center.z)};
}
