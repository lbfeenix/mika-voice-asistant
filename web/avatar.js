import {AnimationClicks} from './avatar-clicks.mjs';
import {AvatarPicker,bindAvatarDoubleClick} from './avatar-picking.mjs';
import {AvatarGaze} from './avatar-gaze.mjs';
import {AnimationCommands} from './avatar-commands.mjs';
import {systemGestureIntensity} from './avatar-system.mjs';
import {AnimationAutomation} from './avatar-automation.mjs';
import {exportGestureVRMA,loadVRMA,VRMAPlayback} from './avatar-vrma.mjs';
import {VRMAUI} from './avatar-vrma-ui.mjs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {VRMLoaderPlugin, VRMUtils} from '@pixiv/three-vrm';
import {applyArmPose,applyGesturePose,AvatarPoseFrame} from './avatar-pose.mjs';
import {avatarPlacement} from './avatar-placement.mjs';
import {measureAvatarPortrait,fitAvatarPortrait,PORTRAIT_DISTANCE_SCALE} from './avatar-portrait.mjs';
import {AvatarGestures,gestureDuration} from './avatar-gestures.mjs';
import {AvatarLibraryUI} from './avatar-library.mjs';
import {AvatarTest} from './avatar-test.mjs';
import {MusicDance,applyMusicPose,bindMusicDance} from './avatar-music.mjs';
import {MusicLegs} from './avatar-music-legs.mjs';
import {MusicAnimations} from './music-animations.mjs';

import {AvatarCamera,blockShiftLeftDrag} from './avatar-camera.mjs';
import {AvatarRenderLoop} from './avatar-render-loop.mjs';
import {AvatarLighting} from './avatar-lighting.mjs';
import {AvatarShadows} from './avatar-shadows.mjs';

const el=id=>document.getElementById(id),player=el('speechPlayer'),stage=el('avatarStage');
let lighting,shadows,applyLighting;
let vrm,renderer,controls,camera,scene,clip=null,clipUrl='',clipVersion=0,faceCues=[];
const playedEmojiCues=new Set();let emojiPending=false,emojiMotion=false;
let thinking=false,listening=false,mouth=0,time=0,nextBlink=2,blinkStart=-10;
const gestures=new AvatarGestures(),gestureTime=()=>performance.now()/1000;

const demo=new AvatarTest(),gaze=new AvatarGaze();
let manualUntil=0;
let importedOrigin=null,musicAnimations;
const importedMotion=new VRMAPlayback(()=>{vrmaUI?.setPlaying(null);importedOrigin=null;}),restPositions={};
let vrmaUI,automation,lastPick='';
const dance=new MusicDance();
const musicLegs=new MusicLegs();
const releaseMusic=bindMusicDance(window,dance,gestureTime,()=>{if(dance.running)automation?.activity();});
window.addEventListener('beforeunload',releaseMusic,{once:true});
let microphoneBusy=false,manualAudioBusy=false,speechBusy=false,remarkSpeech=false,reactionSpeech=false,pendingQuestionEnd=false;
let visible=true,failed=false,modelHeight=1.6,portraitFrame=null;
let viewWidth=0,viewHeight=0;
let cameraState=null;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
if(reduced.matches&&!window.HlasSettings?.has('avatarIdle'))el('avatarIdle').checked=false;
const bones={};
const poseFrame=new AvatarPoseFrame();
const status=(text,error=false)=>{el('avatarStatus').textContent=text;el('avatarStatus').className=error?'hint error':'hint';};
const active=()=>el('avatarEnabled').checked&&visible&&!document.hidden&&!failed;
const renderLoop=new AvatarRenderLoop({active:()=>active()&&!!vrm,frame:animate,
  limited:()=>el('avatarLimitFps').checked,
  requestFrame:callback=>window.requestAnimationFrame(callback),cancelFrame:id=>window.cancelAnimationFrame(id)});
document.addEventListener('visibilitychange',()=>renderLoop.wake());
el('avatarLimitFps').addEventListener('change',()=>renderLoop.wake());

// Decode only the assistant clip. Playback time remains the source of truth,
// including seeking, replay, pauses and the sentence queue's source changes.
window.addEventListener('hlas:speech-clip',async event=>{
  if(!remarkSpeech)cameraState?.requestReframe();
  playedEmojiCues.clear();
  const version=++clipVersion;clip=null;clipUrl=event.detail.url;faceCues=event.detail.cues||[];
  if(event.detail.streaming)return;
  try{
    const data=window.AvatarLipSync.envelope(await event.detail.blob.arrayBuffer());
    if(version===clipVersion)clip=data;
  }catch(error){status(`The avatar works, but lip movement is unavailable: ${error.message}`,true);}
});
window.addEventListener('hlas:chat-state',event=>{thinking=!!event.detail.busy&&!event.detail.localCommand;if(thinking)automation?.activity();});
window.addEventListener('hlas:speech-state',event=>{speechBusy=!!event.detail.busy;remarkSpeech=!!event.detail.remark;reactionSpeech=!!event.detail.reaction;if(speechBusy)automation?.activity();});
for(const [name,set] of [['hlas:listener-activity',value=>{microphoneBusy=value;}],['hlas:manual-audio-state',value=>{manualAudioBusy=value;}]])window.addEventListener(name,event=>{set(!!event.detail.busy);if(event.detail.busy)automation?.activity({interrupt:name!=='hlas:listener-activity'});});
window.addEventListener('hlas:listener-start',()=>{listening=true;});
window.addEventListener('hlas:interrupt',event=>{if(event.detail?.source==='listener')automation?.activity();else{automation?.cancel();pendingQuestionEnd=false;}if(!event.detail?.preserveMusic||importedOrigin!=='music')importedMotion.clear();});
window.addEventListener('hlas:listener-stop',()=>{listening=false;automation?.cancel();pendingQuestionEnd=false;demo.clear();gestures.clear();importedMotion.clear();});
function avatarCue(kind){
  if(window.HlasReactions?.unified){window.HlasReactions.run(kind);return;}
  if(['wake','question-end'].includes(kind))cameraState?.requestReframe();
  if(!el('avatarRandomIdle').checked||!['wake','question-end','stop','music-start','music-stop'].includes(kind))return;
  if(kind==='question-end'&&automation?.origin==='wake'&&(automation.pending||importedMotion.playing||gestures.current)){pendingQuestionEnd=true;return;}
  pendingQuestionEnd=false;demo.clear();importedMotion.clear();manualUntil=0;automation?.cancel();
  if(automation?.trigger(kind,gestureTime()))gestures.clear();
  else gestures.clear();
}
window.addEventListener('hlas:avatar-cue',event=>{
  const kind=event.detail?.kind;
  if(window.HlasReactions?.unified){window.HlasReactions.run(kind,{silent:event.detail?.silent});return;}
  if(!['wake','stop'].includes(kind)||!window.HlasReactions){avatarCue(kind);return;}
  window.HlasReactions.run(kind,{silent:event.detail?.silent,
    action:(animation,valid)=>playReactionAnimation(kind,animation,valid),stop:()=>window.HlasAvatarReactions.stop()});
});
let remarkGesture=null;
window.HlasAvatarRemarks={
  get busy(){return el('avatarEnabled').checked&&!!vrm&&(!active()||!!gestures.sample(gestureTime())||importedMotion.playing||demo.startTime!==null||gestureTime()<manualUntil||vrmaUI?.busy||automation?.pending||dance.enabled||dance.running);},
  get initiativeBusy(){if(!el('avatarEnabled').checked)return false;return !vrm||failed||demo.startTime!==null||gestureTime()<manualUntil||vrmaUI?.busy||dance.enabled||dance.running||automation?.origin!=='idle'&&(!!gestures.sample(gestureTime())||importedMotion.playing||automation?.pending);},
  prepare(){if(this.initiativeBusy)return false;automation?.activity();return true;},
  play(kind){
    if(!active()||!vrm||!kind||this.busy)return;
    automation?.activity();gestures.request(kind,gestureTime());remarkGesture=gestures.current;
  },
  stop(){if(remarkGesture&&gestures.current===remarkGesture)gestures.clear();remarkGesture=null;}
};
for(const type of ['keydown','input'])document.addEventListener(type,()=>{
  automation?.activity();
  if(window.HlasReactions?.activeEvent==='idle')window.HlasReactions.cancel();
},true);
window.addEventListener('hlas:animation-rules',()=>{musicAnimations?.cancel();automation?.cancel();if(automation)automation.seen={thinking:false,speaking:false};});
el('avatarRandomIdle').addEventListener('change',()=>{
  pendingQuestionEnd=false;
  if(!el('avatarRandomIdle').checked&&['idle','thinking','speaking'].includes(window.HlasReactions?.activeEvent))window.HlasReactions.cancel();
  if(!el('avatarRandomIdle').checked)automation?.suspend();else{automation?.cancel();if(automation)automation.seen={thinking:false,speaking:false};}
});
for(const id of ['avatarIdleMin','avatarIdleMax'])el(id).addEventListener('change',()=>automation?.activity());



function frameCamera(view=el('avatarView').value==='body'?'body':'portrait',direction=cameraState?.state.direction||[0,0,1]){
  if(!camera)return;
  const portrait=view==='portrait';
  let target=new THREE.Vector3(0,modelHeight*(portrait?.83:.51),0);
  const span=modelHeight*(portrait?.333:.98),aspect=stage.clientWidth/Math.max(1,stage.clientHeight);
  let distance=span/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)))*Math.max(1,1/aspect);
  const cameraDirection=new THREE.Vector3().fromArray(direction).normalize();
  if(portrait&&portraitFrame)({target,distance}=fitAvatarPortrait(portraitFrame,{fov:camera.fov,aspect,direction:cameraDirection}));
  else if(portrait)distance*=PORTRAIT_DISTANCE_SCALE;
  controls.target.copy(target);camera.position.copy(target).addScaledVector(cameraDirection,distance);
  controls.minDistance=Math.min(modelHeight*.35,distance*.5);controls.maxDistance=Math.max(modelHeight*5,distance*1.2);controls.update();
}
function resize(){
  if(!renderer)return;
  const w=stage.clientWidth,h=stage.clientHeight;
  if(!w||!h||(w===viewWidth&&h===viewHeight))return;
  viewWidth=w;viewHeight=h;
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
  if(cameraState)cameraState.resize();else frameCamera();
}
function pose(name,x=0,y=0,z=0){if(bones[name])bones[name].rotation.set(x,y,z);}
function expression(name,value){vrm.expressionManager?.setValue(name,value);}
function musicStatus(text){
  const node=el('avatarMusicStatus'),translated=window.HlasI18n?.t(text)||text;
  if(node&&node.textContent!==translated)node.textContent=translated;
}
function animate(now,dt){
  // RAF supplies the frame-start time, before music callbacks may receive new
  // features. Use the same current clock as event handlers to avoid treating
  // audio received earlier in this frame as future data.
  now=gestureTime()*1000;
  if(!active()||!vrm){
    musicAnimations?.cancel();
    dance.pause();musicStatus(!dance.enabled?'Music movement is off.':!vrm||failed?'Music movement is waiting for the avatar.':'Music movement is paused while the avatar is hidden.');
    automation?.activity();return;
  }
  time+=dt;controls.update();
  musicAnimations?.tick(now/1000);
  // Keep idle time and its base pose running for seamless VRMA transitions.
  if(pendingQuestionEnd&&!automation?.pending&&!importedMotion.playing&&!gestures.sample(now/1000))avatarCue('question-end');
  automation?.tick(now/1000);
  const moving=el('avatarIdle').checked;
  if(demo.update(now/1000,gestures))status('Test complete. Smile, right and left hand, and nod.');
  const streamed=window.HlasSpeech?.streamFrame?.();
  const playing=streamed?streamed.playing:!player.paused&&!player.ended&&player.readyState>=2;

  const gesture=gestures.sample(now/1000),intensity=systemGestureIntensity(vrmaUI?.systemItems||[],gesture);
  // Raw listening activity may be the music itself, before any address is confirmed.
  // Accepted gestures/questions, response playback and explicit recording retain priority.
  const waitingForMusicBeat=importedOrigin==='music'&&now/1000<importedMotion.start;
  const music=dance.sample(now/1000,{blocked:!!gesture||importedMotion.playing&&!waitingForMusicBeat||demo.startTime!==null||now/1000<manualUntil||thinking||speechBusy||playing||manualAudioBusy||vrmaUI?.busy});
  poseFrame.capture();
  const target=streamed?window.AvatarLipSync.sample(streamed.clip,streamed.time,streamed.playing):window.AvatarLipSync.sample(clip,player.currentTime,playing&&player.src===clipUrl);
  mouth=playing?THREE.MathUtils.lerp(mouth,target,1-Math.exp(-dt*24)):0;
  expression('aa',mouth*.85);expression('oh',mouth*.12);
  const emojiStream=streamed,emojiCues=emojiStream?.cues||faceCues;
  const emojiElapsed=emojiStream?emojiStream.elapsed:player.currentTime,emojiDuration=emojiStream?emojiStream.duration:clip?.duration;
  const emojiPlaying=emojiStream?emojiStream.playing:playing&&player.src===clipUrl;
  if(!emojiPlaying&&emojiMotion){gestures.clear();importedMotion.clear();manualUntil=0;emojiMotion=false;}
  if(emojiPlaying&&Number.isFinite(emojiDuration))for(const cue of emojiCues){
    const start=Math.min(cue.at*emojiDuration,Math.max(0,emojiDuration-.9));
    if(!cue.animation||playedEmojiCues.has(cue)||emojiElapsed<start)continue;
    playedEmojiCues.add(cue);
    if(emojiElapsed-start>.5||emojiPending||!active()||!vrm||gestures.sample(now/1000)||importedMotion.playing||demo.startTime!==null||now/1000<manualUntil||vrmaUI?.busy||dance.running||dance.enabled)continue;
    const item=vrmaUI?.findItem(cue.animation);if(!item)continue;
    const version=clipVersion;emojiPending=true;
    vrmaUI.play(item,{reaction:true,origin:'emoji',valid:()=>version===clipVersion&&active()&&(emojiStream?window.HlasSpeech?.streamFrame?.()?.playing:!player.paused)&&gestureTime()>=manualUntil}).then(ok=>{if(ok)emojiMotion=true;}).finally(()=>{emojiPending=false;});
  }
  const face=el('avatarEmotions').checked?window.AvatarExpressions?.sample(streamed?.cues||faceCues,streamed?streamed.elapsed:player.currentTime,streamed?streamed.duration:clip?.duration,streamed?streamed.playing:playing&&player.src===clipUrl):null;
  for(const name of ['happy','sad','angry','surprised','relaxed'])expression(name,face?.emotion===name?face.weight*.65:name==='relaxed'?.12:0);
  expression('blinkRight',face?.emotion==='wink'?face.weight*.9:0);
  if(face?.emotion==='wink')expression('happy',face.weight*.4);
  if(gesture?.face){
    for(const name of ['happy','sad','angry','surprised','relaxed'])expression(name,name==='happy'&&gesture.face==='smile'?gesture.weight*.65:0);
    expression('blinkRight',0);
  }
  let blink=0;
  if(time>=nextBlink){blinkStart=time;nextBlink=time+2.7+Math.random()*3;}
  const b=(time-blinkStart)/.17;if(b>=0&&b<1)blink=Math.sin(Math.PI*b);
  expression('blink',blink);
  for(const {name,bone} of poseFrame.entries){bone.quaternion.identity();bone.position.copy(restPositions[name]);}
  const idleScale=(gesture?.kind==='bow'?1-.5*gesture.weight:1)*(1-music.weight);
  const sway=moving?Math.sin(time*.85):0;
  pose('spine',0,0,sway*.030*idleScale);pose('chest',moving?Math.sin(time*1.8)*.018*idleScale:0,0,0);
  pose('neck');
  pose('head',moving?((thinking?.055:0)+Math.sin(time*.7)*.045)*idleScale:0,moving?Math.sin(time*.45)*.075*idleScale:0,moving?sway*.035*idleScale:0);
  const liveIdle=poseFrame.captureIdle();
  pose('leftShoulder');pose('rightShoulder');
  applyArmPose(bones,gesture?.kind==='wave'?gesture.age:null,gesture?.side,intensity);
  applyGesturePose(bones,gesture,intensity);
  applyMusicPose(bones,music.rotations);musicStatus(music.reason);
  musicLegs.applyRoot(music.lowerBody);
  if(gesture&&bones.hips)bones.hips.position.y+=(gesture.heightOffsetCm??0)/100*gesture.weight;
  poseFrame.convertToModelAxes(vrm.meta.metaVersion);
  const imported=importedMotion.playing;
  importedMotion.apply(now/1000,liveIdle);
  gaze.update({vrm,bones,camera,enabled:el('avatarLookAt').checked,gesture,imported,dt});
  // Smooth interruptions and resets as well as the start/end of every gesture.
  const blend=1-Math.exp(-dt*14*(music.rate||1));
  poseFrame.blend(blend);
  musicLegs.solve(music.lowerBody);
  const motionSource=importedMotion.playing?`clip:${importedMotion.start}`:gesture?gestures.current:demo.startTime!==null?`test:${demo.startTime}`:music.rotations?'music':'idle';
  poseFrame.transition(motionSource,now/1000);
  const conversational=!!remarkGesture&&gestures.current===remarkGesture||['speaking','thinking','wake','question-end','stop'].includes(importedMotion.playing?importedOrigin:automation?.origin);
  const animationDuration=!conversational?(importedMotion.playing?importedMotion.duration:demo.startTime!==null?6.8:gesture?(gestures.current.framingDuration??=gestureDuration(gesture.kind)*(gesture.remaining??1)):0):0;
  const commandActivity=dance.enabled||importedMotion.playing&&importedOrigin==='idle'||!!window.HlasReactions?.activeEvent&&!['speaking','thinking','wake','question-end','stop','idle'].includes(window.HlasReactions.activeEvent);
  const answerActive=thinking||(speechBusy||playing)&&!remarkSpeech&&!(reactionSpeech&&commandActivity);
  cameraState?.updateAutomatic(now/1000,{
    dancing:dance.enabled,animationDuration,
    animationKey:importedMotion.playing?'clip:'+importedMotion.start:demo.startTime!==null?'test:'+demo.startTime:gestures.current,
    minAnimationSeconds:window.HlasSettings?.get?.('avatarAutoMinDuration')??4,
    answerActive,
    conversation:answerActive||manualAudioBusy||!!window.HlasListener?.conversationActive&&!commandActivity
  });
  vrm.update(dt);shadows?.updateDirection(camera);renderer.render(scene,camera);
  const state=playing?'I am speaking':thinking?'Preparing response':listening?'Listening is on':'I am here';
  const stateText=state+(lastPick?' · Double-click: '+(window.HlasI18n?.t(lastPick)||lastPick):'');
  const translatedState=window.HlasI18n?.t(stateText)||stateText;
  if(el('avatarState').textContent!==translatedState)el('avatarState').textContent=translatedState;
}
async function loadModel(url,item){
  status('Loading avatar model…');
  let candidateScene=null;
  try{
    const loader=new GLTFLoader();loader.register(parser=>new VRMLoaderPlugin(parser));
    const gltf=await loader.loadAsync(url);candidateScene=gltf.scene;
    const candidate=gltf.userData.vrm;
    if(!candidate)throw new Error('The model does not contain a VRM humanoid.');
    VRMUtils.removeUnnecessaryVertices(gltf.scene);VRMUtils.combineSkeletons(gltf.scene);VRMUtils.rotateVRM0(candidate);
    const nextBones={};
    for(const [name,{node}] of Object.entries(candidate.humanoid.normalizedHumanBones))if(!['leftEye','rightEye','jaw'].includes(name))nextBones[name]=node;
    if(!nextBones.hips||!nextBones.head)throw new Error('The model has no valid humanoid skeleton.');
    candidate.scene.traverse(o=>{o.frustumCulled=false;});
    const {height,offset,ignoredMeshes}=avatarPlacement(candidate);
    if(ignoredMeshes.length)console.warn('Detached avatar meshes excluded from automatic framing:',ignoredMeshes);
    candidate.scene.position.add(offset);
    candidate.scene.updateMatrixWorld(true);
    const nextPortraitFrame=measureAvatarPortrait(candidate,{ignoredMeshes});
    await cameraState.flush();
    cameraState.prepareSwitch();
    const old=vrm;
    if(old)scene.remove(old.scene);
    vrm=candidate;lastPick='';gaze.reset();dance.pause();scene.add(vrm.scene);candidateScene=null;
    shadows.setModel(vrm.scene);applyLighting();
    for(const name of Object.keys(bones))delete bones[name];Object.assign(bones,nextBones);
    poseFrame.bind(bones);
    for(const name of Object.keys(restPositions))delete restPositions[name];
    for(const [name,bone] of Object.entries(bones))restPositions[name]=bone.position.clone();
    musicLegs.bind(bones,candidate.meta?.metaVersion==='0'?-1:1);
    automation?.cancel();pendingQuestionEnd=false;importedMotion.clear();vrmaUI?.setReady(true);
    modelHeight=height;portraitFrame=nextPortraitFrame;demo.clear();gestures.clear();mouth=0;failed=false;
    camera.far=Math.max(30,height*20);camera.updateProjectionMatrix();
    cameraState.activate(item.id,item.camera);resize();
    if(old)VRMUtils.deepDispose(old.scene);
    for(const id of ['avatarAnimationMenuButton','avatarWave','avatarNod','avatarShake','avatarThink','avatarExplain','avatarShrug','avatarExplainBoth','avatarBow','avatarWelcome','avatarAmused','avatarCurious','avatarReset','avatarTest','avatarResetPosition'])el(id).disabled=false;
    for(const button of document.querySelectorAll('[data-avatar-action]'))button.disabled=false;
    manualUntil=0;
    status('The avatar is ready. Try gestures, expressions or a voice sample.');
  }catch(error){
    if(candidateScene)VRMUtils.deepDispose(candidateScene);
    status('Could not load the new model. '+(vrm?'The previous avatar remains active. ':'' )+error.message,true);
    throw error;
  }
}
async function init(){
  let graphicsReady=false;
  try{
    renderer=new THREE.WebGLRenderer({canvas:el('avatarCanvas'),antialias:true,alpha:true});
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;
    scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(28,1,.01,30);
    lighting=new AvatarLighting(scene);shadows=new AvatarShadows(scene,renderer,window.HlasSettings.get('avatarShadowQuality'));
    applyLighting=()=>{
      lighting.apply(window.HlasSettings.get('avatarLightingProfiles'),el('avatarLightingStyle').value,Number(el('avatarLightingBrightness').value));
      const side=el('avatarShadows').value;
      shadows.apply(lighting,side!=='none',Number(el('avatarShadowContrast').value),side);
      shadows.updateDirection(camera);renderLoop.wake();
    };
    applyLighting();el('avatarLightingStyle').addEventListener('change',applyLighting);
    el('avatarShadows').addEventListener('change',applyLighting);
    el('avatarLightingBrightness').addEventListener('input',()=>{lighting.setBrightness(Number(el('avatarLightingBrightness').value));renderLoop.wake();});
    el('avatarShadowContrast').addEventListener('input',()=>{shadows.setStrength(Number(el('avatarShadowContrast').value));renderLoop.wake();});
    const releaseShiftGuard=blockShiftLeftDrag(renderer.domElement);window.addEventListener('beforeunload',releaseShiftGuard,{once:true});
    controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.enablePan=true;controls.screenSpacePanning=true;controls.maxPolarAngle=Math.PI*.72;
    cameraState=new AvatarCamera({camera,controls,view:()=>el('avatarView').value,frame:frameCamera,
      notify:(text,error)=>window.HlasSettings?.notify(text,error),
      persist:async pose=>{
        const response=await fetch('/api/avatars/view',{method:'POST',keepalive:true,
          headers:{'Content-Type':'application/json','X-Local-Token':window.HlasSettings.csrf},body:JSON.stringify({camera:pose})});
        const result=await response.json();if(!response.ok)throw Error(result.error||'Save failed.');
      }});
    graphicsReady=true;
    new ResizeObserver(resize).observe(stage);
    new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;renderLoop.wake();},{rootMargin:'150px'}).observe(stage);
    renderLoop.start();
    await new AvatarLibraryUI({document,fetch,loadModel}).start();
  }catch(error){
    failed=true;el('avatarState').textContent='Avatar is unavailable';
    status(graphicsReady?`Could not load the avatar library or model: ${error.message} Check the server and reload the page. Voice remains available.`:
      `Could not start 3D: ${error.message} Check browser hardware acceleration. Voice remains available.`,true);
  }
}
{
  const picker=new AvatarPicker();
  const disposePicking=bindAvatarDoubleClick(el('avatarCanvas'),{window,
    pick:(x,y)=>vrm&&el('avatarEnabled').checked?picker.pick(x,y,el('avatarCanvas'),vrm,camera):null,
    show:result=>{if(result){lastPick=result.label;el('avatarState').textContent='Double-click: '+lastPick;window.dispatchEvent(new CustomEvent('hlas:avatar-double-click',{detail:result}));}}
  });
  window.addEventListener('beforeunload',disposePicking);
}
for(const button of document.querySelectorAll('[data-avatar-action]'))button.onclick=()=>el(button.dataset.avatarAction).click();
el('avatarView').onchange=()=>cameraState?.changeView();
el('avatarResetPosition').onclick=()=>cameraState?.reset();
const manual=(kind,label)=>{
  window.HlasReactions?.cancel();
  voiceCommandVersion++;
  if(!el('avatarEnabled').checked){status('Enable the avatar display before testing.');return;}
  emojiMotion=false;
  automation?.cancel();pendingQuestionEnd=false;demo.clear();gestures.clear();importedMotion.clear();manualUntil=gestureTime()+5;
  if(kind)gestures.request(kind,gestureTime());
  status(label);
};
for(const [id,kind,label] of [
  ['avatarWave','wake','Test: right-hand wave with a smile.'],
  ['avatarNod','nod','Test: nod.'],['avatarShake','shake','Test: head shake.'],
  ['avatarThink','think','Test: thinking.'],['avatarExplain','explain','Test: explaining gesture.'],
  ['avatarShrug','shrug','Test: shrug with palms up.'],
  ['avatarExplainBoth','explainBoth','Test: explaining with both hands.'],
  ['avatarBow','bow','Test: bow.'],
  ['avatarWelcome','welcome','Test: welcome with a smile and open arms.'],
  ['avatarAmused','amused','Test: amusement with a smile and shoulder motion.'],
  ['avatarCurious','curious','Test: curiosity with a forward lean and head tilt.'],
  ['avatarReset',null,'Returning to idle pose.']
])el(id).onclick=()=>manual(kind,label);
el('avatarAutoGestures').addEventListener('change',()=>{demo.clear();gestures.clear();importedMotion.clear();});
el('avatarTest').onclick=()=>{
  window.HlasReactions?.cancel();
  voiceCommandVersion++;
  if(!el('avatarEnabled').checked){status('Enable the avatar display before testing.');return;}
  automation?.cancel();pendingQuestionEnd=false;importedMotion.clear();gestures.clear();demo.start(gestureTime(),gestures);status('Testing: right hand with smile → left hand → nod.');
};
el('avatarEnabled').onchange=()=>{if(!el('avatarEnabled').checked){demo.clear();window.HlasAvatarReactions.stop();emojiPending=false;emojiMotion=false;}el('avatarCanvas').hidden=!el('avatarEnabled').checked;el('avatarState').textContent=el('avatarEnabled').checked?'I am here':'Avatar is disabled';renderLoop.wake();};
el('avatarCanvas').hidden=!el('avatarEnabled').checked;
el('avatarCanvas').addEventListener('webglcontextlost',event=>{event.preventDefault();failed=true;status('The graphics context was lost. Reload the page to restore the avatar.',true);});
window.addEventListener('pagehide',()=>cameraState?.flush());
window.addEventListener('beforeunload',()=>{renderLoop.stop();cameraState?.flush();controls?.dispose();if(vrm)VRMUtils.deepDispose(vrm.scene);shadows?.dispose();renderer?.dispose();});
vrmaUI=new VRMAUI({document,fetch,exportGesture:kind=>exportGestureVRMA(vrm,kind,systemGestureIntensity(vrmaUI?.systemItems||[],{kind})),loadAnimation:loadVRMA,
  playSystem:(item,options={})=>{
    if(!vrm||!el('avatarEnabled').checked)throw Error('Nejprve zapni avatara.');
    if(options.origin!=='emoji')emojiMotion=false;
    if(!options.automatic){automation?.cancel();pendingQuestionEnd=false;automation?.notePlayed(item,gestureTime());}
    demo.clear();importedMotion.clear();gestures.clear();gestures.request(item.kind,gestureTime(),item.rules.repeatCount??1,item.rules.heightOffsetCm??0);
    manualUntil=options.automatic?0:gestureTime()+item.duration*(item.rules.repeatCount??1)+.5;
  },
  playAnimation:(animation,options={})=>{
    if(!vrm||!el('avatarEnabled').checked)throw Error('Nejprve zapni avatara.');
    if(options.origin!=='emoji')emojiMotion=false;
    demo.clear();gestures.clear();
    if(!options.automatic){automation?.cancel();pendingQuestionEnd=false;if(options.item)automation?.notePlayed(options.item,gestureTime());}
    const repeats=options.item?.rules?.repeatCount??1,now=gestureTime();
    let start=now,rate=1;
    if(options.origin==='music'){
      const tempo=dance.tempoMemory.read(now),phase=((tempo.phase%1)+1)%1;
      rate=tempo.bpm/options.item.rules.danceBpm*(dance.rhythm==='half'?.5:1);
      if(Number.isFinite(phase)&&phase>.04)start+=(1-phase)*60/tempo.bpm;
    }
    importedMotion.play(animation,vrm,start,repeats,options.item?.rules?.heightOffsetCm??0,rate);importedOrigin=options.origin||'manual';
    if(options.origin==='music')automation.lastPlayed.set(options.item.id,start);
    manualUntil=options.automatic?0:now+animation.duration*repeats+.5;
  },stopAnimation:(smooth=false)=>{automation?.cancel();pendingQuestionEnd=false;manualUntil=0;if(smooth)importedMotion.stop(gestureTime());else importedMotion.clear();}});
automation=new AnimationAutomation({items:event=>window.HlasReactions?.unified?window.HlasReactions.animationItems([...vrmaUI.systemItems,...vrmaUI.items],event):[...vrmaUI.systemItems,...vrmaUI.items],state:()=>({
  active:!!vrm&&active(),occupied:importedMotion.playing||!!gestures.sample(gestureTime())||demo.startTime!==null,
  manual:gestureTime()<manualUntil,dancing:dance.enabled,musicAnalyzing:dance.running,thinking,speaking:!player.paused&&!player.ended,speechBusy,reaction:!!window.HlasReactions?.busy,
  microphone:microphoneBusy||manualAudioBusy,uiBusy:vrmaUI.busy,
  editing:!!document.activeElement?.closest('.vrma-rules'),
  enabled:el('avatarRandomIdle').checked,min:Number(el('avatarIdleMin').value),max:Number(el('avatarIdleMax').value)
}),play:(item,options)=>{
  if(window.HlasReactions?.unified){const definition=window.HlasReactions.definition(options.origin);if(!definition)return false;window.HlasReactions.run(options.origin,{definition:{...definition,animations:definition.selection==='sequence'?definition.animations:[item.id]},automatic:true,valid:()=>el('avatarRandomIdle').checked&&active()});return true;}
  return vrmaUI.play(item,options);
},stop:()=>{importedMotion.clear();gestures.clear();}});
musicAnimations=new MusicAnimations({items:()=>window.HlasReactions?.unified?window.HlasReactions.animationItems(vrmaUI.items,'music-dance'):vrmaUI.items,lastPlayed:automation.lastPlayed,
  state:()=>{
    const now=gestureTime(),tempo=dance.tempoMemory.read(now),playerActive=!player.paused&&!player.ended&&player.readyState>=2,ownMusicReaction=window.HlasReactions?.activeEvent==='music-dance';
    const tolerance=el('musicBpmTolerance'),toleranceValue=tolerance.validity.valid?Number(tolerance.value):window.HlasSettings?.get?.('musicBpmTolerance')??10;
    return {enabled:dance.enabled&&!!vrm&&active(),bpm:tempo.bpm,confidence:tempo.confidence,phase:tempo.phase,quiet:tempo.quiet||now-dance.received>.65,
      blocked:!!gestures.sample(now)||demo.startTime!==null||now<manualUntil||thinking||speechBusy&&!ownMusicReaction||playerActive&&!ownMusicReaction||manualAudioBusy||vrmaUI.busy
        ||importedMotion.playing&&importedOrigin!=='music'||!!document.activeElement?.closest('.vrma-rules'),
      playing:importedMotion.playing&&importedOrigin==='music',rhythm:dance.rhythm,tolerance:toleranceValue,min:Number(el('avatarIdleMin').value),max:Number(el('avatarIdleMax').value)};
  },play:(item,options)=>{
    if(window.HlasReactions?.unified){
      const definition=window.HlasReactions.definition('music-dance');if(!definition)return false;
      const generation=musicAnimations.generation,projected=window.HlasReactions.animationItems(vrmaUI.items,'music-dance');
      const ids=definition.selection==='sequence'?definition.animations.filter(id=>{const candidate=projected.find(item=>item.id===id);return candidate&&musicAnimations.matches(candidate,musicAnimations.state());}):[item.id];
      window.HlasReactions.run('music-dance',{definition:{...definition,animations:ids},automatic:true,origin:'music',valid:()=>generation===musicAnimations.generation&&dance.enabled&&active()});return true;
    }
    return vrmaUI.play(item,options);
  },stop:()=>{
    if(importedOrigin!=='music')return;
    const now=gestureTime(),priority=thinking||speechBusy||manualAudioBusy||!!gestures.sample(now)||demo.startTime!==null||now<manualUntil||!player.paused&&!player.ended;
    if(active()&&!priority)importedMotion.stop(now,dance.enabled?1:dance.timing.release);else importedMotion.clear();
  }});
const commandItems=()=>window.HlasReactions?.unified?window.HlasReactions.library.filter(item=>item.enabled&&!['memory-save','memory-forget','reminder-created','reminder-cancelled','reminder-fired'].includes(item.event)).map(item=>({...item,name:window.HlasReactions.label(item),rules:{commands:item.phrases[el('communicationLanguage').value],events:[]}})):[...vrmaUI.systemItems,...vrmaUI.items.map(item=>({...item,rules:{...item.rules,commands:item.rules?.commandsByLanguage?.[el('communicationLanguage')?.value||'cs']||((el('communicationLanguage')?.value||'cs')==='cs'?item.rules?.commands:[])}}))];
function playReactionAnimation(kind,animation,valid=()=>true){
  if(Array.isArray(animation))return playEventAnimations(animation,valid,{origin:kind});
  if(!valid()||animation==='none'||!el('avatarEnabled').checked)return;
  if(animation==='inherit'){avatarCue(kind);return;}
  const item=vrmaUI.findItem(animation);
  if(!item){window.HlasSettings?.notify('The reaction animation is unavailable.',true);return;}
  if(!active()||!vrmaUI.ready||vrmaUI.busy)return;
  return vrmaUI.play(item,{valid,reaction:true});
}
async function playEventAnimations(ids,valid=()=>true,options={}){
  if(!Array.isArray(ids))return playReactionAnimation(options.origin,ids,valid);
  for(let index=0;index<ids.length;index++){
    if(!valid())return;
    if(!el('avatarEnabled').checked)return true;
    const item=vrmaUI.findItem(ids[index]);
    if(!item)throw Error('The reaction animation is unavailable.');
    if(!active()||!vrmaUI.ready||vrmaUI.busy)throw Object.assign(Error('The avatar is not available for this request.'),{kind:'rejection'});
    const ok=await vrmaUI.play(item,{...options,valid,reaction:true});
    if(!el('avatarEnabled').checked)return true;
    if(!ok&&valid())throw Error('Unable to play the event animation.');
    const deadline=gestureTime()+item.duration*(item.rules.repeatCount??1);
    while(valid()&&el('avatarEnabled').checked&&gestureTime()<deadline)await new Promise(resolve=>setTimeout(resolve,50));
  }
  return true;
}
window.HlasAvatarReactions={
  playList:playEventAnimations,
  items:()=>[...vrmaUI.systemItems,...vrmaUI.items],
  play:(animation,valid)=>playReactionAnimation(null,animation,valid),
  playEvent:(event,animation,valid)=>playReactionAnimation(event,animation,valid),
  stop({preserveMusic=!!window.HlasReactions?.preservingMusic}={}){vrmaUI?.cancelPendingPlayback();automation?.cancel();pendingQuestionEnd=false;manualUntil=0;gestures.clear();demo.clear();if(!preserveMusic||importedOrigin!=='music')importedMotion.clear();},
  preview(item,animation,valid){
    if(!el('avatarEnabled').checked)return;
    if(item.event==='animation-command'){
      const target=vrmaUI.findItem(item.target)||commandItems().find(candidate=>candidate.rules?.commands?.length);
      if(target)return vrmaUI.play(target,{valid,reaction:true});
      return;
    }
    return playReactionAnimation(item.event,animation,valid);
  }
};
const clickAnimations=new AnimationClicks({items:()=>[...vrmaUI.systemItems,...vrmaUI.items]});
const voiceCommands=new AnimationCommands({items:commandItems});
window.addEventListener('hlas:command-catalog',event=>{event.detail.items.push(...commandItems());event.detail.ready=true;});
let voiceCommandVersion=0;
for(const name of ['hlas:listener-stop','hlas:animation-rules','hlas:interrupt','hlas:avatar-cue'])window.addEventListener(name,()=>{voiceCommandVersion++;});
window.addEventListener('hlas:avatar-double-click',event=>{
  if(window.HlasReactions?.unified){const definition=window.HlasReactions.click(event.detail.part);if(definition)window.HlasReactions.request(definition.event,{definition});return;}
  const item=clickAnimations.match(event.detail.part);if(!item)return;
  if(!vrmaUI.ready||vrmaUI.busy||!active()){window.HlasSettings?.notify('The avatar is not ready to play an animation right now.',true);return;}
  const version=++voiceCommandVersion;
  vrmaUI.play(item,{valid:()=>version===voiceCommandVersion&&active()}).then(ok=>{if(!ok&&version===voiceCommandVersion)window.HlasSettings?.notify('Unable to play the double-click animation.',true);});
});
window.addEventListener('hlas:animation-vocabulary',event=>{event.detail.phrases.push(...new Set(commandItems().flatMap(item=>item.rules?.commands||[])));});
window.addEventListener('hlas:animation-command',event=>{
  if(window.HlasReactions?.unified){
    const definition=window.HlasReactions.match(event.detail.text,{allowSimilar:!!event.detail.allowSimilar,peek:!!event.detail.probe});
    if(!definition)return;event.preventDefault();event.detail.status='Event: '+window.HlasReactions.label(definition)+'.';
    if(!event.detail.probe)window.HlasReactions.request(definition.event,{definition});return;
  }
  const item=voiceCommands.match(event.detail.text,{allowSimilar:!!event.detail.allowSimilar,peek:!!event.detail.probe});if(!item)return;
  event.preventDefault();
  event.detail.status='Command animace: '+item.name+'.';
  if(event.detail.probe)return;
  if(!vrmaUI.ready||vrmaUI.busy||!active()){
    const reason=!el('avatarEnabled').checked?'avatar display is disabled':!vrmaUI.ready?'the avatar is still loading':vrmaUI.busy?'another animation operation is in progress':failed?'3D rendering has failed':document.hidden?'the tab is in the background':'the avatar is outside the visible page area';
    event.detail.status='Command recognized, but '+reason+'.';status(event.detail.status,true);return;
  }
  const version=++voiceCommandVersion;
  event.detail.status='Voice command: '+item.name+'.';
  const play=(_animation='inherit',valid=()=>true)=>vrmaUI.play(item,{reaction:true,valid:()=>valid()&&version===voiceCommandVersion&&active()}).then(ok=>{
    if(!ok&&version===voiceCommandVersion)window.HlasSettings?.notify('Unable to play the voice-command animation.',true);
  });
  if(window.HlasReactions)window.HlasReactions.run('animation-command',{target:item.id,action:play,
    valid:()=>version===voiceCommandVersion&&active(),stop:()=>window.HlasAvatarReactions.stop()});
  else void play();
});
vrmaUI.start();
init();
