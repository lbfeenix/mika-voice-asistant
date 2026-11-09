(() => {
  'use strict';
  const el=id=>document.getElementById(id),player=el('speechPlayer');
  const preference=(key,fallback)=>window.HlasSettings?.get?.(key)??fallback;
  let lastAnswer='',lastAnswerKey=null,session=null,generation=0,retainedUrl=null,voiceCatalog=[];
  const sessions=[];
  let playbackKind='single';
  function updateVolumes(){
    for(const key of ['speechVolume','remarkVolume']){
      const node=el(key),output=el(key+'Value');
      if(output)output.textContent=`${node.value||preference(key,key==='speechVolume'?100:50)} %`;
    }
    const key=playbackKind==='remark'?'remarkVolume':'speechVolume';
    const raw=el(key)?.value;
    const value=raw!==undefined&&raw!==''?Number(raw):preference(key,key==='speechVolume'?100:50);
    player.volume=Math.max(0,Math.min(100,Number.isFinite(value)?value:100))/100;
  }
  for(const key of ['speechVolume','remarkVolume']){
    el(key)?.addEventListener('input',updateVolumes);
    el(key)?.addEventListener('change',updateVolumes);
  }
  window.HlasSettings?.ready?.then(updateVolumes);

  let pumpingGeneration=null;
  const streamedTurns=new Set(),suppressedTurns=new Set();
  const sampleCs='Ahoj, jsem hlas tvého asistenta. Můžeme si spolu povídat česky. Jak se dnes máš?';
  function status(text,error=false){el('speechStatus').textContent=text;el('speechStatus').className=error?'error':'';}
  function valid(s){return !!s&&sessions.includes(s)&&s.generation===generation;}
  function buttons(){
    const ready=!!el('speechVoice').value&&voiceCatalog.find(voice=>voice.id===el('speechVoice').value)?.installed!==false,busy=!!session;
    el('voiceSample').disabled=!ready||busy;
    el('readAnswer').disabled=!ready||!lastAnswer||busy;
    el('speechVoice').disabled=busy||!(el('speechVoice').options||el('speechVoice').childNodes||[]).length;el('speechSpeed').disabled=busy;
    el('streamSpeech').disabled=busy;
    el('stopSpeech').disabled=!busy&&player.paused;
    window.dispatchEvent(new CustomEvent('hlas:speech-state',{detail:{busy:busy||!player.paused,remark:session?.kind==='remark'}}));
  }
  function stop(showMessage=true){
    const old=sessions.splice(0);
    for(const s of old)if(s.kind==='remark')s.onEnd?.(s.error);
    for(const s of old){if(s.kind==='stream')suppressedTurns.add(s.turn);s.controller.abort();}
    generation++;session=null;
    player.pause();player.removeAttribute('src');player.load();player.hidden=true;
    for(const s of old)for(const url of s.urls)if(url!==retainedUrl)URL.revokeObjectURL(url);
    if(retainedUrl)URL.revokeObjectURL(retainedUrl);retainedUrl=null;
    el('downloadSpeech').hidden=true;
    window.dispatchEvent(new CustomEvent('hlas:speech-target',{detail:{messageKey:null,active:false}}));
    if(showMessage)status('Speech and the remaining queue have been stopped.');buttons();
  }
  function begin(kind,turn=null,messageKey=null){
    const s={kind,turn,messageKey,generation,voice:el('speechVoice').value,speed:Number(el('speechSpeed').value),
      parser:new SpeechChunks(preference('speechChunkChars',320)),text:[],ready:[],current:null,producing:false,final:kind!=='stream',
      produced:0,played:0,urls:new Set(),controller:new AbortController()};
    sessions.push(s);session=sessions[0];
    if(session===s){el('speechMetrics').textContent='';if(kind==='stream')status('Waiting for the first complete response sentence…');}
    buttons();return s;
  }
  function fail(s,error){
    if(!valid(s))return;
    s.error=error;
    discard(s);status(error.message||'Unable to prepare speech.',true);
  }
  function discard(s){
    if(s===session){stop(false);return;}
    s.controller.abort();sessions.splice(sessions.indexOf(s),1);
    for(const url of s.urls)URL.revokeObjectURL(url);
    buttons();
  }
  function finish(s){
    if(!valid(s)||s!==session||!s.final||s.producing||s.text.length||s.ready.length||s.current)return;
    sessions.shift();for(const url of s.urls)if(url!==retainedUrl)URL.revokeObjectURL(url);
    if(s.kind==='remark'){
      player.pause();player.removeAttribute('src');player.load();player.hidden=true;
      if(retainedUrl)URL.revokeObjectURL(retainedUrl);retainedUrl=null;
      window.dispatchEvent(new CustomEvent('hlas:speech-target',{detail:{messageKey:null,active:false}}));
      s.onEnd?.();
    }
    session=sessions[0]||null;
    if(session){playNext(session);finish(session);pump();}
    else status(s.played?'Reading complete.':'The response contains no text to read.');
    buttons();
  }
  async function synthesize(s,text){
    await window.HlasSettings?.beforeSend?.();
    const cues=s.cues||window.AvatarExpressions?.parse(SpeechChunks.clean(text)).cues||[];
    const signal=s.controller.signal;
    await window.HlasVoiceCache?.ensureReady(s.voice,signal);
    const appResponse=await fetch('/api/app',{signal});
    if(!appResponse.ok)throw new Error('Server unavailable.');
    const app=await appResponse.json(),deadline=Date.now()+300000;
    while(valid(s)){
      const response=await fetch('/api/speech/synthesize',{method:'POST',signal,
        headers:{'Content-Type':'application/json','X-Local-Token':app.csrf},
        body:JSON.stringify({text,voice:s.voice,speed:s.speed})});
      if(!response.ok){
        const error=await response.json();
        if(error.code==='speech_busy'&&Date.now()<deadline){
          await new Promise(resolve=>setTimeout(resolve,250));continue;
        }
        throw new Error(error.error||'Unable to generate speech.');
      }
      const blob=await response.blob();if(!valid(s))return null;
      const url=URL.createObjectURL(blob);s.urls.add(url);
      return {url,blob,cues,index:++s.produced,load:response.headers.get('X-Voice-Load-Seconds'),
        synthesis:response.headers.get('X-Synthesis-Seconds'),duration:response.headers.get('X-Audio-Seconds')};
    }
    return null;
  }
  function playNext(s){
    if(!valid(s)||s!==session||s.current||!s.ready.length)return;
    if(s.kind==='remark'&&s.canPlay&&!s.canPlay()){stop(false);return;}
    const item=s.ready.shift();s.current=item;
    window.dispatchEvent(new CustomEvent('hlas:speech-target',{detail:{messageKey:s.messageKey,active:s.kind!=='remark'}}));
    if(retainedUrl){for(const pending of sessions)pending.urls.delete(retainedUrl);URL.revokeObjectURL(retainedUrl);}
    retainedUrl=item.url;player.src=item.url;player.hidden=false;
    playbackKind=s.kind;updateVolumes();
    window.dispatchEvent(new CustomEvent('hlas:speech-clip',{detail:{url:item.url,blob:item.blob,cues:item.cues}}));
    el('downloadSpeech').href=item.url;el('downloadSpeech').download=s.kind==='stream'?`hlas-usek-${item.index}.wav`:'hlas-odpovedi.wav';
    el('downloadSpeech').textContent=s.kind==='stream'?'Save this segment as WAV':'Save speech as WAV';
    el('downloadSpeech').hidden=s.kind==='remark';
    el('speechMetrics').textContent=`${s.kind==='stream'?`Segment ${item.index} · `:''}synthesis: ${item.synthesis} s · voice loading: ${item.load} s · audio: ${item.duration} s`;
    player.play().then(()=>{if(valid(s)&&s.current===item){status(s.kind==='stream'?`Playing segment ${item.index}; preparing the next segments.`:'Playing response.');if(s.kind==='remark')s.onPlay?.();}})
      .catch(()=>{if(valid(s)&&s.current===item){if(s.kind==='remark')fail(s,new Error('Playback was blocked. Try the remark again.'));else status('Audio is ready. Click ▶ in the player to continue the queue.');}});
    buttons();
  }
  async function pump(){
    const run=generation;
    if(pumpingGeneration===run)return;
    pumpingGeneration=run;
    try{
      // Prioritize the playing answer, then prepare future answers within the
      // configured total and per-answer WAV buffering limits.
      while(run===generation){
        if(sessions.reduce((count,s)=>count+s.ready.length+(s.current?1:0),0)>=preference('speechBufferTotal',8))break;
        const s=sessions.find(candidate=>candidate.text.length&&candidate.ready.length<preference('speechBufferPerAnswer',2));
        if(!s)break;
        s.producing=true;buttons();
        try{
          if(s===session&&!s.current)status('Preparing the next speech segment…');
          const item=await synthesize(s,s.text[0]);
          if(valid(s)&&item){s.text.shift();s.ready.push(item);playNext(session);}
        }catch(error){if(valid(s)&&error.name!=='AbortError')fail(s,error);}
        finally{s.producing=false;finish(s);}
      }
    }finally{if(pumpingGeneration===run){pumpingGeneration=null;finish(session);buttons();}}
  }
  function speak(text,turn=null,automatic=false,messageKey=null){
    if(automatic&&session?.kind==='remark')stop(false);
    if(!automatic)stop(false);
    const s=begin('single',turn,messageKey);s.text.push(text);pump();
  }
  async function prepareVoice(){
    const voice=el('speechVoice').value;
    buttons();
    if(!voice||session)return;
    try{
      if(voiceCatalog.find(item=>item.id===voice)?.installed===false){
        status('Preparing selected voice…');
        if(!window.HlasVoiceCache)return;
        await window.HlasVoiceCache.ensureReady(voice);
        if(voice!==el('speechVoice').value||session)return;
      }
      const response=await fetch('/api/app');
      if(!response.ok||voice!==el('speechVoice').value||session)return;
      const app=await response.json();
      if(voice.startsWith('xtts:'))status('Preparing XTTS on the GPU. The first load can take about a minute…');
      const prepared=await fetch('/api/speech/prepare',{method:'POST',
        headers:{'Content-Type':'application/json','X-Local-Token':app.csrf},
        body:JSON.stringify({voice})});
      if(!prepared.ok){
        if(prepared.status===409)return;
        const error=await prepared.json();throw new Error(error.error||'Unable to prepare the selected voice.');
      }
      if(voice.startsWith('xtts:')&&voice===el('speechVoice').value&&!session)status('XTTS is ready. Play a sample to compare voices.');
    }catch(error){
      if(voice.startsWith('xtts:')&&voice===el('speechVoice').value&&!session)status(error.message||'Unable to prepare the selected voice.',true);
    }
  }
  async function loadVoices(persistFallback=false){
    const previous=el('speechVoice').value;
    try{
      const response=await fetch('/api/speech/voices');
      if(!response.ok)throw new Error('Unable to load voices. Restart the updated server.');
      const data=await response.json();voiceCatalog=data.voices;
      renderVoiceOptions();
      if(Array.from(el('speechVoice').options||el('speechVoice').childNodes||[]).some(option=>option.value===previous))el('speechVoice').value=previous;
      window.HlasSettings?.restoreSelect('speechVoice');
      if(persistFallback&&previous!==el('speechVoice').value)el('speechVoice').dispatchEvent(new Event('change'));
      if(!(el('speechVoice').options||el('speechVoice').childNodes||[]).length)throw new Error('No voices are available for this conversation language.');
      if(el('speechVoice').value)prepareVoice();
      status('Choose a voice and play a sample.');
      window.dispatchEvent(new CustomEvent('hlas:voice-list'));
    }catch(error){status(error.message,true);}finally{buttons();}
  }
  function renderVoiceOptions(){
    const selected=el('speechVoice').value,t=text=>window.HlasI18n?.t(text)||text;
    const choices=voiceCatalog.filter(voice=>voice.selectable!==false&&(!voice.language||voice.language===(el('communicationLanguage')?.value||'cs')));
    const saved=window.HlasSettings?.get?.('speechVoice');
    const explicitEmpty=saved===''&&window.HlasSettings?.has?.('speechVoice');
    const desired=explicitEmpty?'':choices.some(voice=>voice.id===selected)?selected:choices.some(voice=>voice.id===saved)?saved:choices.find(voice=>voice.installed)?.id||'';
    el('speechVoice').replaceChildren();
    if(!desired&&choices.length)el('speechVoice').add(new Option(t('Choose a voice…'),''));
    choices.forEach(voice=>{
      const size=voice.size_bytes>=1e9?(voice.size_bytes/1e9).toFixed(2)+' GB':(voice.size_bytes/1e6).toFixed(1)+' MB';
      const availability=t(voice.installed?'Ready to speak':'Download model')+(!voice.installed&&voice.size_bytes?' · '+size:'');
      el('speechVoice').add(new Option((voice.engine==='piper'?'Piper · ':'')+voice.name+' · '+availability,voice.id));
    });
    el('speechVoice').value=desired;
  }
  window.addEventListener('hlas:ui-language',renderVoiceOptions);
  window.addEventListener('hlas:communication-language',()=>{stop(false);loadVoices();});
  el('speechVoice').addEventListener('change',prepareVoice);
  player.addEventListener('playing',buttons);player.addEventListener('pause',buttons);
  player.addEventListener('ended',()=>{
    const s=session;
    if(!s){status('Reading complete.');buttons();return;}
    if(s.current){s.played++;s.current=null;}
    playNext(s);pump(s);finish(s);buttons();
    if(valid(s)&&!s.current&&!s.producing)status('Waiting for the next response sentence…');
  });
  player.addEventListener('error',()=>{if(player.error&&session)fail(session,new Error('Could not play audio. Try reading the response manually.'));});
  window.addEventListener('hlas:answer-stream',event=>{
    const {turn,messageKey,text,phase,own}=event.detail;
    if(['error','cancelling','cancelled','idle'].includes(phase)){
      if(phase==='idle')stop(false);
      else {const failed=sessions.find(s=>s.turn===turn&&s.kind==='stream');if(failed)discard(failed);}
      return;
    }
    if(!own||!el('autoSpeak').checked||!el('streamSpeech').checked||!el('speechVoice').value||suppressedTurns.has(turn))return;
    if(session?.kind==='remark')stop(false);
    let s=sessions.find(candidate=>candidate.turn===turn&&candidate.kind==='stream');
    if(!s){
      if(streamedTurns.has(turn))return;
      streamedTurns.add(turn);s=begin('stream',turn,messageKey);
    }
    if(s.final&&phase!=='done')return;
    try{s.text.push(...s.parser.push(text,phase==='done'));s.final=phase==='done';pump(s);finish(s);}
    catch(error){fail(s,error);}
  });
  window.addEventListener('hlas:answer',event=>{
    lastAnswer=event.detail.text||'';lastAnswerKey=event.detail.messageKey||null;if(event.detail.reset)stop(false);buttons();
    if(event.detail.auto&&lastAnswer&&el('autoSpeak').checked&&el('speechVoice').value&&!streamedTurns.has(event.detail.turn))speak(lastAnswer,event.detail.turn,true,lastAnswerKey);
  });
  el('voiceSample').onclick=()=>speak((el('communicationLanguage')?.value==='en'?'Hello, I am your assistant. We can talk in English. How are you today?':sampleCs));el('readAnswer').onclick=()=>speak(lastAnswer,null,false,lastAnswerKey);
  window.addEventListener('hlas:read-answer',event=>{
    if(!el('speechVoice').value){status('Select an available voice in settings first.',true);return;}
    speak(event.detail.text,null,false,event.detail.messageKey);
  });
  el('stopSpeech').onclick=()=>stop();
  el('autoSpeak').onchange=()=>{if(!el('autoSpeak').checked&&sessions.length)stop();};
  window.addEventListener('hlas:microphone-start',()=>stop());
  window.addEventListener('hlas:speech-stop',()=>stop(false));
  window.addEventListener('beforeunload',()=>{for(const s of sessions){s.controller.abort();for(const url of s.urls)URL.revokeObjectURL(url);}if(retainedUrl)URL.revokeObjectURL(retainedUrl);});
  window.HlasSpeech={reloadVoices:loadVoices,get busy(){return !!session||!player.paused;},
    previewRemark({text,emotion,onPlay,onEnd,canPlay}){
      if(session||!player.paused||!el('speechVoice').value)return false;
      const s=begin('remark');s.cues=emotion?[{emotion,at:0}]:[];s.onPlay=onPlay;s.onEnd=onEnd;s.canPlay=canPlay;
      s.text.push(text);pump();return true;
    },stopRemark(){if(session?.kind==='remark')stop(false);}};
  loadVoices();
})();
