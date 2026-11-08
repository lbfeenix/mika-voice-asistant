import czechLabels from './locales/cs.json' with {type:'json'};
import {gestureDuration} from './avatar-gestures.mjs';
export const SYSTEM_ANIMATIONS=[
  ['wake','Right-hand wave',['wake']],['waveBoth','Wave with both hands',[]],['question-end','Left-hand acknowledgement',['question-end','stop']],
  ['nod','Nod',[]],['shake','Head shake',[]],['think','Thinking (animation)',['thinking']],
  ['explain','Explaining with right hand',['speaking']],['explainLeft','Explaining with left hand',[]],['shrug','Shrug',[]],['explainBoth','Explaining with both hands',[]],
  ['bow','Bow',[]],['welcome','Welcome',[]],['amused','Amusement',[]],['curious','Curiosity',[]]
];
import distributionDefaults from '../config.defaults.json' with {type:'json'};
export function systemAnimations(saved={},autoGestures=false,legacyIntensity=undefined,language='cs',configuredDefaults=globalThis.window?.HlasSettings?.defaults?.systemAnimationRules||distributionDefaults.settings.systemAnimationRules){
  return SYSTEM_ANIMATIONS.map(([kind,label,events])=>{
    const defaults=structuredClone(configuredDefaults[kind]);
    if(['think','explain'].includes(kind)&&!autoGestures)defaults.events=[];
    const stored=saved[kind]||{};
    const commandsByLanguage={cs:stored.commandsByLanguage?.cs||stored.commands||defaults.commandsByLanguage.cs,en:stored.commandsByLanguage?.en||defaults.commandsByLanguage.en};
    const rules={...defaults,intensity:legacyIntensity??defaults.intensity,...stored,commandsByLanguage,commands:commandsByLanguage[language]};
    defaults.commands=defaults.commandsByLanguage[language];
    const translate=text=>globalThis.window?.HlasI18n?.t(text)||text;
    const translated=translate(label);
    if((!stored.name&&defaults.name===label)||(stored.name&&[label,translated,globalThis.window?.HlasI18n?.english(label),czechLabels[label],...(kind==='explain'?['Explaining',czechLabels.Explaining]:[])].includes(stored.name)))rules.name=translated;
    return {id:'system-'+kind,kind,system:true,name:'System - '+rules.name,duration:gestureDuration(kind),rules,defaults};
  });
}

export function systemGestureIntensity(items,gesture){
  const kind=gesture?.kind==='wave'?(gesture.side==='both'?'waveBoth':gesture.side==='left'?'question-end':'wake'):gesture?.kind;
  return items.find(item=>item.kind===kind)?.rules.intensity??1;
}
