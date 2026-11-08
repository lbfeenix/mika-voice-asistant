import {MusicAnalysis} from './music-analysis.mjs';

// PCM stays inside the capture callback; only RMS and spectral features cross this API.
export class NativeMusicInput {
  constructor(environment=globalThis){this.environment=environment;this.session=null;}
  get running(){return !!this.session?.ready;}
  async request(path,options={}){
    const response=await this.environment.fetch('/api/music/'+path,{...options,
      headers:{'X-Local-Token':this.environment.HlasSettings?.csrf||'',...options.headers}});
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'Native music capture failed. Stop and start the analysis again.');
    return result;
  }
  catalog(){return this.request('sources');}
  async start(source,{outputId=''}={}){
    this.stop();
    const session={id:this.environment.crypto.randomUUID(),ready:false,analysis:new MusicAnalysis(),sequence:0,
      pending:null,error:null,dropped:0,controller:new this.environment.AbortController(),timer:null};
    this.session=session;
    try{
      await this.request('start',{method:'POST',signal:session.controller.signal,headers:{'Content-Type':'application/json'},
        body:JSON.stringify({session:session.id,source,deviceId:outputId})});
      if(this.session!==session)return false;
      session.ready=true;
      void this.poll(session);
      return true;
    }catch(error){
      if(this.session!==session)return false;
      this.stop();throw error;
    }
  }
  async poll(session){
    try{
      const result=await this.request('frame',{signal:session.controller.signal,headers:{'X-Music-Session':session.id,'X-Music-After':String(session.sequence)}});
      if(this.session!==session)return;
      session.dropped+=Number(result.dropped)||0;
      const frames=Array.isArray(result.frames)?result.frames:result.frame?[result.frame]:[];
      for(const frame of frames)if(frame.sequence>session.sequence){
        session.sequence=frame.sequence;
        // Process every queued capture frame, not only the latest HTTP snapshot.
        const features=session.analysis.updateFeatures(frame.rms,frame.spectrum,frame.sampleRate,frame.time);
        session.pending={...features,droppedFrames:session.dropped,onset:features.onset||!!session.pending?.onset};
      }
      session.timer=this.environment.setTimeout(()=>{void this.poll(session);},40);
    }catch(error){if(this.session===session)session.error=error;}
  }
  sample(){
    const session=this.session;
    if(session?.error)throw session.error;
    const result=session?.pending||null;
    if(session)session.pending=null;
    return result;
  }
  stop(){
    const session=this.session;this.session=null;
    if(!session)return;
    session.controller.abort();this.environment.clearTimeout(session.timer);
    // Keepalive covers navigation; the server lease covers crashes or lost POSTs.
    void this.request('stop',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},
      body:JSON.stringify({session:session.id})}).catch(()=>{});
  }
}
