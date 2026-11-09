// Synthetic audio player and local TTS fixtures; no real account or microphone.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const SpeechChunks=require('../web/speech-chunks.js');
const AvatarExpressions=require('../web/expressions.js');
class Element{
  constructor(){this.value='';this.childNodes=[];this.disabled=false;this.checked=false;this.hidden=false;this.paused=true;this.src='';this.handlers=new Map();}
  replaceChildren(...items){this.childNodes=items;this.value=items[0]?.value||'';}
  add(item){this.childNodes.push(item);if(this.childNodes.length===1)this.value=item.value;}
  addEventListener(name,fn){this.handlers.set(name,fn);}
  emit(name){this.handlers.get(name)?.();}
  dispatchEvent(event){this.emit(event.type);return true;}
  pause(){this.paused=true;this.emit('pause');}
  removeAttribute(name){if(name==='src')this.src='';}
  load(){}
  async play(){this.paused=false;played.push(this.src);this.emit('playing');}
  end(){this.paused=true;this.emit('pause');this.emit('ended');}
}
const elements=new Map(),handlers=new Map(),calls=[],prepared=[],played=[],blobs=new Map(),revoked=[];
const el=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
const fire=(name,detail)=>handlers.get(name)?.({detail});
el('communicationLanguage').value='cs';el('speechSpeed').value='1';el('autoSpeak').checked=true;el('streamSpeech').checked=true;
let deferText=null,resolveDeferred=null,busyOnce=false,englishInstalled=true,xttsInstalled=false,xttsError=false;
const reply=text=>({ok:true,headers:{get:()=>'.1'},blob:async()=>new Blob([text])});
async function fetch(path,options={}){
  if(path==='/api/speech/voices')return{ok:true,json:async()=>({voices:[{id:'test-voice',name:'Test',installed:true,language:'cs'},{id:'en-voice',name:'English',installed:englishInstalled,language:'en'},{id:'xtts:cs:ana-florence',name:'XTTS · Ana Florence',installed:xttsInstalled,language:'cs'}]})};
  if(path==='/api/app')return{ok:true,json:async()=>({csrf:'test-csrf'})};
  if(path==='/api/speech/prepare'){
    assert.equal(options.headers['X-Local-Token'],'test-csrf');
    prepared.push(JSON.parse(options.body).voice);
    if(xttsError)return{ok:false,status:400,json:async()=>({error:'CUDA out of memory.'})};
    return{ok:true,json:async()=>({load_seconds:0})};
  }
  if(path==='/api/speech/synthesize'){
    const body=JSON.parse(options.body);calls.push(body.text);
    if(busyOnce){busyOnce=false;return{ok:false,json:async()=>({code:'speech_busy'})};}
    if(body.text===deferText)return new Promise(resolve=>{resolveDeferred=()=>resolve(reply(body.text));});
    return reply(body.text);
  }
  throw new Error('Unexpected route: '+path);
}
let urlNumber=0;
const fakeURL={createObjectURL:blob=>{const url='blob:'+ ++urlNumber;blobs.set(url,blob.text());return url;},revokeObjectURL:url=>revoked.push(url)};
const events=[];
const context=vm.createContext({document:{getElementById:el},window:{AvatarExpressions,addEventListener:(name,fn)=>handlers.set(name,fn),dispatchEvent(event){events.push(event);}},
  Option:function(label,value){this.value=value;},fetch,SpeechChunks,Blob,URL:fakeURL,AbortController,Date,
  setTimeout:fn=>setImmediate(fn),Event:function(type){this.type=type;},CustomEvent:function(type,options){this.type=type;this.detail=options?.detail;},console});
const settle=async()=>{for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));};
const stream=(turn,text,phase='answering')=>fire('hlas:answer-stream',{turn,messageKey:'message-'+turn,text,phase,own:true});
(async()=>{
  vm.runInContext(fs.readFileSync('web/speech.js','utf8'),context);await settle();
  assert.deepEqual(prepared,['test-voice'],'Preload the selected voice before any answer arrives');
  assert.equal(played.length,0,'Preloading must remain silent');
  el('speechVoice').value='en-voice';el('speechVoice').dispatchEvent({type:'change'});await settle();
  assert.equal(prepared.at(-1),'en-voice','Preload a newly selected voice');
  el('speechVoice').value='test-voice';
  stream(1,'První věta. Dru');await settle();
  assert.equal(played.length,1,'Start before full LLM completion');
  assert.equal(await blobs.get(played[0]),'První věta.');
  const full='První věta. Druhá věta. Třetí věta. Čtvrtá věta. Pátá věta.';
  stream(1,full,'done');await settle();
  assert.equal(calls.length,3,'Bound prefetch to two WAVs plus the current one');
  assert.equal(played.length,1,'Never overlap playback');
  for(let i=0;i<5;i++){el('speechPlayer').end();await settle();}
  assert.deepEqual(await Promise.all(played.map(url=>blobs.get(url))),['První věta.','Druhá věta.','Třetí věta.','Čtvrtá věta.','Pátá věta.']);
  assert.equal(el('stopSpeech').disabled,true);
  fire('hlas:answer',{turn:1,text:full,auto:true});await settle();
  assert.equal(calls.length,5,'Final answer must not replay the complete text');
  stream(2,'Nová věta. Další věta. Zbytek','answering');await settle();
  el('stopSpeech').onclick();const before=played.length,count=calls.length;
  stream(2,'Nová věta. Další věta. Zbytek odpovědi.','done');await settle();
  el('speechPlayer').end();await settle();
  assert.equal(played.length,before);assert.equal(calls.length,count,'Stop suppresses remaining snapshots of this turn');
  deferText='Opožděná věta.';stream(3,'Opožděná věta. Další');await settle();
  assert.ok(resolveDeferred);fire('hlas:speech-stop');
  stream(4,'Aktuální věta.','done');await settle();
  const latest=played.length;resolveDeferred();await settle();
  assert.equal(played.length,latest,'Cancelled synthesis must never start late');
  assert.equal(await blobs.get(played.at(-1)),'Aktuální věta.');
  fire('hlas:speech-stop');busyOnce=true;
  stream(5,'Počkám na hlas.','done');await settle();
  assert.equal(await blobs.get(played.at(-1)),'Počkám na hlas.','Retry a busy TTS after cancellation');
  fire('hlas:speech-stop');
  stream(6,'To mě těší 😊.','done');await settle();
  assert.equal(events.filter(e=>e.type==='hlas:speech-clip').at(-1).detail.cues[0].emotion,'happy');
  el('speechPlayer').end();await settle();
  stream(7,'😉','done');await settle();
  assert.equal(events.filter(e=>e.type==='hlas:speech-clip').at(-1).detail.cues[0].emotion,'wink');
  assert.equal(calls.at(-1),'😉','Emoji-only cue must go through the ordered queue');
  fire('hlas:speech-stop');
  const playedBefore=played.length,callsBefore=calls.length,targetsBefore=events.filter(e=>e.type==='hlas:speech-target'&&e.detail.active).length;
  stream(8,'Odpověď osm první. Odpověď osm druhá.','done');await settle();
  stream(9,'Odpověď devět první. Odpověď devět druhá.','done');await settle();
  assert.ok(calls.slice(callsBefore).includes('Odpověď devět první.'),'Prepare future answer audio before current playback ends');
  assert.equal(played.length,playedBefore+1,'Future answer must not replace the current clip');
  assert.equal(await blobs.get(played.at(-1)),'Odpověď osm první.');
  // A failed newer LLM turn must not discard an older completed answer.
  stream(10,'Zrušená novější odpověď.','answering');await settle();
  stream(10,'','error');await settle();
  assert.equal(played.length,playedBefore+1);
  for(let i=0;i<4;i++){el('speechPlayer').end();await settle();}
  assert.deepEqual(await Promise.all(played.slice(playedBefore).map(url=>blobs.get(url))),
    ['Odpověď osm první.','Odpověď osm druhá.','Odpověď devět první.','Odpověď devět druhá.']);
  assert.deepEqual(events.filter(e=>e.type==='hlas:speech-target'&&e.detail.active).slice(targetsBefore).map(e=>e.detail.messageKey),
    ['message-8','message-8','message-9','message-9'],'Every sentence must target its own answer, including prepared future answers');
  assert.equal(el('stopSpeech').disabled,true);
  // The same preparation/playback separation applies without sentence streaming.
  el('streamSpeech').checked=false;
  fire('hlas:answer',{turn:11,text:'Celá jedenáctá.',auto:true});await settle();
  const eleven=played.length;
  fire('hlas:answer',{turn:12,text:'Celá dvanáctá.',auto:true});await settle();
  assert.equal(played.length,eleven);assert.equal(calls.at(-1),'Celá dvanáctá.');
  el('speechPlayer').end();await settle();
  assert.equal(await blobs.get(played.at(-1)),'Celá dvanáctá.');
  el('speechPlayer').end();await settle();
  el('streamSpeech').checked=true;
  stream(13,'Hraje třináctá.','done');stream(14,'Čeká čtrnáctá.','done');await settle();
  fire('hlas:speech-stop');const stoppedAt=played.length;
  el('speechPlayer').end();await settle();assert.equal(played.length,stoppedAt,'Explicit stop clears every prepared answer');
  const bufferedBefore=calls.length;
  for(let turn=20;turn<32;turn++)stream(turn,`Odpověď číslo ${turn}.`,'done');
  await settle();assert.equal(calls.length-bufferedBefore,8,'Bound precomputed WAVs across all future answers');
  fire('hlas:speech-stop');
  const customSettings={speechBufferTotal:2,speechBufferPerAnswer:1,speechChunkChars:100};
  context.window.HlasSettings={get:key=>customSettings[key]};
  const customBefore=calls.length;
  stream(40,'First custom sentence. Second custom sentence. Third custom sentence. Fourth custom sentence.','done');
  await settle();assert.equal(calls.length-customBefore,2,'Configured prefetch is one waiting clip plus the playing clip');
  fire('hlas:speech-stop');
  customSettings.speechBufferTotal=3;
  const totalBefore=calls.length;
  for(let turn=41;turn<47;turn++)stream(turn,`Custom answer ${turn}.`,'done');
  await settle();assert.equal(calls.length-totalBefore,3,'Configured total buffering spans future answers');
  fire('hlas:speech-stop');
  delete context.window.HlasSettings;
  el('communicationLanguage').value='en';fire('hlas:communication-language');await settle();
  assert.equal(el('speechVoice').value,'en-voice');
  el('voiceSample').onclick();await settle();assert.ok(calls.at(-1).startsWith('Hello,'));
  el('communicationLanguage').value='cs';fire('hlas:communication-language');await settle();
  assert.equal(el('speechVoice').value,'test-voice');assert.equal(el('speechPlayer').paused,true);
  el('communicationLanguage').value='en';fire('hlas:communication-language');await settle();
  let savedVoice=null;const prepareSelected=el('speechVoice').handlers.get('change');
  el('speechVoice').addEventListener('change',()=>{savedVoice=el('speechVoice').value;prepareSelected();});
  englishInstalled=false;await context.window.HlasSpeech.reloadVoices(true);await settle();
  assert.equal(savedVoice,null,'Missing model data must preserve the selected voice instead of saving a fallback');
  assert.equal(el('speechVoice').value,'en-voice','Uninstalled voices stay selectable for automatic download');
  assert.equal(el('voiceSample').disabled,true);assert.equal(el('speechVoice').disabled,false);
  xttsInstalled=true;el('communicationLanguage').value='cs';fire('hlas:communication-language');await settle();
  assert.equal(el('speechVoice').childNodes.length,2,'Installed XTTS appears beside Piper for the selected language');
  el('speechVoice').value='xtts:cs:ana-florence';el('speechVoice').dispatchEvent({type:'change'});await settle();
  assert.match(el('speechStatus').textContent,/XTTS is ready/);
  el('voiceSample').onclick();await settle();assert.ok(calls.at(-1).startsWith('Ahoj'));
  fire('hlas:speech-stop');xttsError=true;
  el('speechVoice').dispatchEvent({type:'change'});await settle();
  assert.equal(el('speechStatus').textContent,'CUDA out of memory.','XTTS preload errors are visible');
  xttsError=false;
  el('speechVolume').value='80';el('remarkVolume').value='35';
  el('voiceSample').onclick();await settle();
  assert.equal(el('speechPlayer').volume,.8,'Voice samples use conversation volume');
  el('remarkVolume').value='20';el('remarkVolume').emit('input');
  assert.equal(el('speechPlayer').volume,.8,'Changing remark volume must not change an answer');
  el('speechVolume').value='0';el('speechVolume').emit('input');
  assert.equal(el('speechPlayer').volume,0,'Conversation can be muted during playback');
  assert.equal(el('speechVolumeValue').textContent,'0 %');
  fire('hlas:speech-stop');
  assert.equal(context.window.HlasSpeech.previewRemark({text:'A quiet remark.'}),true);await settle();
  assert.equal(el('speechPlayer').volume,.2,'Remarks automatically use their own volume');
  el('remarkVolume').value='0';el('remarkVolume').emit('input');
  assert.equal(el('speechPlayer').volume,0,'Remarks can be muted during playback');
  fire('hlas:speech-stop');
  el('speechVolume').value='65';el('voiceSample').onclick();await settle();
  assert.equal(el('speechPlayer').volume,.65,'Returning to conversation restores its volume');
  fire('hlas:speech-stop');
  console.log('OK: early playback, ordered bounded prefetch, cancellation, stale rejection, busy retry and facial cues in normal/emoji-only clips.');
})().catch(error=>{console.error(error);process.exitCode=1;});
