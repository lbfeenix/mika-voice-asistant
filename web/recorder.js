class Recorder extends AudioWorkletProcessor {
  constructor() {
    super(); this.recording = false; this.blocks = [];
    this.port.onmessage = ({data}) => {
      if (data === 'start') { this.blocks = []; this.recording = true; }
      if (data === 'stop') {
        this.recording = false;
        this.port.postMessage({blocks: this.blocks}); this.blocks = [];
      }
    };
  }
  process(inputs) {
    const channels = inputs[0];
    if (this.recording && channels?.length) {
      const mono = new Float32Array(channels[0].length);
      for (const channel of channels) for (let i=0; i<mono.length; i++) mono[i] += channel[i] / channels.length;
      this.blocks.push(mono);
    }
    return true;
  }
}
registerProcessor('voice-recorder', Recorder);

class Segmenter extends AudioWorkletProcessor {
  constructor() {
    super();this.enabled=false;this.threshold=-42;this.silenceMs=2000;this.levelFrames=0;this.reset();
    this.port.onmessage=({data})=>{
      if(data.type==='configure'){this.threshold=data.threshold;this.silenceMs=data.silenceMs;}
      if(data.type==='enable'){this.enabled=!!data.value;this.reset();}
    };
  }
  reset(){this.pre=[];this.preFrames=0;this.blocks=[];this.active=false;this.voiced=0;this.quiet=0;this.total=0;this.candidate=0;}
  process(inputs) {
    const channels=inputs[0];if(!channels?.length)return true;
    const mono=new Float32Array(channels[0].length);
    for(const c of channels)for(let i=0;i<mono.length;i++)mono[i]+=c[i]/channels.length;
    const rms=Math.sqrt(mono.reduce((sum,v)=>sum+v*v,0)/mono.length);
    const db=20*Math.log10(Math.max(rms,1e-7));
    this.levelFrames+=mono.length;
    if(this.levelFrames>=sampleRate/10){this.levelFrames=0;this.port.postMessage({type:'level',db});}
    if(!this.enabled)return true;
    const audible=db>=this.threshold;
    if(!this.active){
      this.pre.push(mono);this.preFrames+=mono.length;
      while(this.preFrames>sampleRate*.5&&this.pre.length>1)this.preFrames-=this.pre.shift().length;
      this.candidate=audible?this.candidate+mono.length:0;
      if(this.candidate>=sampleRate*.16){
        this.active=true;this.blocks=this.pre;this.pre=[];this.total=this.preFrames;
        this.preFrames=0;this.voiced=this.candidate;this.candidate=0;this.quiet=0;
        this.port.postMessage({type:'speech-start'});
      }
    }else{
      this.blocks.push(mono);this.total+=mono.length;
      this.quiet+=mono.length;
      if(audible){
        this.voiced+=mono.length;this.candidate+=mono.length;
        // A click or short bump must not restart the entire end-of-utterance pause.
        // Require a sustained continuation, as we already do for speech onset.
        if(this.candidate>=sampleRate*.12)this.quiet=0;
      }else this.candidate=0;
      const limit=this.total>=sampleRate*55;
      if(limit||(this.quiet>=sampleRate*this.silenceMs/1000&&this.candidate===0)){
        const blocks=this.blocks, voicedMs=this.voiced/sampleRate*1000;
        // Wait for the main thread to finish the local transcript before taking
        // another utterance. This avoids queuing room conversation during AI output.
        this.enabled=false;this.reset();
        this.port.postMessage({type:'segment',blocks,voicedMs,limit},blocks.map(b=>b.buffer));
      }
    }
    return true;
  }
}
registerProcessor('voice-segmenter',Segmenter);
