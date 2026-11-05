const assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom');
const html=fs.readFileSync('web/index.html','utf8'),settings=fs.readFileSync('web/settings.js','utf8'),view=fs.readFileSync('web/conversation.js','utf8');
let config={version:1,revision:0,migrated:false,values:{}},rejectSave=false;
const patches=[];
async function page(conversation=false,legacy=null){
  const dom=new JSDOM(conversation?html.replace('<body>','<body class="conversation-page">'):html,{url:'http://127.0.0.1:8765'+(conversation?'/conversation':'/'),runScripts:'outside-only'});
  const w=dom.window;
  const schedule=w.setTimeout.bind(w);
  w.setTimeout=(callback,delay,...args)=>{if(delay===5000)w.expireToast=callback;return schedule(callback,delay,...args);};
  if(legacy)w.localStorage.setItem('hlas.settings.v1',typeof legacy==='string'?legacy:JSON.stringify(legacy));
  w.fetch=async(path,options={})=>{
    if(options.method){
      const {values}=JSON.parse(options.body);patches.push({path,values});
      if(rejectSave)return{ok:false,json:async()=>({error:'disk full'})};
      if(!path.endsWith('/migrate')||!config.migrated)config={...config,revision:config.revision+1,migrated:true,values:{...config.values,...values}};
    }
    return {ok:true,json:async()=>({...config,csrf:'test'})};
  };
  w.eval(fs.readFileSync('web/theme.js','utf8'));w.eval(settings);await w.HlasSettings.ready;return dom;
}
(async()=>{
  const legacy={version:1,values:{model:'large-v3',speechVoice:'jirka',chatModel:'preferred-model',microphone:'headset-id',listenThreshold:-38,wakePhrase:'Ahoj Anno',autoSendSTT:true,autoSpeak:true,avatarView:'body',avatarIdle:false,webSearch:false,browserLocation:true,continuousListen:true,question:'Do not restore'}};
  const lab=await page(false,legacy),w=lab.window,el=id=>w.document.getElementById(id);
  assert.equal(el('model').value,'large-v3');assert.equal(el('listenThresholdValue').textContent,'-38 dBFS');
  assert.equal(el('autoSpeak').checked,true);assert.equal(el('continuousListen').checked,false);assert.equal(el('question').value,'');
  assert.equal(config.values.microphone,undefined);assert.equal(config.values.browserLocation,undefined);
  for(const [id,value] of [['speechVoice','jirka'],['chatModel','preferred-model'],['microphone','headset-id']]){
    el(id).replaceChildren(new w.Option('Fallback','fallback'),new w.Option('Preferred',value));
    w.HlasSettings.restoreSelect(id);assert.equal(el(id).value,value);
  }
  el('speechSpeed').value='1.15';el('speechSpeed').dispatchEvent(new w.Event('change'));await w.HlasSettings.flush();
  assert.equal(config.values.speechSpeed,'1.15');assert.equal(config.values.speechVoice,'jirka');
  assert.deepEqual(Object.keys(patches.at(-1).values),['speechSpeed'],'Save only changed fields');
  assert.equal(el('settingsToast').hidden,false);assert.ok(el('settingsToast').textContent.includes('Nastavení uloženo'));
  assert.equal(el('settingsStatus').textContent,'');
  w.expireToast();assert.equal(el('settingsToast').hidden,true);
  assert.equal(el('interruptOnQuestion').checked,false,'Interrupting must be opt-in');
  el('listenWhileSpeaking').checked=true;el('listenWhileSpeaking').dispatchEvent(new w.Event('change'));
  el('interruptOnQuestion').checked=true;el('interruptOnQuestion').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.flush();
  assert.equal(config.values.listenWhileSpeaking,true);assert.equal(config.values.interruptOnQuestion,true);
  el('responseFormat').value='plain';el('responseFormat').dispatchEvent(new w.Event('change'));await w.HlasSettings.flush();
  el('sttStrictness').value='very-strict';el('sttStrictness').dispatchEvent(new w.Event('change'));await w.HlasSettings.flush();
  el('themeMode').value='light';el('themeMode').dispatchEvent(new w.Event('change'));
  el('themeColor').value='blue';el('themeColor').dispatchEvent(new w.Event('change'));await w.HlasSettings.flush();
  assert.equal(w.document.documentElement.dataset.theme,'light');assert.equal(w.document.documentElement.dataset.color,'blue');
  const companion=await page(true,{version:1,values:{speechSpeed:'0.85'}}),cw=companion.window,ce=id=>cw.document.getElementById(id);
  assert.equal(ce('speechSpeed').value,'1.15','A different browser must load the server settings instead of stale local preferences');
  assert.equal(ce('browserLocation').checked,false,'Location opt-in stays specific to each browser');
  assert.equal(ce('interruptOnQuestion').checked,true,'The separate interrupt option must load across views');
  assert.equal(ce('responseFormat').value,'plain','Rendering choice must persist across views');
  assert.equal(ce('sttStrictness').value,'very-strict','Recognition strictness must persist across views');
  assert.equal(ce('themeMode').value,'light');assert.equal(cw.document.documentElement.dataset.color,'blue');
  assert.equal(patches.filter(p=>p.path.endsWith('/migrate')).length,1,'Migrate once');
  const ids=[...cw.document.querySelectorAll('[id]')].map(n=>n.id);cw.eval(view);
  for(const id of ids)assert.equal(cw.document.querySelectorAll(`[id="${id}"]`).length,1);
  assert.equal(ce('avatarCanvas').closest('[hidden]'),null);assert.equal(ce('question').closest('[hidden]'),null);
  assert.ok(ce('speechVoice').closest('#conversationSettings'));assert.ok(ce('webSearch').closest('#conversationSettings'));
  assert.ok(ce('autoSendSTT').closest('#conversationSettings'));assert.ok(ce('autoSpeak').closest('#conversationSettings'));
  assert.equal(ce('companionWake').closest('.companion-status').nextElementSibling.className,'chat-library');
  assert.equal(ce('chatStatus').hidden,true);
  assert.ok(ce('profileAbout').closest('#conversationSettings'));
  assert.ok(ce('browserLocation').closest('.profile-panel'));assert.ok(ce('staticLocation').closest('.profile-panel'));
  assert.ok(ce('assistantPersona').closest('#conversationSettings'));
  assert.ok(ce('themeMode').closest('#conversationSettings'));assert.ok(ce('themeColor').closest('.appearance-panel'));
  el('profileName').value='Anno';el('profileName').dispatchEvent(new w.Event('input'));
  el('profileGender').value='masculine';el('profileGender').dispatchEvent(new w.Event('change'));
  el('profileAbout').value='Mám rád 3D tisk.\nUčím se Python.';el('profileAbout').dispatchEvent(new w.Event('input'));
  await w.HlasSettings.beforeSend();assert.equal(config.values.profileName,'Anno');assert.ok(config.values.profileAbout.includes('\n'));
  assert.equal(config.values.profileGender,'masculine');
  el('assistantName').value='Mika';el('assistantName').dispatchEvent(new w.Event('input'));
  el('assistantGender').value='feminine';el('assistantGender').dispatchEvent(new w.Event('change'));
  await w.HlasSettings.beforeSend();assert.equal(config.values.assistantName,'Mika');assert.equal(config.values.assistantGender,'feminine');
  let interrupts=0;cw.addEventListener('hlas:interrupt',()=>interrupts++);
  ce('startConversation').click();assert.equal(ce('continuousListen').checked,true);
  ce('stopConversation').click();assert.equal(ce('continuousListen').checked,false);assert.equal(interrupts,1);
  rejectSave=true;el('device').value='cpu';el('device').dispatchEvent(new w.Event('change'));await w.HlasSettings.flush();
  assert.ok(el('settingsToast').textContent.includes('Neuloženo'));
  assert.equal(el('settingsToast').hidden,false);assert.ok(el('settingsToast').classList.contains('error'));
  assert.equal(el('settingsStatus').textContent,'');
  await assert.rejects(w.HlasSettings.beforeSend(),/nejsou uložené/);
  rejectSave=false;
  const corrupt=await page(false,'{broken');assert.equal(corrupt.window.document.getElementById('speechSpeed').value,'1.15');
  for(const dom of [lab,companion,corrupt])dom.window.close();
  console.log('OK: one-time migration, server settings across browsers, device-local preferences, dynamic selects, write errors and shared view controls.');
})().catch(e=>{console.error(e);process.exitCode=1;});
