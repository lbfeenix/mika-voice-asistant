// Incremental sentence boundaries over cumulative LLM snapshots.
class SpeechChunks {
  constructor(maxChars=320){this.maxChars=maxChars;this.text='';this.offset=0;this.finished=false;}
  static clean(text){
    return text.replace(/(`{3,})[\s\S]*?(?:\1|$)/g,' ')
      .replace(/!\[[^\]]*\]\([^)]*\)/g,' ')
      .replace(/\[([^\]]+)\]\([^)]*\)/g,'$1')
      .replace(/https?:\/\/\S+/g,' ').replace(/<[^>\n]+>/g,' ')
      .replace(/^[ \t]*[-|: ]{3,}$/gm,' ')
      .replace(/^[ \t]*(?:#{1,6}\s+|>\s*|[-*+]\s+)/gm,'')
      .replace(/[*_`|]/g,'').replace(/\s+/g,' ').trim();
  }
  push(snapshot,final=false){
    if(this.finished)return [];
    if(!snapshot.startsWith(this.text)){
      if(this.text.startsWith(snapshot))return [];
      throw new Error('The response text changed during speech. Try reading it manually when complete.');
    }
    this.text=snapshot;const result=[];
    let fence=0,inline=false,brackets=0;
    const emit=end=>{
      const text=SpeechChunks.clean(snapshot.slice(this.offset,end));this.offset=end;
      if(/[\p{L}\p{N}]/u.test(text)||globalThis.AvatarExpressions?.parse(text).cues.length)result.push(text);
    };
    for(let i=this.offset;i<snapshot.length;i++){
      if(snapshot.slice(i,i+3)==='```'){
        let end=i+3;while(snapshot[end]==='`')end++;
        const length=end-i;
        if(!fence)fence=length;else if(length>=fence)fence=0;
        i=end-1;continue;
      }
      if(fence)continue;
      const char=snapshot[i];
      if(char==='`'){inline=!inline;continue;}
      if(inline)continue;
      if(char==='[')brackets++;
      if(char===']')brackets=Math.max(0,brackets-1);
      if(brackets)continue;
      if(/[.!?…]/u.test(char)){
        let end=i+1;
        while(end<snapshot.length&&/[.!?…"'”’»\)\]]/u.test(snapshot[end]))end++;
        if(end===snapshot.length&&!final)continue;
        if(end<snapshot.length&&!/\s/u.test(snapshot[end]))continue;
        if(char==='.'){
          const prefix=snapshot.slice(this.offset,i+1);
          const token=(prefix.match(/([^\s]+)\.$/u)?.[1]||'').toLocaleLowerCase('cs');
          if(/^(?:např|tzn|tj|atd|apod|resp|př|č|str|odst|ing|mgr|dr|ph\.d|bc|mudr|prof|doc|sv|ul|hod|min|mil|tis|cca|mr|mrs|ms|sr|jr|st|vs|etc|e\.g|i\.e)$/u.test(token)||/^\d+$/u.test(token)||/^[\p{L}]$/u.test(token))continue;
        }
        emit(end);i=end-1;
      }else if(i-this.offset>=this.maxChars&&/\s/u.test(char))emit(i+1);
    }
    if(final){emit(snapshot.length);this.finished=true;}
    return result;
  }
}
if(typeof module!=='undefined')module.exports=SpeechChunks;
