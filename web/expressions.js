/* Deterministic face cues from emoji; never changes the displayed chat text. */
(function(root){
  'use strict';
  const groups={happy:'😀😃😄😁😆😅😂🤣😊🙂🙃😇😍🥰😘😙😚😋😎🤗☺❤💕💖💗💓💞',
    sad:'😔😞😟😥😢😭😓😩😫🥺😖😣🙁☹',angry:'😠😡🤬😤',surprised:'😮😯😲😳😱😨🤯',relaxed:'😌😴',wink:'😉'};
  const faces=new Map();for(const [name,chars] of Object.entries(groups))for(const char of chars)faces.set(char,name);
  const ascii=/(?<![\p{L}\p{N}_:/])(?:[:;=][-^']?[)(DPpOo]|<3)(?![\p{L}\p{N}_])/gu;
  const symbols=/(?:[#*0-9]\uFE0F?\u20E3)|[\u{1F000}-\u{1FAFF}\u2600-\u27BF\u200D\uFE0E\uFE0F\u20E3]/gu;
  function parse(text){
    let clean='',offset=0;const pending=[];
    // One pass preserves each cue's position within the spoken text.
    const tokens=new RegExp(`${ascii.source}|${symbols.source}`,'gu');
    for(const match of text.matchAll(tokens)){
      clean+=text.slice(offset,match.index);offset=match.index+match[0].length;
      const token=match[0];let emotion=faces.get(token);
      if(!emotion&&token.length>1&&!/^[\u{1F000}-\u{1FAFF}]/u.test(token)){
        if(token==='<3'||/[)DPp]$/.test(token))emotion=token.startsWith(';')?'wink':'happy';
        else if(token.endsWith('('))emotion='sad';else if(/[Oo]$/.test(token))emotion='surprised';
      }
      if(emotion)pending.push({emotion,position:clean.length});
      clean+=' ';
    }
    clean+=text.slice(offset);
    return {text:clean.replace(/\s+/g,' ').trim(),cues:pending.map(c=>({emotion:c.emotion,at:c.position/Math.max(1,clean.length)}))};
  }
  function sample(cues,time,duration,playing){
    if(!playing||!Number.isFinite(time)||!Number.isFinite(duration)||duration<=0||time<0||time>=duration)return null;
    let result=null;
    for(const cue of cues||[]){
      const start=Math.min(cue.at*duration,Math.max(0,duration-.9)),age=time-start;
      if(age>=0)result=age<2?{emotion:cue.emotion,weight:Math.min(1,age/.15,(2-age)/.3)}:null;
    }
    return result;
  }
  const api={parse,sample};root.AvatarExpressions=api;
  if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
