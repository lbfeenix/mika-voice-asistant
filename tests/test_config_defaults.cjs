const assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom');
const distribution=JSON.parse(fs.readFileSync('config.defaults.json','utf8'));
const html=fs.readFileSync('web/index.html','utf8'),script=fs.readFileSync('web/settings.js','utf8');
let config={migrated:false,values:{}},defaults=structuredClone(distribution.settings),deviceDefaults=structuredClone(distribution.device);
async function page(device=null){
  const dom=new JSDOM(html,{url:'http://localhost:8765',runScripts:'outside-only'}),w=dom.window;
  if(device)w.localStorage.setItem('hlas.device.v1',JSON.stringify({values:device}));
  w.fetch=async(path,options={})=>{
    if(options.method){config={...config,migrated:true,values:{...config.values,...JSON.parse(options.body).values}};}
    return {ok:true,json:async()=>({...config,defaults,deviceDefaults,speechRecognition:distribution.speechRecognition,csrf:'test'})};
  };
  w.eval(script);await w.HlasSettings.ready;return dom;
}
(async()=>{
  defaults.listenTimeout='90';defaults.autoSpeak=true;defaults.musicTempoHold=22;deviceDefaults.musicSource='shared';
  let dom=await page(),w=dom.window,el=id=>w.document.getElementById(id);
  assert.equal(el('listenTimeout').value,'90');assert.equal(el('autoSpeak').checked,true);
  assert.equal(el('musicTempoHold').value,'22');assert.equal(el('musicSource').value,'shared');
  assert.equal(w.HlasSettings.has('avatarIdle'),false,'Inherited defaults are not explicit accessibility preferences');
  assert.equal(w.HlasSettings.speechRecognition.preRollMs,500);
  assert.equal(w.HlasSettings.speechRecognition.microphone.listener.echoCancellation,true);
  assert.deepEqual(config.values,{},'First-run migration must never save distribution defaults as overrides');
  assert.deepEqual(JSON.parse(w.localStorage.getItem('hlas.device.v1')).values,{});
  el('communicationLanguage').value='en';defaults.languageProfiles.en.wakePhrase='Welcome';
  el('communicationLanguage').dispatchEvent(new w.Event('change'));await w.HlasSettings.flush();
  // The loaded language profile is a snapshot of the defaults supplied at startup.
  assert.equal(el('wakePhrase').value,'Hello');
  dom.window.close();
  config={migrated:true,values:{autoSpeak:false,musicTempoHold:0,assistantName:''}};
  defaults.listenTimeout='120';defaults.assistantName='Example';
  dom=await page({browserLocation:false,musicSource:'microphone'});w=dom.window;el=id=>w.document.getElementById(id);
  assert.equal(el('listenTimeout').value,'120');assert.equal(el('autoSpeak').checked,false);
  assert.equal(el('musicTempoHold').value,'0');assert.equal(el('assistantName').value,'');
  assert.equal(el('musicSource').value,'microphone');assert.equal(el('continuousListen').checked,false);
  assert.equal(w.HlasSettings.get('languageProfiles').en.wakePhrase,'Welcome');
  dom.window.close();
  const {systemAnimations}=await import('../web/avatar-system.mjs');
  const rules=structuredClone(defaults.systemAnimationRules);
  Object.assign(rules.bow,{name:'Custom bow',cooldown:47,intensity:2,repeatCount:3});
  rules.bow.commandsByLanguage.en=['show respect'];
  const bow=systemAnimations({},false,undefined,'en',rules).find(item=>item.kind==='bow');
  assert.equal(bow.rules.name,'Custom bow');assert.equal(bow.rules.cooldown,47);
  assert.equal(bow.rules.intensity,2);assert.equal(bow.rules.repeatCount,3);
  assert.deepEqual(bow.rules.commands,['show respect']);
  const customRemark=structuredClone(defaults.remarkLibrary[0]);
  customRemark.id='custom-line';customRemark.text={cs:'Moje vlastní hláška.',en:'My custom remark.'};
  config={migrated:true,values:{remarkLibrary:[customRemark]}};
  dom=await page();w=dom.window;el=id=>w.document.getElementById(id);
  w.eval(fs.readFileSync('web/remarks-scheduler.js','utf8'));w.eval(fs.readFileSync('web/remarks.js','utf8'));
  assert.equal(el('remarkChoice').options.length,1,'The browser uses the configured library instead of bundled lines');
  assert.equal(el('remarkText').textContent,customRemark.text.cs);
  el('communicationLanguage').value='en';el('communicationLanguage').dispatchEvent(new w.Event('change'));
  assert.equal(el('remarkText').textContent,customRemark.text.en,'Configured translations follow the conversation language');
  await w.HlasSettings.flush();dom.window.close();
  config={migrated:true,values:{remarkLibrary:[]}};
  dom=await page();w=dom.window;el=id=>w.document.getElementById(id);
  w.eval(fs.readFileSync('web/remarks-scheduler.js','utf8'));w.eval(fs.readFileSync('web/remarks.js','utf8'));
  assert.equal(w.HlasSettings.get('remarkLibrary').length,0,'An empty library replaces the defaults');
  assert.equal(el('remarkChoice').options.length,0);assert.equal(el('remarkText').textContent,'');
  assert.equal(el('previewRemark').disabled,true);assert.equal(el('randomRemark').disabled,true);
  assert.match(el('remarkStatus').textContent,/library is empty/);
  dom.window.close();
  console.log('OK: editable distribution defaults, sparse migration, device precedence and explicit empty/false/zero overrides.');
})().catch(error=>{console.error(error);process.exitCode=1;});
