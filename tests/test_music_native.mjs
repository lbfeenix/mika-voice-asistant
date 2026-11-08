import assert from 'node:assert/strict';
import {NativeMusicInput} from '../web/music-native.mjs';
import {MusicSources} from '../web/music-sources.mjs';

const settle=async()=>{for(let i=0;i<4;i++)await new Promise(resolve=>setImmediate(resolve));};
function fixture(){
  let serial=0;
  const requests=[],timers=new Map();
  const frame={sequence:1,time:.1,rms:.2,sampleRate:48000,spectrum:new Array(1024).fill(-30)};
  const env={HlasSettings:{csrf:'local-token'},crypto:{randomUUID:()=>`native-session-${++serial}`},AbortController,
    setTimeout:callback=>{timers.set(++serial,callback);return serial;},clearTimeout:id=>timers.delete(id),
    async fetch(url,options){
      requests.push({url,...options});
      return env.response(url,options);
    },
    response(url){return {ok:true,json:async()=>url.endsWith('/frame')?{frame:env.frame}:url.endsWith('/sources')?{sources:[]}:{}};}
  };
  env.frame=frame;
  const tick=async()=>{const entries=[...timers.values()];timers.clear();for(const callback of entries)callback();await settle();};
  return {env,requests,timers,tick,input:new NativeMusicInput(env)};
}
{
  const {input,env,requests,timers,tick}=fixture();
  assert.equal(input.sample(),null);assert.equal(input.running,false);
  await input.catalog();assert.equal(requests.length,1,'Listing sources does not start capture');
  assert.equal(await input.start('windows-loopback',{outputId:'47'}),true);await settle();
  assert.equal(input.running,true);
  const request=requests.find(item=>item.url.endsWith('/start')),body=JSON.parse(request.body);
  assert.deepEqual(body,{session:'native-session-1',source:'windows-loopback',deviceId:'47'});
  assert.ok(requests.every(item=>item.headers['X-Local-Token']==='local-token'));
  assert.equal(requests.find(item=>item.url.endsWith('/frame')).headers['X-Music-Session'],body.session);
  assert.equal(input.sample().rms,.2);assert.equal(input.sample(),null,'Each frame is consumed once');
  await tick();assert.equal(input.sample(),null,'Repeated server sequences must not be analysed twice');
  env.frame={...env.frame,sequence:2,time:.15,rms:0,spectrum:new Array(1024).fill(-120)};
  await tick();assert.equal(input.sample().silent,true);
  input.stop();await settle();
  assert.equal(input.running,false);assert.equal(timers.size,0);assert.equal(request.signal.aborted,true);
  const stop=requests.find(item=>item.url.endsWith('/stop'));
  assert.equal(stop.keepalive,true);assert.equal(JSON.parse(stop.body).session,body.session);
}
{
  const {input,env,requests,tick}=fixture();
  await input.start('windows-loopback');await settle();input.sample();
  const times=[];
  input.session.analysis.updateFeatures=(rms,spectrum,rate,time)=>{times.push(time);return {time,onset:time===.2};};
  env.response=()=>({ok:true,json:async()=>({frames:[2,3,4].map(sequence=>({...env.frame,sequence,time:sequence/10})),dropped:1})});
  await tick();
  assert.deepEqual(times,[.2,.3,.4],'Every queued frame reaches analysis in order');
  const state=input.sample();assert.equal(state.time,.4);assert.equal(state.onset,true);assert.equal(state.droppedFrames,1);
  assert.equal(requests.filter(item=>item.url.endsWith('/frame')).at(-1).headers['X-Music-After'],'1');
  env.response=()=>({ok:true,json:async()=>({frames:[],dropped:0})});
  await tick();assert.equal(input.sample(),null);
  assert.equal(requests.at(-1).headers['X-Music-After'],'4');
  input.stop();await settle();
}
{
  const {input,env,requests}=fixture();let resolve;
  const original=env.response;
  env.response=url=>url.endsWith('/start')?new Promise(done=>{resolve=done;}):original(url);
  const starting=input.start('windows-loopback');input.stop();
  resolve({ok:true,json:async()=>({})});
  assert.equal(await starting,false);assert.equal(input.running,false);
  assert.equal(requests.filter(item=>item.url.endsWith('/frame')).length,0);
  assert.ok(requests.find(item=>item.url.endsWith('/stop')));
}
{
  const {input,env}=fixture();
  env.response=()=>({ok:false,json:async()=>({error:'Native source is busy'})});
  await assert.rejects(input.start('windows-loopback'),/busy/);assert.equal(input.running,false);
}
{
  const {input,env}=fixture();
  const original=env.response;
  env.response=url=>url.endsWith('/frame')?{ok:false,json:async()=>({error:'Output disconnected'})}:original(url);
  await input.start('windows-loopback');await settle();
  assert.throws(()=>input.sample(),/disconnected/);input.stop();
}
{
  const sources=new MusicSources({});let selected;
  const adapter=label=>({running:false,start(source,options){selected={label,source,options};this.running=true;return Promise.resolve(true);},stop(){this.running=false;},sample(){return {rms:.1};}});
  sources.browser=adapter('browser');sources.native=adapter('native');
  await sources.start('microphone',{deviceId:'mic'});assert.equal(selected.label,'browser');
  await sources.start('windows-loopback',{outputId:'headphones'});assert.equal(selected.label,'native');
  assert.equal(sources.browser.running,false);assert.equal(sources.running,true);assert.equal(sources.sample().rms,.1);
  await sources.start('future-linux-monitor',{outputId:'sink-monitor'});
  assert.equal(selected.source,'future-linux-monitor');assert.equal(selected.label,'native');
  sources.stop();assert.equal(sources.running,false);assert.equal(sources.sample(),null);
}
console.log('OK: native audio API, ownership, single-use features, polling, late cancellation, failures and extensible source routing.');
