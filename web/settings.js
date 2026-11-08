(() => {
  'use strict';
  const el=id=>document.getElementById(id),deviceKey='hlas.device.v1';
  const checks=['vad','autoTranscribe','autoSendSTT','listenWhileSpeaking','interruptOnQuestion','autoSpeak','streamSpeech','avatarEnabled','avatarIdle','avatarLookAt','avatarEmotions','avatarAutoGestures','avatarRandomIdle','musicDance','webSearch','browserLocation','profileEnabled','assistantEnabled'];
  const selects=['uiLanguage','communicationLanguage','recognitionLanguage','microphone','model','device','listenTimeout','listenSilence','speechVoice','speechSpeed','chatModel','avatarView','profileAddress','profileResponseLength','profileGender','assistantGender','responseFormat','sttStrictness','themeMode','themeColor','avatarGestureIntensity','musicSource','musicOutput','musicDanceIntensity','musicDanceRhythm'];
  const texts=['assistantAddress','wakePhrase','stopPhrase','staticLocation','profileDisplayName','profileName','profileAbout','profileInstructions','assistantName','assistantRole','assistantPersona'];
  const numberLimits={avatarIdleMin:[5,3600,true],avatarIdleMax:[5,3600,true],musicBpmTolerance:[0,50,true],musicTempoHold:[0,60,false],musicTempoFade:[.1,30,false],musicDanceAttack:[.1,5,false],musicDanceRelease:[.1,5,false]};
  const numbers=Object.keys(numberLimits);
  const ids=[...numbers,...checks,...selects,...texts,'listenThreshold'];
  const deviceIds=new Set(['microphone','browserLocation','musicSource','musicOutput']);
  function updateBrand(){
    const name=el('assistantName').value.trim()||'Test';
    for(const node of document.querySelectorAll('.brand-name'))node.textContent=name;
  }
  const explicit=new Set();
  let defaults={},values={},csrf='',outbox={},timer,chain=Promise.resolve(),loaded=false;
  const disabled=new Map();
  for(const id of ids){const node=el(id);if(node){disabled.set(id,node.disabled);node.disabled=true;}}
  let toastTimer;
  const toast=el('settingsToast');
  const note=(text,error=false)=>{
    clearTimeout(toastTimer);
    // A dialog lives in the browser's top layer; its notification must live
    // inside it to remain visible above the settings drawer.
    (document.querySelector('dialog[open]')||document.body).append(toast);
    toast.textContent=text;toast.classList.toggle('error',error);
    toast.setAttribute('role',error?'alert':'status');
    toast.setAttribute('aria-live',error?'assertive':'polite');toast.hidden=false;
    toastTimer=setTimeout(()=>{toast.hidden=true;toast.textContent='';},5000);
  };
  document.addEventListener('close',()=>{
    if(toast.closest('dialog')&&!toast.closest('dialog').open)document.body.append(toast);
  },true);
  const read=key=>{try{return JSON.parse(localStorage.getItem(key)||'null')?.values||{};}catch{return {};}};
  const legacy=read('hlas.settings.v1'),device=read(deviceKey);
  if(legacy.avatarGestureIntensity==='1.3')legacy.avatarGestureIntensity='1.5';
  if(legacy.listenSilence==='1400')legacy.listenSilence='1500';
  if(legacy.listenSilence==='2800')legacy.listenSilence='3000';
  const fixedSelects=new Set(['uiLanguage','communicationLanguage','recognitionLanguage','model','device','listenTimeout','listenSilence','speechSpeed','avatarView','profileAddress','profileResponseLength','profileGender','assistantGender','responseFormat','sttStrictness','themeMode','themeColor','avatarGestureIntensity','musicDanceIntensity','musicDanceRhythm']);
  const applyTheme=()=>window.HlasTheme?.apply(el('themeMode').value,el('themeColor').value);
  const limits={staticLocation:300,profileAbout:2000,profileInstructions:3000,assistantRole:300,assistantPersona:2000};
  const valid=(id,value)=>checks.includes(id)?typeof value==='boolean':numbers.includes(id)?Number.isFinite(value)&&(!numberLimits[id][2]||Number.isInteger(value))&&value>=numberLimits[id][0]&&value<=numberLimits[id][1]:id==='listenThreshold'?typeof value==='number'&&value>=-60&&value<=-20:typeof value==='string'&&value.length<=(limits[id]||(selects.includes(id)?256:80))&&(!fixedSelects.has(id)||Array.from(el(id).options).some(o=>o.value===value))&&(!['assistantAddress','wakePhrase','stopPhrase'].includes(id)||!!value.trim());
  for(const id of deviceIds){const value=id in device?device[id]:legacy[id];if(valid(id,value)){values[id]=value;explicit.add(id);}}
  try{localStorage.setItem(deviceKey,JSON.stringify({version:1,values}));}catch{/* Server settings remain usable without browser storage. */}
  function restoreSelect(id){
    const node=el(id),value=values[id];
    if(node&&typeof value==='string'&&Array.from(node.options).some(o=>o.value===value))node.value=value;
  }
  function apply(){
    for(const id of ids){
      const node=el(id);if(!node||!(id in values))continue;
      if(checks.includes(id))node.checked=values[id];else if(selects.includes(id))restoreSelect(id);else node.value=String(values[id]);
    }
    if(el('listenThresholdValue'))el('listenThresholdValue').textContent=`${el('listenThreshold').value} dBFS`;
    updateBrand();
    applyTheme();window.HlasI18n?.setLanguage(el('uiLanguage')?.value||'cs');
  }
  async function request(path,body){
    const response=await fetch(path,body===undefined?{}:{method:'POST',keepalive:true,headers:{'Content-Type':'application/json','X-Local-Token':csrf},body:JSON.stringify(body)});
    const result=await response.json();if(!response.ok)throw new Error(result.error||'Could not save settings.');return result;
  }
  function flush(){
    clearTimeout(timer);
    if(!loaded||!Object.keys(outbox).length)return chain;
    const patch=outbox;outbox={};
    chain=chain.catch(()=>{}).then(async()=>{
      try{await request('/api/settings',{values:patch});note('Settings saved on the server.');}
      catch(error){for(const [id,value] of Object.entries(patch))if(values[id]===value&&!(id in outbox))outbox[id]=value;note(`Not saved: ${error.message} Try changing the setting again.`,true);}
    });return chain;
  }
  for(const id of ids){
    const node=el(id);if(!node)continue;
    const save=event=>{
      if(numbers.includes(id)&&node.value==='')return;
      const value=checks.includes(id)?node.checked:(id==='listenThreshold'||numbers.includes(id))?Number(node.value):node.value;
      if(!valid(id,value)||(['assistantAddress','wakePhrase','stopPhrase'].includes(id)&&!value.trim()))return;
      const previousLanguage=values.communicationLanguage||'cs';
      values[id]=value;explicit.add(id);
      if(id==='uiLanguage')window.HlasI18n?.setLanguage(value);
      if(id==='communicationLanguage'){
        const profiles=JSON.parse(JSON.stringify(values.languageProfiles||{})),fields=['assistantAddress','wakePhrase','stopPhrase','speechVoice'];
        profiles[previousLanguage]=Object.fromEntries(fields.map(field=>[field,values[field]??el(field).value]));
        const profile={...defaults.languageProfiles[value],...profiles[value]};
        for(const field of fields){values[field]=profile[field]||'';outbox[field]=values[field];if(field==='speechVoice')restoreSelect(field);else el(field).value=values[field];}
        profiles[value]={...profile};values.languageProfiles=profiles;outbox.languageProfiles=profiles;
        window.dispatchEvent(new CustomEvent('hlas:communication-language',{detail:{language:value}}));
      }else if(['assistantAddress','wakePhrase','stopPhrase','speechVoice'].includes(id)){
        const profiles=JSON.parse(JSON.stringify(values.languageProfiles||{}));
        profiles[previousLanguage]={...profiles[previousLanguage],...Object.fromEntries(['assistantAddress','wakePhrase','stopPhrase','speechVoice'].map(field=>[field,values[field]??el(field).value]))};
        values.languageProfiles=profiles;outbox.languageProfiles=profiles;
      }
      if(id==='assistantName')updateBrand();
      if(id==='themeMode'||id==='themeColor')applyTheme();
      if(deviceIds.has(id)){
        try{localStorage.setItem(deviceKey,JSON.stringify({version:1,values:{...read(deviceKey),[id]:value}}));note('Device selection saved in this browser.');}
        catch{note('Could not save device selection in this browser.',true);}
      }else{
        outbox[id]=value;
        if(event.type==='change')flush();else{clearTimeout(timer);timer=setTimeout(flush,300);}
      }
    };
    node.addEventListener('change',save);
    if(texts.includes(id)||id==='listenThreshold')node.addEventListener('input',save);
  }
  window.addEventListener('pagehide',flush);
  const api={get:id=>values[id],get defaults(){return defaults;},restoreSelect,updateBrand,notify:note,get csrf(){return csrf;},has:id=>explicit.has(id),flush,beforeSend:async()=>{
    await flush();
    if(!loaded||Object.keys(outbox).length)throw new Error('Settings or profile could not be saved. Your question remains in the input; check the server and try again.');
  }};window.HlasSettings=api;
  function splitLegacyPhrases(source){
    if(Object.hasOwn(source,'assistantAddress'))return {};
    const wake=String(source.wakePhrase||'Ahoj Miko').trim().split(/\s+/);
    const normalize=text=>text.toLocaleLowerCase('cs').normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]/gu,'');
    let stop=String(source.stopPhrase||'Miko konec').trim().split(/\s+/);
    const same=(a,b)=>a.length===b.length&&a.every((text,i)=>normalize(text)===normalize(b[i]));
    let parts=wake.length>1?wake.slice(1):['Miko'];
    for(let count=Math.min(wake.length-1,stop.length-1);count>=1;count--){
      const suffix=wake.slice(-count);
      if(same(stop.slice(0,count),suffix)||same(stop.slice(-count),suffix)){parts=suffix;break;}
    }
    const address=parts.join(' '),start=wake.length>parts.length?wake.slice(0,-parts.length).join(' '):wake.join(' ');
    if(stop.length>parts.length&&same(stop.slice(0,parts.length),parts))stop=stop.slice(parts.length);
    else if(stop.length>parts.length&&same(stop.slice(-parts.length),parts))stop=stop.slice(0,-parts.length);
    else if(normalize(stop[0])==='miko'&&stop.length>1)stop=stop.slice(1);
    return {assistantAddress:address,wakePhrase:start||'Ahoj',stopPhrase:stop.join(' ')||'Konec'};
  }
  api.ready=(async()=>{
    let config=await request('/api/settings');csrf=config.csrf;
    defaults=config.defaults;
    if(!defaults||!config.deviceDefaults)throw new Error('Distribution defaults are missing.');
    const deviceOverrides={...values};
    values={...defaults,...config.deviceDefaults,...deviceOverrides};
    for(const id of ids)if(!(id in values)||!valid(id,values[id]))throw new Error('Invalid distribution default: '+id);
    if(!config.migrated){
      const imported={};
      const voiceLegacy=Object.hasOwn(legacy,'wakePhrase')||Object.hasOwn(legacy,'stopPhrase')?splitLegacyPhrases(legacy):{};
      for(const id of ids){
        if(deviceIds.has(id)||!el(id))continue;
        const candidate=Object.hasOwn(voiceLegacy,id)?voiceLegacy[id]:legacy[id];
        const value=candidate;
        if(valid(id,value))imported[id]=value;
      }
      config=await request('/api/settings/migrate',{values:imported});
    }
    if(!Object.hasOwn(config.values||{},'assistantAddress')&&(Object.hasOwn(config.values||{},'wakePhrase')||Object.hasOwn(config.values||{},'stopPhrase')))config=await request('/api/settings',{values:splitLegacyPhrases(config.values||{})});
    for(const [id,value] of Object.entries(config.values||{}))if(ids.includes(id)&&!deviceIds.has(id)&&valid(id,value)){values[id]=value;explicit.add(id);}
    values.languageProfiles=Object.fromEntries(Object.entries(defaults.languageProfiles).map(([language,profile])=>[language,{...profile,...config.values?.languageProfiles?.[language]}]));
    apply();loaded=true;for(const [id,value] of disabled)el(id).disabled=value;
    if(config.warning)note(config.warning,true);
  })();
})();
