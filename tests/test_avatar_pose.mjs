import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {VRMHumanoid} from '@pixiv/three-vrm';
import {applyArmPose} from '../web/avatar-pose.mjs';

// Use the shipped model's real bone positions and transforms, without textures/GPU.
const buffer=fs.readFileSync('web/assets/avatar.vrm');
const gltf=JSON.parse(buffer.subarray(20,20+buffer.readUInt32LE(12)).toString());
const nodes=gltf.nodes.map(n=>{
  const node=new THREE.Object3D();
  if(n.translation)node.position.fromArray(n.translation);
  if(n.rotation)node.quaternion.fromArray(n.rotation);
  if(n.scale)node.scale.fromArray(n.scale);
  return node;
});
gltf.nodes.forEach((n,i)=>(n.children||[]).forEach(child=>nodes[i].add(nodes[child])));
const scene=new THREE.Scene();
gltf.scenes[gltf.scene||0].nodes.forEach(i=>scene.add(nodes[i]));
scene.updateMatrixWorld(true);
const humanBones=Object.fromEntries(Object.entries(gltf.extensions.VRMC_vrm.humanoid.humanBones).map(([name,b])=>[name,{node:nodes[b.node]}]));
const humanoid=new VRMHumanoid(humanBones);
scene.add(humanoid.normalizedHumanBonesRoot);
const bones=Object.fromEntries(Object.keys(humanBones).map(name=>[name,humanoid.getNormalizedBoneNode(name)]));
const position=name=>bones[name].getWorldPosition(new THREE.Vector3());
function frame(t=null){applyArmPose(bones,t);scene.updateMatrixWorld(true);}
frame();
const rest=position('rightHand');
for(const side of ['left','right']){
  assert.ok(position(side+'LowerArm').y<position(side+'UpperArm').y-.15,'Rest elbow should hang below shoulder');
  assert.ok(position(side+'Hand').y<position(side+'LowerArm').y-.15,'Rest hand should hang below elbow');
}
const palmAngles=[];
for(let t=0;t<=2.6;t+=.02){
  frame(t);
  const hand=position('rightHand'),shoulder=position('rightUpperArm');
  assert.ok(hand.z>=shoulder.z-.02,'Wave must not swing the hand behind the body');
  if(t>=.4&&t<=2.2){
    assert.ok(hand.y>position('rightLowerArm').y+.15,'Raised hand must be above elbow');
    assert.ok(hand.y>shoulder.y+.1,'Raised hand should reach beside head');
    palmAngles.push(bones.rightHand.rotation.z);
  }
}
assert.ok(Math.max(...palmAngles)-Math.min(...palmAngles)>.5,'Wrist should wave sideways');
frame(2.6);assert.ok(position('rightHand').distanceTo(rest)<1e-6,'Arm must return to rest');
console.log('OK: actual VRM skeleton — arms down, hand raised in front, lateral wrist wave and return to rest.');
const leftRest=position('leftHand');
for(let t=0;t<=2.6;t+=.02){
  applyArmPose(bones,t,'left');scene.updateMatrixWorld(true);
  const hand=position('leftHand'),shoulder=position('leftUpperArm');
  assert.ok(hand.z>=shoulder.z-.02,'Left hand must not move behind the body');
  assert.ok(position('rightHand').distanceTo(rest)<1e-6,'Right hand must stay down during a left-hand wave');
  if(t>=.4&&t<=2.2){
    assert.ok(hand.y>position('leftLowerArm').y+.15,'Left hand must rise above elbow');
    assert.ok(hand.y>shoulder.y+.1,'Left hand must reach beside head');
  }
}
applyArmPose(bones,2.6,'left');scene.updateMatrixWorld(true);
assert.ok(position('leftHand').distanceTo(leftRest)<1e-6);
console.log('OK: left-hand wave mirrored on the real model, right hand at rest and neutral return.');
