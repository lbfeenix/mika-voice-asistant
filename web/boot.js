(async()=>{
  'use strict';
  function script(src,module=false){return new Promise((resolve,reject)=>{
    const node=document.createElement('script');node.src=src;if(module)node.type='module';
    node.onload=resolve;node.onerror=()=>reject(new Error('Unable to load '+src));document.body.append(node);
  });}
  try{
    await script('/i18n.js');await window.HlasI18n?.ready;
    await script('/settings.js');await window.HlasSettings.ready;
    await script('/vendor/markdown.bundle.js');
    for(const name of ['conversation','display','microphone-indicator','home-assistant','help','time','location','attachments','expressions','voice-routing','speech-chunks','speech-stream','app','listen','speech','voice-library','vocal-reactions','remarks-scheduler','remarks','memory','chat','library','lip-sync'])await script('/'+name+'.js');
    await script('/emoji-editor.js',true);
    await script('/vocal-library.js',true);
    await script('/reactions.mjs',true);
    await script('/reminders.js',true);
    await script('/topics.js');
    await script('/music-ui.mjs',true);
    await script('/vendor/avatar.bundle.js',true);
    window.dispatchEvent(new CustomEvent('hlas:ready'));
  }catch(error){
    document.getElementById('settingsStatus').hidden=false;
    document.getElementById('settingsStatus').textContent=`The app did not start: ${error.message} Check the server and reload the page.`;
  }
})();
