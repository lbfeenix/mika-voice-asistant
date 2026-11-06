// Exercise the microphone controller with synthetic PCM and local HTTP fixtures.
// No microphone, account credentials or OpenAI requests are used.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const VoiceRouting=require('../web/voice-routing.js');
const nodes=new Map(),handlers=new Map(),events=[],calls=[];
const el=id=>{if(!nodes.has(id))nodes.set(id,{value:'',checked:false,disabled:false});return nodes.get(id);};
for(const [id,value]of Object.entries({assistantAddress:'Miko',wakePhrase:'Ahoj',stopPhrase:'Konec',listenTimeout:'20',listenThreshold:'-42',listenSilence:'2000',model:'turbo',device:'cuda'}))el(id).value=value;
let worklet,clock,now=10000,stopped=false,nextText='',job=0,rejected=false;
const stream={getTracks:()=>[{stop(){stopped=true;}}],getAudioTracks:()=>[{label:'Test headset'}]};
class Context{
  constructor(){this.sampleRate=16000;this.state='running';this.audioWorklet={addModule:async()=>{}};}
  async resume(){}
  async close(){this.state='closed';}
  createGain(){return{gain:{value:0},connect(){}};}
  createMediaStreamSource(){return{connect(){}};}
}
class Worklet{constructor(){this.commands=[];this.port={postMessage:message=>this.commands.push(message)};worklet=this;}connect(){}}
class Offline{
  constructor(){this.samples=new Float32Array(16000);}
  createBuffer(){return{copyToChannel:samples=>this.samples=samples};}
  createBufferSource(){return{connect(){},start(){}};}
  async startRendering(){return{getChannelData:()=>this.samples};}
}
const window={addEventListener(name,fn){if(!handlers.has(name))handlers.set(name,[]);handlers.get(name).push(fn);},
  dispatchEvent(event){events.push(event);for(const fn of handlers.get(event.type)||[])fn(event);}};
const fire=(type,detail)=>window.dispatchEvent({type,detail});
async function fetch(path,options={}){
  calls.push(path);
  if(path.startsWith('/api/transcribe')){const hints=JSON.parse(decodeURIComponent(options.headers['X-STT-Hints']));assert.ok(hints.includes('Miko'));assert.ok(hints.includes('Ahoj Miko'));assert.ok(hints.includes('Konec Miko'));}
  if(path.startsWith('/api/transcribe')){job++;return{ok:true,json:async()=>({job_id:String(job)})};}
  if(path==='/api/status')return{ok:true,json:async()=>({job_id:String(job),phase:'done',result:{text:nextText,rejected}})};
  throw new Error('Unexpected request: '+path);
}
const sandbox=vm.createContext({document:{getElementById:el},window,VoiceRouting,fetch,
  navigator:{mediaDevices:{getUserMedia:async()=>stream}},AudioContext:Context,
  AudioWorkletNode:Worklet,OfflineAudioContext:Offline,makeWav:()=>new Blob(['test']),
  Blob,AbortController,URLSearchParams,CustomEvent:function(type,options){this.type=type;this.detail=options?.detail;this.cancelable=!!options?.cancelable;this.defaultPrevented=false;this.preventDefault=()=>{if(this.cancelable)this.defaultPrevented=true;};},
  Date:{now:()=>now},setInterval:fn=>{clock=fn;return 1;},clearInterval(){},
  setTimeout:fn=>{setImmediate(fn);return 1;},console});
const settle=()=>new Promise(resolve=>setImmediate(resolve));
async function clip(text){nextText=text;worklet.port.onmessage({data:{type:'speech-start'}});
  worklet.port.onmessage({data:{type:'segment',blocks:[new Float32Array(16000)],voicedMs:700,limit:false}});
  for(let i=0;i<6;i++)await settle();}
(async()=>{
  vm.runInContext(fs.readFileSync('web/listen.js','utf8'),sandbox);
  el('continuousListen').checked=true;await el('continuousListen').onchange();
  assert.equal(worklet.commands.at(-1).value,true);
  await clip('Petře podej mi knihu.');
  assert.equal(events.filter(e=>e.type==='hlas:transcript').length,0,'Room speech must not be forwarded');
  assert.equal(events.filter(e=>e.type==='hlas:avatar-cue').length,0,'Unaddressed speech must not trigger gestures');
  await clip('Ahoj Miko, kolik je hodin?');
  const submitted=events.filter(e=>e.type==='hlas:transcript');
  assert.equal(submitted.length,1);
  assert.equal(submitted[0].detail.text,'kolik je hodin?');
  assert.deepEqual(events.filter(e=>e.type==='hlas:avatar-cue').map(e=>e.detail.kind),['wake','question-end']);
  await clip('Konec Miko');
  assert.equal(events.filter(e=>e.type==='hlas:avatar-cue').at(-1).detail.kind,'stop');
  await clip('Přines mi prosím vodu.');
  assert.equal(events.filter(e=>e.type==='hlas:transcript').length,1);
  fire('hlas:chat-state',{busy:true});
  assert.equal(worklet.commands.at(-1).value,false);
  const before=calls.length;await clip('Ahoj Miko nesmí se zpracovat');
  assert.equal(calls.length,before,'Do not recognize incoming audio during assistant response');
  fire('hlas:chat-state',{busy:false});
  fire('hlas:speech-state',{busy:true});assert.equal(worklet.commands.at(-1).value,false);
  fire('hlas:speech-state',{busy:false});assert.equal(worklet.commands.at(-1).value,false);
  now+=700;clock();assert.equal(worklet.commands.at(-1).value,true,'Wait for speaker tail before re-enabling input');
  el('listenWhileSpeaking').checked=true;el('listenWhileSpeaking').onchange();
  fire('hlas:chat-state',{busy:true});fire('hlas:speech-state',{busy:true});
  assert.equal(worklet.commands.at(-1).value,true,'Headset mode keeps input active during LLM and TTS');
  const interruptCount=events.filter(e=>e.type==='hlas:interrupt').length;
  await clip('Petře, mluvím na tebe.');
  assert.equal(events.filter(e=>e.type==='hlas:interrupt').length,interruptCount,'Do not interrupt on unaddressed room speech');
  await clip('Ahoj Miko nová otázka');
  assert.equal(events.filter(e=>e.type==='hlas:interrupt').length,interruptCount,'Listening alone must not interrupt the answer');
  assert.equal(events.filter(e=>e.type==='hlas:transcript').at(-1).detail.interrupt,false);
  el('interruptOnQuestion').checked=true;el('interruptOnQuestion').onchange();
  await clip('Ahoj Miko otázka s přerušením');
  assert.equal(events.filter(e=>e.type==='hlas:interrupt').length,interruptCount+1);
  assert.equal(events.filter(e=>e.type==='hlas:transcript').at(-1).detail.interrupt,true);
  const cueCount=events.filter(e=>e.type==='hlas:avatar-cue').length;
  await clip('Ahoj Miko');
  assert.deepEqual(events.filter(e=>e.type==='hlas:avatar-cue').slice(cueCount).map(e=>e.detail.kind),['wake']);
  const countBeforeRejection=events.filter(e=>e.type==='hlas:transcript').length;
  rejected=true;await clip('Konec.');rejected=false;
  assert.equal(events.filter(e=>e.type==='hlas:transcript').length,countBeforeRejection,'Uncertain recognition must not reach chat or consume the waiting question');
  assert.ok(calls.some(path=>path.startsWith('/api/transcribe?')&&path.includes('automatic=true')));
  el('sttStrictness').value='very-strict';
  await clip('Miko jak se máš?');
  assert.ok(calls.filter(path=>path.startsWith('/api/transcribe?')).at(-1).includes('quality=very-strict'),'Apply strictness to the next clip without restarting listening');
  assert.deepEqual(events.filter(e=>e.type==='hlas:avatar-cue').slice(cueCount).map(e=>e.detail.kind),['wake','question-end']);
  const commands=[];
  window.addEventListener('hlas:animation-vocabulary',event=>{event.detail.phrases=['ukloň se'];});
  window.addEventListener('hlas:animation-command',event=>{
    if(event.detail.text.toLowerCase().replace(/[.!?]/g,'')==='ukloň se'){
      assert.equal(event.detail.allowSimilar,true);event.preventDefault();commands.push(event.detail.text);event.detail.status='Hlasový povel: Úklona.';
    }
  });
  const transcriptBefore=()=>events.filter(event=>event.type==='hlas:transcript').length;
  const count=transcriptBefore();
  await clip('Ahoj Miko');
  await clip('kolik je hodin?');assert.equal(transcriptBefore(),count,'An active conversation still rejects a missing address');
  await clip('Petře, řekni Miko, ať zamává.');assert.equal(transcriptBefore(),count);
  await clip('Miko kolik je hodin?');assert.equal(transcriptBefore(),count+1);
  assert.equal(events.filter(event=>event.type==='hlas:transcript').at(-1).detail.text,'kolik je hodin?');
  const cueCountBefore=events.filter(event=>event.type==='hlas:avatar-cue').length;
  const interruptsBefore=events.filter(event=>event.type==='hlas:interrupt').length;
  await clip('Miko ukloň se');assert.equal(commands.length,1);
  assert.equal(transcriptBefore(),count+1,'Animation command never reaches LLM');
  assert.equal(events.filter(event=>event.type==='hlas:avatar-cue').length,cueCountBefore,'Command does not trigger acknowledgment gestures');
  assert.equal(events.filter(event=>event.type==='hlas:interrupt').length,interruptsBefore,'Command leaves speech playing');
  await clip('ukloň se');assert.equal(commands.length,1,'Bare commands are ignored even inside a conversation');
  await clip('Konec Miko');
  const outsideCount=transcriptBefore();
  await clip('Miko ukloň se');assert.equal(commands.length,2,'Addressed animation works outside a conversation');
  assert.ok(el('listenStatus').textContent.includes('Hlasový povel: Úklona.'));
  await clip('Miko jaké bude počasí?');assert.equal(transcriptBefore(),outsideCount,'Addressed question outside a conversation cannot reach LLM');
  await clip('Ahoj Miko');await clip('ukloň se');assert.equal(commands.length,2,'Wake phrase does not authorize bare commands');
  await clip('Miko ukloň se');assert.equal(commands.length,3);
  await clip('Miko proč říkáš ukloň se?');assert.equal(transcriptBefore(),outsideCount+1,'Addressed normal question stays a question');
  fire('hlas:chat-state',{busy:false});fire('hlas:speech-state',{busy:false});now+=700;clock();
  now+=21000;clock();
  await clip('Miko otázka po nečinnosti');assert.equal(transcriptBefore(),outsideCount+1,'Timeout requires a new start phrase');
  const typed=text=>{const event=new sandbox.CustomEvent('hlas:text-command',{cancelable:true,detail:{text}});window.dispatchEvent(event);return event;};
  assert.equal(typed('Konec Miko').defaultPrevented,true);
  const typedBefore=transcriptBefore();
  await clip('Miko otázka mimo rozhovor');assert.equal(transcriptBefore(),typedBefore);
  assert.equal(typed('Ahoj Miko').defaultPrevented,true);
  await clip('Miko otázka po textovém startu');assert.equal(transcriptBefore(),typedBefore+1,'Text start opens the same voice session');
  assert.equal(typed('Konec Miko').defaultPrevented,true);
  await clip('Miko otázka po textovém konci');assert.equal(transcriptBefore(),typedBefore+1,'Text stop closes the same voice session');
  fire('hlas:speech-state',{busy:true});
  el('listenWhileSpeaking').checked=false;el('listenWhileSpeaking').onchange();
  assert.equal(worklet.commands.at(-1).value,false,'Turning headset option off restores output gating');
  el('continuousListen').checked=false;await el('continuousListen').onchange();
  assert.equal(stopped,true);
  assert.equal(events.at(-1).type,'hlas:listener-stop');
  console.log('OK: local-only standby, addressed-question routing, end phrase, LLM/TTS pause, cooldown and microphone release.');
})().catch(error=>{console.error(error);process.exitCode=1;});
