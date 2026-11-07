import czechLabels from './locales/cs.json' with {type:'json'};
import {gestureDuration} from './avatar-gestures.mjs';
export const SYSTEM_ANIMATIONS=[
  ['wake','Right-hand wave',['wake']],['waveBoth','Wave with both hands',[]],['question-end','Left-hand acknowledgement',['question-end','stop']],
  ['nod','Nod',[]],['shake','Head shake',[]],['think','Thinking (animation)',['thinking']],
  ['explain','Explaining with right hand',['speaking']],['explainLeft','Explaining with left hand',[]],['shrug','Shrug',[]],['explainBoth','Explaining with both hands',[]],
  ['bow','Bow',[]],['welcome','Welcome',[]],['amused','Amusement',[]],['curious','Curiosity',[]]
];
const DEFAULT_COMMANDS={wake:['zamávej','zamávej pravou rukou'],'question-end':['zamávej levou rukou'],waveBoth:['zamávej oběma rukama'],nod:['přikývni'],shake:['zavrť hlavou'],think:['zamysli se'],explain:['vysvětluj pravou rukou'],explainLeft:['vysvětluj levou rukou'],explainBoth:['vysvětluj oběma rukama'],shrug:['pokrč rameny'],bow:['ukloň se'],welcome:['přivítej mě'],amused:['zasměj se'],curious:['buď zvědavá']};
const EN_COMMANDS={wake:['wave','wave your right hand'],'question-end':['wave your left hand'],waveBoth:['wave both hands'],nod:['nod'],shake:['shake your head'],think:['think'],explain:['explain with your right hand'],explainLeft:['explain with your left hand'],explainBoth:['explain with both hands'],shrug:['shrug'],bow:['bow'],welcome:['greet me'],amused:['laugh'],curious:['be curious']};
export function systemAnimations(saved={},autoGestures=false,legacyIntensity=1,language='cs'){
  return SYSTEM_ANIMATIONS.map(([kind,label,events])=>{
    const defaults={name:label,description:'',idleEnabled:false,events:['think','explain'].includes(kind)&&!autoGestures?[]:events,cooldown:0,repeatCount:1,heightOffsetCm:null,intensity:1,clickEnabled:false,clickParts:[],commands:DEFAULT_COMMANDS[kind]||[]};
    const stored=saved[kind]||{};
    const commandsByLanguage={cs:stored.commandsByLanguage?.cs||stored.commands||DEFAULT_COMMANDS[kind]||[],en:stored.commandsByLanguage?.en||EN_COMMANDS[kind]||[]};
    const rules={...defaults,intensity:legacyIntensity,...stored,commandsByLanguage,commands:commandsByLanguage[language]};
    defaults.commandsByLanguage={cs:DEFAULT_COMMANDS[kind]||[],en:EN_COMMANDS[kind]||[]};defaults.commands=defaults.commandsByLanguage[language];
    const translate=text=>globalThis.window?.HlasI18n?.t(text)||text;
    const translated=translate(label);
    if(!stored.name||[label,translated,globalThis.window?.HlasI18n?.english(label),czechLabels[label],...(kind==='explain'?['Explaining',czechLabels.Explaining]:[])].includes(stored.name))rules.name=translated;
    defaults.name=label;
    return {id:'system-'+kind,kind,system:true,name:'System - '+rules.name,duration:gestureDuration(kind),rules,defaults};
  });
}

export function systemGestureIntensity(items,gesture){
  const kind=gesture?.kind==='wave'?(gesture.side==='both'?'waveBoth':gesture.side==='left'?'question-end':'wake'):gesture?.kind;
  return items.find(item=>item.kind===kind)?.rules.intensity??1;
}
