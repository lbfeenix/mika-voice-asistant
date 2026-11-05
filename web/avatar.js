import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {VRMLoaderPlugin, VRMUtils} from '@pixiv/three-vrm';
import {applyArmPose} from './avatar-pose.mjs';
import {AvatarGestures} from './avatar-gestures.mjs';
import {AvatarLibraryUI} from './avatar-library.mjs';
import {AvatarTest} from './avatar-test.mjs';
import {AvatarCamera} from './avatar-camera.mjs';

const el=id=>document.getElementById(id),player=el('speechPlayer'),stage=el('avatarStage');
let vrm,renderer,controls,camera,scene,clip=null,clipUrl='',clipVersion=0,faceCues=[];
let thinking=false,listening=false,mouth=0,last=0,time=0,nextBlink=2,blinkStart=-10;
const gestures=new AvatarGestures(),gestureTime=()=>performance.now()/1000;
const demo=new AvatarTest();
let visible=true,failed=false,modelHeight=1.6;
let viewWidth=0,viewHeight=0;
let cameraState=null;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
if(reduced.matches&&!window.HlasSettings?.has('avatarIdle'))el('avatarIdle').checked=false;
const bones={};
const status=(text,error=false)=>{el('avatarStatus').textContent=text;el('avatarStatus').className=error?'hint error':'hint';};
const active=()=>el('avatarEnabled').checked&&visible&&!document.hidden&&!failed;

// Decode only the assistant clip. Playback time remains the source of truth,
// including seeking, replay, pauses and the sentence queue's source changes.
window.addEventListener('hlas:speech-clip',async event=>{
  const version=++clipVersion;clip=null;clipUrl=event.detail.url;faceCues=event.detail.cues||[];
  try{
    const data=window.AvatarLipSync.envelope(await event.detail.blob.arrayBuffer());
    if(version===clipVersion)clip=data;
  }catch(error){status(`Postava funguje, ale pohyb úst není dostupný: ${error.message}`,true);}
});
window.addEventListener('hlas:chat-state',event=>{thinking=!!event.detail.busy;});
window.addEventListener('hlas:listener-start',()=>{listening=true;});
window.addEventListener('hlas:listener-stop',()=>{listening=false;demo.clear();gestures.clear();});
window.addEventListener('hlas:avatar-cue',event=>{
  if(['wake','question-end','stop'].includes(event.detail?.kind)){demo.clear();gestures.request(event.detail.kind,gestureTime());}
});
window.addEventListener('hlas:answer',event=>{
  if(event.detail.auto&&event.detail.text&&el('avatarIdle').checked)gestures.request('nod',gestureTime());
});

function frameCamera(){
  if(!camera)return;
  const portrait=el('avatarView').value==='portrait';
  const target=new THREE.Vector3(0,modelHeight*(portrait?.83:.51),0);
  const span=modelHeight*(portrait?.48:1.15),aspect=stage.clientWidth/Math.max(1,stage.clientHeight);
  const distance=span/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)))*Math.max(1,1/aspect);
  controls.target.copy(target);camera.position.set(0,target.y,distance);
  controls.minDistance=modelHeight*.35;controls.maxDistance=modelHeight*5;controls.update();
}
function resize(){
  if(!renderer)return;
  const w=stage.clientWidth,h=stage.clientHeight;
  if(!w||!h||(w===viewWidth&&h===viewHeight))return;
  viewWidth=w;viewHeight=h;
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
  if(!cameraState?.custom)frameCamera();
}
function pose(name,x=0,y=0,z=0){if(bones[name])bones[name].rotation.set(x,y,z);}
function expression(name,value){vrm.expressionManager?.setValue(name,value);}
function animate(now){
  requestAnimationFrame(animate);
  const dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;
  if(!active()||!vrm)return;
  time+=dt;
  const moving=el('avatarIdle').checked;
  if(demo.update(now/1000,gestures))status('Test dokončen. Úsměv, pravá a levá ruka a přikývnutí.');
  const gesture=gestures.sample(now/1000);
  const playing=!player.paused&&!player.ended&&player.readyState>=2;
  const target=window.AvatarLipSync.sample(clip,player.currentTime,playing&&player.src===clipUrl);
  mouth=playing?THREE.MathUtils.lerp(mouth,target,1-Math.exp(-dt*24)):0;
  expression('aa',mouth*.85);expression('oh',mouth*.12);
  const face=el('avatarEmotions').checked?window.AvatarExpressions?.sample(faceCues,player.currentTime,clip?.duration,playing&&player.src===clipUrl):null;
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
  const sway=moving?Math.sin(time*.85):0;
  pose('spine',0,0,sway*.012);pose('chest',moving?Math.sin(time*1.8)*.008:0,0,0);
  pose('head',moving?(thinking?.055:0)+Math.sin(time*.7)*.025:0,moving?Math.sin(time*.45)*.045:0,moving?sway*.018:0);
  applyArmPose(bones,gesture?.kind==='wave'?gesture.age:null,gesture?.side);
  if(gesture){
    const t=gesture.age;
    if(gesture.kind==='nod'){
      if(t<1.2&&bones.head)bones.head.rotation.x+=Math.sin(t/1.2*Math.PI*2)*.13*Math.sin(t/1.2*Math.PI);
    }
  }
  vrm.update(dt);controls.update();renderer.render(scene,camera);
  el('avatarState').textContent=playing?'Mluvím':thinking?'Připravuji odpověď':listening?'Naslouchání je zapnuté':'Jsem tady';
}
async function loadModel(url,item){
  status('Načítám model postavy…');
  let candidateScene=null;
  try{
    const loader=new GLTFLoader();loader.register(parser=>new VRMLoaderPlugin(parser));
    const gltf=await loader.loadAsync(url);candidateScene=gltf.scene;
    const candidate=gltf.userData.vrm;
    if(!candidate)throw new Error('Model neobsahuje humanoidní postavu VRM.');
    VRMUtils.removeUnnecessaryVertices(gltf.scene);VRMUtils.combineSkeletons(gltf.scene);VRMUtils.rotateVRM0(candidate);
    const nextBones={};
    for(const name of ['hips','head','spine','chest','leftUpperArm','rightUpperArm','leftLowerArm','rightLowerArm','rightHand','leftHand'])nextBones[name]=candidate.humanoid.getNormalizedBoneNode(name);
    if(!nextBones.hips||!nextBones.head)throw new Error('Model nemá platnou humanoidní kostru.');
    candidate.scene.traverse(o=>{o.frustumCulled=false;});
    const box=new THREE.Box3().setFromObject(candidate.scene),height=box.max.y-box.min.y;
    if(!Number.isFinite(height)||height<=0)throw new Error('Model nemá platnou geometrii.');
    candidate.scene.position.y=-box.min.y;candidate.scene.position.x=-(box.max.x+box.min.x)/2;
    await cameraState.flush();
    const old=vrm;
    if(old)scene.remove(old.scene);
    vrm=candidate;scene.add(vrm.scene);candidateScene=null;
    for(const name of Object.keys(bones))delete bones[name];Object.assign(bones,nextBones);
    modelHeight=height;demo.clear();gestures.clear();mouth=0;failed=false;
    camera.far=Math.max(30,height*20);camera.updateProjectionMatrix();
    cameraState.activate(item.id,item.camera);resize();
    if(old)VRMUtils.deepDispose(old.scene);
    el('avatarWave').disabled=false;el('avatarNod').disabled=false;el('avatarTest').disabled=false;
    status('Postava je připravená. Vyzkoušej pohyby a mimiku nebo přehrání hlasové ukázky.');
  }catch(error){
    if(candidateScene)VRMUtils.deepDispose(candidateScene);
    status('Nový model se nepodařilo načíst. '+(vrm?'Předchozí postava zůstává aktivní. ':'' )+error.message,true);
    throw error;
  }
}
async function init(){
  let graphicsReady=false;
  try{
    renderer=new THREE.WebGLRenderer({canvas:el('avatarCanvas'),antialias:true,alpha:true});
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;
    scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(28,1,.01,30);
    scene.add(new THREE.HemisphereLight(0xffffff,0x798a78,2));
    const key=new THREE.DirectionalLight(0xfff4e2,2.2);key.position.set(1,2,3);scene.add(key);
    controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.enablePan=true;controls.screenSpacePanning=true;controls.maxPolarAngle=Math.PI*.72;
    cameraState=new AvatarCamera({camera,controls,view:()=>el('avatarView').value,frame:frameCamera,
      notify:(text,error)=>window.HlasSettings?.notify(text,error),
      persist:async(id,pose)=>{
        const response=await fetch('/api/avatars/view',{method:'POST',keepalive:true,
          headers:{'Content-Type':'application/json','X-Local-Token':window.HlasSettings.csrf},body:JSON.stringify({id,camera:pose})});
        const result=await response.json();if(!response.ok)throw Error(result.error||'Uložení selhalo.');
      }});
    graphicsReady=true;
    new ResizeObserver(resize).observe(stage);
    new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;},{rootMargin:'150px'}).observe(stage);
    requestAnimationFrame(animate);
    await new AvatarLibraryUI({document,fetch,loadModel}).start();
  }catch(error){
    failed=true;el('avatarState').textContent='Avatar není dostupný';
    status(graphicsReady?`Knihovnu nebo model avatara se nepodařilo načíst: ${error.message} Zkontroluj server a obnov stránku. Hlas můžeš dál používat.`:
      `3D se nepodařilo spustit: ${error.message} Ověř zapnutou hardwarovou akceleraci prohlížeče. Hlas můžeš dál používat.`,true);
  }
}
el('avatarView').onchange=()=>cameraState?.reset();
el('avatarWave').onclick=()=>{demo.clear();gestures.request('manual',gestureTime());};
el('avatarNod').onclick=()=>{demo.clear();gestures.request('nod',gestureTime());};
el('avatarTest').onclick=()=>{
  if(!el('avatarEnabled').checked){status('Pro test nejprve zapni zobrazování avatara.');return;}
  gestures.clear();demo.start(gestureTime(),gestures);status('Testuji: pravá ruka s úsměvem → levá ruka → přikývnutí.');
};
el('avatarEnabled').onchange=()=>{el('avatarCanvas').hidden=!el('avatarEnabled').checked;el('avatarState').textContent=el('avatarEnabled').checked?'Jsem tady':'Avatar je vypnutý';};
el('avatarCanvas').hidden=!el('avatarEnabled').checked;
el('avatarCanvas').addEventListener('webglcontextlost',event=>{event.preventDefault();failed=true;status('Grafický kontext se přerušil. Obnov stránku pro opětovné zobrazení postavy.',true);});
window.addEventListener('pagehide',()=>cameraState?.flush());
window.addEventListener('beforeunload',()=>{cameraState?.flush();controls?.dispose();if(vrm)VRMUtils.deepDispose(vrm.scene);renderer?.dispose();});
init();
