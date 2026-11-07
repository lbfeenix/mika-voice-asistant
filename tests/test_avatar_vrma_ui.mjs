import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
import {setupAnimationMenu} from '../web/avatar-animation-menu.mjs';
import {VRMAUI} from '../web/avatar-vrma-ui.mjs';
const dom=new JSDOM(fs.readFileSync('web/index.html','utf8'),{url:'http://127.0.0.1:8765'}),w=dom.window,d=w.document;
w.HlasSettings={csrf:'token'};setupAnimationMenu(d);
let systemRules={},systemPlayed=0;
let items=[],loaded=0,played=0,stopped=0,smoothStop=false,invalid=false,exported=null,downloaded=null,revoked=false;
w.URL.createObjectURL=()=> 'blob:test';w.URL.revokeObjectURL=()=>{revoked=true;};w.setTimeout=callback=>{callback();return 1;};
w.HTMLAnchorElement.prototype.click=function(){downloaded=this.download;};
const fetch=async function(path,options={}){
  assert.equal(this,w,'fetch needs the browser Window receiver');
  if(options.method){assert.equal(options.headers['X-Local-Token'],'token');}
  let result;
  if(path==='/api/settings'){if(options.method)systemRules=JSON.parse(options.body).values.systemAnimationRules;result={values:{systemAnimationRules:systemRules}};}
  else if(path==='/api/animations')result={items};
  else if(path.startsWith('/api/animations/upload?')){items.push({id:'one',name:'<img onerror=evil>',url:'/file'});result={id:'one'};}
  else if(path==='/api/animations/update'){const body=JSON.parse(options.body);items[0]={...items[0],name:body.name,rules:{description:body.description,idleEnabled:body.idleEnabled,events:body.events,cooldown:body.cooldown,repeatCount:body.repeatCount??1,heightOffsetCm:body.heightOffsetCm??null,commands:body.commands||[],clickEnabled:!!body.clickEnabled,clickParts:body.clickParts||[]}};result={items};}
  else if(path==='/api/animations/delete'){items=[];result={items};}
  else if(path==='/file')return{ok:true,arrayBuffer:async()=>new ArrayBuffer(30)};
  else throw Error(path);
  return{ok:true,json:async()=>result};
};
const ui=new VRMAUI({document:d,fetch,exportGesture:kind=>{exported=kind;return new ArrayBuffer(30);},loadAnimation:async()=>{loaded++;if(invalid)throw Error('bad VRMA');return{duration:3};},playAnimation:()=>played++,playSystem:()=>systemPlayed++,stopAnimation:smooth=>{stopped++;smoothStop=smooth;}});
await ui.start();assert.equal(d.getElementById('vrmaExport'),null);
assert.equal(d.querySelector('[data-export-animation=bow]').disabled,true);
ui.setReady(true);d.querySelector('[data-export-animation=bow]').click();assert.equal(exported,'bow');assert.equal(downloaded,'mika-bow.vrma');assert.equal(revoked,true);
const input=d.getElementById('vrmaUpload');
Object.defineProperty(input,'files',{configurable:true,value:[{name:'bow.vrma',size:30,arrayBuffer:async()=>new ArrayBuffer(30)}]});
await ui.upload();assert.equal(items.length,1);assert.equal(loaded,1);assert.equal(d.querySelector('#vrmaItems img'),null,'Names are plain text');
await ui.play(items[0]);assert.equal(played,1);
const playButton=()=>d.querySelector('[data-animation-id=one] [data-play-animation]');
assert.equal(playButton().getAttribute('aria-pressed'),'true');assert.equal(playButton().title,'Stop');
await playButton().onclick();assert.equal(stopped,1);assert.equal(smoothStop,true);assert.equal(played,1,'Stop must not restart playback');
ui.setPlaying(null);assert.equal(playButton().title,'Play');assert.equal(playButton().getAttribute('aria-pressed'),'false');
await playButton().onclick();assert.equal(played,2);assert.equal(playButton().title,'Stop');
const currentEditor=d.querySelector('[data-animation-id=one] [name=name]');currentEditor.value='Unsaved draft';
ui.setPlaying(null);assert.equal(currentEditor.isConnected,true);assert.equal(currentEditor.value,'Unsaved draft','End notifications must preserve open settings');
assert.equal(playButton().title,'Play');

const editor=d.querySelector('[data-animation-id=one] .vrma-rules');
editor.querySelector('[name=name]').value='Pozdrav';editor.querySelector('[name=description]').value='Na přivítanou';
editor.querySelector('[name=idleEnabled]').checked=true;editor.querySelector('[data-event=wake]').checked=true;
await ui.saveRules(items[0],{id:items[0].id,name:'Pozdrav',description:'Na přivítanou',idleEnabled:true,events:['wake'],cooldown:40});
assert.equal(ui.items[0].name,'Pozdrav');assert.equal(ui.items[0].rules.idleEnabled,true);
const draft=d.querySelector('[name=name]');draft.value='Rozpracovaný název';
assert.equal(await ui.play(items[0],{automatic:true,valid:()=>false}),false);
assert.equal(draft.isConnected,true,'Automatic playback must preserve settings drafts');assert.equal(draft.value,'Rozpracovaný název');

assert.equal(ui.systemItems.length,14);
const systemRow=d.querySelector('[data-animation-id=system-bow]');
assert.match(systemRow.querySelector('summary').textContent,/System - Bow/);
assert.equal(systemRow.querySelectorAll('.vrma-icon').length,2,'Built-ins cannot be deleted');
assert.deepEqual([...systemRow.querySelector('[name=intensity]').options].map(option=>option.value),['0.5','1','1.5','2']);
assert.equal(d.querySelector('[data-animation-id=one] [name=intensity]'),null,'Uploaded animations have no intensity control');
systemRow.querySelector('[name=intensity]').value='2';
assert.equal(systemRow.querySelector('[name=heightOffsetCm]').value,'','Height correction defaults to blank');
systemRow.querySelector('[name=heightOffsetCm]').value='-5.5';
const clickEnabled=systemRow.querySelector('[name=clickEnabled]'),choose=systemRow.querySelector('.animation-click-row button');
assert.equal(choose.disabled,true);clickEnabled.checked=true;clickEnabled.onchange();assert.equal(choose.disabled,false);
choose.click();assert.equal(systemRow.querySelector('.animation-click-options').hidden,false);
systemRow.querySelector('[data-click-part=head]').checked=true;systemRow.querySelector('[data-click-part=outside]').checked=true;
clickEnabled.checked=false;clickEnabled.onchange();assert.equal(choose.disabled,true);assert.equal(systemRow.querySelector('[data-click-part=head]').checked,true,'Disabling preserves selected areas');
clickEnabled.checked=true;clickEnabled.onchange();
await [...systemRow.querySelectorAll('button')].find(button=>button.textContent==='Save animation').onclick();
assert.equal(systemRules.bow.clickEnabled,true);assert.deepEqual(systemRules.bow.clickParts,['head','outside']);assert.equal(systemRules.bow.repeatCount,1);assert.equal(systemRules.bow.heightOffsetCm,-5.5);assert.equal(systemRules.bow.intensity,2,'Per-animation intensity is saved');assert.deepEqual(systemRules.bow.commands,['ukloň se']);

await ui.play(ui.systemItems.find(item=>item.kind==='bow'));assert.equal(systemPlayed,1);
const bow=ui.systemItems.find(item=>item.kind==='bow');
await ui.saveRules(bow,{id:bow.id,name:'Moje úklona',description:'Test',idleEnabled:true,events:['wake'],cooldown:25});
assert.equal(systemRules.bow.name,'Moje úklona');assert.equal(ui.systemItems.find(item=>item.kind==='bow').rules.cooldown,25);
assert.equal(ui.systemItems.find(item=>item.kind==='bow').name,'System - Moje úklona');
assert.equal([...d.querySelectorAll('#vrmaItems button')].some(button=>button.textContent==='Obnovit výchozí přiřazení'),false);
const reset=d.getElementById('resetSystemAnimations');
const uploadedEditor=d.querySelector('[data-animation-id=one]');
uploadedEditor.querySelector('[name=clickEnabled]').checked=true;uploadedEditor.querySelector('[data-click-part=any]').checked=true;
uploadedEditor.querySelector('[name=repeatCount]').value='20';
const height=uploadedEditor.querySelector('[name=heightOffsetCm]');
assert.equal(height.value,'');assert.equal(height.min,'-100');assert.equal(height.max,'100');
assert.equal(height.parentElement.parentElement,uploadedEditor.querySelector('[name=repeatCount]').parentElement.parentElement);
height.value='10.4';
assert.equal(uploadedEditor.querySelector('[name=cooldown]').parentElement.parentElement,uploadedEditor.querySelector('[name=repeatCount]').parentElement.parentElement,'Repeat count is beside cooldown');
uploadedEditor.querySelector('[name=commands]').value='  zamávej  \npozdrav mě';
await [...uploadedEditor.querySelectorAll('button')].find(button=>button.textContent==='Save animation').onclick();
assert.equal(ui.items[0].rules.heightOffsetCm,10.4);assert.equal(ui.items[0].rules.repeatCount,20);assert.deepEqual(ui.items[0].rules.commands,['zamávej','pozdrav mě']);assert.equal(ui.items[0].rules.clickEnabled,true);assert.deepEqual(ui.items[0].rules.clickParts,['any']);
const cleared=d.querySelector('[data-animation-id=one]');cleared.querySelector('[name=heightOffsetCm]').value='';
await [...cleared.querySelectorAll('button')].find(button=>button.textContent==='Save animation').onclick();
assert.equal(ui.items[0].rules.heightOffsetCm,null,'Clearing the field removes correction');
const uploadedBeforeReset=JSON.stringify(ui.items);
await reset.onclick();assert.equal(Object.keys(systemRules).length,14);assert.equal(JSON.stringify(ui.items),uploadedBeforeReset,'Reset must preserve uploaded rules');assert.deepEqual(systemRules.bow.events,[]);assert.equal(systemRules.bow.name,'Bow');assert.equal(systemRules.bow.intensity,1);assert.equal(systemRules.bow.repeatCount,1);assert.equal(systemRules.bow.heightOffsetCm,null);
invalid=true;await ui.upload();assert.equal(items.length,1,'Invalid animation must not be stored');assert.ok(d.getElementById('vrmaStatus').classList.contains('error'));
await ui.remove(items[0]);assert.equal(items.length,0);assert.equal(stopped,2);
dom.window.close();console.log('OK: VRMA UI export, validated upload, bound fetch, play, delete, error recovery and plain-text names.');
