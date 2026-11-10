import assert from 'node:assert/strict';
import {BoxGeometry,Mesh,MeshBasicMaterial,Vector3} from 'three';
import {sampleRig} from './vrma_fixture.mjs';
import {avatarPlacement} from '../web/avatar-placement.mjs';

for(const version of ['0','1']){
  const vrm=sampleRig(version);
  const body=new Mesh(new BoxGeometry(.4,1.8,.3),new MeshBasicMaterial());
  body.position.y=.9;vrm.scene.add(body);
  // An off-center accessory must not drag the body's center away from the camera.
  const accessory=new Mesh(new BoxGeometry(.2,.2,.2),body.material);
  accessory.position.set(1.2,1.5,-.6);vrm.scene.add(accessory);
  vrm.scene.position.set(.7,-.2,.4);
  const {height,offset}=avatarPlacement(vrm);
  assert.ok(Math.abs(height-1.8)<1e-6);
  vrm.scene.position.add(offset);vrm.scene.updateMatrixWorld(true);
  const hips=vrm.humanoid.getRawBoneNode('hips').getWorldPosition(new Vector3());
  assert.ok(Math.abs(hips.x)<1e-6,'Body is horizontally centered despite asymmetric geometry');
  assert.ok(Math.abs(hips.z)<1e-6,'Body depth is centered for oblique camera angles');
  assert.ok(Math.abs(body.getWorldPosition(new Vector3()).y-.9)<1e-6,'Geometry stays grounded');
  const repeated=avatarPlacement(vrm);
  assert.ok(repeated.offset.length()<1e-6,'Placement is stable when applied again');
  body.geometry.dispose();accessory.geometry.dispose();body.material.dispose();
}
console.log('OK: VRM 0/1 body centering ignores asymmetric accessories, preserves grounding and is idempotent.');
