(() => {
  'use strict';
  const el = (id) => document.getElementById(id);
  const shell = document.querySelector('.companion-shell');
  const microphoneButton = el('startConversation');
  const brand = shell.querySelector('.brand');
  const audioButton = el('enableSpeechAudio');
  audioButton.onclick = () => {
    window.HlasAudioStream?.unlock();
    window.HlasSpeech?.resumePlayback?.();
  };

  const drawer = el('sharedSettings');
  const settingsTabs = drawer.querySelector('.settings-tabs');
  const settingsContent = drawer.querySelector('.settings-content');
  const settingsSections = [...settingsContent.children];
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
      heading = document
        .getElementById('conversationSettingsTabHeadingTemplate')
        .content.firstElementChild.cloneNode(true),
      tab = document
        .getElementById('conversationTabTemplate')
        .content.firstElementChild.cloneNode(true),
      label = summary.cloneNode(true);
    label.querySelectorAll('.badge').forEach((badge) => badge.remove());
    tab.textContent = label.textContent.trim();

    tab.id = `settingsTab${index}`;
    tab.setAttribute('role', 'tab');
    if (!section.id) section.id = `settingsPanel${index}`;
    tab.setAttribute('aria-controls', section.id);
    section.classList.add('settings-tab-panel');
    section.setAttribute('role', 'tabpanel');
    section.setAttribute('aria-labelledby', tab.id);
    section.tabIndex = 0;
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
  const chatToggle = el('toggleChat');
  const chatPanel = el('companionChat'),
    toolsPanel = el('companionTools'),
    grid = shell.querySelector('.companion-grid');
  let scrollBeforeHide = 0;
  function setSidePanelsVisible(visible) {
    const hidden = !visible;
    if (hidden) scrollBeforeHide = window.scrollY;
    chatPanel.hidden = hidden;
    toolsPanel.hidden = hidden;
    grid.classList.toggle('side-panels-hidden', hidden);
    document.body.classList.toggle('avatar-focus', hidden);
    const label = hidden ? 'Show side panels' : 'Hide side panels';
    chatToggle.setAttribute('aria-label', label);
    chatToggle.title = label;
    chatToggle.classList.toggle('secondary', hidden);
    chatToggle.setAttribute('aria-expanded', String(!hidden));
    chatToggle.setAttribute('aria-pressed', String(!hidden));
    window.dispatchEvent(new Event('hlas:side-panels'));
    if (scrollBeforeHide) window.scrollTo(0, hidden ? 0 : scrollBeforeHide);
  }
  setSidePanelsVisible(window.HlasSettings?.get?.('chatVisible') !== false);
  chatToggle.onclick = () => {
    const visible = chatPanel.hidden;
    setSidePanelsVisible(visible);
    window.HlasSettings?.setChatVisible?.(visible);
  };
  window.HlasConversationView = {
    openSettings,
    async focusQuestion() {
      if (window.HlasDesktop?.companion) await window.HlasDesktop.showWindow();
      if (chatPanel.hidden) setSidePanelsVisible(true);
      const tab = el('conversationTab');
      if (el('conversationPanel').hidden) tab.click();
      const question = el('question');
      (question.disabled ? tab : question).focus();
    },
  };
  const player = el('speechPlayer');
  const audioHome = el('answerAudioHome');
  const audioPanel = audioHome.querySelector('.answer-audio');
  const replayTemplate = el('answerReplayTemplate');
  let audioKey = null;
  function attachAudio() {
    const messages = [...el('chatMessages').querySelectorAll('.chat-message.assistant')];
    for (const article of messages) {
      if (!article.querySelector('.answer-replay')) {
        const button = replayTemplate.content.firstElementChild.cloneNode(true);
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
  const settingsDialog = el('conversationSettings');
  const settingsVisibilityChanged = () =>
    window.dispatchEvent(new CustomEvent('hlas:settings-visibility'));
  settingsDialog.addEventListener('close', settingsVisibilityChanged);
  function openSettings(opener, sectionId) {
    window.HlasDialogs.show(settingsDialog, opener);
    const index = settingsSections.findIndex((section) => section.id === sectionId);
    if (index >= 0) selectSettingsTab(index);
    else settingsVisibilityChanged();
  }
  el('openSettings').onclick = ({ currentTarget }) => {
    if (window.HlasDialogs.closeFrom(settingsDialog, currentTarget)) return;
    openSettings(currentTarget);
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
    const avatarLoading =
      !el('avatarStatus').hidden &&
      /^Loading (avatar model|local model)…$/.test(source('avatarStatus'));
    const readiness = el('voiceReadiness');
    const resource = el('resourceBanner');
    const music = el('conversationMusicStatus');
    const active = playing || speechBusy || chatBusy;
    let phase = listening ? 'Listening is on' : 'Voice listening is off';
    if (microphone.waitingForSilence) phase = 'Waiting for quiet';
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
