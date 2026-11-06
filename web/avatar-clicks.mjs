export const CLICK_AREAS=[['any','Kdekoliv na avatarovi'],['outside','Mimo avatara'],['head','Hlava (včetně vlasů a obličeje)'],['hair','Vlasy'],['face','Obličej'],['torso','Trup (včetně zadku)'],['chest','Hrudník'],['abdomen','Břicho'],['back','Záda'],['buttocks','Zadek'],['tail','Ocas'],['leftArm','Levá ruka'],['rightArm','Pravá ruka'],['leftLeg','Levá noha'],['rightLeg','Pravá noha']];
export class AnimationClicks {
  constructor({items,random=Math.random}){this.items=items;this.random=random;this.lastId=null;}
  match(part){
    if(!part)return null;
    const matches=this.items().filter(item=>{
      const rule=item.rules||{},parts=rule.clickParts||[];if(!rule.clickEnabled)return false;
      if(part==='outside')return parts.includes('outside');
      return parts.includes('any')||parts.includes(part)||(parts.includes('head')&&['hair','face'].includes(part))||(parts.includes('torso')&&['chest','abdomen','back','buttocks'].includes(part));
    });
    const others=matches.filter(item=>item.id!==this.lastId),pool=others.length?others:matches;if(!pool.length)return null;
    const item=pool[Math.min(pool.length-1,Math.floor(this.random()*pool.length))];this.lastId=item.id;return item;
  }
}
