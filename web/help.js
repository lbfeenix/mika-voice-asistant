(() => {
  'use strict';
  const nav=document.querySelector('.companion-header .page-nav')||document.querySelector('main > header .page-nav');
  if(!nav)return;
  const button=document.createElement('button');
  button.id='openHelp';button.type='button';button.className='secondary';button.textContent='Help';
  button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-controls','helpDialog');nav.append(button);
  const dialog=document.createElement('dialog');dialog.id='helpDialog';dialog.className='help-dialog';
  dialog.setAttribute('aria-labelledby','helpHeading');
  dialog.innerHTML='<div class="help-heading"><h2 id="helpHeading">Help</h2><button type="button" class="secondary" id="closeHelp" autofocus>Close</button></div><p class="hint">This help displays the project README in your interface language.</p><nav class="help-sections" aria-label="Help sections"></nav><p class="hint" role="status" id="helpStatus"></p><article id="helpContent" class="markdown-content" data-i18n-ignore></article>';
  document.body.append(dialog);
  const content=dialog.querySelector('#helpContent'),status=dialog.querySelector('#helpStatus'),sections=dialog.querySelector('.help-sections');
  let revision=0;
  const t=text=>window.HlasI18n?.t(text)||text;
  async function load(){
    const current=++revision,language=window.HlasI18n?.language==='en'?'en':'cs';
    content.replaceChildren();sections.replaceChildren();dialog.scrollTop=0;
    status.hidden=false;status.textContent=t('Loading help…');
    try{
      const response=await fetch(language==='en'?'/README.md':'/README.cs.md',{cache:'no-cache'});
      if(!response.ok)throw new Error('Help request failed.');
      const text=await response.text();
      if(current!==revision||!dialog.open)return;
      window.HlasMarkdown.render(content,text,'markdown-extended');content.lang=language;
      for(const heading of content.querySelectorAll('h2')){
        const jump=document.createElement('button');jump.type='button';jump.className='secondary';
        jump.textContent=heading.textContent;jump.setAttribute('data-i18n-ignore','');
        jump.onclick=()=>{heading.tabIndex=-1;heading.focus({preventScroll:true});heading.scrollIntoView({block:'start'});};
        sections.append(jump);
      }
      status.hidden=true;
    }catch{
      if(current===revision&&dialog.open)status.textContent=t('Help could not be loaded. Close this window and try again.');
    }
  }
  button.onclick=()=>{if(!dialog.open){dialog.showModal();load();}};
  dialog.querySelector('#closeHelp').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{revision++;button.focus();});
  window.addEventListener('hlas:ui-language',()=>{if(dialog.open)load();});
})();
