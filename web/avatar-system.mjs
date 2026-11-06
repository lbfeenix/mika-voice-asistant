import {gestureDuration} from './avatar-gestures.mjs';
export const SYSTEM_ANIMATIONS=[
  ['wake','Pozdrav pravou rukou',['wake']],['waveBoth','Pozdrav oběma rukama',[]],['question-end','Potvrzení levou rukou',['question-end','stop']],
  ['nod','Přikývnutí',[]],['shake','Zavrtění hlavou',[]],['think','Zamyšlení',['thinking']],
  ['explain','Vysvětlování pravou rukou',['speaking']],['explainLeft','Vysvětlování levou rukou',[]],['shrug','Pokrčení ramen',[]],['explainBoth','Vysvětlování oběma rukama',[]],
  ['bow','Úklona',[]],['welcome','Přivítání',[]],['amused','Pobavení',[]],['curious','Zvědavost',[]]
];
const DEFAULT_COMMANDS={wake:['zamávej','zamávej pravou rukou'],'question-end':['zamávej levou rukou'],waveBoth:['zamávej oběma rukama'],nod:['přikývni'],shake:['zavrť hlavou'],think:['zamysli se'],explain:['vysvětluj pravou rukou'],explainLeft:['vysvětluj levou rukou'],explainBoth:['vysvětluj oběma rukama'],shrug:['pokrč rameny'],bow:['ukloň se'],welcome:['přivítej mě'],amused:['zasměj se'],curious:['buď zvědavá']};
export function systemAnimations(saved={},autoGestures=false,legacyIntensity=1){
  return SYSTEM_ANIMATIONS.map(([kind,label,events])=>{
    const defaults={name:label,description:'',idleEnabled:false,events:['think','explain'].includes(kind)&&!autoGestures?[]:events,cooldown:0,intensity:1,clickEnabled:false,clickParts:[],commands:DEFAULT_COMMANDS[kind]||[]};
    const rules={...defaults,intensity:legacyIntensity,...saved[kind]};
    if(kind==='explain'&&rules.name==='Vysvětlování')rules.name=label;
    return {id:'system-'+kind,kind,system:true,name:'System - '+rules.name,duration:gestureDuration(kind),rules,defaults};
  });
}

export function systemGestureIntensity(items,gesture){
  const kind=gesture?.kind==='wave'?(gesture.side==='both'?'waveBoth':gesture.side==='left'?'question-end':'wake'):gesture?.kind;
  return items.find(item=>item.kind===kind)?.rules.intensity??1;
}
