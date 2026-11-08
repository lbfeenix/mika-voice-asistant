const assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const defaults=JSON.parse(fs.readFileSync('config.defaults.json','utf8'));
const dom=new JSDOM(fs.readFileSync('web/index.html','utf8'),{url:'http://localhost:8765',runScripts:'outside-only'});
const w=dom.window,el=id=>w.document.getElementById(id),plays=[],patches=[];
let now=+new w.Date(2026,0,1,12),current=null,focused=true;
w.Date.now=()=>now;w.setInterval=()=>1;w.clearInterval=()=>{};
Object.defineProperty(w.document,'hidden',{get:()=>false});w.document.hasFocus=()=>focused;
w.HlasAvatarRemarks={busy:false,initiativeBusy:false,prepare:()=>true,play(){},stop(){}};
w.HlasListener={occupied:false};
w.HlasSpeech={get busy(){return !!current;},previewRemark(options){current=options;plays.push(options);return true;},stopRemark(){const old=current;current=null;old?.onEnd();}};
const config={migrated:true,values:{remarksAutomatic:true,remarkIntervalMin:1,remarkIntervalMax:1,remarkQuietHours:false}};
w.fetch=async(path,options={})=>{
  if(options.method){const patch=JSON.parse(options.body).values;patches.push(patch);Object.assign(config.values,patch);}
  return {ok:true,json:async()=>({...structuredClone(config),defaults:defaults.settings,deviceDefaults:defaults.device,csrf:'test'})};
};
const fire=(type,detail)=>w.dispatchEvent(new w.CustomEvent(type,{detail,cancelable:true}));
const change=(id,value)=>{const node=el(id);if(node.type==='checkbox')node.checked=value;else node.value=String(value);node.dispatchEvent(new w.Event('change',{bubbles:true}));};
const advance=ms=>{for(let delta=0;delta<ms;delta+=500){now+=Math.min(500,ms-delta);w.HlasRemarks.tick();}};
const start=()=>{assert.ok(current);assert.equal(current.canPlay(),true);current.onPlay();};
const finish=()=>w.HlasSpeech.stopRemark();
(async()=>{
  w.eval(fs.readFileSync('web/settings.js','utf8'));await w.HlasSettings.ready;
  w.eval(fs.readFileSync('web/remarks-scheduler.js','utf8'));w.eval(fs.readFileSync('web/remarks.js','utf8'));
  el('speechVoice').add(new w.Option('Test','test'));el('speechVoice').value='test';w.HlasRemarks.tick();
  advance(59500);assert.equal(plays.length,0);advance(500);assert.equal(plays.length,1);
  start();const first=plays.at(-1).text;finish();
  advance(60500);assert.equal(plays.length,2);start();assert.notEqual(plays.at(-1).text,first);finish();
  assert.ok(w.localStorage.getItem('hlas.remarks.recent.v1'),'Persist cooldown metadata without audio');
  w.HlasListener.occupied=true;advance(120000);assert.equal(plays.length,2);
  w.HlasListener.occupied=false;advance(60000);assert.equal(plays.length,2);advance(500);assert.equal(plays.length,3);
  // A newly opened dialog blocks a clip even when synthesis already completed.
  el('conversationSettings')?.setAttribute('open','');
  focused=false;assert.equal(current.canPlay(),false);w.HlasRemarks.tick();assert.equal(current,null);
  advance(120000);assert.equal(plays.length,3);focused=true;
  el('conversationSettings')?.removeAttribute('open');
  el('question').value='A typed draft';advance(120000);assert.equal(plays.length,3);el('question').value='';
  change('remarkQuietHours',true);change('remarkQuietStart','00:00');change('remarkQuietEnd','23:59');
  advance(120000);assert.equal(plays.length,3);change('remarkQuietHours',false);
  // System sleep/background gaps restart the interval instead of immediately firing.
  w.HlasRemarks.tick();now+=3600000;w.HlasRemarks.tick();assert.equal(plays.length,3);
  advance(60000);assert.equal(plays.length,4);start();
  fire('hlas:music-state',{running:true});assert.equal(current,null);advance(120000);assert.equal(plays.length,4);
  fire('hlas:music-state',{running:false});advance(60500);assert.equal(plays.length,5);
  change('remarksAutomatic',false);assert.equal(current,null,'Turning automatic playback off cancels pending synthesis');
  advance(120000);assert.equal(plays.length,5);
  change('remarkQuietHours',true);change('remarkQuietStart','00:00');change('remarkQuietEnd','23:59');
  el('previewRemark').onclick();assert.equal(plays.length,6,'Quiet hours do not prevent an explicit manual preview');start();finish();
  for(const id of ['doNotDisturb','snoozeRemarks','resumeRemarks'])assert.equal(el(id),null,'Pause controls have been removed');
  change('remarkQuietHours',false);change('remarksAutomatic',true);advance(60500);
  assert.equal(plays.length,7);fire('hlas:stop-all');assert.equal(current,null);
  advance(60500);assert.equal(plays.length,8,'Stop all starts a fresh interval without a timed pause');finish();
  await w.HlasSettings.flush();dom.window.close();
  console.log('OK: automatic remarks, activity/focus/draft/music gates, late-play validation, quiet hours, stop-all restart and no catch-up.');
})().catch(error=>{dom.window.close();console.error(error);process.exitCode=1;});
