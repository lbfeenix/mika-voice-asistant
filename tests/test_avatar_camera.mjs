import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {AvatarCamera,blockShiftLeftDrag} from '../web/avatar-camera.mjs';

// Browser timer functions reject an instance of AvatarCamera as their receiver.
const originalSchedule=globalThis.setTimeout,originalCancel=globalThis.clearTimeout;
let schedules=0,cancels=0;
globalThis.setTimeout=function(){assert.equal(this,globalThis);schedules++;return 1;};
globalThis.clearTimeout=function(){assert.equal(this,globalThis);cancels++;};
try{
  const controls={addEventListener(){},enableDamping:false,update(){},target:{toArray:()=>[0,0,0]}};
  const timers=new AvatarCamera({camera:{position:{toArray:()=>[0,0,3]}},controls,view:()=> 'portrait',frame(){},persist:async()=>{}});
  timers.activate('builtin',null);timers.defer();await timers.flush();
  assert.ok(schedules>0);assert.ok(cancels>0);
}finally{globalThis.setTimeout=originalSchedule;globalThis.clearTimeout=originalCancel;}

function fixture(saved=null){
  const dom=new JSDOM('<canvas></canvas>'),canvas=dom.window.document.querySelector('canvas');
  Object.defineProperties(canvas,{clientWidth:{value:640},clientHeight:{value:480}});
  canvas.setPointerCapture=()=>{};canvas.releasePointerCapture=()=>{};
  const camera=new THREE.PerspectiveCamera(28,640/480,.01,30);
  blockShiftLeftDrag(canvas);
  const controls=new OrbitControls(camera,canvas);controls.enablePan=true;controls.enableDamping=true;
  let view='portrait';const writes=[];
  const frame=(preset=view)=>{camera.position.set(0,preset==='portrait'?1.3:.8,preset==='portrait'?3:5);controls.target.set(0,preset==='portrait'?1.3:.8,0);controls.update();};
  const state=new AvatarCamera({camera,controls,view:()=>view,frame,
    persist:async(id,pose)=>{writes.push({id,pose:structuredClone(pose)});},schedule:()=>1,cancel:()=>{}});
  state.activate('builtin',saved);
  function drag(button=0,shift=false){
    const fire=(target,type,x,y)=>{
      const event=new dom.window.MouseEvent(type,{button,buttons:type==='pointerup'?0:button===2?2:button===1?4:1,clientX:x,clientY:y,shiftKey:shift,bubbles:true});
      Object.defineProperties(event,{pointerId:{value:1},pointerType:{value:'mouse'}});target.dispatchEvent(event);
    };
    fire(canvas,'pointerdown',100,100);fire(dom.window.document,'pointermove',180,140);fire(dom.window.document,'pointerup',180,140);
    for(let i=0;i<250;i++)controls.update();
  }
  function click(){
    for(const type of ['pointerdown','pointerup']){
      const event=new dom.window.MouseEvent(type,{button:0,buttons:type==='pointerup'?0:1,clientX:100,clientY:100,bubbles:true});
      Object.defineProperties(event,{pointerId:{value:1},pointerType:{value:'mouse'}});(type==='pointerdown'?canvas:dom.window.document).dispatchEvent(event);
    }
    controls.update();
  }
  return{dom,camera,controls,state,writes,drag,click,setView:value=>{view=value;},close:()=>{controls.dispose();dom.window.close();}};
}

const f=fixture(),target=f.controls.target.clone(),rotation=f.camera.quaternion.clone();
f.click();f.click();await f.state.flush();assert.equal(f.writes.length,0,'Click or double click without camera motion must not save');assert.equal(f.state.custom,false,'Click must not lock automatic framing');
f.drag(0,true);await f.state.flush();assert.ok(f.controls.target.distanceTo(target)<1e-6);assert.ok(f.camera.quaternion.angleTo(rotation)<1e-6);assert.equal(f.writes.length,0,'Disabled Shift-left must not move or save the camera');
f.drag(2);
assert.ok(f.controls.target.distanceTo(target)>.01,'Right mouse must pan');
assert.ok(f.camera.quaternion.angleTo(rotation)<1e-6,'Panning must preserve rotation');
await f.state.flush();assert.equal(f.writes.length,1);assert.equal(f.writes[0].id,'builtin');
f.click();f.click();await f.state.flush();assert.equal(f.writes.length,1,'Clicks on a saved custom view must not write it again');
const panned=f.state.capture(),orbitTarget=f.controls.target.clone();
f.drag(0);assert.ok(f.camera.quaternion.angleTo(rotation)>.01,'Left mouse without Shift must rotate');
assert.ok(f.controls.target.distanceTo(orbitTarget)<1e-6);
await f.state.flush();const saved=f.writes.at(-1).pose;
const reloaded=fixture(saved);assert.ok(reloaded.camera.position.distanceTo(f.camera.position)<1e-6);
assert.ok(reloaded.camera.quaternion.angleTo(f.camera.quaternion)<1e-6,'Rotation must restore from camera position and target');
assert.ok(reloaded.controls.target.distanceTo(f.controls.target)<1e-6);
await f.state.flush();f.state.activate('other-model',null);assert.equal(f.state.custom,false);
f.state.activate('builtin',panned);assert.ok(f.camera.position.distanceTo(new THREE.Vector3().fromArray(saved.position))<1e-6,'Cached latest pose wins over stale catalog metadata');
// Switching framing preserves orbit orientation, pan and relative zoom.
const beforeRotation=f.camera.quaternion.clone(),beforeOrbit=f.camera.position.clone().sub(f.controls.target),beforePan=f.controls.target.clone().sub(new THREE.Vector3(0,1.3,0));
f.setView('body');await f.state.changeView();
assert.ok(f.camera.quaternion.angleTo(beforeRotation)<1e-6,'Switching framing must not reset rotation');
assert.ok(f.controls.target.clone().sub(new THREE.Vector3(0,.8,0)).distanceTo(beforePan)<1e-6,'Switching framing preserves custom pan');
assert.ok(f.camera.position.clone().sub(f.controls.target).distanceTo(beforeOrbit.clone().multiplyScalar(5/3))<1e-6,'Relative zoom is retained');
assert.equal(f.writes.at(-1).pose.view,'body');
f.setView('portrait');await f.state.changeView();assert.ok(f.camera.position.distanceTo(new THREE.Vector3().fromArray(saved.position))<1e-6,'Framing roundtrip preserves the custom view');
// Reset while damping is still active must not drift back toward the old pose.
f.controls.dispatchEvent({type:'start'});f.controls.rotateLeft(.4);f.controls.update();
f.setView('body');await f.state.reset();for(let i=0;i<250;i++)f.controls.update();
assert.ok(f.camera.position.distanceTo(new THREE.Vector3(0,.8,5))<1e-6);
assert.ok(f.controls.target.distanceTo(new THREE.Vector3(0,.8,0))<1e-6);
assert.equal(f.writes.at(-1).pose,null);assert.equal(f.state.custom,false);
f.state.activate('other-model',null);f.state.activate('builtin',saved);assert.equal(f.state.custom,false,'Reset must survive switching away and back');
const zoom=fixture(),distance=zoom.camera.position.distanceTo(zoom.controls.target);zoom.drag(1);assert.ok(Math.abs(zoom.camera.position.distanceTo(zoom.controls.target)-distance)>.01,'Middle mouse still zooms');await zoom.state.flush();assert.equal(zoom.writes.length,1);zoom.close();
const converted=fixture(saved),convertedRotation=converted.camera.quaternion.clone();converted.setView('body');converted.state.activate('builtin',saved);await converted.state.flush();
assert.ok(converted.camera.quaternion.angleTo(convertedRotation)<1e-6,'Loading a saved camera from another framing does not reset orientation');assert.equal(converted.writes.at(-1).pose.view,'body');converted.close();
const automatic=fixture();automatic.setView('body');await automatic.state.changeView();assert.equal(automatic.state.custom,false);assert.equal(automatic.writes.length,0,'Default framing switch does not create a custom saved camera');assert.ok(automatic.camera.position.distanceTo(new THREE.Vector3(0,.8,5))<1e-6);automatic.close();
f.close();reloaded.close();
console.log('OK: real OrbitControls right-pan/plain rotation/middle zoom and disabled Shift-left, persisted camera orientation and zoom, model-specific cache, preset reset without damping drift.');
