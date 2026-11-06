// Text routing only: all recognition happens locally before this decides what
// may be handed to the chat. Prefix matching avoids activation by a quoted name.
class VoiceRouting {
  constructor({wake='Ahoj',stop='Konec',address='Miko',followup=false,timeoutMs=20000}={}) {
    this.address=address.trim();this.wake=[wake.trim(),this.address].join(' ');this.stop=[stop.trim(),this.address].join(' ');this.followup=followup;this.timeoutMs=timeoutMs;
    this.deadline=0;this.pausedAt=null;
    const a=VoiceRouting.tokens(this.wake),b=VoiceRouting.tokens(this.stop);
    if(!VoiceRouting.tokens(address).length||!VoiceRouting.tokens(wake).length||!VoiceRouting.tokens(stop).length||a.length>20||b.length>20)throw new Error('Zadej krátkou startovací i ukončovací frázi.');
    const prefix=(x,y)=>x.every((token,i)=>token.word===y[i]?.word);
    if(prefix(a,b)||prefix(b,a))throw new Error('Startovací a ukončovací fráze se nesmí překrývat.');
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
  pause(now){if(this.pausedAt===null)this.pausedAt=now;}
  resume(now){if(this.pausedAt!==null){if(this.deadline>this.pausedAt)this.deadline+=now-this.pausedAt;this.pausedAt=null;}}
  expire(now){if(this.deadline&&this.pausedAt===null&&now>=this.deadline){this.reset();return true;}return false;}
  route(text,now=Date.now()) {
    this.expire(now);
    if(VoiceRouting.afterPrefix(text,this.stop)!==null){this.reset();return {kind:'stop'};}
    const remainder=VoiceRouting.afterPrefix(text,this.wake);
    if(remainder!==null) {
      if(!remainder){this.deadline=now+this.timeoutMs;return {kind:'wake'};}
      this.deadline=this.followup?now+this.timeoutMs:0;
      return {kind:'question',text:remainder};
    }
    const command=VoiceRouting.afterPrefix(text,this.address);
    if(command)return {kind:'addressed-command',text:command};
    if(this.deadline>now) {
      this.deadline=this.followup?now+this.timeoutMs:0;
      return {kind:'question',text:text.trim()};
    }
    return {kind:'ignore'};
  }
}
if(typeof module!=='undefined')module.exports=VoiceRouting;
