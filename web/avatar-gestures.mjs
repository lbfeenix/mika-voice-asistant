import {waveAmount} from './avatar-pose.mjs';

export class AvatarGestures {
  constructor(){this.current=null;this.queue=[];}
  clear(){this.current=null;this.queue=[];}
  request(kind,now){
    this.sample(now);
    if(kind==='nod'){
      if(this.current)return; // A completed answer must not replace a listening cue.
      this.current={kind:'nod',start:now};return;
    }
    const next={kind:'wave',side:kind==='question-end'||kind==='stop'?'left':'right',face:kind==='wake'?'smile':kind==='question-end'||kind==='stop'?'neutral':null,start:now};
    if(kind==='question-end'&&this.current?.face==='smile'){
      // Wake phrase and question can be confirmed in the same Whisper result.
      // Show both acknowledgements instead of replacing the greeting immediately.
      this.queue=[next];return;
    }
    this.current=next;this.queue=[];
  }
  sample(now){
    while(this.current){
      const duration=this.current.kind==='nod'?1.2:2.6;
      if(now-this.current.start<duration)break;
      const end=this.current.start+duration;
      this.current=this.queue.shift()||null;
      if(this.current)this.current.start=end;
    }
    if(!this.current)return null;
    const age=Math.max(0,now-this.current.start);
    return {...this.current,age,weight:waveAmount(age)};
  }
}
