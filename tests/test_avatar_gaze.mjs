import assert from 'node:assert/strict';
import { Object3D, Vector3, Quaternion } from 'three';
import { VRMLookAt } from '@pixiv/three-vrm';
import { sampleRig } from './vrma_fixture.mjs';
import { AvatarGaze } from '../web/avatar-gaze.mjs';
function setup(legacy = false) {
  const vrm = sampleRig();
  if (legacy) {
    vrm.meta.metaVersion = '0';
    vrm.scene.rotation.y = Math.PI;
    vrm.scene.updateMatrixWorld(true);
  }
  const bones = Object.fromEntries(
    Object.entries(vrm.humanoid.normalizedHumanBones).map(([key, { node }]) => [key, node]),
  );
  const applied = [];
  vrm.lookAt = new VRMLookAt(vrm.humanoid, {
    applyYawPitch: (yaw, pitch) => applied.push([yaw, pitch]),
  });
  if (legacy) vrm.lookAt.faceFront.set(0, 0, -1);
  const camera = new Object3D(),
    gaze = new AvatarGaze();
  const origin = bones.head.getWorldPosition(new Vector3());
  camera.position.copy(origin).add(new Vector3(1.5, 0.3, 3));
  const tick = (enabled = true, extra = {}) => {
    vrm.humanoid.resetNormalizedPose();
    gaze.update({ vrm, bones, camera, enabled, dt: 1 / 60, ...extra });
    vrm.humanoid.update();
    vrm.lookAt.update(1 / 60);
  };
  return { vrm, bones, camera, gaze, applied, tick };
}
for (const legacy of [false, true]) {
  const { vrm, bones, camera, gaze, applied, tick } = setup(legacy);
  for (let i = 0; i < 180; i++) tick();
  const target = camera
    .getWorldPosition(new Vector3())
    .sub(bones.head.getWorldPosition(new Vector3()))
    .normalize();
  const facing = vrm.lookAt.faceFront
    .clone()
    .applyQuaternion(bones.head.getWorldQuaternion(new Quaternion()))
    .normalize();
  assert.ok(facing.dot(target) > 0.98, 'Head faces the camera on both VRM orientations');
  assert.ok(Math.abs(gaze.yaw) <= 0.55 && Math.abs(gaze.pitch) <= 0.25);
  assert.ok(
    applied.length > 0 && applied.flat().every(Number.isFinite),
    'Official eye Look At receives valid angles',
  );
  assert.equal(vrm.lookAt.target, gaze.eyeTarget);
  for (let i = 0; i < 180; i++) tick(false);
  assert.equal(vrm.lookAt.target, null);
  assert.equal(vrm.lookAt.yaw, 0);
  assert.equal(vrm.lookAt.pitch, 0);
  assert.ok(
    bones.head.quaternion.angleTo(new Quaternion()) < 0.0001,
    'Disabling returns head smoothly to authored pose',
  );
}
const rig = setup();
for (let i = 0; i < 120; i++) rig.tick();
for (const extra of [{ gesture: { kind: 'bow', weight: 1 } }, { imported: true }]) {
  for (let i = 0; i < 180; i++) rig.tick(true, extra);
  assert.ok(Math.abs(rig.gaze.yaw) < 0.0001, 'Head animation takes priority');
  assert.equal(rig.vrm.lookAt.target, rig.gaze.eyeTarget, 'Eye tracking remains independent');
}
rig.camera.position.z = -3;
for (let i = 0; i < 180; i++) rig.tick();
assert.ok(Math.abs(rig.gaze.yaw) < 0.0001, 'Do not twist head to follow a camera behind the body');
const fallback = setup();
delete fallback.vrm.lookAt;
delete fallback.bones.neck;
for (let i = 0; i < 120; i++) {
  fallback.vrm.humanoid.resetNormalizedPose();
  fallback.gaze.update({ ...fallback, enabled: true, dt: 1 / 60 });
}
assert.ok(Number.isFinite(fallback.gaze.yaw), 'Missing Look At and neck are supported');
console.log(
  'OK: camera gaze, VRM 0/1 orientations, official eye updates, motion bounds, animation priority and neutral reset.',
);
