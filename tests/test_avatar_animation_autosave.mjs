import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
import {VRMAUI} from '../web/avatar-vrma-ui.mjs';

const settle=async()=>{for(let i=0;i<5;i++)await new Promise(resolve=>setImmediate(resolve));};
const dom=new JSDOM(fs.readFileSync('web/index.html','utf8'),{url:'http://localhost:8765',runScripts:'outside-only'});
const w=dom.window,d=w.document,timers=new Map(),pending=[],requests=[];let serial=0,systemRules={};
let exportedIntensity=null;
let items=[{id:'one',name:'First',duration:2,url:'/one',rules:{commands:[],events:[],cooldown:30}},
  {id:'two',name:'Second',duration:3,url:'/two',rules:{commands:[],events:[],cooldown:30}}];
w.HlasSettings={csrf:'test'};
w.URL.createObjectURL=()=> 'blob:export';w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){};
w.setTimeout=(callback,delay)=>{timers.set(++serial,{callback,delay});return serial;};w.clearTimeout=id=>timers.delete(id);
const fetch=async(path,options={})=>{
  if(!options.method)return {ok:true,json:async()=>path==='/api/settings'?{values:{systemAnimationRules:systemRules}}:{items}};
  const body=JSON.parse(options.body);requests.push({path,body});
  return new Promise(resolve=>pending.push({path,body,finish(error){
    if(error){resolve({ok:false,json:async()=>({error})});return;}
    if(path==='/api/settings')systemRules=body.values.systemAnimationRules;
    if(path==='/api/animations/update')items=items.map(item=>item.id===body.id?{...item,name:body.name,rules:{...body}}:item);
    if(path==='/api/animations/delete')items=items.filter(item=>item.id!==body.id);
    resolve({ok:true,json:async()=>path==='/api/settings'?{values:{systemAnimationRules:systemRules}}:{items}});
  }}));
};
const ui=new VRMAUI({document:d,fetch,exportGesture:kind=>{exportedIntensity=ui.findItem('system-'+kind).rules.intensity;return new ArrayBuffer(20);},loadAnimation:()=>{},playAnimation:()=>{},stopAnimation:()=>{},playSystem:()=>{}});
await ui.start();ui.setReady(true);
const row=id=>d.querySelector(`[data-animation-id="${id}"]`);
const field=(id,name)=>row(id).querySelector(`[name="${name}"]`);
const change=(id,name,value,type='change')=>{
  const node=field(id,name);if(node.type==='checkbox')node.checked=value;else node.value=value;
  node.dispatchEvent(new w.Event(type,{bubbles:true}));return node;
};
const release=async(error)=>{assert.ok(pending.length,'A request is waiting');pending.shift().finish(error);await settle();};
const el=field('one','name'),detail=row('one').querySelector('details');detail.open=true;el.focus();
change('one','name','Typing first','input');el.setSelectionRange(4,4);
assert.equal(requests.length,0,'Typing waits for a short pause');
const timer=[...timers.values()].find(timer=>timer.delay===400);assert.ok(timer);timer.callback();await settle();
assert.equal(pending.length,1);assert.equal(ui.busy,false,'Autosave does not disable editing or playback');
change('one','name','Newer text while saving','input');el.setSelectionRange(7,7);
await release();assert.equal(el.value,'Newer text while saving','An older response cannot replace a newer draft');
assert.equal(field('one','name'),el);assert.equal(detail.open,true);assert.equal(d.activeElement,el);assert.equal(el.selectionStart,7);
const flushing=ui.flush();await settle();assert.equal(pending.length,1);await release();await flushing;
assert.equal(items[0].name,'Newer text while saving');assert.equal(field('one','name'),el);
assert.equal(row('one').querySelectorAll('button').length>0,true);
assert.equal([...row('one').querySelectorAll('button')].some(button=>button.textContent==='Save animation'),false,'Manual Save is removed');
ui.render();assert.equal(field('one','name'),el);assert.equal(detail.open,true);assert.equal(d.activeElement,el);
assert.equal(el.selectionStart,7,'Unrelated list rendering retains caret position');
const savedName=el.value;
change('one','name','Temporary name');await settle();change('one','name',savedName,'input');
await release();assert.equal(el.value,savedName,'Reverting to the previous saved name is also a newer draft');
const reverted=ui.flush();await settle();await release();await reverted;assert.equal(items[0].name,savedName);

for(const id of ['one','system-bow']){
  assert.equal(field(id,'commands').maxLength,809);
  change(id,'commands',Array(10).fill('x'.repeat(80)).join('\n'));await settle();
  assert.equal(pending.length,1,'Ten commands of eighty characters can be saved');
  await release();await ui.flush();
  for(const invalid of [Array(11).fill('short command').join('\n'),'x'.repeat(81)]){
    change(id,'commands',invalid);await settle();
    assert.equal(pending.length,0,'Invalid command count or length stays as an editable draft');
  }
  change(id,'commands','');await settle();await release();await ui.flush();
}
change('one','cooldown','10');await settle();
change('one','repeatCount','2');change('one','repeatCount','3');change('two','cooldown','15');
assert.equal(pending.length,1,'Writes are serialized across animations');
await release();assert.equal(pending[0].body.repeatCount,3,'Queued writes coalesce to the newest snapshot');
await release();assert.equal(pending[0].body.id,'two');await release();await ui.flush();
assert.equal(items[0].rules.repeatCount,3);assert.equal(items[1].rules.cooldown,15);

change('system-bow','cooldown','11');await settle();change('system-nod','cooldown','12');
await release();await release();await ui.flush();
assert.equal(systemRules.bow.cooldown,11);assert.equal(systemRules.nod.cooldown,12,'Saving a second system rule preserves the first rule');
change('system-bow','intensity','2');const exporting=ui.export('bow','Bow');await settle();
assert.equal(exportedIntensity,null,'Export waits for the changed animation settings');await release();await exporting;
assert.equal(exportedIntensity,2,'Export uses the autosaved intensity without a manual Save step');

change('one','danceEnabled',true);await settle();assert.equal(pending.length,0,'Incomplete required BPM is not sent');
assert.match(row('one').querySelector('.animation-save-status').textContent,/valid/);
change('one','danceBpm','25');await settle();assert.equal(pending.length,0,'Out-of-range BPM stays as an editable draft');
change('one','danceBpm','126.5');await settle();await release();await ui.flush();
assert.equal(items[0].rules.danceEnabled,true);assert.equal(items[0].rules.danceBpm,126.5);

const bpmError=row('one').querySelector('.animation-bpm-error');
change('one','danceBpm','','input');
assert.equal(bpmError.hidden,false,'Clearing BPM immediately shows an inline warning');
assert.equal(field('one','danceBpm').getAttribute('aria-invalid'),'true');
await ui.flush();await settle();
assert.equal(pending.length,0,'Clearing required BPM cannot overwrite the saved dance settings');
assert.equal(items[0].rules.danceEnabled,true);assert.equal(items[0].rules.danceBpm,126.5);
ui.render();assert.equal(bpmError.hidden,false,'Rendering retains the warning and empty draft');
assert.equal(field('one','danceBpm').value,'');
change('one','danceEnabled',false);await settle();
assert.equal(bpmError.hidden,true,'Disabling dance clears the validation warning');
assert.equal(field('one','danceBpm').getAttribute('aria-invalid'),'false');
assert.equal(pending[0].body.danceEnabled,false);assert.equal(pending[0].body.danceBpm,null);
await release();await ui.flush();
assert.equal(items[0].rules.danceEnabled,false);assert.equal(items[0].rules.danceBpm,null);
change('one','danceBpm','126.5','input');change('one','danceEnabled',true);await settle();
await release();await ui.flush();

change('one','heightOffsetCm','9');await settle();await release('Disk unavailable');
assert.equal(field('one','heightOffsetCm').value,'9');assert.equal(detail.open,true);
assert.equal(row('one').querySelector('.animation-save-status').classList.contains('error'),true);
const retry=[...row('one').querySelectorAll('button')].find(button=>button.textContent==='Retry saving');
assert.equal(retry.hidden,false);retry.click();await settle();await release();await ui.flush();
assert.equal(items[0].rules.heightOffsetCm,9);assert.equal(retry.hidden,true);

change('one','commands','czech command');await settle();
d.getElementById('communicationLanguage').value='en';w.dispatchEvent(new w.Event('hlas:communication-language'));
change('one','commands','english command');await release();await release();await ui.flush();
assert.deepEqual(items[0].rules.commandsByLanguage.cs,['czech command']);assert.deepEqual(items[0].rules.commandsByLanguage.en,['english command']);
assert.equal(field('one','commands').value,'english command');assert.equal(detail.open,true);
d.getElementById('communicationLanguage').value='cs';w.dispatchEvent(new w.Event('hlas:communication-language'));
assert.equal(field('one','commands').value,'czech command','Language switching retains its command draft');
change('one','commands','retry this czech command');await settle();
d.getElementById('communicationLanguage').value='en';w.dispatchEvent(new w.Event('hlas:communication-language'));
await release('Command save failed');
d.getElementById('communicationLanguage').value='cs';w.dispatchEvent(new w.Event('hlas:communication-language'));
assert.equal(field('one','commands').value,'retry this czech command');assert.equal(retry.hidden,false,'A failed language draft retains its retry action when reopened');
retry.click();await settle();await release();await ui.flush();
assert.deepEqual(items[0].rules.commandsByLanguage.cs,['retry this czech command']);
assert.deepEqual(items[0].rules.commandsByLanguage.en,['english command']);
assert.equal(d.getElementById('vrmaStatus').classList.contains('error'),false,'A successful retry clears the stale save error');

change('one','name','Before leaving','input');w.dispatchEvent(new w.Event('pagehide'));await settle();
await release();await ui.flush();assert.equal(items[0].name,'Before leaving','Leaving flushes the pending typing timer');
const removal=ui.remove(items[1]);await settle();assert.equal(pending[0].path,'/api/animations/delete');
change('two','cooldown','20');assert.equal(pending.length,1,'Changes wait while deleting an animation');
await release();await removal;await settle();assert.equal(row('two'),null);assert.equal(pending.length,0,'Deleted editors cannot reappear through a late autosave');
dom.window.close();
console.log('OK: debounced autosave, open/focused editors, queued snapshots, system-rule concurrency, validation, retry, languages and deletion.');
