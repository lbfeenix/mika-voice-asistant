import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {sampleRig} from './vrma_fixture.mjs';
import {exportGestureVRMA,loadVRMA,inspectVRMA,VRMAPlayback} from '../web/avatar-vrma.mjs';
import {applyArmPose,applyGesturePose} from '../web/avatar-pose.mjs';
import {AvatarGestures} from '../web/avatar-gestures.mjs';
if(!globalThis.ProgressEvent)globalThis.ProgressEvent=class{constructor(type,options){Object.assign(this,{type},options);}};
const vrm=sampleRig(),bones=Object.fromEntries(Object.entries(vrm.humanoid.normalizedHumanBones).map(([name,{node}])=>[name,node]));
const before=Object.fromEntries(Object.entries(bones).map(([name,node])=>[name,node.quaternion.toArray()]));
for(const kind of ['bow','wake','waveBoth','explain','explainLeft','explainBoth','think','welcome','amused','curious']){
  const data=exportGestureVRMA(vrm,kind,1),doc=inspectVRMA(data);
  assert.equal(doc.extensions.VRMC_vrm_animation.specVersion,'1.0');
  assert.ok(doc.extensions.VRMC_vrm_animation.humanoid.humanBones.leftFoot);
  assert.ok(!doc.meshes&&!doc.images);
  const animation=await loadVRMA(data),player=new VRMAPlayback();
  player.play(animation,vrm,0);
  vrm.humanoid.resetNormalizedPose();applyArmPose(bones);player.apply(1.5);
  const actual=Object.fromEntries(Object.entries(bones).map(([name,node])=>[name,node.quaternion.clone()]));
  vrm.humanoid.resetNormalizedPose();
  const gestures=new AvatarGestures();gestures.request(kind,0);const gesture=gestures.sample(1.5);
  applyArmPose(bones,gesture?.kind==='wave'?gesture.age:null,gesture?.side,1);applyGesturePose(bones,gesture,1);
  for(const name of ['head','neck','spine','leftUpperArm','rightUpperArm','rightHand','leftLowerArm','leftHand']){
    assert.ok(actual[name].angleTo(bones[name].quaternion)<.001,`${kind}: roundtrip ${name}`);
  }
  assert.equal(player.apply(200),false);assert.equal(player.playing,false);
  player.clear();vrm.humanoid.resetNormalizedPose();
}
vrm.humanoid.resetNormalizedPose();
assert.deepEqual(Object.fromEntries(Object.entries(bones).map(([name,node])=>[name,node.quaternion.toArray()])),before);
const bow=exportGestureVRMA(vrm,'bow',1);
fs.mkdirSync('test-output/vrma',{recursive:true});fs.writeFileSync('test-output/vrma/mika-bow.vrma',Buffer.from(bow));
assert.throws(()=>inspectVRMA(new ArrayBuffer(20)));
const tampered=inspectVRMA(bow);tampered.buffers[0].uri='https://example.com/file';
const json=JSON.stringify(tampered),bytes=new TextEncoder().encode(json),size=(bytes.length+3)&~3;
const evil=new ArrayBuffer(20+size),view=new DataView(evil);
[0x46546c67,2,evil.byteLength,size,0x4e4f534a].forEach((v,i)=>view.setUint32(i*4,v,true));
new Uint8Array(evil).fill(32,20);new Uint8Array(evil).set(bytes,20);
assert.throws(()=>inspectVRMA(evil),/external files/);
console.log('OK: ten real-skeleton VRMA roundtrips, complete humanoid, authored rotation preservation, playback and external URL rejection.');

bones.head.rotation.set(.2,.3,.4);const liveHead=bones.head.quaternion.clone();
exportGestureVRMA(vrm,'bow');assert.ok(liveHead.angleTo(bones.head.quaternion)<1e-6,'Export must not mutate the live pose');
vrm.humanoid.resetNormalizedPose();
const rooted=await loadVRMA(bow),hips=bones.hips,rest=hips.position.clone();
rooted.duration=1;
rooted.humanoidTracks.translation.set('hips',new THREE.VectorKeyframeTrack('hips.position',[0,1],[10,rest.y,10,20,rest.y-.1,20]));
const stationary=new VRMAPlayback();stationary.play(rooted,vrm,0);stationary.apply(.5);
assert.equal(hips.position.x,rest.x);assert.equal(hips.position.z,rest.z);
assert.ok(hips.position.y<rest.y,'Vertical hips movement remains available without horizontal travel');
console.log('OK: export leaves live pose untouched; playback preserves vertical hip motion but locks horizontal movement.');

// Reproduce an authoring export whose rest skeleton already has its arms down.
function relaxedRestFile(removeStaticTracks=false){
  const doc=inspectVRMA(bow),mapping=doc.extensions.VRMC_vrm_animation.humanoid.humanBones;
  const armNodes=new Set();
  for(const side of ['left','right']){
    const sign=side==='left'?-1:1;
    for(const [part,angle] of [['UpperArm',1.28],['LowerArm',.12]]){
      const index=mapping[side+part].node;armNodes.add(index);
      doc.nodes[index].rotation=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),sign*angle).toArray();
    }
  }
  if(removeStaticTracks)doc.animations[0].channels=doc.animations[0].channels.filter(channel=>!armNodes.has(channel.target.node));
  const oldJSON=new DataView(bow).getUint32(12,true),bin=new Uint8Array(bow,28+oldJSON);
  const json=new TextEncoder().encode(JSON.stringify(doc)),size=(json.length+3)&~3;
  const result=new ArrayBuffer(28+size+bin.length),view=new DataView(result),bytes=new Uint8Array(result);
  [0x46546c67,2,result.byteLength,size,0x4e4f534a].forEach((value,i)=>view.setUint32(i*4,value,true));
  bytes.fill(32,20,20+size);bytes.set(json,20);
  view.setUint32(20+size,bin.length,true);view.setUint32(24+size,0x004e4942,true);bytes.set(bin,28+size);
  return result;
}
for(const omitStatic of [false,true]){
  const corrected=await loadVRMA(relaxedRestFile(omitStatic));
  const canonical=await loadVRMA(bow);
  for(const name of ['leftUpperArm','rightUpperArm','leftLowerArm','rightLowerArm','leftHand','rightHand','head']){
    const a=corrected.humanoidTracks.rotation.get(name).createInterpolant();
    const b=canonical.humanoidTracks.rotation.get(name).createInterpolant();
    for(const t of [0,.5,1.5,3.5])assert.ok(new THREE.Quaternion().fromArray(a.evaluate(t)).angleTo(new THREE.Quaternion().fromArray(b.evaluate(t)))<.01,`${name}: relaxed rest must retain authored arms-down pose, delta=${new THREE.Quaternion().fromArray(a.evaluate(t)).angleTo(new THREE.Quaternion().fromArray(b.evaluate(t)))}`);
  }
}
console.log('OK: relaxed-rest VRMA keeps arms down, including exports with omitted static arm tracks.');

const transition=await loadVRMA(bow),blended=new VRMAPlayback();
vrm.humanoid.resetNormalizedPose();blended.play(transition,vrm,0);
const liveIdle=new THREE.Quaternion().setFromEuler(new THREE.Euler(.035,.075,.03));
const sampleTransition=t=>{
  bones.head.quaternion.copy(liveIdle);
  blended.apply(t);
  return bones.head.quaternion.clone();
};
assert.ok(sampleTransition(0).angleTo(liveIdle)<1e-6,'VRMA starts at the live idle pose');
assert.ok(sampleTransition(.05).angleTo(liveIdle)<.01,'Opening blend must not snap toward center');
assert.ok(sampleTransition(.5).angleTo(liveIdle)>.03,'VRMA takes over after the blend');
assert.ok(sampleTransition(transition.duration-.05).angleTo(liveIdle)<.01,'Ending blend approaches live idle');
assert.ok(sampleTransition(transition.duration).angleTo(liveIdle)<1e-6,'VRMA ends at the live idle pose');
console.log('OK: VRMA fades smoothly from and back to the running idle pose without a center snap.');

const alive=new VRMAPlayback(),held=await loadVRMA(bow);
vrm.humanoid.resetNormalizedPose();alive.play(held,vrm,0);
const idleLayer=new Map([[bones.head,liveIdle]]);
const heldQ=new THREE.Quaternion().fromArray(held.humanoidTracks.rotation.get('head').createInterpolant().evaluate(1.5)).normalize();
bones.head.quaternion.copy(liveIdle);alive.apply(1.5,idleLayer);
const halfIdle=new THREE.Quaternion().slerp(liveIdle,.5);
assert.ok(bones.head.quaternion.angleTo(heldQ.clone().multiply(halfIdle))<1e-6,'Held VRMA pose has exactly half-strength additive idle');
bones.head.quaternion.copy(liveIdle);alive.apply(0,idleLayer);
assert.ok(bones.head.quaternion.angleTo(liveIdle)<1e-6,'Additive layer retains a seamless start');
bones.head.quaternion.copy(liveIdle);alive.apply(held.duration,idleLayer);
assert.ok(bones.head.quaternion.angleTo(liveIdle)<1e-6,'Additive layer returns seamlessly to full idle');
held.humanoidTracks.rotation.delete('head');alive.play(held,vrm,0);
bones.head.quaternion.copy(liveIdle);alive.apply(1.5,idleLayer);
assert.ok(bones.head.quaternion.angleTo(halfIdle)<1e-6,'Untracked head also uses half-strength idle');
console.log('OK: 50% additive idle survives held poses, including untracked bones, and fades smoothly.');

const composite=await loadVRMA(exportGestureVRMA(vrm,'test',1));
assert.ok(Math.abs(composite.duration-6.8)<.001,'Complete gesture test can be downloaded too');
const compositeLeft=composite.humanoidTracks.rotation.get('leftUpperArm').createInterpolant();
assert.ok(new THREE.Quaternion().fromArray(compositeLeft.evaluate(3.8)).angleTo(new THREE.Quaternion().fromArray(compositeLeft.evaluate(0)))>.5,'Composite export includes the left-hand wave');
console.log('OK: full gesture test is exported as a complete 6.8-second VRMA.');
