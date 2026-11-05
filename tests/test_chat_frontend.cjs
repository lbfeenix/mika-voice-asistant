// Exercise the actual chat UI controller with an in-memory DOM and HTTP fixtures.
// This does not replace a real-browser layout or authentication check.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
class Element {
  constructor() { this.value='';this.childNodes=[];this.disabled=false;this.hidden=false;this.open=false;this.scrollHeight=0;this.scrollTop=0;this.clientHeight=0; }
  replaceChildren(...children) { this.childNodes=children;this.value=children[0]?.value||''; }
  add(option) { this.childNodes.push(option);if(this.childNodes.length===1)this.value=option.value; }
  append(...children) { this.childNodes.push(...children); }
  showModal() { this.open=true; }
  close() { this.open=false; }
  addEventListener() {}
  focus() {}
}
const nodes=new Map(), listeners=new Map(), requests=[];
const el=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);};
let current={phase:'idle',history:[],text:'',question:'',turn:0};
let connected=false;
async function fetch(path,options={}) {
  requests.push({path,options});
  let payload;
  if(path==='/api/app') payload={csrf:'test-csrf',auth:{connected,plan_enabled:connected,active:connected?'connection-test':null,revision:'test',accounts:[],message:'Test'}};
  else if(path==='/api/chat/status') payload=current;
  else if(path==='/api/chat/models') payload={models:[{id:'test-model',name:'Model Test'}]};
  else if(path==='/api/chat/interrupt'){
    current={...current,phase:'cancelled',message:'Přerušeno'};payload={phase:'cancelled'};
  }
  else if(path==='/api/chat/send') {
    const body=JSON.parse(options.body);
    assert.equal(options.headers['X-Local-Token'],'test-csrf');
    current={phase:'done',history:[{role:'user',content:body.question},{role:'assistant',content:'Dobrý den.'}],text:'',question:'',message:'Hotovo',turn:current.turn+1};
    payload={accepted:true,turn:current.turn};
  } else throw new Error('Unexpected route: '+path);
  return {ok:true,json:async()=>payload};
}
const window={location:{search:'',pathname:'/'},addEventListener:(name,fn)=>listeners.set(name,fn),dispatchEvent(event){listeners.get(event.type)?.(event);}};
const context=vm.createContext({document:{getElementById:el,createElement:()=>new Element()},window,
  Option:function(label,value){this.textContent=label;this.value=value;},fetch,URLSearchParams,
  CustomEvent:function(type,options){this.type=type;this.detail=options?.detail;},
  setTimeout:()=>1,clearTimeout(){},console});
const settle=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
  vm.runInContext(fs.readFileSync('web/chat.js','utf8'),context);
  await settle();
  assert.equal(el('sendQuestion').disabled,true);
  assert.equal(el('chatLogin').disabled,false);
  connected=true;
  await listeners.get('focus')();
  assert.equal(el('chatModel').value,'test-model');
  listeners.get('hlas:transcript')({detail:'Jak se máš?'});
  assert.equal(el('question').value,'Jak se máš?');
  assert.equal(el('sendQuestion').disabled,false);
  await el('sendQuestion').onclick();
  await settle();
  assert.equal(el('question').value,'');
  assert.equal(el('chatMessages').childNodes.length,2);
  assert.equal(el('chatMessages').childNodes[1].childNodes[1].textContent,'Dobrý den.');
  assert.equal(requests.filter(r=>r.path==='/api/chat/send').length,1);
  el('autoSendSTT').checked=true;
  listeners.get('hlas:transcript')({detail:{text:'Automatická otázka',id:'clip-1',source:'listener'}});
  await settle();await settle();
  assert.equal(requests.filter(r=>r.path==='/api/chat/send').length,2);
  listeners.get('hlas:transcript')({detail:{text:'Automatická otázka',id:'clip-1',source:'listener'}});
  await settle();
  assert.equal(requests.filter(r=>r.path==='/api/chat/send').length,2,'Same clip must not be sent twice');
  el('question').value='Rozepsaná ruční otázka';
  listeners.get('hlas:transcript')({detail:{text:'Nová věta',id:'clip-2',source:'listener'}});
  await settle();
  assert.equal(el('question').value,'Rozepsaná ruční otázka');
  assert.equal(requests.filter(r=>r.path==='/api/chat/send').length,2,'Do not overwrite or send a manual draft');
  el('question').value='';
  current={...current,phase:'answering',question:'Původní otázka',text:'Nedokončená odpověď'};
  await listeners.get('focus')();
  assert.equal(el('sendQuestion').disabled,true);
  await listeners.get('hlas:transcript')({detail:{text:'Otázka po přerušení',id:'clip-interrupt',source:'listener',interrupt:true}});
  await settle();await settle();
  const sequence=requests.filter(r=>r.path==='/api/chat/send'||r.path==='/api/chat/interrupt');
  assert.equal(sequence.at(-2).path,'/api/chat/interrupt');
  assert.equal(sequence.at(-1).path,'/api/chat/send');
  assert.equal(JSON.parse(sequence.at(-1).options.body).question,'Otázka po přerušení');
  console.log('OK: sign-in state, model selection, transcript handoff, explicit question submission and response rendering.');
})().catch(error=>{console.error(error);process.exitCode=1;});
