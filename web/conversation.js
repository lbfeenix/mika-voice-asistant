(() => {
  'use strict';
  if(!document.body.classList.contains('conversation-page')){
    document.title='Mika - laboratory';
    return;
  }
  const el=id=>document.getElementById(id),main=document.querySelector('main');
  // Keep one set of controllers and controls. The laboratory remains intact at /;
  // this view relocates the same elements rather than cloning IDs or using iframes.
  const laboratory=document.createElement('div');laboratory.hidden=true;
  [...main.children].forEach(node=>laboratory.append(node));main.append(laboratory);
  const shell=document.createElement('div');shell.className='companion-shell';
  shell.innerHTML=`
    <header class="companion-header"><a class="brand" href="/conversation"><strong class="brand-name">Test</strong><span> / conversation</span></a><nav class="page-nav companion-actions" aria-label="Conversation controls"><button id="startConversation">Turn listening on</button><button id="stopConversation" class="secondary">Stop all</button><button id="musicToggle" class="secondary" type="button" aria-pressed="false" aria-controls="musicPanel" disabled>Music analysis</button><button id="openSettings" class="secondary">Settings</button><button id="openAvatarSettings" class="secondary" aria-controls="avatarSettings" aria-haspopup="dialog">Avatar</button><a class="nav-button" href="/">Laboratory</a></nav></header>
    <p id="conversationMusicStatus" class="hint music-toolbar-status" role="status" aria-live="polite" data-i18n-ignore hidden></p>
    <div class="companion-grid"><div id="companionVisual" class="companion-visual"></div><div id="companionChat" class="companion-chat"></div></div>
    <dialog id="conversationSettings" class="conversation-settings"><div class="settings-heading"><div><h2>Settings</h2><p class="hint">Use one tab for voice mode. Settings are loaded when each screen is opened.</p></div><button id="closeSettings" class="secondary">Close</button></div><div id="sharedSettings"></div></dialog>
    <dialog id="avatarSettings" class="conversation-settings" aria-labelledby="avatarSettingsHeading"><div class="settings-heading"><h2 id="avatarSettingsHeading">Avatar</h2><button id="closeAvatarSettings" class="secondary">Close</button></div><div id="avatarSettingsBody"></div></dialog>`;
  main.append(shell);
  window.HlasSettings?.updateBrand();
  const drawer=el('sharedSettings');
  drawer.append(el('settingsStatus'));
  drawer.append(document.querySelector('.appearance-panel'),document.querySelector('.language-panel'));
  const address=document.querySelector('.address-panel');address.classList.add('settings-section');drawer.append(address);
  const mic=document.createElement('section');mic.className='settings-section';
  const micHeading=document.createElement('h3');micHeading.textContent='Microphone';mic.append(micHeading);
  const micSelect=el('microphone');mic.append(document.querySelector('label[for="microphone"]'),micSelect);
  mic.append(document.querySelector('.listen-panel'));drawer.append(mic);
  // Keep diagnostic readings and laboratory transport controls out of settings.
  for(const id of ['musicTransport','musicLaboratoryHelp','musicDiagnostics'])laboratory.append(el(id));
  const music=el('musicPanel');music.classList.add('settings-section');drawer.append(music);
  const switches=document.createElement('section');switches.id='conversationSwitches';switches.className='settings-section';
  const switchesHeading=document.createElement('h3');switchesHeading.textContent='Automatic behavior';switches.append(switchesHeading);
  switches.append(el('autoSendSTT').closest('label'),el('autoSpeak').closest('label'),el('webSearch').closest('label'));drawer.append(switches);
  const recognition=el('model').closest('.card');recognition.classList.add('recognition-settings');drawer.append(recognition);
  const account=document.createElement('section');account.className='settings-section';
  const accountHeading=document.createElement('h3');accountHeading.textContent='Connection and model';account.append(accountHeading,document.querySelector('.account-panel'),document.querySelector('.chat-settings'));drawer.append(account);
  drawer.append(document.querySelector('.home-assistant-panel'),document.querySelector('.profile-panel'),document.querySelector('.assistant-panel'));
  const speech=document.querySelector('.speech-panel');drawer.append(speech);
  const avatarControls=document.querySelector('.avatar-controls');
  el('avatarSettingsBody').append(avatarControls);
  el('companionVisual').append(document.querySelector('.avatar-panel'));
  const chatToggle=document.createElement('button');chatToggle.id='toggleChat';chatToggle.type='button';chatToggle.className='avatar-chat-toggle';
  chatToggle.innerHTML='<span class="chat-menu-icon" aria-hidden="true"><span></span><span></span><span></span></span>';
  chatToggle.setAttribute('aria-label','Hide chat');chatToggle.title='Hide chat';
  chatToggle.setAttribute('aria-controls','companionChat');chatToggle.setAttribute('aria-expanded','true');chatToggle.setAttribute('aria-pressed','true');
  el('avatarStage').append(chatToggle);
  let scrollBeforeHide=0;
  chatToggle.onclick=()=>{
    const hidden=!el('companionChat').hidden;el('companionChat').hidden=hidden;
    el('companionVisual').closest('.companion-grid').classList.toggle('chat-hidden',hidden);
    if(hidden)scrollBeforeHide=window.scrollY;
    document.body.classList.toggle('avatar-focus',hidden);
    const label=hidden?'Zobrazit chat':'Hide chat';chatToggle.setAttribute('aria-label',label);chatToggle.title=label;
    chatToggle.classList.toggle('secondary',hidden);chatToggle.setAttribute('aria-expanded',String(!hidden));chatToggle.setAttribute('aria-pressed',String(!hidden));
    if(hidden&&window.scrollY)window.scrollTo(0,0);
    else if(!hidden&&scrollBeforeHide)window.scrollTo(0,scrollBeforeHide);
  };
  el('avatarState').hidden=true;
  el('companionChat').append(document.querySelector('.conversation'));
  const chat=document.querySelector('.conversation');
  chat.querySelector('.section-title').hidden=true;
  const player=el('speechPlayer');
  const state=document.createElement('div');state.className='companion-status';state.setAttribute('role','status');state.setAttribute('aria-live','polite');
  state.innerHTML='<strong id="companionPhase"></strong><span id="companionDetail"></span><span id="companionWake" class="hint"></span>';
  chat.insertBefore(state,chat.querySelector('.chat-library'));el('chatStatus').hidden=true;
  const audioHome=document.createElement('div');speech.append(audioHome);
  const audioPanel=document.createElement('div');audioPanel.className='answer-audio';audioPanel.hidden=true;
  audioPanel.append(player,el('downloadSpeech'));audioHome.append(audioPanel);
  let audioKey=null;
  function attachAudio(){
    const messages=[...el('chatMessages').querySelectorAll('.chat-message.assistant')];
    for(const article of messages){
      if(!article.querySelector('.answer-replay')){
        const button=document.createElement('button');button.type='button';button.className='text-button answer-replay';button.textContent='Play response';
        button.onclick=()=>window.dispatchEvent(new CustomEvent('hlas:read-answer',{detail:{messageKey:article.dataset.messageKey,text:article._answerText}}));
        article.append(button);
      }
    }
    const target=messages.find(article=>article.dataset.messageKey===audioKey);
    if(target&&audioPanel.parentElement!==target)target.append(audioPanel);
    else if(!target&&audioPanel.parentElement!==audioHome)audioHome.append(audioPanel);
  }
  window.HlasConversationAudio={
    renderMessages(holder,nodes){
      const old=audioPanel.closest('.chat-message');
      const replacement=old&&nodes.find(node=>node.dataset?.messageKey===old.dataset.messageKey&&node.classList.contains('assistant'));
      if(!replacement){audioHome.append(audioPanel);holder.replaceChildren(...nodes);return;}
      // Keep the actual audio element and its ancestor connected during polling
      // and Markdown changes; detaching a playing <audio> can pause playback.
      for(const child of [...old.children])if(child!==audioPanel)child.remove();
      for(const child of [...replacement.children])old.insertBefore(child,audioPanel);
      old.className=replacement.className;old._answerText=replacement._answerText;
      let before=true;
      for(const child of [...holder.children])if(child!==old)child.remove();
      for(const node of nodes){if(node===replacement){before=false;continue;}if(before)holder.insertBefore(node,old);else holder.append(node);}
    }
  };
  window.addEventListener('hlas:chat-view',attachAudio);
  window.addEventListener('hlas:speech-target',event=>{audioKey=event.detail.messageKey;audioPanel.hidden=event.detail.active===false;attachAudio();});
  el('autoSendSTT').closest('label').lastChild.textContent=' Automatically send addressed questions';
  el('autoSpeak').closest('label').lastChild.textContent=' Read responses aloud';
  const welcome=el('planWelcome');main.append(welcome);
  function setupSettingsDialog(dialog,openId,closeId){
  const heading=dialog.querySelector('.settings-heading');
  heading.title='Drag the header to move this window';
  let drag=null,moved=false;
  function placeSettings(left,top){
    const rect=dialog.getBoundingClientRect();
    const width=document.documentElement.clientWidth||window.innerWidth;
    const height=document.documentElement.clientHeight||window.innerHeight;
    dialog.style.left=Math.max(0,Math.min(left,width-rect.width))+'px';
    dialog.style.top=Math.max(0,Math.min(top,height-rect.height))+'px';
    dialog.style.margin='0';dialog.style.right='auto';dialog.style.bottom='auto';
    moved=true;
  }
  function endSettingsDrag(event){
    if(!drag||(event&&event.pointerId!==drag.id))return;
    const id=drag.id;drag=null;heading.classList.remove('dragging');
    if(heading.hasPointerCapture?.(id))heading.releasePointerCapture(id);
  }
  heading.addEventListener('pointerdown',event=>{
    if(event.button!==0||event.target.closest('button,a,input,select,textarea')||drag)return;
    const rect=dialog.getBoundingClientRect();
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,left:rect.left,top:rect.top};
    heading.setPointerCapture?.(event.pointerId);heading.classList.add('dragging');
    event.preventDefault();
  });
  window.addEventListener('pointermove',event=>{
    if(!drag||event.pointerId!==drag.id)return;
    placeSettings(drag.left+event.clientX-drag.x,drag.top+event.clientY-drag.y);
    event.preventDefault();
  });
  window.addEventListener('pointerup',endSettingsDrag);
  window.addEventListener('pointercancel',endSettingsDrag);
  heading.addEventListener('lostpointercapture',endSettingsDrag);
  dialog.addEventListener('close',()=>endSettingsDrag());
  function keepSettingsVisible(){
    if(dialog.open&&moved){const rect=dialog.getBoundingClientRect();placeSettings(rect.left,rect.top);}
  }
  window.addEventListener('resize',()=>{endSettingsDrag();keepSettingsVisible();});
  el(openId).onclick=()=>{for(const other of document.querySelectorAll('.conversation-settings[open]'))if(other!==dialog)other.close();dialog.showModal();keepSettingsVisible();};
  el(closeId).onclick=()=>dialog.close();
  }
  setupSettingsDialog(el('conversationSettings'),'openSettings','closeSettings');
  setupSettingsDialog(el('avatarSettings'),'openAvatarSettings','closeAvatarSettings');
  function toggleListening(value){
    const control=el('continuousListen');
    if(control.disabled&&value)return;
    if(control.checked===value)return;
    control.checked=value;control.dispatchEvent(new Event('change',{bubbles:true}));refresh();
  }
  el('startConversation').onclick=()=>toggleListening(!el('continuousListen').checked);
  el('stopConversation').onclick=()=>{
    toggleListening(false);
    el('musicStop').click();
    window.dispatchEvent(new CustomEvent('hlas:speech-stop'));
    window.dispatchEvent(new CustomEvent('hlas:interrupt'));
  };
  el('question').addEventListener('keydown',event=>{
    if(event.ctrlKey&&event.key==='Enter'&&!el('sendQuestion').disabled){event.preventDefault();el('sendQuestion').click();}
  });
  let chatBusy=false,speechBusy=false;
  function refresh(){
    const listening=el('continuousListen').checked,playing=!player.paused&&!player.ended;
    const listenerText=window.HlasI18n?.sourceText(el('listenStatus'))||el('listenStatus').textContent;
    const recognizing=listening&&listenerText.includes('Recognizing');
    const capturing=listening&&listenerText.includes('Speech detected');
    el('startConversation').textContent=listening?'Turn listening off':'Turn listening on';
    el('startConversation').classList.toggle('secondary',!listening);
    el('startConversation').setAttribute('aria-pressed',String(listening));
    el('startConversation').disabled=el('continuousListen').disabled;
    el('companionPhase').textContent=playing?'Speaking':chatBusy&&(window.HlasI18n?.sourceText(el('chatStatus'))||el('chatStatus').textContent).includes('Searching the web')?'Searching the web':speechBusy?'Preparing speech':chatBusy?'Thinking':recognizing?'Transcribing':capturing?'Listening':listening?'Waiting for address':'Ready';
    const source=id=>window.HlasI18n?.sourceText(el(id))||el(id).textContent;
    const details=[listenerText,source('chatStatus')];
    if(speechBusy||playing||el('speechStatus').classList.contains('error'))details.push(source('speechStatus'));
    el('companionDetail').textContent=[...new Set(details.filter(Boolean))].join(' · ');
    el('companionWake').textContent=`Start: “${el('wakePhrase').value.trim()} ${el('assistantAddress').value.trim()}” · stop: “${el('stopPhrase').value.trim()} ${el('assistantAddress').value.trim()}”`;
  }
  window.addEventListener('hlas:chat-state',event=>{chatBusy=event.detail.busy;refresh();});
  window.addEventListener('hlas:speech-state',event=>{speechBusy=event.detail.busy;refresh();});
  window.addEventListener('hlas:listener-start',refresh);window.addEventListener('hlas:listener-stop',refresh);
  const observer=new MutationObserver(refresh);
  for(const id of ['listenStatus','speechStatus','chatStatus'])observer.observe(el(id),{childList:true,characterData:true,subtree:true});
  observer.observe(el('continuousListen'),{attributes:true,attributeFilter:['disabled']});
  for(const id of ['assistantAddress','wakePhrase','stopPhrase'])el(id).addEventListener('input',refresh);
  refresh();
})();
