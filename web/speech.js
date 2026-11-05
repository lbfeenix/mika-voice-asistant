(() => {
  'use strict';
  const el=id=>document.getElementById(id),player=el('speechPlayer');
  let lastAnswer='',lastAnswerKey=null,session=null,generation=0,retainedUrl=null;
  const sessions=[];
  let pumpingGeneration=null;
  const streamedTurns=new Set(),suppressedTurns=new Set();
  const sample='Ahoj, jsem hlas tvého asistenta. Můžeme si spolu povídat česky. Jak se dnes máš?';
  function status(text,error=false){el('speechStatus').textContent=text;el('speechStatus').className=error?'error':'';}
  function valid(s){return !!s&&sessions.includes(s)&&s.generation===generation;}
  function buttons(){
    const ready=!!el('speechVoice').value,busy=!!session;
    el('voiceSample').disabled=!ready||busy;
    el('readAnswer').disabled=!ready||!lastAnswer||busy;
    el('speechVoice').disabled=busy||!ready;el('speechSpeed').disabled=busy;
    el('streamSpeech').disabled=busy;
    el('stopSpeech').disabled=!busy&&player.paused;
    window.dispatchEvent(new CustomEvent('hlas:speech-state',{detail:{busy:busy||!player.paused}}));
  }
  function stop(showMessage=true){
    const old=sessions.splice(0);
    for(const s of old){if(s.kind==='stream')suppressedTurns.add(s.turn);s.controller.abort();}
    generation++;session=null;
    player.pause();player.removeAttribute('src');player.load();player.hidden=true;
    for(const s of old)for(const url of s.urls)if(url!==retainedUrl)URL.revokeObjectURL(url);
    if(retainedUrl)URL.revokeObjectURL(retainedUrl);retainedUrl=null;
    el('downloadSpeech').hidden=true;
    window.dispatchEvent(new CustomEvent('hlas:speech-target',{detail:{messageKey:null,active:false}}));
    if(showMessage)status('Hlas a zbývající fronta byly zastaveny.');buttons();
  }
  function begin(kind,turn=null,messageKey=null){
    const s={kind,turn,messageKey,generation,voice:el('speechVoice').value,speed:Number(el('speechSpeed').value),
      parser:new SpeechChunks(),text:[],ready:[],current:null,producing:false,final:kind==='single',
      produced:0,played:0,urls:new Set(),controller:new AbortController()};
    sessions.push(s);session=sessions[0];
    if(session===s){el('speechMetrics').textContent='';if(kind==='stream')status('Čekám na první dokončenou větu odpovědi…');}
    buttons();return s;
  }
  function fail(s,error){
    if(!valid(s))return;
    discard(s);status(error.message||'Hlas se nepodařilo připravit.',true);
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
    session=sessions[0]||null;
    if(session){playNext(session);finish(session);pump();}
    else status(s.played?'Čtení dokončeno.':'Odpověď neobsahuje text ke čtení.');
    buttons();
  }
  async function synthesize(s,text){
    const cues=window.AvatarExpressions?.parse(SpeechChunks.clean(text)).cues||[];
    const signal=s.controller.signal;
    const appResponse=await fetch('/api/app',{signal});
    if(!appResponse.ok)throw new Error('Server není dostupný.');
    const app=await appResponse.json(),deadline=Date.now()+30000;
    while(valid(s)){
      const response=await fetch('/api/speech/synthesize',{method:'POST',signal,
        headers:{'Content-Type':'application/json','X-Local-Token':app.csrf},
        body:JSON.stringify({text,voice:s.voice,speed:s.speed})});
      if(!response.ok){
        const error=await response.json();
        if(error.code==='speech_busy'&&Date.now()<deadline){
          await new Promise(resolve=>setTimeout(resolve,250));continue;
        }
        throw new Error(error.error||'Hlas se nepodařilo vytvořit.');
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
    const item=s.ready.shift();s.current=item;
    window.dispatchEvent(new CustomEvent('hlas:speech-target',{detail:{messageKey:s.messageKey,active:true}}));
    if(retainedUrl){for(const pending of sessions)pending.urls.delete(retainedUrl);URL.revokeObjectURL(retainedUrl);}
    retainedUrl=item.url;player.src=item.url;player.hidden=false;
    window.dispatchEvent(new CustomEvent('hlas:speech-clip',{detail:{url:item.url,blob:item.blob,cues:item.cues}}));
    el('downloadSpeech').href=item.url;el('downloadSpeech').download=s.kind==='stream'?`hlas-usek-${item.index}.wav`:'hlas-odpovedi.wav';
    el('downloadSpeech').textContent=s.kind==='stream'?'Uložit tento úsek jako WAV':'Uložit hlas jako WAV';
    el('downloadSpeech').hidden=false;
    el('speechMetrics').textContent=`${s.kind==='stream'?`Úsek ${item.index} · `:''}příprava: ${item.synthesis} s · načtení hlasu: ${item.load} s · zvuk: ${item.duration} s`;
    player.play().then(()=>{if(valid(s)&&s.current===item)status(s.kind==='stream'?`Přehrávám úsek ${item.index}; další se připravují.`:'Přehrávám odpověď.');})
      .catch(()=>{if(valid(s)&&s.current===item)status('Hlas je připravený. Klikni na ▶ v přehrávači; potom bude fronta pokračovat.');});
    buttons();
  }
  async function pump(){
    const run=generation;
    if(pumpingGeneration===run)return;
    pumpingGeneration=run;
    try{
      // Prioritize the playing answer, then prepare future answers. Bound WAV
      // buffering to eight clips in total and two waiting clips per answer.
      while(run===generation){
        if(sessions.reduce((count,s)=>count+s.ready.length+(s.current?1:0),0)>=8)break;
        const s=sessions.find(candidate=>candidate.text.length&&candidate.ready.length<2);
        if(!s)break;
        s.producing=true;buttons();
        try{
          if(s===session&&!s.current)status('Připravuji další hlasový úsek…');
          const item=await synthesize(s,s.text[0]);
          if(valid(s)&&item){s.text.shift();s.ready.push(item);playNext(session);}
        }catch(error){if(valid(s)&&error.name!=='AbortError')fail(s,error);}
        finally{s.producing=false;finish(s);}
      }
    }finally{if(pumpingGeneration===run){pumpingGeneration=null;finish(session);buttons();}}
  }
  function speak(text,turn=null,automatic=false,messageKey=null){
    if(!automatic)stop(false);
    const s=begin('single',turn,messageKey);s.text.push(text);pump();
  }
  async function loadVoices(){
    try{
      const response=await fetch('/api/speech/voices');
      if(!response.ok)throw new Error('Hlasy se nepodařilo načíst. Restartuj server nové verze.');
      const data=await response.json();el('speechVoice').replaceChildren();
      data.voices.filter(voice=>voice.installed).forEach(voice=>el('speechVoice').add(new Option(voice.name,voice.id)));
      window.HlasSettings?.restoreSelect('speechVoice');
      if(!el('speechVoice').value)throw new Error('Nejsou stažené české hlasy. Spusť setup.cmd a restartuj server.');
      status('Vyber hlas a poslechni si ukázku.');
    }catch(error){status(error.message,true);}finally{buttons();}
  }
  player.addEventListener('playing',buttons);player.addEventListener('pause',buttons);
  player.addEventListener('ended',()=>{
    const s=session;
    if(!s){status('Čtení dokončeno.');buttons();return;}
    if(s.current){s.played++;s.current=null;}
    playNext(s);pump(s);finish(s);buttons();
    if(valid(s)&&!s.current&&!s.producing)status('Čekám na další větu odpovědi…');
  });
  player.addEventListener('error',()=>{if(player.error&&session)fail(session,new Error('Zvuk se nepodařilo přehrát. Zkus ruční přečtení odpovědi.'));});
  window.addEventListener('hlas:answer-stream',event=>{
    const {turn,messageKey,text,phase,own}=event.detail;
    if(['error','cancelling','cancelled','idle'].includes(phase)){
      if(phase==='idle')stop(false);
      else {const failed=sessions.find(s=>s.turn===turn&&s.kind==='stream');if(failed)discard(failed);}
      return;
    }
    if(!own||!el('autoSpeak').checked||!el('streamSpeech').checked||!el('speechVoice').value||suppressedTurns.has(turn))return;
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
  el('voiceSample').onclick=()=>speak(sample);el('readAnswer').onclick=()=>speak(lastAnswer,null,false,lastAnswerKey);
  window.addEventListener('hlas:read-answer',event=>{
    if(!el('speechVoice').value){status('Nejprve vyber dostupný hlas v nastavení.',true);return;}
    speak(event.detail.text,null,false,event.detail.messageKey);
  });
  el('stopSpeech').onclick=()=>stop();
  el('autoSpeak').onchange=()=>{if(!el('autoSpeak').checked&&sessions.length)stop();};
  window.addEventListener('hlas:microphone-start',()=>stop());
  window.addEventListener('hlas:speech-stop',()=>stop(false));
  window.addEventListener('beforeunload',()=>{for(const s of sessions){s.controller.abort();for(const url of s.urls)URL.revokeObjectURL(url);}if(retainedUrl)URL.revokeObjectURL(retainedUrl);});
  loadVoices();
})();
