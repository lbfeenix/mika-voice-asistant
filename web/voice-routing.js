// Text routing only: all recognition happens locally before this decides what
// may be handed to the chat. Prefix matching avoids activation by a quoted name.
class VoiceRouting {
  constructor({wake='Ahoj',stop='Konec',address='Miko',timeoutMs=20000}={}) {
    this.address=address.trim();this.wake=[wake.trim(),this.address].join(' ');this.stop=[stop.trim(),this.address].join(' ');this.timeoutMs=timeoutMs;
    this.wakePhrases=[...new Set([this.wake,[this.address,wake.trim()].join(' ')])];
    this.stopPhrases=[...new Set([this.stop,[this.address,stop.trim()].join(' ')])];
    this.deadline=0;this.pausedAt=null;
    const a=VoiceRouting.tokens(this.wake),b=VoiceRouting.tokens(this.stop);
    if(!VoiceRouting.tokens(address).length||!VoiceRouting.tokens(wake).length||!VoiceRouting.tokens(stop).length||a.length>20||b.length>20)throw new Error('Enter short start and stop phrases.');
    const prefix=(x,y)=>x.every((token,i)=>token.word===y[i]?.word);
    if(this.wakePhrases.some(start=>this.stopPhrases.some(end=>{
      const x=VoiceRouting.tokens(start),y=VoiceRouting.tokens(end);
      return prefix(x,y)||prefix(y,x);
    })))throw new Error('Start and stop phrases must not overlap.');
  }
  static tokens(text) {
    return [...text.matchAll(/[\p{L}\p{N}]+/gu)].map(match=>({
      word:match[0].toLocaleLowerCase('cs').normalize('NFD').replace(/\p{M}/gu,''),
      end:match.index+match[0].length
    }));
  }
  static afterPrefix(text,phrase) {
    const source=VoiceRouting.tokens(text), target=VoiceRouting.tokens(phrase);
    if(!target.length||source.length<target.length||!target.every((t,i)=>t.word===source[i].word))return null;
    return text.slice(source[target.length-1].end).replace(/^[\s,.:;!?—–-]+/u,'').trim();
  }
  reset(){this.deadline=0;this.pausedAt=null;}
  afterWake(text){return this.afterPhrases(text,this.wakePhrases);}
  afterStop(text){return this.afterPhrases(text,this.stopPhrases);}
  afterPhrases(text,phrases){
    for(const phrase of phrases){
      const rest=VoiceRouting.afterPrefix(text,phrase);
      if(rest!==null)return rest;
    }
    return null;
  }
  pause(now){if(this.pausedAt===null)this.pausedAt=now;}
  resume(now){if(this.pausedAt!==null){if(this.deadline>this.pausedAt)this.deadline+=now-this.pausedAt;this.pausedAt=null;}}
  expire(now){if(this.deadline&&this.pausedAt===null&&now>=this.deadline){this.reset();return true;}return false;}
  route(text,now=Date.now()) {
    this.expire(now);
    if(this.afterStop(text)!==null){this.reset();return {kind:'stop'};}
    const remainder=this.afterWake(text);
    if(remainder!==null) {
      this.deadline=now+this.timeoutMs;
      if(!remainder)return {kind:'wake'};
      return {kind:'question',text:remainder};
    }
    const command=VoiceRouting.afterPrefix(text,this.address);
    if(command){
      if(this.deadline>now){this.deadline=now+this.timeoutMs;return {kind:'question',text:command};}
      return {kind:'addressed-command',text:command};
    }
    return {kind:'ignore'};
  }
}
if(typeof module!=='undefined')module.exports=VoiceRouting;
