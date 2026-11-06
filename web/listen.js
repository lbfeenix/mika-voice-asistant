(() => {
  'use strict';
  const el=id=>document.getElementById(id);
  let enabled=false,starting=false,stream=null,context=null,node=null,sink=null;
  let router=null,localPending=false,chatBusy=false,speechBusy=false,lastGate=null,capturing=false;
  let controller=null,run=0,sequence=0,clock=null,cooldownUntil=0;
  const settings=['assistantAddress','wakePhrase','stopPhrase','listenTimeout','listenSilence','listenThreshold'];
  const duplex=()=>el('listenWhileSpeaking').checked;
  const interruptEnabled=()=>duplex()&&el('interruptOnQuestion').checked;
  const outputBlocked=()=>!duplex()&&(chatBusy||speechBusy||Date.now()<cooldownUntil);
  let activityBusy=false,lastCommandStatus='';
  function status(text,error=false){
    el('listenStatus').textContent=text;el('listenStatus').className=error?'error':'';
    const busy=capturing||localPending;
    if(busy!==activityBusy){activityBusy=busy;window.dispatchEvent(new CustomEvent('hlas:listener-activity',{detail:{busy}}));}
  }
  function waitingText(){const waiting=router.deadline>Date.now()?`Rozhovor je aktivní — otázku začni „${router.address}“.`:`Čekám na „${router.wake}“.`;return waiting+(lastCommandStatus?' '+lastCommandStatus:'');}
  function gate() {
    if(!enabled||!node||!router)return;
    const blocked=localPending||outputBlocked();
    if(localPending||chatBusy||speechBusy||Date.now()<cooldownUntil||capturing)router.pause(Date.now());else router.resume(Date.now());
    const value=!blocked;
    if(value!==lastGate){node.port.postMessage({type:'enable',value});lastGate=value;if(value)idleStatus();else capturing=false;}
    if((chatBusy||speechBusy)&&!localPending&&!capturing)status(lastCommandStatus||(duplex()?(interruptEnabled()?'Naslouchám i během odpovědi — oslov asistenta pro přerušení.':'Naslouchám i během odpovědi — další odpovědi připravím dopředu a přehraji postupně.'):'Asistent odpovídá — příjem z mikrofonu je pozastavený.'));
    else if(!localPending&&!duplex()&&Date.now()<cooldownUntil)status('Čekám na doznění hlasu asistenta…');
  }
  function idleStatus(){if(enabled&&!localPending&&!outputBlocked())status(waitingText());}
  async function stop(error=null) {
    run++;enabled=false;starting=false;controller?.abort();controller=null;localPending=false;capturing=false;
    clearInterval(clock);clock=null;
    stream?.getTracks().forEach(track=>track.stop());stream=null;
    if(context&&context.state!=='closed')await context.close();
    context=node=sink=null;lastGate=null;router?.reset();
    el('continuousListen').checked=false;settings.forEach(id=>el(id).disabled=false);
    el('listenLevel').textContent='Mikrofon hlasového režimu je vypnutý.';
    window.dispatchEvent(new CustomEvent('hlas:listener-stop'));
    status(error||'Naslouchání je vypnuté.',!!error);
  }
  async function encode(blocks,rate) {
    const length=blocks.reduce((sum,b)=>sum+b.length,0),merged=new Float32Array(length);
    let offset=0;blocks.forEach(b=>{merged.set(b,offset);offset+=b.length;});
    const offline=new OfflineAudioContext(1,Math.ceil(length/rate*16000),16000);
    const buffer=offline.createBuffer(1,length,rate);buffer.copyToChannel(merged,0);
    const source=offline.createBufferSource();source.buffer=buffer;source.connect(offline.destination);source.start();
    const result=await offline.startRendering();
    return {blob:makeWav(result.getChannelData(0)),duration:length/rate};
  }
  async function segment(data) {
    if(!enabled||localPending||outputBlocked()||lastGate!==true)return;
    const generation=run,rate=context.sampleRate;
    capturing=false;localPending=true;gate();status('Rozpoznávám řeč lokálně…');
    controller=new AbortController();const signal=controller.signal;
    try {
      if(data.voicedMs<250)return;
      const {blob,duration}=await encode(data.blocks,rate);
      if(!enabled||generation!==run)return;
      // Silero filters non-speech before Whisper. Segmentation itself is based
      // on input level and pauses, not semantic sentence boundaries.
      const query=new URLSearchParams({model:el('model').value,device:el('device').value,vad:'true',automatic:'true',quality:el('sttStrictness').value||'strict'});
      const vocabulary=new CustomEvent('hlas:animation-vocabulary',{detail:{phrases:[]}});window.dispatchEvent(vocabulary);
      const phrases=[];let hintLength=0;
      for(const phrase of [router.address,router.wake,router.stop,...vocabulary.detail.phrases]){
        if(typeof phrase!=='string')continue;const text=phrase.trim();
        if(!text||text.length>200||phrases.includes(text))continue;
        if(phrases.length>=40||hintLength+text.length+2>1000)break;
        phrases.push(text);hintLength+=text.length+2;
      }
      const response=await fetch('/api/transcribe?'+query,{method:'POST',headers:{'Content-Type':'audio/wav','X-STT-Hints':encodeURIComponent(JSON.stringify(phrases))},body:blob,signal});
      const accepted=await response.json();if(!response.ok)throw new Error(accepted.error);
      let result;
      while(enabled&&generation===run){
        await new Promise(resolve=>setTimeout(resolve,250));
        const reply=await fetch('/api/status',{signal});if(!reply.ok)throw new Error('Server neodpovídá.');
        const state=await reply.json();
        if(state.job_id!==accepted.job_id)throw new Error('Přepis převzala jiná karta. Pro hlasový režim používej jednu kartu.');
        if(state.phase==='error')throw new Error(state.message);
        if(state.phase==='done'){result=state.result;break;}
      }
      if(!enabled||generation!==run||!result)return;
      if(result.rejected){status('Nejistý přepis nebo zvuk bez řeči — neodesláno. '+waitingText());return;}
      if(!result.text.trim()){idleStatus();return;}
      router.resume(Date.now());
      const routed=router.route(result.text,Date.now());
      if(['question','addressed-command'].includes(routed.kind)&&!data.limit){
        const command=new CustomEvent('hlas:animation-command',{cancelable:true,detail:{text:routed.text,allowSimilar:routed.kind==='addressed-command'||VoiceRouting.afterPrefix(result.text,router.address)!==null||VoiceRouting.afterPrefix(result.text,router.wake)!==null}});
        window.dispatchEvent(command);
        if(command.defaultPrevented){if(router.deadline>Date.now())router.deadline=Date.now()+router.timeoutMs;lastCommandStatus=command.detail.status||'Hlasový povel předán animaci.';status(lastCommandStatus);return;}
      }
      if(routed.kind==='addressed-command'){lastCommandStatus=`Povel „${routed.text.slice(0,120)}“ neodpovídá žádné animaci.`;status(waitingText());return;}
      lastCommandStatus='';
      if(['wake','question'].includes(routed.kind)&&VoiceRouting.afterPrefix(result.text,router.wake)!==null){
        window.dispatchEvent(new CustomEvent('hlas:avatar-cue',{detail:{kind:'wake'}}));
      }
      if(interruptEnabled()&&['wake','question','stop'].includes(routed.kind)){
        window.dispatchEvent(new CustomEvent('hlas:speech-stop'));
        window.dispatchEvent(new CustomEvent('hlas:interrupt',{detail:{source:'listener'}}));
      }
      if(routed.kind==='stop'){
        window.dispatchEvent(new CustomEvent('hlas:voice-queue-clear'));
        window.dispatchEvent(new CustomEvent('hlas:avatar-cue',{detail:{kind:'stop'}}));
        window.dispatchEvent(new CustomEvent('hlas:speech-stop'));
        status(`Rozhovor ukončen. Čekám na „${router.wake}“.`);
      }else if(routed.kind==='wake')status(`Slyším tě. Otázku začni oslovením „${router.address}“.`);
      else if(routed.kind==='question'){
        if(data.limit){
          router.reset();status('Dosáhl/a jsi limitu 55 sekund. Otázka nebyla automaticky předána; zkus kratší otázku.',true);return;
        }
        const id=`listener-${generation}-${++sequence}`;
        window.dispatchEvent(new CustomEvent('hlas:avatar-cue',{detail:{kind:'question-end'}}));
        window.dispatchEvent(new CustomEvent('hlas:listener-result',{detail:{result,blob,duration,id,device:stream.getAudioTracks()[0].label}}));
        window.dispatchEvent(new CustomEvent('hlas:transcript',{detail:{text:routed.text,id,source:'listener',interrupt:interruptEnabled()}}));
        status(el('autoSendSTT').checked?'Oslovená otázka předána k odeslání.':'Otázka je v poli ChatGPT. Automatické odesílání je vypnuté.');
      }else status(`Neoslovená řeč nebyla předána do ChatGPT. Čekám na „${router.wake}“.`);
    }catch(error){if(generation===run&&error.name!=='AbortError')await stop(error.message);}
    finally{if(generation===run){localPending=false;controller=null;gate();}}
  }
  async function start() {
    if(enabled||starting)return;
    starting=true;lastCommandStatus='';const generation=++run;
    try {
      router=new VoiceRouting({address:el('assistantAddress').value.trim(),wake:el('wakePhrase').value.trim(),stop:el('stopPhrase').value.trim(),
        timeoutMs:Number(el('listenTimeout').value)*1000});
      settings.forEach(id=>el(id).disabled=true);
      window.dispatchEvent(new CustomEvent('hlas:listener-start'));
      window.dispatchEvent(new CustomEvent('hlas:speech-stop'));
      status('Připojuji mikrofon pro trvalé naslouchání…');
      const id=el('microphone').value;
      const acquired=await navigator.mediaDevices.getUserMedia({audio:{deviceId:id?{exact:id}:undefined,channelCount:1,
        echoCancellation:true,noiseSuppression:true,autoGainControl:false}});
      if(generation!==run){acquired.getTracks().forEach(track=>track.stop());return;}
      stream=acquired;context=new AudioContext();await context.resume();
      await context.audioWorklet.addModule('/recorder.js');
      if(generation!==run)return;
      node=new AudioWorkletNode(context,'voice-segmenter');sink=context.createGain();sink.gain.value=0;
      context.createMediaStreamSource(stream).connect(node);node.connect(sink);sink.connect(context.destination);
      node.port.onmessage=({data})=>{
        if(generation!==run)return;
        if(data.type==='level')el('listenLevel').textContent=`Mikrofon: ${Math.round(data.db)} dBFS`;
        else if(data.type==='speech-start'&&lastGate===true&&!localPending&&!outputBlocked()){capturing=true;router.pause(Date.now());status('Zachycena řeč — čekám na pauzu…');}
        else if(data.type==='segment')segment(data);
      };
      node.port.postMessage({type:'configure',threshold:Number(el('listenThreshold').value),silenceMs:Number(el('listenSilence').value)});
      enabled=true;starting=false;lastGate=null;gate();idleStatus();
      clock=setInterval(()=>{
        if(router.expire(Date.now()))idleStatus();
        gate();
      },250);
    }catch(error){if(generation===run)await stop(error.name==='NotAllowedError'?'Prohlížeč nepovolil mikrofon. Povol ho a zapni naslouchání znovu.':error.message);}
  }
  window.addEventListener('hlas:text-command',event=>{
    const text=event.detail.text?.trim();if(!text)return;
    let routing;
    try{routing=enabled&&router?router:new VoiceRouting({address:el('assistantAddress').value.trim(),wake:el('wakePhrase').value.trim(),stop:el('stopPhrase').value.trim(),timeoutMs:Number(el('listenTimeout').value)*1000});}catch{return;}
    const wake=VoiceRouting.afterPrefix(text,routing.wake),ending=VoiceRouting.afterPrefix(text,routing.stop);
    if(wake===''||ending===''){
      event.preventDefault();if(event.detail.probe)return;
      router=routing;
      if(wake===''){
        router.deadline=Date.now()+router.timeoutMs;if(router.pausedAt!==null)router.pausedAt=Date.now();
        lastCommandStatus='';window.dispatchEvent(new CustomEvent('hlas:avatar-cue',{detail:{kind:'wake'}}));
        event.detail.status=enabled?`Rozhovor zahájen. Otázku začni „${router.address}“.`:'Pozdrav proveden. Hlasové naslouchání je vypnuté.';
      }else{
        router.reset();lastCommandStatus='';
        window.dispatchEvent(new CustomEvent('hlas:voice-queue-clear'));
        window.dispatchEvent(new CustomEvent('hlas:avatar-cue',{detail:{kind:'stop'}}));
        window.dispatchEvent(new CustomEvent('hlas:speech-stop'));
        event.detail.status='Rozhovor ukončen.';
      }
      status(event.detail.status);return;
    }
    const commandText=wake!==null?wake:VoiceRouting.afterPrefix(text,routing.address);
    if(!commandText)return;
    const animation=new CustomEvent('hlas:animation-command',{cancelable:true,detail:{text:commandText,probe:!!event.detail.probe,allowSimilar:false}});
    window.dispatchEvent(animation);
    if(animation.defaultPrevented){
      event.preventDefault();event.detail.status=animation.detail.status||'Povel animace předán.';
      if(!event.detail.probe){lastCommandStatus=event.detail.status;status(lastCommandStatus);}
    }
  });
  el('continuousListen').checked=false;
  el('continuousListen').onchange=()=>el('continuousListen').checked?start():stop();
  el('listenWhileSpeaking').onchange=()=>{cooldownUntil=0;gate();};
  el('interruptOnQuestion').onchange=()=>gate();
  el('listenThreshold').oninput=()=>el('listenThresholdValue').textContent=`${el('listenThreshold').value} dBFS`;
  window.addEventListener('hlas:chat-state',event=>{chatBusy=event.detail.busy;gate();});
  window.addEventListener('hlas:speech-state',event=>{
    if(speechBusy&&!event.detail.busy)cooldownUntil=Date.now()+650;
    speechBusy=event.detail.busy;gate();
  });
  window.addEventListener('beforeunload',()=>{controller?.abort();stream?.getTracks().forEach(track=>track.stop());});
})();
