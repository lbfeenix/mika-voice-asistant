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
  button.onclick=()=>{if(!dialog.open){dialog.setAttribute('open','');load();}};
  dialog.querySelector('#closeHelp').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{revision++;button.focus();});
  window.addEventListener('hlas:ui-language',()=>{if(dialog.open)load();});
})();

(() => {
  'use strict';
  const help=document.getElementById('openHelp');if(!help)return;
  const el=id=>document.getElementById(id),t=text=>window.HlasI18n?.t(text)||text;
  const button=document.createElement('button');
  button.id='openCommands';button.type='button';button.className='secondary';button.textContent='Commands';
  button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-controls','commandsDialog');help.after(button);
  const dialog=document.createElement('dialog');dialog.id='commandsDialog';dialog.className='help-dialog commands-dialog';
  dialog.setAttribute('aria-labelledby','commandsHeading');
  dialog.innerHTML='<div class="help-heading"><h2 id="commandsHeading">Commands</h2><button type="button" class="secondary" id="closeCommands" autofocus>Close</button></div><p class="hint">Available commands follow the current conversation language and settings. Enable listening and say the full phrase shown below. Shared animation commands choose one animation at random, avoiding the previous one when possible. Music commands take priority over animation commands.</p><p class="hint">Automatic start and stop animations depend on automatic animation settings, cooldowns and avatar activity. Dance animations depend on the detected tempo; otherwise the avatar uses rhythmic movement.</p><div class="commands-table-scroll"><table class="commands-table"><thead><tr><th scope="col">Voice command</th><th scope="col">Action</th><th scope="col">Assigned animations</th></tr></thead><tbody id="commandsRows" data-i18n-ignore></tbody></table></div><p id="commandsStatus" class="hint" role="status" data-i18n-ignore></p>';
  document.body.append(dialog);
  const phrases=id=>[...new Set((el(id)?.value||'').split(/\r?\n/).map(text=>text.trim()).filter(Boolean))];
  const key=text=>(String(text).toLocaleLowerCase('cs').normalize('NFD').replace(/\p{M}/gu,'').match(/[\p{L}\p{N}]+/gu)||[]).join(' ').replace(/^ukloni se$/,'uklon se');
  function render(){
    if(!dialog.open)return;
    const detail={items:[],ready:false};window.dispatchEvent(new CustomEvent('hlas:command-catalog',{detail}));
    const rows=el('commandsRows');rows.replaceChildren();
    const address=el('assistantAddress')?.value.trim()||'';
    const names=items=>[...new Set(items.map(item=>item.name))].join('\n');
    function row(commands,action,animations){
      if(!commands.length)return;
      const tr=document.createElement('tr');
      for(const value of [commands.join('\n'),t(action),animations||t('None assigned')]){
        const td=document.createElement('td');td.textContent=value;tr.append(td);
      }
      rows.append(tr);
    }
    if(!window.HlasReactions?.unified){
      const events=window.HlasSettings?.get('eventReactions'),memory=events?.find(item=>item.event==='memory-save'&&item.enabled);
      const memoryPhrases=(events?memory?.phrases:window.HlasSettings?.get('memoryCommandsByLanguage'))?.[el('communicationLanguage').value]||[];
      row(memoryPhrases.map(phrase=>`${address}, ${phrase} …`),'Save the supplied text to memories','');
    }
    if(window.HlasReactions?.unified){
      for(const item of window.HlasReactions.library.filter(item=>item.enabled&&!['reminder-created','reminder-cancelled','reminder-fired'].includes(item.event))){
        const phrases=item.phrases[el('communicationLanguage').value];
        row(phrases.flatMap(phrase=>['wake','stop'].includes(item.event)?[`${phrase} ${address}`,`${address} ${phrase}`]:[`${address}, ${phrase}${['memory-save','memory-forget'].includes(item.event)?' …':''}`]),window.HlasReactions.label(item),item.animations.map(id=>window.HlasAvatarReactions?.items().find(animation=>animation.id===id)?.name||id).join('\n'));
      }
      const language=el('communicationLanguage').value;
      for(const [event,action] of [['reminder-created','Create a reminder and let Mika interpret its time and text'],['reminder-cancelled','Cancel a reminder by describing it'],['reminder-fired','Runs automatically when the reminder is due']]){
        const definition=window.HlasReactions.definition(event);if(!definition)continue;
        const phrases=event==='reminder-fired'?[]:definition.phrases[language]||[];
        const commands=phrases.length?phrases.map(phrase=>`${address}, ${phrase} …`):['-'];
        const animations=(definition.animations||[]).map(id=>window.HlasAvatarReactions?.items().find(animation=>animation.id===id)?.name||id).join('\n');
        row(commands,`${window.HlasReactions.label(definition)} · ${t(action)}${definition.enabled?'':' · '+t('Disabled')}`,animations);
      }
      el('commandsStatus').textContent='';return;
    }
    for(const [id,action,event] of [['wakePhrase','Start the conversation','wake'],['stopPhrase','End the conversation and stop speech','stop']]){
      row(phrases(id).flatMap(phrase=>[`${phrase} ${address}`,`${address} ${phrase}`]),action,
        el('avatarRandomIdle')?.checked?names(detail.items.filter(item=>item.rules?.events?.includes(event))):t('Automatic animations are off'));
    }
    for(const [id,action] of [['musicStopPhrase','Stop music analysis and dancing'],['musicDanceStopPhrase','Stop dancing; keep music analysis running'],['musicDanceStartPhrase','Start dancing and music analysis'],['musicStartPhrase','Start music analysis']]){
      const dance=id==='musicDanceStartPhrase';
      row(phrases(id).map(phrase=>`${address}, ${phrase}`),action,dance?
        [t('Rhythmic movement'),names(detail.items.filter(item=>!item.system&&item.rules?.danceEnabled&&Number.isFinite(item.rules?.danceBpm)))].filter(Boolean).join('\n'):t('No direct animation'));
    }
    const groups=new Map();
    for(const item of detail.items)for(const phrase of item.rules?.commands||[]){
      const normalized=key(phrase);if(!normalized)continue;
      if(!groups.has(normalized))groups.set(normalized,{phrases:new Set(),items:new Map()});
      const group=groups.get(normalized);group.phrases.add(`${address}, ${phrase}`);group.items.set(item.id,item);
    }
    for(const group of groups.values())row([...group.phrases],'Play an animation',names([...group.items.values()]));
    el('commandsStatus').textContent=detail.ready?'':t('Animation commands will appear when the avatar library is loaded.');
  }
  button.onclick=()=>{if(!dialog.open){dialog.setAttribute('open','');render();}};
  el('closeCommands').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>button.focus());
  for(const event of ['hlas:local-commands-changed','hlas:animation-rules','hlas:communication-language','hlas:ui-language'])window.addEventListener(event,render);
  for(const id of ['assistantAddress','wakePhrase','stopPhrase','musicStartPhrase','musicStopPhrase','musicDanceStartPhrase','musicDanceStopPhrase','avatarRandomIdle']){
    el(id)?.addEventListener('input',render);el(id)?.addEventListener('change',render);
  }
})();
