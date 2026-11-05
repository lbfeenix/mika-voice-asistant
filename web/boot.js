(async()=>{
  'use strict';
  function script(src,module=false){return new Promise((resolve,reject)=>{
    const node=document.createElement('script');node.src=src;if(module)node.type='module';
    node.onload=resolve;node.onerror=()=>reject(new Error('Nepodařilo se načíst '+src));document.body.append(node);
  });}
  try{
    await script('/settings.js');await window.HlasSettings.ready;
    await script('/vendor/markdown.bundle.js');
    for(const name of ['conversation','time','location','attachments','expressions','voice-routing','speech-chunks','app','listen','speech','chat','library','lip-sync'])await script('/'+name+'.js');
    await script('/vendor/avatar.bundle.js',true);
  }catch(error){
    document.getElementById('settingsStatus').hidden=false;
    document.getElementById('settingsStatus').textContent=`Aplikace se nespustila: ${error.message} Zkontroluj server a obnov stránku.`;
  }
})();
