import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {AvatarCamera} from '../web/avatar-camera.mjs';

// Browser timer functions reject an instance of AvatarCamera as their receiver.
const originalSchedule=globalThis.setTimeout,originalCancel=globalThis.clearTimeout;
let schedules=0,cancels=0;
globalThis.setTimeout=function(){assert.equal(this,globalThis);schedules++;return 1;};
globalThis.clearTimeout=function(){assert.equal(this,globalThis);cancels++;};
try{
  const controls={addEventListener(){},enableDamping:false,update(){}};
  const timers=new AvatarCamera({camera:{},controls,view:()=> 'portrait',frame(){},persist:async()=>{}});
  timers.activate('builtin',null);timers.defer();await timers.flush();
  assert.ok(schedules>0);assert.ok(cancels>0);
}finally{globalThis.setTimeout=originalSchedule;globalThis.clearTimeout=originalCancel;}

function fixture(saved=null){
  const dom=new JSDOM('<canvas></canvas>'),canvas=dom.window.document.querySelector('canvas');
  Object.defineProperties(canvas,{clientWidth:{value:640},clientHeight:{value:480}});
  canvas.setPointerCapture=()=>{};canvas.releasePointerCapture=()=>{};
  const camera=new THREE.PerspectiveCamera(28,640/480,.01,30);
  const controls=new OrbitControls(camera,canvas);controls.enablePan=true;controls.enableDamping=true;
  let view='portrait';const writes=[];
  const frame=()=>{camera.position.set(0,view==='portrait'?1.3:.8,view==='portrait'?3:5);controls.target.set(0,view==='portrait'?1.3:.8,0);controls.update();};
  const state=new AvatarCamera({camera,controls,view:()=>view,frame,
    persist:async(id,pose)=>{writes.push({id,pose:structuredClone(pose)});},schedule:()=>1,cancel:()=>{}});
  state.activate('builtin',saved);
  function drag(shift){
    const fire=(target,type,x,y)=>{
      const event=new dom.window.MouseEvent(type,{button:0,buttons:type==='pointerup'?0:1,clientX:x,clientY:y,shiftKey:shift,bubbles:true});
      Object.defineProperties(event,{pointerId:{value:1},pointerType:{value:'mouse'}});target.dispatchEvent(event);
    };
    fire(canvas,'pointerdown',100,100);fire(dom.window.document,'pointermove',180,140);fire(dom.window.document,'pointerup',180,140);
    for(let i=0;i<250;i++)controls.update();
  }
  return{dom,camera,controls,state,writes,drag,setView:value=>{view=value;},close:()=>{controls.dispose();dom.window.close();}};
}

const f=fixture(),target=f.controls.target.clone(),rotation=f.camera.quaternion.clone();
f.drag(true);
assert.ok(f.controls.target.distanceTo(target)>.01,'Shift + left mouse must pan');
assert.ok(f.camera.quaternion.angleTo(rotation)<1e-6,'Panning must preserve rotation');
await f.state.flush();assert.equal(f.writes.length,1);assert.equal(f.writes[0].id,'builtin');
const panned=f.state.capture(),orbitTarget=f.controls.target.clone();
f.drag(false);assert.ok(f.camera.quaternion.angleTo(rotation)>.01,'Left mouse without Shift must rotate');
assert.ok(f.controls.target.distanceTo(orbitTarget)<1e-6);
await f.state.flush();const saved=f.writes.at(-1).pose;
const reloaded=fixture(saved);assert.ok(reloaded.camera.position.distanceTo(f.camera.position)<1e-6);
assert.ok(reloaded.camera.quaternion.angleTo(f.camera.quaternion)<1e-6,'Rotation must restore from camera position and target');
assert.ok(reloaded.controls.target.distanceTo(f.controls.target)<1e-6);
await f.state.flush();f.state.activate('other-model',null);assert.equal(f.state.custom,false);
f.state.activate('builtin',panned);assert.ok(f.camera.position.distanceTo(new THREE.Vector3().fromArray(saved.position))<1e-6,'Cached latest pose wins over stale catalog metadata');
// Reset while damping is still active must not drift back toward the old pose.
f.controls.dispatchEvent({type:'start'});f.controls.rotateLeft(.4);f.controls.update();
f.setView('body');await f.state.reset();for(let i=0;i<250;i++)f.controls.update();
assert.ok(f.camera.position.distanceTo(new THREE.Vector3(0,.8,5))<1e-6);
assert.ok(f.controls.target.distanceTo(new THREE.Vector3(0,.8,0))<1e-6);
assert.equal(f.writes.at(-1).pose,null);assert.equal(f.state.custom,false);
f.state.activate('other-model',null);f.state.activate('builtin',saved);assert.equal(f.state.custom,false,'Reset must survive switching away and back');
f.close();reloaded.close();
console.log('OK: real OrbitControls Shift-pan/plain rotation, persisted camera orientation and zoom, model-specific cache, preset reset without damping drift.');
