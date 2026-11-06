import assert from 'node:assert/strict';
import {Scene,Bone,SkinnedMesh,Skeleton,BufferGeometry,Float32BufferAttribute,Uint16BufferAttribute,MeshBasicMaterial,DoubleSide,PerspectiveCamera,Vector3,Mesh,SphereGeometry} from 'three';
import {JSDOM} from 'jsdom';
import {AvatarPicker,bindAvatarDoubleClick} from '../web/avatar-picking.mjs';
const scene=new Scene(),hips=new Bone();scene.add(hips);
const positions={hips:[0,0,0],spine:[0,.25,0],chest:[0,.55,0],head:[0,1.1,0],leftUpperArm:[.8,.4,0],rightUpperArm:[-.8,.4,0],leftUpperLeg:[.3,-.9,0],rightUpperLeg:[-.3,-.9,0]};
const bones={hips};
for(const [name,position] of Object.entries(positions))if(name!=='hips'){const bone=new Bone();bone.position.fromArray(position);hips.add(bone);bones[name]=bone;}
scene.updateMatrixWorld(true);const boneList=Object.values(bones),skeleton=new Skeleton(boneList),material=new MeshBasicMaterial({side:DoubleSide});
for(const [name,position] of Object.entries(positions)){
  const [x,y,z]=position,geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute([x-.12,y-.12,z,x+.12,y-.12,z,x,y+.12,z],3));geometry.setIndex([0,1,2]);
  const index=boneList.indexOf(bones[name]);geometry.setAttribute('skinIndex',new Uint16BufferAttribute([index,0,0,0,index,0,0,0,index,0,0,0],4));
  geometry.setAttribute('skinWeight',new Float32BufferAttribute([1,0,0,0,1,0,0,0,1,0,0,0],4));
  const mesh=new SkinnedMesh(geometry,material);scene.add(mesh);mesh.bind(skeleton);
}
const humanoid={rawHumanBones:Object.fromEntries(Object.entries(bones).map(([name,node])=>[name,{node}])),getRawBoneNode:name=>bones[name]||null};
const vrm={scene,humanoid},picker=new AvatarPicker(),camera=new PerspectiveCamera(50,1,.01,20);camera.position.z=4;camera.updateMatrixWorld();
const canvas={getBoundingClientRect:()=>({left:20,top:30,width:400,height:400})};
function pointAt(world){const point=world.clone().project(camera);return [20+(point.x+1)*200,30+(1-point.y)*200];}
function hitBone(name){scene.updateMatrixWorld(true);return picker.pick(...pointAt(bones[name].getWorldPosition(new Vector3())),canvas,vrm,camera);}
for(const [name,label] of Object.entries({hips:'břicho',spine:'břicho',chest:'hrudník',head:'hlava',leftUpperArm:'levá ruka',rightUpperArm:'pravá ruka',leftUpperLeg:'levá noha',rightUpperLeg:'pravá noha'}))assert.equal(hitBone(name).label,label);
assert.equal(picker.pick(...pointAt(new Vector3(1.6,0,0)),canvas,vrm,camera).label,'mimo');
scene.rotation.x=.6;assert.equal(hitBone('chest').label,'hrudník');assert.equal(hitBone('spine').label,'břicho','Torso split follows the posed body axis');scene.rotation.x=0;

bones.rightUpperArm.position.y+=.5;assert.equal(hitBone('rightUpperArm').label,'pravá ruka','Picking follows deformed mesh beyond old bounds');
scene.rotation.y=Math.PI;assert.equal(hitBone('rightUpperArm').label,'pravá ruka','Anatomical sides survive view/model rotation');scene.rotation.y=0;
const hair=new Mesh(new SphereGeometry(.15),material);hair.position.z=.1;bones.head.add(hair);assert.equal(hitBone('head').label,'hlava','Attached mesh inherits head region');
hair.name='Hair';assert.equal(hitBone('head').label,'vlasy','Recognized hair mesh distinguishes hair from generic head');
hair.material=material.clone();hair.material.name='Face_00_SKIN';assert.equal(hitBone('head').label,'obličej','Specific face material wins over the generic hair mesh name');
hair.name='';hair.material.name='HairBack_00_HAIR';assert.equal(hitBone('head').label,'vlasy');
hair.material.name='EyeIris_00_EYE';assert.equal(hitBone('head').label,'obličej');
hair.material.name='';assert.equal(hitBone('head').label,'hlava','Unknown surface keeps the safe generic head label');

scene.visible=false;assert.equal(hitBone('head').label,'mimo','Hidden model is not pickable');scene.visible=true;
assert.equal(picker.pick(-10,-10,canvas,vrm,camera).label,'mimo');
const pelvis=new Mesh(new SphereGeometry(.15),material);pelvis.position.y=-.04;hips.add(pelvis);
scene.updateMatrixWorld(true);const pelvisPoint=pelvis.getWorldPosition(new Vector3());
assert.equal(picker.pick(...pointAt(pelvisPoint),canvas,vrm,camera).label,'břicho','Front of pelvis is not buttocks');
const upperTorso=new Mesh(new SphereGeometry(.15),material);upperTorso.position.y=.1;bones.chest.add(upperTorso);scene.updateMatrixWorld(true);
assert.equal(picker.pick(...pointAt(upperTorso.getWorldPosition(new Vector3())),canvas,vrm,camera).label,'hrudník');
camera.position.z=-4;camera.lookAt(0,0,0);camera.updateMatrixWorld();
assert.equal(picker.pick(...pointAt(upperTorso.getWorldPosition(new Vector3())),canvas,vrm,camera).label,'záda','Upper rear torso is back, not chest or buttocks');
assert.equal(picker.pick(...pointAt(pelvisPoint),canvas,vrm,camera).label,'zadek','Rear of pelvis is identified separately');
scene.rotation.y=Math.PI;scene.updateMatrixWorld(true);
assert.equal(picker.pick(...pointAt(upperTorso.getWorldPosition(new Vector3())),canvas,vrm,camera).label,'hrudník','Back classification follows the character orientation');
assert.equal(picker.pick(...pointAt(pelvis.getWorldPosition(new Vector3())),canvas,vrm,camera).label,'břicho','Back/front distinction follows character rotation');scene.rotation.y=0;
const tail=new Mesh(new SphereGeometry(.12),material.clone());tail.position.set(.5,.05,-.4);tail.name='Tail';hips.add(tail);scene.updateMatrixWorld(true);
assert.equal(picker.pick(...pointAt(tail.getWorldPosition(new Vector3())),canvas,vrm,camera).label,'ocas');
tail.name='PonyTail';assert.notEqual(picker.pick(...pointAt(tail.getWorldPosition(new Vector3())),canvas,vrm,camera).label,'ocas','Ponytail hairstyle is not an anatomical tail');
tail.name='';tail.material.name='Tail_01';assert.equal(picker.pick(...pointAt(tail.getWorldPosition(new Vector3())),canvas,vrm,camera).label,'ocas');
tail.material.name='';const tailBone=new Bone();tailBone.name='J_Sec_C_Tail1_01';hips.add(tailBone);tailBone.attach(tail);scene.updateMatrixWorld(true);
assert.equal(picker.pick(...pointAt(tail.getWorldPosition(new Vector3())),canvas,vrm,camera).label,'ocas','Custom tail bone is recognized before its hips ancestor');
const dom=new JSDOM('<canvas></canvas>'),w=dom.window,c=w.document.querySelector('canvas'),shown=[];
const dispose=bindAvatarDoubleClick(c,{window:w,pick:()=>({label:'hlava'}),show:value=>shown.push(value)});
function event(target,type,x=10,y=10,options={}){const e=new w.MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:y,...options});Object.defineProperty(e,'pointerId',{value:1});target.dispatchEvent(e);}
const click=(options={})=>{event(c,'pointerdown',10,10,options);event(w,'pointerup',10,10,options);};
click();assert.equal(shown.length,0,'Single click does nothing');click();event(c,'dblclick');assert.equal(shown.length,1);
event(c,'pointerdown');event(w,'pointermove',40,10);event(w,'pointerup',40,10);click();event(c,'dblclick');assert.equal(shown.length,1,'Dragging must not trigger a pick');
click({shiftKey:true});click({shiftKey:true});event(c,'dblclick',10,10,{shiftKey:true});assert.equal(shown.length,1,'Shift-pan is excluded');
dispose();click();click();event(c,'dblclick');assert.equal(shown.length,1);w.close();
console.log('OK: animated skin surface picking, chest/abdomen and anatomical limb areas, missed/hidden model, attached meshes, double click and drag exclusion.');
