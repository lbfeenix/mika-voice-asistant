'use strict';
const $ = id => document.getElementById(id);
let stream, context, source, analyser, recorder, sink, animation, timer;
let recording = false, busy = false, preparing = false, connected = false;
let started = 0, wav = null, audioUrl = null, results = [];
let audioStats = {}, frozenStats = {}, recordedDevice = '', recordingId = 0;
let listenerActive = false;
let currentTranscriptId = null;
const status = (text, kind='') => { $('status').textContent = text; $('status').className = kind; };
function buttons() {
  window.dispatchEvent(new CustomEvent('hlas:manual-audio-state',{detail:{busy:recording||busy||preparing}}));
  $('connect').disabled = busy || recording || preparing || listenerActive;
  $('microphone').disabled = busy || recording || preparing || listenerActive;
  $('record').disabled = busy || recording || preparing || listenerActive;
  $('stop').disabled = !recording;
  $('transcribe').disabled = !wav || busy || recording || preparing || listenerActive;
  $('continuousListen').disabled = !listenerActive && (busy || recording || preparing);
  for (const id of ['model','device','vad']) $(id).disabled = busy || recording || listenerActive;
  $('export').disabled = !results.length || busy;
}
async function listDevices() {
  const selected = $('microphone').value;
  const devices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput');
  $('microphone').replaceChildren(new Option('Výchozí mikrofon systému',''));
  devices.forEach((d,i) => $('microphone').add(new Option(d.label || `Mikrofon ${i+1}`, d.deviceId)));
  if (devices.some(d => d.deviceId === selected)) $('microphone').value = selected;
  window.HlasSettings?.restoreSelect('microphone');
}
async function release() {
  cancelAnimationFrame(animation);
  stream?.getTracks().forEach(t => t.stop());
  if (context && context.state !== 'closed') await context.close();
  stream = context = source = analyser = recorder = sink = null;
  connected = false; $('level').style.width = '0%';
}
async function connect() {
  preparing = true; buttons();
  try {
    await release();
    const id = $('microphone').value;
    stream = await navigator.mediaDevices.getUserMedia({audio:{
      deviceId:id ? {exact:id} : undefined, channelCount:1,
      echoCancellation:false, noiseSuppression:false, autoGainControl:false
    }});
    recordedDevice = stream.getAudioTracks()[0].label;
    context = new AudioContext(); await context.resume();
    await context.audioWorklet.addModule('/recorder.js');
    source = context.createMediaStreamSource(stream);
    analyser = context.createAnalyser(); analyser.fftSize = 2048;
    recorder = new AudioWorkletNode(context,'voice-recorder');
    sink = context.createGain(); sink.gain.value = 0;
    source.connect(analyser); source.connect(recorder); recorder.connect(sink); sink.connect(context.destination);
    connected = true;
    await listDevices();
    const samples = new Float32Array(analyser.fftSize);
    function meter() {
      if (!analyser) return;
      analyser.getFloatTimeDomainData(samples);
      const peak = samples.reduce((m,v) => Math.max(m,Math.abs(v)),0);
      const rms = Math.sqrt(samples.reduce((s,v) => s+v*v,0)/samples.length);
      const db = 20*Math.log10(Math.max(rms,1e-6));
      const level = Math.max(0,Math.min(100,(db+60)/60*100));
      $('level').style.width = level+'%';
      $('level').style.background = peak >= .99 ? '#eb9d8a' : 'var(--accent)';
      $('level').parentElement.setAttribute('aria-valuenow',String(Math.round(level)));
      $('levelText').textContent = peak >= .99 ? 'Příliš hlasité — ztlum mikrofon' : `Úroveň ${Math.round(db)} dBFS`;
      if (recording) {
        audioStats.peak = Math.max(audioStats.peak,peak);
        audioStats.dbSum += db; audioStats.frames++;
        if (peak >= .99) audioStats.clips++;
      }
      animation = requestAnimationFrame(meter);
    }
    meter(); status('Mikrofon připojen. Řekni pár slov a sleduj úroveň.');
  } catch (e) {
    await release();
    status(e.name === 'NotAllowedError' ? 'Povol mikrofon v prohlížeči a zkus připojení znovu.' : `Mikrofon: ${e.message}`, 'error');
  } finally { preparing = false; buttons(); }
}
function makeWav(samples) {
  const buffer = new ArrayBuffer(44+samples.length*2), view = new DataView(buffer);
  const text = (offset,s) => [...s].forEach((c,i) => view.setUint8(offset+i,c.charCodeAt(0)));
  text(0,'RIFF'); view.setUint32(4,36+samples.length*2,true); text(8,'WAVE'); text(12,'fmt ');
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,16000,true); view.setUint32(28,32000,true); view.setUint16(32,2,true); view.setUint16(34,16,true);
  text(36,'data'); view.setUint32(40,samples.length*2,true);
  samples.forEach((s,i) => view.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,s))*(s<0?32768:32767)),true));
  return new Blob([buffer],{type:'audio/wav'});
}
async function startRecording() {
  window.dispatchEvent(new CustomEvent('hlas:microphone-start'));
  if (!connected) await connect();
  if (!connected) return;
  // A new recording starts a new comparison; previous results can be exported first.
  wav = null; results = []; renderResults(); recordingId++;
  currentTranscriptId='manual-'+recordingId;
  $('playback').hidden = true; $('playback').pause(); $('download').hidden = true;
  audioStats = {peak:0,dbSum:0,frames:0,clips:0};
  recording = true; started = performance.now();
  recorder.port.postMessage('start'); document.body.classList.add('recording');
  status('Nahrávám. Po větě klikni na Ukončit nahrávání.'); buttons();
  timer = setInterval(() => {
    const seconds = Math.floor((performance.now()-started)/1000);
    $('timer').textContent = `00:${String(seconds).padStart(2,'0')}`;
    if (seconds >= 60) stopRecording();
  },100);
}
async function stopRecording() {
  if (!recording) return;
  recording = false; preparing = true; clearInterval(timer); buttons();
  document.body.classList.remove('recording');
  let created=false;
  try {
    const rate = context.sampleRate;
    const blocks = await new Promise(resolve => {
      recorder.port.onmessage = ({data}) => resolve(data.blocks);
      recorder.port.postMessage('stop');
    });
    frozenStats = {...audioStats,device:recordedDevice};
    await release();
    const length = blocks.reduce((sum,b) => sum+b.length,0);
    if (length/rate < .3) throw new Error('Nahrávka je příliš krátká. Nahraj alespoň jednu celou větu.');
    const merged = new Float32Array(length); let offset = 0;
    blocks.forEach(b => { merged.set(b,offset); offset += b.length; });
    const offline = new OfflineAudioContext(1,Math.ceil(length/rate*16000),16000);
    const buffer = offline.createBuffer(1,length,rate); buffer.copyToChannel(merged,0);
    const input = offline.createBufferSource(); input.buffer = buffer; input.connect(offline.destination); input.start();
    const rendered = await offline.startRendering();
    wav = makeWav(rendered.getChannelData(0));
    created=true;
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    audioUrl = URL.createObjectURL(wav);
    $('playback').src = audioUrl; $('playback').hidden = false;
    $('download').href = audioUrl; $('download').download = 'cesky-hlas.wav'; $('download').hidden = false;
    $('audioInfo').textContent = `${(length/rate).toFixed(1)} s · mono WAV · 16 kHz`;
    $('levelText').textContent = 'Mikrofon uvolněný';
    status(frozenStats.peak < .015 ? 'Hlas je velmi slabý. Nejdřív si nahrávku poslechni.' : frozenStats.clips > 0 ? 'Zachycena možná špička přebuzení. Poslechni si nahrávku.' : 'Nahrávka připravená. Nejdřív si ji poslechni, potom spusť přepis.');
  } catch (e) { await release(); status(e.message,'error'); }
  finally { preparing = false; buttons(); }
  if(created && $('autoTranscribe').checked)await runTranscription();
}
function words(text) { return (text.toLocaleLowerCase('cs').match(/[\p{L}\p{N}]+/gu)||[]); }
function wer(reference,hypothesis) {
  const a = words(reference), b = words(hypothesis); if (!a.length) return null;
  let row = Array.from({length:b.length+1},(_,i)=>i);
  for (let i=1;i<=a.length;i++) {
    const next=[i];
    for(let j=1;j<=b.length;j++) next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));
    row=next;
  }
  return Math.round(row[b.length]/a.length*100);
}
function renderResults() {
  const holder=$('results'); holder.replaceChildren();
  if (!results.length) { const p=document.createElement('p');p.className='empty';p.textContent='Tady se objeví skutečné přepisy a naměřené časy.';holder.append(p); }
  results.forEach(r=> {
    const article=document.createElement('article');article.className='result';
    const top=document.createElement('div');top.className='result-top';
    top.textContent=`${r.model} / ${r.device==='cuda'?'NVIDIA GPU':'CPU'} / VAD ${r.vad?'zapnuto':'vypnuto'}`;
    const transcript=document.createElement('p');transcript.className='transcript';transcript.textContent=r.text||'Žádný rozpoznaný text.';
    const metrics=document.createElement('div');metrics.className='metrics';
    const error=wer($('reference').value,r.text);
    for(const [label,value] of [['Přepis',`${r.transcribe_seconds} s`],['Načtení / stažení',`${r.load_seconds} s`],['RTF',r.rtf],['Chybovost slov',error===null?'doplň očekávaný text':`${error} %`]]) {
      const span=document.createElement('span');span.textContent=label+': '; const b=document.createElement('b');b.textContent=value;span.append(b);metrics.append(span);
    }
    article.append(top,transcript,metrics);holder.append(article);
  }); buttons();
}
async function runTranscription() {
  if (!wav || busy) return;
  $('playback').pause(); busy=true; buttons(); status('Připravuji přepis…','busy');
  try {
    const query=new URLSearchParams({model:$('model').value,device:$('device').value,vad:String($('vad').checked)});
    const response=await fetch('/api/transcribe?'+query,{method:'POST',headers:{'Content-Type':'audio/wav'},body:wav});
    const body=await response.json(); if(!response.ok) throw new Error(body.error);
    while(true) {
      await new Promise(resolve=>setTimeout(resolve,700));
      const res=await fetch('/api/status'); if(!res.ok) throw new Error('Server neodpovídá.');
      const state=await res.json(); status(state.message,state.phase==='error'?'error':'busy');
      if(state.job_id!==body.job_id)throw new Error('Přepis převzal jiný požadavek. Zkus jej znovu.');
      if(state.phase==='error') break;
      if(state.phase==='done') {
        results.push({...state.result,recording_id:recordingId,input:frozenStats}); renderResults();
        window.dispatchEvent(new CustomEvent('hlas:transcript', {detail:{text:state.result.text,id:currentTranscriptId,source:'manual'}}));
        status('Hotovo. Přepni model a přepiš tutéž nahrávku znovu pro porovnání.');break;
      }
    }
  } catch(e) { status(`Přepis se nepodařil: ${e.message}`,'error'); }
  finally { busy=false;buttons(); }
}
$('connect').onclick=connect;
$('record').onclick=startRecording;
$('stop').onclick=stopRecording;
$('microphone').onchange=()=>{release().then(()=>{$('levelText').textContent='Změněn mikrofon — připoj jej znovu.';buttons();});};
$('transcribe').onclick=runTranscription;
$('reference').oninput=renderResults;
$('useSample').onclick=()=>{$('reference').value=$('sampleText').textContent;renderResults();};
$('export').onclick=()=> {
  const payload={reference:$('reference').value,results:results.map(r=>({...r,wer_percent:wer($('reference').value,r.text)}))};
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='vysledky-prepisu.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
window.addEventListener('beforeunload',()=>stream?.getTracks().forEach(t=>t.stop()));
window.addEventListener('hlas:listener-start',()=>{listenerActive=true;release().then(buttons);buttons();});
window.addEventListener('hlas:listener-stop',()=>{listenerActive=false;buttons();});
window.addEventListener('hlas:listener-result',event=>{
  const {result,blob,duration}=event.detail;
  wav=blob;results=[result];recordingId++;
  currentTranscriptId=event.detail.id;
  frozenStats={device:event.detail.device,source:'continuous'};
  if(audioUrl)URL.revokeObjectURL(audioUrl);
  audioUrl=URL.createObjectURL(wav);$('playback').src=audioUrl;$('playback').hidden=false;
  $('download').href=audioUrl;$('download').download='hlasova-otazka.wav';$('download').hidden=false;
  $('audioInfo').textContent=`${duration.toFixed(1)} s · hlasový režim`;
  renderResults();status('Přepis oslovené otázky je připraven.');
});
if(!navigator.mediaDevices?.getUserMedia) status('Otevři aplikaci na http://127.0.0.1:8765 v aktuálním Edge nebo Chrome.','error');
else { listDevices().catch(()=>{}); navigator.mediaDevices.addEventListener('devicechange',()=>listDevices().catch(()=>{})); buttons(); }
