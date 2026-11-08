import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {JSDOM} from 'jsdom';
import {sampleRig} from './vrma_fixture.mjs';
import {mountMusicPanel} from '../web/music-ui.mjs';
import {MusicDance,applyMusicPose,bindMusicDance} from '../web/avatar-music.mjs';
import {MusicLegs} from '../web/avatar-music-legs.mjs';
import {MusicAnimations} from '../web/music-animations.mjs';
import {applyArmPose,applyGesturePose,AvatarPoseFrame} from '../web/avatar-pose.mjs';
import {AvatarGestures} from '../web/avatar-gestures.mjs';
import {AvatarTest} from '../web/avatar-test.mjs';
import {AvatarGaze} from '../web/avatar-gaze.mjs';
import {AvatarPicker,bindAvatarDoubleClick} from '../web/avatar-picking.mjs';
import {AnimationClicks} from '../web/avatar-clicks.mjs';
import {AnimationCommands} from '../web/avatar-commands.mjs';
import {AnimationAutomation} from '../web/avatar-automation.mjs';
import {systemGestureIntensity} from '../web/avatar-system.mjs';
import {VRMAPlayback,loadVRMA,exportGestureVRMA} from '../web/avatar-vrma.mjs';
import {VRMAUI} from '../web/avatar-vrma-ui.mjs';

// Real conversation layout, panel, avatar frame loop and humanoid; synthetic audio/GPU only.
const html=fs.readFileSync('web/index.html','utf8').replace('<body>','<body class="conversation-page">');
const dom=new JSDOM(html,{url:'http://localhost:8765/conversation',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window,el=id=>w.document.getElementById(id),callbacks=new Map();let serial=0,clock=0;
if(!globalThis.ProgressEvent)globalThis.ProgressEvent=class{constructor(type,options){Object.assign(this,{type},options);}};
Object.defineProperty(w.performance,'now',{value:()=>clock});
w.requestAnimationFrame=callback=>{callbacks.set(++serial,callback);return serial;};
w.cancelAnimationFrame=id=>callbacks.delete(id);
const rig=sampleRig();rig.update=()=>rig.humanoid.update();
Object.assign(w,{AvatarPoseFrame});
Object.assign(w,{THREE,testRig:rig,MusicDance,applyMusicPose,bindMusicDance,MusicLegs,MusicAnimations,applyArmPose,applyGesturePose,
  AvatarGestures,AvatarTest,AvatarGaze,AvatarPicker,bindAvatarDoubleClick,AnimationClicks,AnimationCommands,
  AnimationAutomation,systemGestureIntensity,VRMAPlayback,loadVRMA,exportGestureVRMA,VRMAUI,
  HlasSettings:{has:()=>false,updateBrand(){},restoreSelect(){},csrf:'test'},
  AvatarLipSync:{sample:()=>0},matchMedia:()=>({matches:false})});
let danceFile=null;
w.fetch=async path=>path==='/test-dance.vrma'?{ok:true,arrayBuffer:async()=>danceFile}:{ok:true,json:async()=>path==='/api/settings'?{values:{assistantAddress:'Miko'}}:{items:[]}};
w.eval(fs.readFileSync('web/conversation.js','utf8'));
let source=fs.readFileSync('web/avatar.js','utf8').replace(/\r\n/g,'\n').replace(/^import .*;\n/gm,'');
source=source.replace('vrmaUI.start();\ninit();',`window.testReady=vrmaUI.start().then(()=>{
  vrm=window.testRig;scene=vrm.scene;camera=new THREE.PerspectiveCamera();camera.position.set(0,1.5,3);
  renderer={render(){}};controls={update(){}};
  Object.assign(bones,Object.fromEntries(Object.entries(vrm.humanoid.normalizedHumanBones).map(([name,{node}])=>[name,node])));
  for(const [name,bone] of Object.entries(bones))restPositions[name]=bone.position.clone();
  poseFrame.bind(bones);
  musicLegs.bind(bones,1);vrmaUI.setReady(true);
  window.testAnimations=vrmaUI;window.testImported=importedMotion;
  const sample=dance.sample.bind(dance);dance.sample=(...args)=>{window.testMusic=sample(...args);return window.testMusic;};
  requestAnimationFrame(animate);
});`);
w.eval(source);await w.testReady;
el('avatarEnabled').checked=true;el('avatarRandomIdle').checked=false;
let musicBpm=120;
const input={running:false,async start(){this.running=true;return true;},stop(){this.running=false;},
  sample(){return {time:clock/1000,rms:.15,energy:.6,silent:false,bands:{bass:.6,mid:.3,treble:.1},bpm:musicBpm,confidence:1,phase:(clock*musicBpm/60000)%1};}};
const dispose=mountMusicPanel(w.document,w,input);
const event=(name,detail={})=>w.dispatchEvent(new w.CustomEvent(name,{detail}));
const frames=count=>{for(let i=0;i<count;i++){clock+=1000/60;const pending=[...callbacks.values()];callbacks.clear();for(const callback of pending)callback(clock);}};
el('musicDance').checked=true;el('musicDance').dispatchEvent(new w.Event('change'));
el('musicAnalysis').click();await new Promise(resolve=>setImmediate(resolve));
event('hlas:listener-start');event('hlas:listener-activity',{busy:true});
frames(120);
const stateNode=el('avatarState').firstChild;
frames(2);
assert.equal(el('avatarState').firstChild,stateNode,'Unchanged avatar state must retain its text node across frames');
assert.ok(w.testMusic.rotations&&w.testMusic.weight>.9,'Background sound in the listening microphone must not suppress conversation music movement');
assert.ok(w.testMusic.lowerBody.drop>.01,'The real conversation render loop lowers the hips to music');
assert.ok(Math.abs(rig.humanoid.getNormalizedBoneNode('leftHand').rotation.x)>.1,'The actual wrist receives the dance pose');
for(const name of ['hlas:chat-state','hlas:speech-state','hlas:manual-audio-state']){
  event(name,{busy:true});frames(2);
  assert.equal(w.testMusic.rotations,null,`${name} retains priority over dancing`);
  event(name,{busy:false});frames(90);
  assert.ok(w.testMusic.rotations,`Dancing resumes after ${name}`);
}
const player=el('speechPlayer');
for(const [name,value] of Object.entries({paused:false,ended:false,readyState:4}))Object.defineProperty(player,name,{value,configurable:true});
frames(2);assert.equal(w.testMusic.rotations,null,'Actual answer playback retains priority');
Object.defineProperty(player,'paused',{value:true,configurable:true});frames(90);
assert.ok(w.testMusic.rotations,'Dancing resumes after answer playback');
const command=new w.CustomEvent('hlas:animation-command',{cancelable:true,detail:{text:'ukloň se'}});
w.dispatchEvent(command);await new Promise(resolve=>setImmediate(resolve));frames(2);
assert.equal(command.defaultPrevented,true);assert.equal(w.testMusic.rotations,null,'An addressed animation command retains priority');
frames(360);assert.ok(w.testMusic.rotations,'Dancing resumes after the command while background microphone activity continues');
el('musicAnalysis').click();frames(180);assert.equal(w.testMusic.rotations,null);assert.equal(input.running,false);
danceFile=exportGestureVRMA(rig,'bow');musicBpm=126;
w.testAnimations.items=[{id:'dance-test',name:'Dance test',url:'/test-dance.vrma',rules:{danceEnabled:true,danceBpm:120,cooldown:0,repeatCount:2}}];
el('avatarIdleMin').value='5';el('avatarIdleMax').value='5';
el('musicAnalysis').click();await new Promise(resolve=>setImmediate(resolve));frames(319);
for(let i=0;i<10;i++)await new Promise(resolve=>setImmediate(resolve));
assert.equal(w.testImported.playing,true,'The real avatar starts a matching uploaded dance after the shared idle interval');
assert.ok(Math.abs(w.testImported.rate-1.05)<1e-6,'A 120 BPM clip follows 126 BPM music at 1.05 speed');
assert.ok(w.testImported.start>=clock/1000-1e-8&&w.testImported.start<=clock/1000+.5,'Loaded clips align to the next beat');
if(w.testImported.start-clock/1000>.05){frames(1);assert.ok(w.testMusic.rotations,'Procedural dancing continues while waiting for the start beat');}
frames(40);assert.equal(w.testMusic.rotations,null,'Uploaded dance playback owns the pose while its clip is active');
el('musicDanceRelease').value='2';el('musicDanceRelease').dispatchEvent(new w.Event('change'));
el('musicAnalysis').click();frames(1);
assert.equal(w.testImported.stopping.duration,2,'Stopping music forwards the configured fade to music-owned clips');
frames(60);assert.equal(w.testImported.playing,true,'A longer configured music stop keeps fading');
event('hlas:chat-state',{busy:true});frames(1);assert.equal(w.testImported.playing,false,'A priority response can still preempt a long stop fade');
event('hlas:chat-state',{busy:false});el('musicAnalysis').click();await new Promise(resolve=>setImmediate(resolve));
frames(319);for(let i=0;i<10;i++)await new Promise(resolve=>setImmediate(resolve));frames(40);
el('musicBpmTolerance').value='3';frames(1);
assert.equal(w.testImported.playing,false,'Narrowing the global BPM tolerance releases a clip that no longer matches');
el('musicBpmTolerance').value='10';
el('musicDanceRhythm').value='half';el('musicDanceRhythm').dispatchEvent(new w.Event('change'));frames(1);
assert.equal(w.testImported.playing,false,'Changing dance style releases the old music clip without jumping its time');
frames(319);for(let i=0;i<10;i++)await new Promise(resolve=>setImmediate(resolve));
assert.ok(Math.abs(w.testImported.rate-.525)<1e-6,'The every-other-beat style also slows matching uploaded dances');
frames(40);
event('hlas:chat-state',{busy:true});frames(1);assert.equal(w.testImported.playing,false,'A response preempts music-owned VRMA');
event('hlas:chat-state',{busy:false});frames(90);assert.ok(w.testMusic.rotations,'Procedural dancing resumes after the interaction');
await w.testAnimations.play({id:'manual-test',name:'Manual test',url:'/test-dance.vrma',rules:{repeatCount:1}});frames(2);
assert.equal(w.testImported.playing,true);assert.equal(w.testImported.rate,1,'Manual playback retains the authored speed');
el('musicAnalysis').click();frames(2);assert.equal(w.testImported.playing,true,'Stopping music cannot cancel a manually started clip');

w.testAnimations.stopAnimation();event('hlas:listener-activity',{busy:false});event('hlas:listener-stop');
w.testAnimations.items=[{id:'idle-test',name:'Idle test',url:'/test-dance.vrma',rules:{idleEnabled:true,danceEnabled:false,cooldown:0}}];
const automaticOrigins=[],play=w.testAnimations.play.bind(w.testAnimations);
w.testAnimations.play=(item,options={})=>{if(options.automatic)automaticOrigins.push(options.origin);return play(item,options);};
el('avatarRandomIdle').checked=true;
el('musicAnalysis').click();await new Promise(resolve=>setImmediate(resolve));
frames(660);await new Promise(resolve=>setImmediate(resolve));
assert.deepEqual(automaticOrigins,[],'Music movement cannot trigger an unrelated idle clip');
el('musicDance').checked=false;el('musicDance').dispatchEvent(new w.Event('change'));
frames(660);await new Promise(resolve=>setImmediate(resolve));
assert.deepEqual(automaticOrigins,[],'Running analysis blocks idle clips even when music movement is disabled');
const audibleSample=input.sample;input.sample=()=>({...audibleSample(),rms:0,energy:0,silent:true});
frames(660);await new Promise(resolve=>setImmediate(resolve));
assert.deepEqual(automaticOrigins,[],'Silence during running analysis cannot start idle clips');
el('musicAnalysis').click();frames(319);
for(let i=0;i<10;i++)await new Promise(resolve=>setImmediate(resolve));
assert.deepEqual(automaticOrigins,['idle'],'Stopping analysis starts a fresh idle interval and restores idle playback');
assert.equal(w.testImported.playing,true,'Idle playback still works after analysis stops');

el('musicAnalysis').click();await new Promise(resolve=>setImmediate(resolve));frames(1);
assert.equal(w.testImported.playing,false,'Starting analysis also stops an already playing idle clip');
dispose();dom.window.close();
console.log('OK: conversation header → music features → real avatar render, background microphone tolerance and interaction priorities.');
