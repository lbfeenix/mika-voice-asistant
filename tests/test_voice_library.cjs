// Real library controls and catalog updates, with no model/network downloads.
const assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const dom=new JSDOM(fs.readFileSync('web/index.html','utf8'),{url:'http://127.0.0.1:8765',runScripts:'outside-only'}),w=dom.window,d=w.document,el=id=>d.getElementById(id);
const models=[
 {id:'cs_CZ-jirka-medium',name:'Jirka',language:'cs',installed:true,size_bytes:63000000,num_speakers:1,model_card_url:'https://huggingface.co/card/jirka'},
 {id:'en_US-lessac-medium',name:'Lessac',language:'en',installed:true,size_bytes:63000000,num_speakers:1,model_card_url:'https://huggingface.co/card/lessac'},
 {id:'en_GB-vctk-medium',name:'VCTK',language:'en',installed:false,size_bytes:81000000,num_speakers:109,model_card_url:'https://huggingface.co/card/vctk'}
];
let state={voices:models,operation:{phase:'idle',voice_id:null,received:0,total:0}},reloads=0,reject=false,scheduled=null,stops=0;
const requests=[],notifications=[];
w.HlasSettings={csrf:'token',notify:text=>notifications.push(text)};
w.HlasSpeech={reloadVoices:async()=>{
 reloads++;el('speechVoice').replaceChildren(...models.filter(v=>v.installed&&v.language===el('communicationLanguage').value).map(v=>new w.Option(v.name,v.id)));
}};
w.setTimeout=callback=>{scheduled=callback;return 1;};w.clearTimeout=()=>{};
w.fetch=async(path,options={})=>{
 requests.push({path,options});
 if(options.method){assert.equal(options.headers['X-Local-Token'],'token');const body=JSON.parse(options.body);const item=models.find(v=>v.id===body.id);
  if(reject)return{ok:false,json:async()=>({error:'No disk space'})};
  if(path.endsWith('/download'))state.operation={phase:'downloading',voice_id:item.id,received:1000000,total:item.size_bytes};
  if(path.endsWith('/delete')){item.installed=false;state.operation={phase:'idle',message:'Voice data deleted.'};}
 }
 return{ok:true,json:async()=>structuredClone(state)};
};
w.addEventListener('hlas:speech-stop',()=>stops++);
const settle=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r));};
(async()=>{
 el('communicationLanguage').value='cs';w.eval(fs.readFileSync('web/voice-library.js','utf8'));await settle();
 assert.equal(el('voiceLibraryModel').options.length,1);assert.equal(el('voiceLibraryAction').textContent,'Delete data');
 el('communicationLanguage').value='en';w.dispatchEvent(new w.CustomEvent('hlas:communication-language'));await settle();
 assert.equal(el('voiceLibraryModel').options.length,2,'Installed and uninstalled models must both be listed');
 el('voiceLibraryModel').value='en_GB-vctk-medium';el('voiceLibraryModel').dispatchEvent(new w.Event('change'));
 assert.equal(el('voiceLibraryAction').textContent,'Download data');assert.equal(el('voiceLibraryUse').disabled,true);
 assert.match(el('voiceLibraryDetails').textContent,/109 speakers/);
 el('voiceLibraryAction').click();await settle();
 assert.equal(el('voiceLibraryProgress').hidden,false);assert.equal(el('voiceLibraryProgress').value,1000000);assert.equal(el('voiceLibraryAction').disabled,true);
 assert.equal(requests.filter(r=>r.path.endsWith('/download')).length,1);assert.ok(scheduled);
 models[2].installed=true;state.operation.phase='done';await scheduled();await settle();
 assert.equal(el('voiceLibraryAction').textContent,'Delete data');assert.equal(el('voiceLibraryUse').disabled,false);assert.equal(el('voiceLibraryProgress').hidden,true);
 assert.ok(notifications.includes('Voice data downloaded.'));
 let chosen=null;el('speechVoice').addEventListener('change',()=>chosen=el('speechVoice').value);
 el('voiceLibraryUse').click();await settle();assert.equal(chosen,'en_GB-vctk-medium');
 w.dispatchEvent(new w.CustomEvent('hlas:speech-state',{detail:{busy:true}}));assert.equal(el('voiceLibraryAction').disabled,true,'Do not delete the voice used by a playing/prepared answer');
 w.dispatchEvent(new w.CustomEvent('hlas:speech-state',{detail:{busy:false}}));el('voiceLibraryAction').click();await settle();
 assert.equal(stops,1);assert.equal(models[2].installed,false);assert.equal(el('speechVoice').value,'en_US-lessac-medium');assert.equal(el('voiceLibraryAction').textContent,'Download data');
 reject=true;el('voiceLibraryAction').click();await settle();assert.match(el('voiceLibraryStatus').textContent,/No disk space/);assert.equal(el('voiceLibraryAction').disabled,false);
 reject=false;el('voiceLibraryRefresh').click();await settle();assert.ok(requests.some(r=>r.path.endsWith('/refresh')));
 assert.ok(reloads>=3);dom.window.close();console.log('OK: full voice catalog, language filter, download/progress/use/delete, busy protection, retry and catalog refresh.');
})().catch(error=>{console.error(error);dom.window.close();process.exitCode=1;});
