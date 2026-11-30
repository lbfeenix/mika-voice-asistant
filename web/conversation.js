(() => {
  'use strict';
  document.title = 'Mika - conversation';
  const el = (id) => document.getElementById(id),
    main = document.querySelector('main');
  // Chat and avatar stay expanded on the conversation page.
  for (const selector of ['.conversation', '.avatar-panel']) {
    const panel = document.querySelector(selector),
      section = document.createElement('section');
    for (const attribute of panel.attributes)
      if (attribute.name !== 'open') section.setAttribute(attribute.name, attribute.value);
    section.classList.remove('settings-panel');
    panel.querySelector(':scope > summary').remove();
    section.append(...panel.childNodes);
    panel.replaceWith(section);
  }
  const shell = document.createElement('div');
  shell.className = 'companion-shell';
  shell.innerHTML = `
    <header class="companion-header"><a class="brand" href="/"><strong class="brand-name">Test</strong><span aria-hidden="true"> / </span><span id="companionPhase" role="status" aria-live="polite" data-i18n-ignore></span><span id="companionTooltip" class="header-status-tooltip" role="tooltip" data-i18n-ignore></span></a><nav class="page-nav companion-actions" aria-label="Conversation controls"><button id="startConversation" class="header-icon" aria-label="Turn listening on"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/><path class="microphone-slash" d="m3 3 18 18"/></svg></button><button id="stopConversation" class="secondary header-icon" title="Stop all" aria-label="Stop all"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/></svg></button><button id="openSettings" class="secondary header-icon" title="Settings" aria-label="Settings"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 3-.5 2a8 8 0 0 0-2 1.2l-2-.6-2 3.4L4 10.5a8 8 0 0 0 0 3l-1.5 1.5 2 3.4 2-.6a8 8 0 0 0 2 1.2l.5 2h6l.5-2a8 8 0 0 0 2-1.2l2 .6 2-3.4-1.5-1.5a8 8 0 0 0 0-3L21.5 9l-2-3.4-2 .6a8 8 0 0 0-2-1.2L15 3Z"/><circle cx="12" cy="12" r="3"/></svg></button></nav></header>
    <p id="conversationMusicStatus" class="hint music-toolbar-status" role="status" aria-live="polite" data-i18n-ignore hidden></p>
    <div class="companion-grid"><div id="companionVisual" class="companion-visual"></div><div id="companionChat" class="companion-chat"></div></div>
    <dialog id="conversationSettings" class="conversation-settings"><div class="settings-heading" data-dialog-handle title="Drag the header to move this window"><div><h2>Settings</h2><p class="hint">Use one tab for voice mode. Settings are loaded when each screen is opened.</p></div><button id="closeSettings" class="secondary">Close</button></div><div id="sharedSettings"></div></dialog>`;
  main.append(shell);
  const microphoneButton = el('startConversation');
  microphoneButton.classList.add('microphone-indicator');
  microphoneButton.setAttribute('data-i18n-ignore', '');
  microphoneButton.setAttribute('aria-describedby', 'microphoneTooltip');
  microphoneButton.insertAdjacentHTML(
    'beforeend',
    '<span class="microphone-warning" aria-hidden="true">!</span>',
  );
  microphoneButton.insertAdjacentHTML(
    'beforeend',
    '<span id="microphoneCountdown" class="microphone-countdown" aria-hidden="true" hidden></span><span id="microphoneTooltip" class="microphone-tooltip" role="tooltip"></span>',
  );
  microphoneButton.insertAdjacentHTML(
    'afterend',
    `<button id="toggleMikaSound" type="button" class="secondary header-icon" data-state="preparing" data-i18n-ignore aria-label="Preparing the voice" aria-pressed="false">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M3 9h4l5-4v14l-5-4H3z"/>
        <path class="speaker-waves" d="M16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>
        <path class="speaker-slash" d="m3 3 18 18"/>
      </svg>
    </button>`,
  );
  const brand = shell.querySelector('.brand');
  const audioButton = document.createElement('button');
  audioButton.id = 'enableSpeechAudio';
  audioButton.className = 'secondary';
  audioButton.hidden = true;
  audioButton.onclick = () => window.HlasAudioStream?.unlock();
  shell.querySelector('.companion-actions').prepend(audioButton);
  brand.setAttribute('aria-describedby', 'companionTooltip');
  window.HlasSettings?.updateBrand();
  const drawer = el('sharedSettings');
  drawer.append(el('settingsStatus'));
  const applicationSettings = document.createElement('details');
  applicationSettings.id = 'applicationSettings';
  applicationSettings.className = 'card settings-panel';
  applicationSettings.innerHTML = '<summary>Application settings</summary>';
  for (const id of ['appearanceSettings', 'languageSettings']) {
    const panel = el(id);
    const summary = panel.querySelector(':scope > summary');
    const bubble = document.createElement('fieldset');
    const legend = document.createElement('legend');
    bubble.id = id;
    bubble.className = 'form-fieldset';
    bubble.setAttribute('aria-labelledby', summary.id);
    legend.id = summary.id;
    legend.append(...summary.childNodes);
    summary.remove();
    bubble.append(legend, ...panel.childNodes);
    applicationSettings.append(bubble);
    panel.remove();
  }
  drawer.append(
    applicationSettings,
    el('resourceSettings'),
    el('componentPanel'),
    el('cameraSettings'),
  );
  const mic = el('microphoneSettings');
  mic.append(
    document.querySelector('.listen-panel'),
    el('microphoneProcessingFields'),
    el('recordingTest'),
  );
  drawer.append(mic);
  const recognition = el('recognitionSettings');
  const comparison = el('recognitionComparison');
  recognition.append(comparison);
  const music = el('musicPanel');
  music.classList.add('settings-section');
  drawer.append(music);
  drawer.append(recognition, el('connectionSettings'), el('integrationsSettings'));
  el('chatgptSettings').append(document.querySelector('.manage-usage'));
  drawer.append(el('conversationMemory'), el('profileSettings'), el('assistantSettings'));
  drawer.append(
    el('speechSettings'),
    el('vocalReactionSettings'),
    el('reactionSettings'),
    el('stateSettings'),
    el('reminderSettings'),
    el('remarksSettings'),
  );
  const avatarControls = document.querySelector('.avatar-controls');
  const avatarSection = document.createElement('details'),
    animationSection = document.createElement('details');
  avatarSection.id = 'avatarSettingsSection';
  avatarSection.className = 'settings-panel settings-disclosure';
  animationSection.id = 'animationSettingsSection';
  animationSection.className = 'settings-panel settings-disclosure';
  avatarSection.innerHTML = '<summary>Avatar and its display</summary>';
  animationSection.innerHTML = '<summary>Animations</summary><div class="avatar-controls"></div>';
  const animationControls = animationSection.querySelector('.avatar-controls');
  animationControls.append(
    el('avatarMotionSettings'),
    el('emojiMappingEditor'),
    el('musicAvatarSettings'),
    el('avatarAnimationLibrary'),
  );
  el('avatarView').after(animationControls.querySelector('#avatarResetPosition'));
  avatarSection.append(el('avatarEnabled').closest('label'), avatarControls, el('displaySettings'));
  drawer.append(avatarSection, animationSection);
  const settingsSections = [...drawer.querySelectorAll(':scope > details')];
  const settingsTabs = document.createElement('div'),
    settingsContent = document.createElement('div');
  settingsTabs.className = 'settings-tabs';
  settingsTabs.setAttribute('role', 'tablist');
  settingsTabs.setAttribute('aria-label', 'Settings');
  settingsTabs.setAttribute('aria-orientation', 'vertical');
  settingsContent.className = 'settings-content';
  settingsContent.append(...settingsSections);
  drawer.append(settingsTabs, settingsContent);
  const tabs = [];
  function selectSettingsTab(index) {
    for (const [position, section] of settingsSections.entries()) {
      const selected = position === index;
      tabs[position].setAttribute('aria-selected', String(selected));
      tabs[position].tabIndex = selected ? 0 : -1;
      section.hidden = !selected;
      // Keep the native open state for section refresh and polling listeners.
      section.open = selected;
    }
    settingsContent.scrollTop = 0;
    window.dispatchEvent(new CustomEvent('hlas:settings-visibility'));
  }
  for (const [index, section] of settingsSections.entries()) {
    const summary = section.querySelector(':scope > summary'),
      heading = document.createElement('h3'),
      tab = document.createElement('button'),
      label = summary.cloneNode(true);
    label.querySelectorAll('.badge').forEach((badge) => badge.remove());
    tab.textContent = label.textContent.trim();
    tab.type = 'button';
    tab.className = 'secondary settings-tab';
    tab.id = `settingsTab${index}`;
    tab.setAttribute('role', 'tab');
    if (!section.id) section.id = `settingsPanel${index}`;
    tab.setAttribute('aria-controls', section.id);
    section.classList.add('settings-tab-panel');
    section.setAttribute('role', 'tabpanel');
    section.setAttribute('aria-labelledby', tab.id);
    section.tabIndex = 0;
    heading.className = 'settings-tab-heading';
    if (summary.id) {
      heading.id = summary.id;
      summary.removeAttribute('id');
    }
    heading.append(...summary.childNodes);
    summary.hidden = true;
    summary.after(heading);
    tabs.push(tab);
    settingsTabs.append(tab);
    tab.addEventListener('click', () => selectSettingsTab(index));
    tab.addEventListener('keydown', (event) => {
      let next;
      if (event.key === 'ArrowDown') next = (index + 1) % tabs.length;
      else if (event.key === 'ArrowUp') next = (index + tabs.length - 1) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      else return;
      event.preventDefault();
      selectSettingsTab(next);
      tabs[next].focus();
    });
  }
  selectSettingsTab(0);
  el('companionVisual').append(document.querySelector('.avatar-panel'));
  // Keep controller outputs connected without presenting duplicate status blocks.
  const statusSources = document.createElement('div');
  statusSources.id = 'conversationStatusSources';
  statusSources.hidden = true;
  statusSources.append(
    el('avatarState'),
    el('resourceBanner'),
    el('conversationMusicStatus'),
    el('voiceReadiness'),
  );
  shell.append(statusSources);
  const chatToggle = document.createElement('button');
  chatToggle.id = 'toggleChat';
  chatToggle.type = 'button';
  chatToggle.className = 'header-icon';
  chatToggle.innerHTML =
    '<svg class="chat-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z"/><g fill="currentColor" stroke="none"><circle cx="8.5" cy="11.5" r="1"/><circle cx="12.5" cy="11.5" r="1"/><circle cx="16.5" cy="11.5" r="1"/></g></svg>';
  chatToggle.setAttribute('aria-label', 'Hide chat');
  chatToggle.title = 'Hide chat';
  chatToggle.setAttribute('aria-controls', 'companionChat');
  chatToggle.setAttribute('aria-expanded', 'true');
  chatToggle.setAttribute('aria-pressed', 'true');
  el('openSettings').before(chatToggle);
  let scrollBeforeHide = 0;
  function setChatVisible(visible) {
    const hidden = !visible;
    el('companionChat').hidden = hidden;
    el('companionVisual').closest('.companion-grid').classList.toggle('chat-hidden', hidden);
    if (hidden) scrollBeforeHide = window.scrollY;
    document.body.classList.toggle('avatar-focus', hidden);
    const label = hidden ? 'Show chat' : 'Hide chat';
    chatToggle.setAttribute('aria-label', label);
    chatToggle.title = label;
    chatToggle.classList.toggle('secondary', hidden);
    chatToggle.setAttribute('aria-expanded', String(!hidden));
    chatToggle.setAttribute('aria-pressed', String(!hidden));
    if (hidden && window.scrollY) window.scrollTo(0, 0);
    else if (!hidden && scrollBeforeHide) window.scrollTo(0, scrollBeforeHide);
  }
  setChatVisible(window.HlasSettings?.get?.('chatVisible') !== false);
  chatToggle.onclick = () => {
    const visible = el('companionChat').hidden;
    setChatVisible(visible);
    window.HlasSettings?.setChatVisible?.(visible);
  };
  el('companionChat').append(document.querySelector('.conversation'));
  const chat = document.querySelector('.conversation');
  chat.querySelector('.section-title').hidden = true;
  const player = el('speechPlayer');
  el('chatStatus').hidden = true;
  const audioHome = document.createElement('div');
  el('speechSettings').append(audioHome);
  const audioPanel = document.createElement('div');
  audioPanel.className = 'answer-audio';
  audioPanel.hidden = true;
  audioPanel.append(player, el('downloadSpeech'));
  audioHome.append(audioPanel);
  let audioKey = null;
  function attachAudio() {
    const messages = [...el('chatMessages').querySelectorAll('.chat-message.assistant')];
    for (const article of messages) {
      if (!article.querySelector('.answer-replay')) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'text-button answer-replay';
        button.textContent = 'Play response';
        button.onclick = () =>
          window.dispatchEvent(
            new CustomEvent('hlas:read-answer', {
              detail: { messageKey: article.dataset.messageKey, text: article._answerText },
            }),
          );
        const actions = article.querySelector('.chat-message-actions');
        if (actions) actions.prepend(button);
        else article.append(button);
      }
      article.querySelector('.answer-replay').disabled = el('speechEnabled').checked === false;
    }
    const target = messages.find((article) => article.dataset.messageKey === audioKey);
    if (target && audioPanel.parentElement !== target) target.append(audioPanel);
    else if (!target && audioPanel.parentElement !== audioHome) audioHome.append(audioPanel);
  }
  window.HlasConversationAudio = {
    renderMessages(holder, nodes) {
      const old = audioPanel.closest('.chat-message');
      const replacement =
        old &&
        nodes.find(
          (node) =>
            node.dataset?.messageKey === old.dataset.messageKey &&
            node.classList.contains('assistant'),
        );
      if (!replacement) {
        audioHome.append(audioPanel);
        holder.replaceChildren(...nodes);
        return;
      }
      // Keep the actual audio element and its ancestor connected during polling
      // and Markdown changes; detaching a playing <audio> can pause playback.
      for (const child of [...old.children]) if (child !== audioPanel) child.remove();
      for (const child of [...replacement.children]) old.insertBefore(child, audioPanel);
      old.className = replacement.className;
      old._answerText = replacement._answerText;
      let before = true;
      for (const child of [...holder.children]) if (child !== old) child.remove();
      for (const node of nodes) {
        if (node === replacement) {
          before = false;
          continue;
        }
        if (before) holder.insertBefore(node, old);
        else holder.append(node);
      }
    },
  };
  window.addEventListener('hlas:chat-view', attachAudio);
  el('speechEnabled').addEventListener('change', attachAudio);
  window.addEventListener('hlas:speech-target', (event) => {
    audioKey = event.detail.messageKey;
    audioPanel.hidden = event.detail.active === false;
    attachAudio();
  });
  el('autoSendSTT').closest('label').lastChild.textContent = ' Automatically send voice questions';
  const welcome = el('planWelcome');
  const photoCamera = el('cameraPhotoDialog');
  main.replaceChildren(shell, welcome);
  if (photoCamera) main.append(photoCamera);
  const settingsDialog = el('conversationSettings');
  const settingsVisibilityChanged = () =>
    window.dispatchEvent(new CustomEvent('hlas:settings-visibility'));
  settingsDialog.addEventListener('close', settingsVisibilityChanged);
  el('openSettings').onclick = () => {
    settingsDialog.setAttribute('open', '');
    settingsVisibilityChanged();
  };
  el('closeSettings').onclick = () => settingsDialog.close();
  function toggleListening(value) {
    const control = el('continuousListen');
    if (control.disabled && value) return;
    if (control.checked === value) return;
    control.checked = value;
    control.dispatchEvent(new Event('change', { bubbles: true }));
    refresh();
  }
  el('startConversation').onclick = () => toggleListening(!el('continuousListen').checked);
  el('stopConversation').onclick = () => {
    toggleListening(false);
    window.dispatchEvent(new CustomEvent('hlas:stop-all'));
    window.dispatchEvent(new CustomEvent('hlas:speech-stop'));
    window.dispatchEvent(new CustomEvent('hlas:interrupt'));
  };
  el('question').addEventListener('keydown', (event) => {
    if (event.ctrlKey && event.key === 'Enter' && !el('sendQuestion').disabled) {
      event.preventDefault();
      el('sendQuestion').click();
    }
  });
  let chatBusy = false,
    speechBusy = false,
    audioBlocked = false,
    microphone = { state: 'off', text: '' };
  const t = (text) => window.HlasI18n?.t(text) || text;
  const source = (id) => window.HlasI18n?.sourceText(el(id)) || el(id).textContent;
  function refresh() {
    if (!shell.isConnected) return;
    const listening = el('continuousListen').checked;
    const playing = !player.paused && !player.ended;
    audioButton.hidden = !audioBlocked;
    audioButton.textContent = t('Enable audio');
    microphoneButton.classList.toggle('secondary', !listening);
    microphoneButton.setAttribute('aria-pressed', String(listening));
    microphoneButton.setAttribute(
      'aria-label',
      t(listening ? 'Turn listening off' : 'Turn listening on'),
    );
    microphoneButton.disabled = el('continuousListen').disabled;
    const failed = ['avatarStatus', 'chatStatus', 'listenStatus', 'speechStatus'].filter(
      (id) => el(id).classList.contains('error') && source(id),
    );
    const errors = failed.map(source);
    const avatarLoading = /^Loading (avatar model|local model)…$/.test(source('avatarStatus'));
    const readiness = el('voiceReadiness');
    const resource = el('resourceBanner');
    const music = el('conversationMusicStatus');
    const active = playing || speechBusy || chatBusy;
    let phase = listening ? 'Listening is on' : 'Voice listening is off';
    if (microphone.state === 'recording' || microphone.state === 'warning') phase = 'Listening';
    if (microphone.state === 'transcribing') phase = 'Transcribing';
    if (microphone.state === 'connecting') phase = 'Connecting microphone';
    if (audioBlocked) phase = 'Audio needs a click';
    else if (playing) phase = 'Speaking';
    else if (speechBusy) phase = 'Preparing speech';
    else if (chatBusy)
      phase = source('chatStatus').includes('Searching the web') ? 'Searching the web' : 'Thinking';
    else if (window.HlasResources?.active) phase = 'Resource saving is active';
    else if (
      errors.length ||
      music.classList.contains('error') ||
      resource.classList.contains('error') ||
      readiness.classList.contains('error')
    )
      phase = errors.length
        ? {
            avatarStatus: 'Avatar is unavailable',
            chatStatus: 'Reply failed',
            listenStatus: 'Microphone error',
            speechStatus: 'Voice unavailable',
          }[failed[0]]
        : music.classList.contains('error')
          ? 'Music input unavailable'
          : resource.classList.contains('error')
            ? 'Resource monitoring is unavailable.'
            : readiness.dataset.summary;
    else if (!readiness.hidden) phase = readiness.dataset.summary;
    else if (['error', 'limit', 'unavailable'].includes(microphone.state))
      phase =
        microphone.state === 'unavailable'
          ? 'Microphone unavailable'
          : microphone.state === 'limit'
            ? 'Recording limit reached'
            : 'Microphone error';
    else if (avatarLoading) phase = 'Loading avatar…';
    else if (!music.hidden && music.textContent) phase = music.textContent;
    const details = [...errors];
    if (avatarLoading) details.push(source('avatarStatus'));
    if (!resource.hidden) details.push(source('resourceBanner'));
    if (!readiness.hidden) details.push(readiness.textContent);
    if (microphone.text) details.push(microphone.text);
    if (active) details.push(source('chatStatus'));
    if (speechBusy || playing) details.push(source('speechStatus'));
    if (!music.hidden) details.push(music.textContent);
    const text = t(phase || 'Ready');
    if (el('companionPhase').textContent !== text) el('companionPhase').textContent = text;
    const tooltip = [...new Set(details.filter(Boolean).map(t))].join(' · ') || text;
    if (el('companionTooltip').textContent !== tooltip)
      el('companionTooltip').textContent = tooltip;
    brand.classList.toggle(
      'status-error',
      errors.length > 0 ||
        music.classList.contains('error') ||
        resource.classList.contains('error') ||
        readiness.classList.contains('error') ||
        ['error', 'limit', 'unavailable'].includes(microphone.state),
    );
  }
  window.addEventListener('hlas:microphone-indication', (event) => {
    microphone = event.detail;
    refresh();
  });
  window.addEventListener('hlas:chat-state', (event) => {
    chatBusy = event.detail.busy;
    refresh();
  });
  window.addEventListener('hlas:speech-state', (event) => {
    speechBusy = event.detail.busy;
    audioBlocked = !!event.detail.blocked;
    refresh();
  });
  window.addEventListener('hlas:ui-language', refresh);
  window.addEventListener('hlas:listener-start', refresh);
  window.addEventListener('hlas:listener-stop', refresh);
  const observer = new MutationObserver(refresh);
  for (const id of [
    'avatarStatus',
    'chatStatus',
    'conversationMusicStatus',
    'listenStatus',
    'resourceBanner',
    'speechStatus',
    'voiceReadiness',
  ])
    observer.observe(el(id), {
      childList: true,
      characterData: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'hidden', 'data-summary'],
    });
  observer.observe(el('continuousListen'), { attributes: true, attributeFilter: ['disabled'] });
  el('continuousListen').addEventListener('change', refresh);
  window.addEventListener('hlas:resource-state', refresh);
  window.addEventListener('pagehide', () => observer.disconnect());
  for (const name of ['ended', 'pause', 'playing']) player.addEventListener(name, refresh);
  refresh();
})();
