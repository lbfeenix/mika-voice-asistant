(() => {
  'use strict';
  const el=id=>document.getElementById(id),select=el('voiceLibraryModel');
  let data={voices:[],operation:{phase:'idle'}},working=false,speechBusy=false,timer=null,disposed=false;
  const t=text=>window.HlasI18n?.t(text)||text;
  const language=()=>el('communicationLanguage').value||'cs';
  const megabytes=bytes=>(bytes/1e6).toLocaleString(window.HlasI18n?.locale||'cs-CZ',{minimumFractionDigits:1,maximumFractionDigits:1});
  const fingerprint=()=>JSON.stringify(data.voices.map(voice=>[voice.id,voice.installed]));
  const note=(text,error=false)=>{el('voiceLibraryStatus').textContent=text;el('voiceLibraryStatus').className=error?'hint error':'hint';};
  const selected=()=>data.voices.find(voice=>voice.id===select.value);
  function render(){
    const previous=select.value,current=el('speechVoice').value;
    select.replaceChildren();
    for(const voice of data.voices.filter(voice=>voice.language===language())){
      const label=voice.name+' · '+t(voice.installed?'Installed':'Not downloaded')+' · '+megabytes(voice.size_bytes)+' MB';
      select.add(new Option(label,voice.id));
    }
    if([...select.options].some(option=>option.value===previous))select.value=previous;
    else if([...select.options].some(option=>option.value===current))select.value=current;
    const item=selected(),operation=data.operation,busy=working||operation.phase==='downloading';
    select.disabled=busy||!select.options.length;
    el('voiceLibraryAction').textContent=item?.installed?'Delete data':'Download data';
    el('voiceLibraryAction').disabled=busy||!item||(item.installed&&item.id===current&&speechBusy);
    el('voiceLibraryUse').disabled=busy||!item?.installed||speechBusy;
    el('voiceLibraryRefresh').disabled=busy;
    el('voiceLibraryLicense').hidden=!item;
    if(item){
      el('voiceLibraryDetails').textContent=item.id+' · '+t(item.num_speakers===1?'1 speaker':`${item.num_speakers} speakers · default speaker`);
      el('voiceLibraryLicense').href=item.model_card_url;
    }else el('voiceLibraryDetails').textContent='';
    const progress=el('voiceLibraryProgress');progress.hidden=operation.phase!=='downloading';
    progress.max=operation.total||1;progress.value=operation.received||0;
    if(operation.phase==='downloading')note(`Downloading voice data: ${operation.voice_id} · ${megabytes(operation.received)} / ${megabytes(operation.total)} MB`);
    else if(operation.phase==='error')note(operation.message,true);
  }
  async function request(path,body){
    const response=await fetch(path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json','X-Local-Token':window.HlasSettings.csrf},body:JSON.stringify(body)});
    const result=await response.json();if(!response.ok)throw Error(result.error||'Could not update the voice library.');return result;
  }
  function schedule(){
    clearTimeout(timer);timer=null;
    if(!disposed&&data.operation.phase==='downloading')timer=setTimeout(refresh,700);
  }
  async function refresh(){
    if(disposed||working)return;
    const before=fingerprint(),old=data.operation;
    try{
      data=await request('/api/speech/library');render();
      if(before!==fingerprint())await window.HlasSpeech?.reloadVoices(true);
      if(old.phase==='downloading'&&data.operation.phase==='done'){
        note('Voice data downloaded.');window.HlasSettings.notify?.('Voice data downloaded.');
      }
    }catch(error){note(error.message,true);}
    finally{schedule();}
  }
  el('voiceLibraryAction').onclick=async()=>{
    const item=selected();if(!item||working||data.operation.phase==='downloading')return;
    if(item.installed&&item.id===el('speechVoice').value&&speechBusy)return;
    working=true;render();
    try{
      if(item.installed&&item.id===el('speechVoice').value)window.dispatchEvent(new CustomEvent('hlas:speech-stop'));
      data=await request(item.installed?'/api/speech/delete':'/api/speech/download',{id:item.id});
      if(item.installed){await window.HlasSpeech?.reloadVoices(true);note('Voice data deleted.');window.HlasSettings.notify?.('Voice data deleted.');}
    }catch(error){note(error.message,true);}
    finally{working=false;render();schedule();}
  };
  el('voiceLibraryUse').onclick=async()=>{
    const item=selected();if(!item?.installed||working||speechBusy)return;
    working=true;render();
    try{
      await window.HlasSpeech?.reloadVoices();
      const voice=el('speechVoice');
      if(![...voice.options].some(option=>option.value===item.id))throw Error('This voice is not installed.');
      voice.value=item.id;voice.dispatchEvent(new Event('change'));note('Voice selected. Use Play sample to listen.');
    }catch(error){note(error.message,true);}
    finally{working=false;render();}
  };
  el('voiceLibraryRefresh').onclick=async()=>{
    if(working||data.operation.phase==='downloading')return;
    working=true;render();note('Refreshing voice catalog…');
    try{data=await request('/api/speech/refresh',{});await window.HlasSpeech?.reloadVoices(true);note('Voice catalog refreshed.');}
    catch(error){note(error.message,true);}
    finally{working=false;render();schedule();}
  };
  select.onchange=()=>{render();if(data.operation.phase!=='downloading')note('');};
  el('voiceLibrary').addEventListener('toggle',()=>{if(el('voiceLibrary').open)refresh();});
  window.addEventListener('hlas:communication-language',()=>{select.value='';render();});
  window.addEventListener('hlas:ui-language',render);
  window.addEventListener('hlas:speech-state',event=>{speechBusy=!!event.detail.busy;render();});
  window.addEventListener('focus',refresh);
  window.addEventListener('beforeunload',()=>{disposed=true;clearTimeout(timer);});
  refresh();
})();
