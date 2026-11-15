import assert from 'node:assert/strict';
import {ReactionRunner} from '../web/reaction-runner.mjs';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';

for(const outcome of ['success','error','cancel','rejected','no-play']){
  let callback;
  const runner=new ReactionRunner({
    items:()=>[{id:'due',event:'reminder-fired',enabled:true,text:{en:['Reminder']},animations:[],cooldown:0}],
    language:()=> 'en',speech:()=>({previewRemark(options){callback=options;return outcome!=='rejected';},stopRemark(){}}),
  });
  const ticket=runner.run('reminder-fired',{requireSpeech:true});
  if(outcome!=='rejected'){
    if(outcome!=='no-play')callback.onPlay();
    if(outcome==='cancel')runner.cancel();
    else callback.onEnd(outcome==='error'?new Error('Playback failed'):undefined);
  }
  assert.equal(await ticket.spoken,outcome==='success',outcome);
}
console.log('Reminder playback acknowledgement tests passed.');

for(const success of [true,false]){
  const dom=new JSDOM('<div id="reminderItems"></div><div id="reminderStatus"></div><button id="addReminder"></button>',{runScripts:'outside-only'});
  const w=dom.window,requests=[];
  let complete;
  w.HlasSettings={get:()=> 'en'};
  w.setTimeout=()=>{};
  w.addEventListener('hlas:local-event-completed',event=>{
    event.detail.processed=new Promise(resolve=>{complete=resolve;});
  });
  w.fetch=async(url,options)=>{
    if(options?.body)requests.push(JSON.parse(options.body));
    return {ok:true,json:async()=>url.includes('/events?wait=1')
      ?{items:[],csrf:'token',events:[{event:'reminder-fired',reminder:{id:'due',text:'Reminder'}}]}
      :{items:[],csrf:'token'}};
  };
  w.eval(fs.readFileSync('web/reminders.js','utf8'));
  for(let i=0;i<10;i++)await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(requests,[],'Receiving an event does not acknowledge playback');
  complete(success);
  for(let i=0;i<10;i++)await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(requests,success?[{action:'acknowledge',id:'due'}]:[]);
  dom.window.close();
}
console.log('Reminder frontend acknowledgement tests passed.');
