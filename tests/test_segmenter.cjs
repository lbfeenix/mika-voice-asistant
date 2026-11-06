const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const registry=new Map();
class Processor{constructor(){this.messages=[];this.port={postMessage:message=>this.messages.push(message)};}}
const context=vm.createContext({AudioWorkletProcessor:Processor,sampleRate:16000,
  registerProcessor:(name,type)=>registry.set(name,type)});
vm.runInContext(fs.readFileSync('web/recorder.js','utf8'),context);
const Segmenter=registry.get('voice-segmenter');
const signal=new Float32Array(160).fill(.1),silence=new Float32Array(160);
function frames(node,seconds,block){for(let i=0;i<seconds*100;i++)node.process([[block]]);}
function enable(node,value=true){node.port.onmessage({data:{type:'enable',value}});}
const node=new Segmenter();enable(node);
frames(node,.3,silence);frames(node,.7,signal);frames(node,1.5,silence);
assert.equal(node.messages.filter(message=>message.type==='segment').length,0,'Default pause is two seconds');
frames(node,.6,silence);
let segments=node.messages.filter(message=>message.type==='segment');
assert.equal(segments.length,1);
const pcm=segments[0].blocks.flatMap(block=>Array.from(block));
assert.ok(pcm.length>=16000*2);
assert.ok(pcm.filter(v=>v>.05).length>=16000*.69,'Speech onset must be retained in pre-roll');
assert.ok(pcm.findIndex(v=>v>.05)>16000*.2,'Pre-roll must include silence before voice');
frames(node,1,signal);frames(node,2,silence);
assert.equal(node.messages.filter(m=>m.type==='segment').length,1,'No backlog while recognition is pending');
const short=new Segmenter();enable(short);frames(short,.08,signal);frames(short,2,silence);
assert.equal(short.messages.filter(m=>m.type==='segment').length,0,'Reject short noise spike');
const interrupted=new Segmenter();enable(interrupted);frames(interrupted,.5,signal);enable(interrupted,false);frames(interrupted,2,silence);
assert.equal(interrupted.messages.filter(m=>m.type==='segment').length,0,'Discard partially captured speech when assistant starts');
const long=new Segmenter();enable(long);frames(long,56,signal);
assert.equal(long.messages.find(m=>m.type==='segment').limit,true);
console.log('OK: pause segmentation, pre-roll, spike rejection, output gating, no backlog and recording limit.');

const clicks=new Segmenter();enable(clicks);frames(clicks,.7,signal);
for(let i=0;i<5;i++){frames(clicks,.38,silence);frames(clicks,.02,signal);}
frames(clicks,.05,silence);
assert.equal(clicks.messages.filter(message=>message.type==='segment').length,1,'Repeated short clicks must not indefinitely postpone the end of an utterance');
const continued=new Segmenter();enable(continued);frames(continued,.7,signal);frames(continued,1.5,silence);frames(continued,.4,signal);frames(continued,1,silence);
assert.equal(continued.messages.filter(message=>message.type==='segment').length,0,'Real continued speech restarts the silence interval');
frames(continued,1.05,silence);assert.equal(continued.messages.filter(message=>message.type==='segment').length,1);
console.log('OK: short sound spikes do not reset the pause, sustained speech still extends the utterance.');
