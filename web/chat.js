(() => {
  'use strict';
  function buildChatRequest({
    question,
    conversationId,
    model,
    webSearch,
    location,
    clock,
    attachments = [],
    reference,
    searchingMemory = false,
    visualContext,
    localEventIds = [],
  }) {
    return {
      question: question.trim(),
      ...(model ? model : { local_only: true }),
      web_search: model?.provider === 'chatgpt' && webSearch,
      ...(searchingMemory ? { search_saved_memory: true } : {}),
      location,
      conversation_id: reference?.conversation ?? conversationId,
      ...(reference ? { reference_message_id: reference.id } : {}),
      attachments,
      client_clock: clock,
      visual_context: visualContext,
      local_event_ids: localEventIds,
    };
  }

  if (typeof window === 'undefined') {
    module.exports = buildChatRequest;
    return;
  }

  const el = (id) => document.getElementById(id);
  let csrf = '',
    connection = {},
    sending = false,
    resettingChat = false,
    changingAccount = false,
    loadingModels = false;
  let latestTranscript = '',
    loadedFor = null,
    renderKey = '',
    authFingerprint = '',
    summaryUpdatedAt = null;
  let chat = { phase: 'idle', history: [], question: '', text: '' };
  const failedReplies = new Map();
  let messageReference = null,
    lastMessageReference = null;
  let ollamaModels = [];
  const cloudWarning =
    'Cloud models receive your question and relevant context from this conversation, including messages written with a local model.';
  const localOnlyMessage = 'The language model is disabled. Only local commands are available.';
  const onlineAllowed = () => {
    const access = window.HlasSettings?.get?.('onlineAccess');
    const age = window.HlasSettings?.get?.('profileAgeGroup');
    return (!access || access === 'adult') && (!age || ['auto', '18plus'].includes(age));
  };
  const llmEnabled = () => el('llmEnabled')?.checked !== false;
  const provider = () => (el('llmProvider')?.value === 'ollama' ? 'ollama' : 'chatgpt');
  const modelPicker = () => el(provider() === 'ollama' ? 'ollamaModel' : 'chatModel');
  const ollamaModel = () => ollamaModels.find((model) => model.id === el('ollamaModel')?.value);
  const cloudModel = () => provider() === 'chatgpt' || !!ollamaModel()?.cloud;
  const supportsTools = () => provider() === 'chatgpt' || !!ollamaModel()?.tools;
  const requestModel = () => ({
    model: modelPicker().value,
    provider: provider(),
  });
  const confirmCloud = () => window.confirm(window.HlasI18n?.t(cloudWarning) || cloudWarning);
  const modelKey = () =>
    provider() === 'ollama' ? 'ollama' : connection.active + ':' + connection.revision;
  const canLoadModels = () =>
    llmEnabled() &&
    (provider() === 'ollama' ||
      (onlineAllowed() && connection.connected && connection.plan_enabled && !connection.pending));
  const modelReady = () =>
    canLoadModels() &&
    !loadingModels &&
    !changingAccount &&
    !!modelPicker().value &&
    (provider() === 'chatgpt' || (!!ollamaModel() && (!ollamaModel().cloud || onlineAllowed())));
  window.HlasLLM = {
    provider,
    requestModel,
    cloudModel,
    confirmCloud,
    vision: () => provider() === 'chatgpt' || !!ollamaModel()?.vision,
    ready: modelReady,
  };
  let messageHeaders = [],
    headerKey = '';
  let refreshing = false,
    pollTimer,
    lastQuestion = '',
    lastQuestionSource = 'manual';
  let updateRevision = '',
    updateController = null,
    disposed = false;
  let awaitingReply = false,
    awaitingTurn = null;
  let interruptionActive = false,
    interruptPromise = null,
    submissionVersion = 0;
  const seenTranscripts = new Set(),
    claimedActions = new Set();
  const messageHolder = el('chatMessages');
  let progressBubble = null;
  let scrollFrame = null,
    followLatest = true,
    lastScrollTop = 0;
  function scrollToLatest() {
    if (disposed || !followLatest || scrollFrame !== null) return;
    const scroll = () => {
      scrollFrame = null;
      if (disposed || !followLatest) return;
      // Streaming updates must reach the current bottom without restarting an animation.
      if (messageHolder.scrollTo)
        messageHolder.scrollTo({ top: messageHolder.scrollHeight, behavior: 'instant' });
      else messageHolder.scrollTop = messageHolder.scrollHeight;
      lastScrollTop = messageHolder.scrollTop;
    };
    if (window.requestAnimationFrame) scrollFrame = window.requestAnimationFrame(scroll);
    else scroll();
  }
  messageHolder.addEventListener('scroll', () => {
    const atBottom =
      messageHolder.scrollHeight - messageHolder.clientHeight - messageHolder.scrollTop <= 2;
    // Allow reading older messages, but keep following when layout grows below the viewport.
    if (atBottom) followLatest = true;
    else if (messageHolder.scrollTop < lastScrollTop) followLatest = false;
    lastScrollTop = messageHolder.scrollTop;
  });
  const messageResizeObserver = window.ResizeObserver
    ? new window.ResizeObserver(scrollToLatest)
    : null;
  function observeMessageSizes() {
    if (!messageResizeObserver) return;
    messageResizeObserver.disconnect();
    messageResizeObserver.observe(messageHolder);
    // The scroll container itself does not resize when its overflowing content grows.
    for (const node of messageHolder.children) messageResizeObserver.observe(node);
  }
  async function performLocalAction(pending) {
    if (claimedActions.has(pending.token)) return;
    claimedActions.add(pending.token);
    const valid = () =>
      llmEnabled() &&
      awaitingReply &&
      awaitingTurn === pending.turn &&
      chat.conversation_id === pending.conversation_id &&
      !interruptionActive;
    if (!valid()) return;
    const payload = {
      token: pending.token,
      turn: pending.turn,
      conversation_id: pending.conversation_id,
    };
    let claimed = false;
    try {
      const action = await api('/api/chat/local-action/claim', payload);
      claimed = true;
      if (action.event === 'development-draft') {
        if (!valid()) return;
        window.HlasDevelopmentTasks.draft(action.draft, action.agent);
      } else {
        await window.HlasReactions.execute(action.event_id, valid, {
          place: action.place,
          placeType: action.placeType,
          nearView: action.nearView,
          layers: action.layers,
          knowledgeKind: action.knowledgeKind,
          knowledgeId: action.knowledgeId,
        });
      }
      if (valid()) await api('/api/chat/local-action/complete', { ...payload, ok: true });
    } catch (error) {
      if (claimed && valid()) {
        try {
          await api('/api/chat/local-action/complete', {
            ...payload,
            ok: false,
            error: String(error.message).slice(0, 1000),
            kind: error.kind === 'rejection' ? 'rejection' : 'error',
          });
        } catch {}
      }
      if (valid()) message(error.message, true);
    } finally {
      refresh();
    }
  }
  let speechBusy = false,
    queueTimer = null;
  const voiceQueue = [];
  function queueView() {
    el('voiceQueueStatus').textContent = voiceQueue.length
      ? `Queued voice questions (${voiceQueue.length}): ${voiceQueue.map((item) => item.text).join(' · ')}`
      : '';
    el('clearVoiceQueue').hidden = !voiceQueue.length;
  }
  function clearVoiceQueue() {
    voiceQueue.length = 0;
    queueView();
  }
  function scheduleVoiceQueue() {
    if (!voiceQueue.length || queueTimer !== null) return;
    // Keep LLM requests sequential for context; playback has its own queue.
    queueTimer = setTimeout(() => {
      queueTimer = null;
      drainVoiceQueue();
    }, 0);
  }
  function drainVoiceQueue() {
    if (!voiceQueue.length) return;
    if (
      voiceQueue[0].conversation !== chat.conversation_id ||
      voiceQueue[0].account !== connection.active
    ) {
      clearVoiceQueue();
      return;
    }
    if (
      sending ||
      resettingChat ||
      interruptionActive ||
      changingAccount ||
      refreshing ||
      ['answering', 'cancelling'].includes(chat.phase)
    )
      return;
    if (
      (!el('autoSendSTT').checked && !voiceQueue[0].forceSend) ||
      el('question').value.trim() ||
      messageReference ||
      window.HlasAttachments?.hasFiles()
    )
      return;
    if (llmEnabled() && !modelReady() && !isBriefing(voiceQueue[0].text)) return;
    const item = voiceQueue.shift();
    queueView();
    el('question').value = item.text;
    controls();
    submitQuestion('listener', true);
  }

  function message(text, error = false) {
    el('chatStatus').textContent = text;
    el('chatStatus').className = error ? 'error' : '';
    const usage = el('chatgptUsageLimit');
    if (usage)
      usage.hidden = !(provider() === 'chatgpt' && /subscription limit reached/i.test(text));
  }
  function updateOllamaModelInfo() {
    const info = el('ollamaModelInfo');
    const model = ollamaModel();
    if (!info) return;
    info.hidden = provider() !== 'ollama' || !model;
    if (!model) return;
    const t = (text) => window.HlasI18n?.t(text) ?? text;
    const capabilityLabels = {
      completion: 'Text generation',
      tools: 'Tool calling',
      vision: 'Image input',
    };
    const size = Number.isFinite(model.size)
      ? new Intl.NumberFormat(window.HlasI18n?.locale || 'cs-CZ', {
          maximumFractionDigits: 1,
        }).format(model.size / 1_000_000_000) + ' GB'
      : t('unknown');
    const capabilities =
      model.capabilities
        ?.map((capability) =>
          Object.hasOwn(capabilityLabels, capability)
            ? t(capabilityLabels[capability])
            : capability,
        )
        .join(', ') || t('none');
    info.textContent = t('Selected model: size {0}, capabilities: {1}')
      .replace('{0}', size)
      .replace('{1}', () => capabilities);
  }
  el('ollamaModel')?.addEventListener('change', updateOllamaModelInfo);
  function localCommand(text, probe = false) {
    if (!text) return null;
    const event = new CustomEvent('hlas:text-command', {
      cancelable: true,
      detail: { text, probe },
    });
    window.dispatchEvent(event);
    return event.defaultPrevented ? event.detail : null;
  }
  function isBriefing(text) {
    return !window.HlasAttachments?.hasFiles() && window.HlasDailyBriefing?.matches(text);
  }
  function controls() {
    const pending =
      sending ||
      resettingChat ||
      interruptionActive ||
      ['answering', 'cancelling'].includes(chat.phase);
    const ollama = provider() === 'ollama';
    for (const [id, hidden] of [
      ['chatgptSettings', ollama],
      ['chatgptModelPicker', ollama],
      [
        'chatgptUsageNotice',
        ollama || !llmEnabled() || !connection.plan_enabled || !onlineAllowed(),
      ],
      ['ollamaModelPicker', !ollama],
      ['ollamaGpuSettings', !ollama],
      ['ollamaSettings', !ollama],
      ['ollamaWebSettings', !ollama],
      ['ollamaToolsWarning', !ollama || loadingModels || ollamaModel()?.tools !== false],
      ['cloudChatNotice', !llmEnabled() || !cloudModel()],
    ]) {
      if (el(id)) el(id).hidden = hidden;
    }
    const picker = el('llmProvider');
    if (picker)
      picker.disabled = !llmEnabled() || pending || loadingModels || changingAccount || !csrf;
    el('chatLogin').disabled = pending || changingAccount || !csrf;
    el('accountPicker').disabled = pending || changingAccount;
    el('chatLogout').hidden = !connection.connected;
    el('chatLogout').disabled = pending || changingAccount;
    el('cancelLogin').hidden = !connection.pending;
    el('cancelLogin').disabled = changingAccount;
    el('reloadModels').disabled =
      !csrf || !canLoadModels() || pending || loadingModels || changingAccount;
    modelPicker().disabled = el('reloadModels').disabled;
    el('newChat').disabled =
      pending ||
      changingAccount ||
      !(chat.history?.length || chat.saved_messages?.length || chat.question);
    el('chatMessageReference').hidden = !messageReference;
    el('chatMessageReferenceNumber').textContent = messageReference
      ? '#' + messageReference.id
      : '';
    el('chatMessageReferencePreview').textContent = messageReference?.preview || '';
    el('chatMessageReferenceCloud').hidden = !llmEnabled() || !cloudModel();
    el('clearChatMessageReference').disabled = sending;
    const searchMemory = el('searchSavedMemory');
    const searchingMemory = llmEnabled() && searchMemory.checked;
    const local =
      !searchingMemory && !messageReference && !!localCommand(el('question').value.trim(), true);
    const remember =
      !searchingMemory &&
      !messageReference &&
      window.HlasMemory?.isCommand(el('question').value) &&
      !window.HlasAttachments?.hasFiles();
    const briefing = !searchingMemory && !messageReference && isBriefing(el('question').value);
    const localOnly =
      !messageReference &&
      !llmEnabled() &&
      el('question').value.trim() &&
      !window.HlasAttachments?.hasFiles();
    el('sendQuestion').disabled = local
      ? sending || resettingChat || changingAccount
      : remember || briefing || localOnly
        ? pending || changingAccount
        : !modelReady() ||
          pending ||
          (!el('question').value.trim() && !window.HlasAttachments?.hasFiles());
    el('useTranscript').disabled = !latestTranscript || pending;
    el('question').disabled = sending || changingAccount;
    el('webSearch').disabled = !llmEnabled() || pending;
    searchMemory.disabled = !llmEnabled() || pending;
    el('browserLocation').disabled = pending;
    el('staticLocation').disabled = pending;
    window.HlasAttachments?.setBusy(pending);
    window.HlasAttachments?.updateModel?.();
    window.dispatchEvent(
      new CustomEvent('hlas:chat-state', {
        detail: {
          busy: pending,
          photoCommandPending:
            llmEnabled() &&
            pending &&
            !interruptionActive &&
            supportsTools() &&
            !!window.HlasSettings?.get?.('localCommandsLLM'),
          localCommand: chat.response_kind === 'local-event',
          ready: modelReady(),
        },
      }),
    );
    queueView();
    scheduleVoiceQueue();
  }
  async function api(path, data) {
    const response = await fetch(
      path,
      data === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Local-Token': csrf },
            body: JSON.stringify(data),
          },
    );
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || 'The request failed.');
    return payload;
  }
  const ollamaWebPath = '/api/ollama/web-search';
  let ollamaWebLoaded = false,
    ollamaWebSettings = {};
  function ollamaWebStatus(text) {
    el('ollamaWebStatus').textContent = text;
  }
  function ollamaWebBusy(busy) {
    for (const id of ['ollamaWebProvider', 'ddgsWebRegion', 'ollamaWebKey', 'ollamaWebSave'])
      el(id).disabled = busy;
    el('ollamaWebRemove').disabled = busy || !ollamaWebSettings.has_key;
  }
  function updateOllamaWebFields() {
    const provider = el('ollamaWebProvider').value;
    el('ddgsWebOptions').hidden = provider !== 'ddgs';
    el('ollamaWebOptions').hidden = provider !== 'ollama';
    el('ollamaWebRemove').hidden = !ollamaWebSettings.has_key;
  }
  function applyOllamaWebSettings(status, saved = false) {
    ollamaWebSettings = status;
    el('ollamaWebProvider').value = status.provider;
    el('ddgsWebRegion').value = status.region;
    const keyField = el('ollamaWebKey');
    keyField.value = '';
    keyField.placeholder = status.has_key ? '••••••••' : '';
    updateOllamaWebFields();
    ollamaWebStatus(saved ? 'Web search settings saved.' : '');
  }
  async function updateOllamaWebSettings(remove = false) {
    const field = el('ollamaWebKey');
    const provider = el('ollamaWebProvider').value;
    const region = el('ddgsWebRegion').value;
    const key = provider === 'ollama' ? field.value.trim() : '';
    const settings = remove
      ? {
          provider: ollamaWebSettings.provider === 'ollama' ? 'none' : ollamaWebSettings.provider,
          region: ollamaWebSettings.region,
          key: '',
        }
      : { provider, region, ...(key ? { key } : {}) };
    ollamaWebBusy(true);
    try {
      applyOllamaWebSettings(await api(ollamaWebPath, settings), true);
    } catch (error) {
      ollamaWebStatus(error.message);
    } finally {
      field.value = '';
      ollamaWebBusy(false);
    }
  }
  el('ollamaWebSave')?.addEventListener('click', () => updateOllamaWebSettings());
  el('ollamaWebRemove')?.addEventListener('click', () => updateOllamaWebSettings(true));
  el('ollamaWebProvider')?.addEventListener('change', updateOllamaWebFields);
  const researchPath = '/api/last30days';
  let researchLoaded = false;
  function applyResearchConnection(status) {
    el('last30daysHandle').value = status.handle;
    el('last30daysPassword').value = '';
    el('last30daysPassword').placeholder = status.connected ? '••••••••' : '';
    el('last30daysRemove').hidden = !status.connected;
    for (const id of [
      'last30daysHandle',
      'last30daysPassword',
      'last30daysSave',
      'last30daysRemove',
    ])
      el(id).disabled = false;
  }
  async function saveResearchConnection(remove = false) {
    const handle = el('last30daysHandle');
    const password = el('last30daysPassword');
    for (const id of [
      'last30daysHandle',
      'last30daysPassword',
      'last30daysSave',
      'last30daysRemove',
    ])
      el(id).disabled = true;
    try {
      const status = await api(researchPath, {
        handle: remove ? '' : handle.value,
        password: remove ? '' : password.value,
      });
      applyResearchConnection(status);
      el('last30daysStatus').textContent = remove ? 'Connection removed.' : 'Connection saved.';
    } catch (error) {
      el('last30daysStatus').textContent = error.message;
    } finally {
      password.value = '';
      for (const id of [
        'last30daysHandle',
        'last30daysPassword',
        'last30daysSave',
        'last30daysRemove',
      ])
        el(id).disabled = false;
    }
  }
  el('last30daysSave')?.addEventListener('click', () => saveResearchConnection());
  el('last30daysRemove')?.addEventListener('click', () => saveResearchConnection(true));
  function nameOrder() {
    const locale = document.documentElement?.lang || 'en';
    const options = { sensitivity: 'base', numeric: true };
    return window.HlasNameOrder?.(locale, options) ?? new Intl.Collator(locale, options).compare;
  }

  function renderConnection() {
    el('accountStatus').textContent = connection.connected
      ? `Connected: ${connection.email || 'ChatGPT account'}`
      : 'ChatGPT is not connected';
    el('accountNote').textContent =
      connection.message || 'Signing in uses the available limits of your ChatGPT subscription.';
    const picker = el('accountPicker');
    const selected = picker.value;
    const fingerprint = JSON.stringify([connection.accounts, connection.active]);
    if (fingerprint !== authFingerprint) {
      picker.replaceChildren(new Option('Connect another account / workspace', ''));
      const compare = nameOrder();
      [...(connection.accounts || [])]
        .sort((a, b) => compare(a.label, b.label))
        .forEach((account) => picker.add(new Option(account.label, account.id)));
      picker.value = connection.active || selected || '';
      authFingerprint = fingerprint;
    }
    if (
      llmEnabled() &&
      provider() === 'chatgpt' &&
      onlineAllowed() &&
      connection.needs_welcome &&
      !el('planWelcome').open
    )
      window.HlasDialogs.show(el('planWelcome'));
    controls();
  }
  async function models() {
    if (loadingModels || !llmEnabled()) return;
    const ollama = provider() === 'ollama',
      key = modelKey(),
      picker = modelPicker(),
      status = el('llmModelStatus');
    loadingModels = true;
    controls();
    const selected = picker.value;
    if (status) status.hidden = true;
    try {
      const data = await api(ollama ? '/api/chat/models?provider=ollama' : '/api/chat/models');
      if (!llmEnabled()) return;
      if (ollama) ollamaModels = data.models;
      const showLocation = ollama && data.models.some((item) => item.cloud);
      picker.replaceChildren();
      if (ollama) picker.add(new Option('Select an Ollama model', ''));
      const compare = nameOrder();
      [...data.models]
        .sort((a, b) => Number(!!a.cloud) - Number(!!b.cloud) || compare(a.name, b.name))
        .forEach((model) => {
          const name = showLocation ? (model.cloud ? '☁ ' : '🖥 ') + model.name : model.name;
          const option = new Option(name, model.id);
          if (showLocation) {
            const location = model.cloud ? 'Cloud model' : 'Local model';
            option.setAttribute(
              'aria-label',
              (window.HlasI18n?.t(location) || location) + ' ' + model.name,
            );
          }
          picker.add(option);
        });
      picker.value = data.models.some((model) => model.id === selected)
        ? selected
        : (ollama ? '' : data.models[0]?.id) || '';
      window.HlasSettings?.restoreSelect(picker.id || 'chatModel');
      updateOllamaModelInfo();
      if (status && ollama && !data.models.length) {
        status.textContent = 'Ollama has no installed conversation models.';
        status.hidden = false;
      }
      if (picker.value) message('Ready. Type or speak a question.');
      else if (ollama) message('Select an Ollama model');
    } catch (error) {
      if (!llmEnabled()) return;
      if (ollama) ollamaModels = [];
      picker.replaceChildren(new Option('Unable to load models', ''));
      if (status) {
        status.textContent = error.message;
        status.hidden = false;
      }
      message(error.message, true);
    } finally {
      loadedFor = llmEnabled() ? key : null;
      loadingModels = false;
      controls();
    }
  }
  function safeUrl(value) {
    try {
      const url = new URL(value);
      return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
        ? url.href
        : null;
    } catch {
      return null;
    }
  }
  function refreshMessageHeaders(force = false) {
    const userName = el('profileDisplayName')?.value.trim() || '',
      assistantName = el('assistantName')?.value.trim() || '';
    const locale =
      window.HlasI18n?.locale || (el('uiLanguage')?.value === 'en' ? 'en-US' : 'cs-CZ');
    const now = new Date(),
      day = (date) => [date.getFullYear(), date.getMonth(), date.getDate()].join('-');
    const key = JSON.stringify([
      userName,
      assistantName,
      locale,
      day(now),
      chat.db_turn || chat.turn,
      chat.first_token_seconds,
      chat.total_seconds,
    ]);
    if (!force && headerKey === key) return;
    headerKey = key;
    const translate = (text) => window.HlasI18n?.t(text) || text;
    for (const { node, role, partial, metadata } of messageHeaders) {
      const sender = node.querySelector('[data-chat-sender]');
      const stamp = node.querySelector('[data-chat-stamp]');
      const time = stamp.querySelector('time');
      const status = node.querySelector('[data-chat-status]');
      const details = node.querySelector('[data-chat-timing]');
      sender.textContent =
        role === 'user' ? userName || translate('YOU') : assistantName || 'ChatGPT';
      const date = metadata.created_at ? new Date(metadata.created_at) : null;
      stamp.hidden = !date || !Number.isFinite(date.getTime());
      if (!stamp.hidden) {
        time.dateTime = date.toISOString();
        const clock = date.toLocaleTimeString(locale, {
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        });
        time.textContent =
          day(date) === day(now)
            ? clock
            : date.toLocaleDateString(locale, {
                year: 'numeric',
                month: 'numeric',
                day: 'numeric',
              }) +
              ' ' +
              clock;
      }
      status.textContent =
        (partial ? ' · ' + translate('RESPONDING') : '') +
        (metadata.status && metadata.status !== 'complete' ? ' ' + translate('· INCOMPLETE') : '');
      const timing = [];
      if (
        role === 'assistant' &&
        String(metadata.turn_id || metadata.messageKey) === String(chat.db_turn || chat.turn)
      ) {
        if (chat.first_token_seconds != null)
          timing.push(translate(`First text: ${chat.first_token_seconds} s`));
        if (chat.total_seconds != null)
          timing.push(translate(`Complete response: ${chat.total_seconds} s`));
      }
      details.textContent = timing.join(' · ');
      details.hidden = timing.length === 0;
    }
  }
  function bubble(role, text, partial = false, sources = [], metadata = {}) {
    const copyText = text;
    if (role === 'assistant')
      text = text.replace(
        /^(`{3,})file:([^\r\n]+)\r?\n[\s\S]*?(?:^\1[ \t]*\r?$|$(?![\s\S]))/gm,
        (_match, _fence, name) =>
          partial ? `Preparing file: ${name.trim()}…` : `File: ${name.trim()}`,
      );
    const article = document
      .getElementById('chatMessageTemplate')
      .content.firstElementChild.cloneNode(true);
    article.classList.add(role);
    if (article.dataset)
      article.dataset.messageKey = String(metadata.turn_id || metadata.messageKey || '');
    article._answerText = text;
    const details = article.querySelector('[data-chat-header]');
    const content = article.querySelector('[data-chat-content]');
    const attachments = article.querySelector('[data-chat-attachments]');
    const sourceLinks = article.querySelector('[data-chat-sources]');
    const failure = article.querySelector('[data-chat-failure]');
    const copy = article.querySelector('[data-chat-copy]');
    messageHeaders.push({ node: details, role, partial, metadata });
    if (role === 'assistant' && window.HlasMarkdown) {
      window.HlasMarkdown.render(content, text, el('responseFormat').value);
    } else {
      // Plain user text and fallback if the optional renderer is unavailable.
      let offset = 0;
      for (const match of text.matchAll(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g)) {
        const url = safeUrl(match[2]);
        if (!url) continue;
        content.append(text.slice(offset, match.index));
        const link = document
          .getElementById('chatExternalLinkTemplate')
          .content.firstElementChild.cloneNode(true);
        link.textContent = match[1];
        link.href = url;
        content.append(link);
        offset = match.index + match[0].length;
      }
      if (offset) content.append(text.slice(offset));
      else content.textContent = text;
    }
    if (metadata.attachments?.length) {
      for (const file of metadata.attachments) {
        const link = document
          .getElementById('chatAttachmentLinkTemplate')
          .content.firstElementChild.cloneNode(true);
        link.href = '/api/chat/attachment?id=' + encodeURIComponent(file.id);
        link.textContent = (file.direction === 'output' ? '⬇ ' : '📎 ') + file.name;
        link.download = file.name;
        attachments.append(link);
      }
    } else attachments.remove();
    if (sources.length) {
      for (const source of sources) {
        const url = safeUrl(source.url);
        if (!url) continue;
        const link = document
          .getElementById('chatExternalLinkTemplate')
          .content.firstElementChild.cloneNode(true);
        link.href = url;
        link.textContent = source.title || new URL(url).hostname;
        sourceLinks.append(link);
      }
    } else sourceLinks.remove();
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(copyText);
        copy.title = 'Message copied';
        copy.setAttribute('aria-label', 'Message copied');
        copy.querySelector('[data-copy-icon]').classList.replace('ph-copy', 'ph-check');
      } catch {
        copy.title = 'Could not copy message. Try again.';
        copy.setAttribute('aria-label', 'Could not copy message. Try again.');
      }
    };
    if (role === 'user' && metadata.replyFailed) failure.textContent = metadata.replyFailed;
    else failure.remove();
    return article;
  }
  function renderChat() {
    if (chat.automatic_conversation_from) {
      for (const queued of voiceQueue)
        if (queued.conversation === chat.automatic_conversation_from)
          queued.conversation = chat.conversation_id;
      if (messageReference?.conversation === chat.automatic_conversation_from)
        messageReference.conversation = chat.conversation_id;
    }
    if (messageReference && messageReference.conversation !== chat.conversation_id)
      messageReference = null;
    if (chat.phase === 'error')
      failedReplies.set(String(chat.db_turn || chat.turn), chat.message || 'Reply failed');
    if (
      voiceQueue.length &&
      (voiceQueue[0].conversation !== chat.conversation_id ||
        voiceQueue[0].account !== connection.active)
    )
      clearVoiceQueue();
    const key = JSON.stringify([
      chat.conversation_id,
      chat.history,
      chat.saved_messages,
      chat.question,
      chat.text,
      chat.phase,
      chat.sources,
      chat.web_state,
      [...failedReplies],
      el('responseFormat').value,
    ]);
    const changed = key !== renderKey;
    if (changed) {
      const holder = el('chatMessages');
      const nodes = [];
      messageHeaders = [];
      const stored = chat.saved_messages || chat.history || [];
      stored.forEach((item, index) =>
        nodes.push(
          bubble(item.role, item.content, false, item.sources || [], {
            ...item,
            replyFailed: failedReplies.get(String(item.turn_id || item.messageKey || '')) || '',
            messageKey:
              item.turn_id ||
              (index === stored.length - 1 && !chat.question
                ? String(chat.db_turn || chat.turn)
                : 'history-' + index),
          }),
        ),
      );
      if (chat.question) {
        nodes.push(
          bubble('user', chat.question, false, [], {
            attachments: chat.pending_attachments || [],
            created_at: chat.question_created_at,
            messageKey: String(chat.db_turn || chat.turn),
            replyFailed: failedReplies.get(String(chat.db_turn || chat.turn)) || '',
          }),
        );
        if (chat.text)
          nodes.push(
            bubble('assistant', chat.text, chat.phase === 'answering', chat.sources || [], {
              created_at: chat.answer_created_at,
              messageKey: String(chat.db_turn || chat.turn),
            }),
          );
      }
      if (!nodes.length)
        nodes.push(
          document.getElementById('chatEmptyTemplate').content.firstElementChild.cloneNode(true),
        );
      if (window.HlasConversationAudio) window.HlasConversationAudio.renderMessages(holder, nodes);
      else holder.replaceChildren(...nodes);
      renderKey = key;
    }
    const progress = chat.phase === 'answering' ? chat.ollama_progress : null;
    if (progress) {
      if (!progressBubble)
        progressBubble = document
          .getElementById('chatProgressTemplate')
          .content.firstElementChild.cloneNode(true);
      const part = (key) => progressBubble.querySelector('[data-progress-part="' + key + '"]');
      const label = part('label');
      const status = part('status');
      const thinking = part('thinking');
      const details = part('tools');
      const summary = part('summary');
      const sent = part('sent');
      const selected = part('selected');
      const updateText = (node, text) => {
        const current = window.HlasI18n?.sourceText?.(node) ?? node.textContent;
        if (current !== text) node.textContent = text;
      };
      updateText(label, progress.summary ? 'Ollama conversation summary' : 'Ollama progress');
      updateText(status, progress.message);
      updateText(thinking, progress.thinking);
      thinking.hidden = !progress.thinking;
      details.hidden = !progress.tools;
      updateText(summary, 'Ollama tools');
      updateText(
        sent,
        progress.tools?.length ? `Tools sent: ${progress.tools.join(', ')}` : 'No tools were sent.',
      );
      selected.hidden = !progress.selected_tools?.length;
      updateText(selected, `Tools selected: ${progress.selected_tools?.join(', ') || ''}`);
      if (progressBubble.parentElement !== messageHolder) {
        messageHolder.append(progressBubble);
        messageResizeObserver?.observe(progressBubble);
      }
      scrollToLatest();
    } else if (progressBubble) {
      messageResizeObserver?.unobserve(progressBubble);
      progressBubble.remove();
      progressBubble = null;
    }
    refreshMessageHeaders(changed);
    if (changed) {
      followLatest = true;
      observeMessageSizes();
      scrollToLatest();
    }
    if (chat.phase === 'answering')
      message(
        chat.pending_local_action
          ? 'Completing the local command…'
          : chat.web_state === 'searching'
            ? 'Searching the web…'
            : chat.text
              ? 'Receiving response…'
              : 'Waiting for the first response words…',
      );
    else if (chat.phase === 'error' && changed) {
      // Drop questions captured before the failure; device actions must not
      // resume unexpectedly. A fresh utterance can start a new request.
      clearVoiceQueue();
      message('', false);
      if (
        lastQuestionSource === 'manual' &&
        !interruptionActive &&
        !el('question').value &&
        lastQuestion
      ) {
        el('question').value = lastQuestion;
        if (awaitingReply && chat.turn === awaitingTurn && !messageReference)
          messageReference = lastMessageReference;
      }
    } else if (chat.phase === 'done' && changed) message(chat.message);
    else if (chat.phase === 'cancelled' && changed) {
      clearVoiceQueue();
      message(chat.message);
    } else if (chat.phase === 'cancelling') message('Interrupting previous response…');
    const mobileSpeech = chat.speakRequested?.turnId === chat.turn && chat.phase === 'answering';
    if (mobileSpeech && !awaitingReply) {
      awaitingReply = true;
      awaitingTurn = chat.turn;
    }
    const ownReply = awaitingReply && chat.turn === awaitingTurn;
    const knowledgeChanged =
      ownReply && chat.phase === 'done' && chat.reaction?.event === 'knowledge-changed';
    const localReply =
      ['development-draft', 'local-event'].includes(chat.response_kind) ||
      (knowledgeChanged && window.HlasReactions?.definition?.('knowledge-changed')?.enabled);
    const localFinished = ownReply && localReply && chat.phase === 'done' && !!chat.reaction;
    const localFailed =
      ownReply &&
      chat.phase === 'error' &&
      (localReply || chat.response_kind === 'knowledge-command');
    if (changed || (ownReply && chat.phase === 'done')) {
      const last = (chat.history || []).at(-1);
      window.dispatchEvent(
        new CustomEvent('hlas:answer-stream', {
          detail: {
            turn: chat.turn,
            messageKey: String(chat.db_turn || chat.turn),
            phase: chat.phase,
            own: ownReply && !localReply,
            text:
              chat.phase === 'done'
                ? last?.role === 'assistant'
                  ? last.content
                  : ''
                : chat.text || '',
          },
        }),
      );
      window.dispatchEvent(
        new CustomEvent('hlas:answer', {
          detail: {
            turn: chat.turn,
            messageKey: String(chat.db_turn || chat.turn),
            text: last?.role === 'assistant' ? last.content : '',
            auto: ownReply && !localReply && chat.phase === 'done',
            reset: chat.phase === 'idle',
          },
        }),
      );
    }
    if (ownReply && ['done', 'error', 'cancelled', 'cancelling'].includes(chat.phase))
      awaitingReply = false;
    if (el('summaryWarning')) {
      el('summaryWarning').textContent = chat.summary_warning || '';
      el('summaryWarning').hidden = !chat.summary_warning;
    }
    if (summaryUpdatedAt !== (chat.summary_updated_at ?? null)) {
      summaryUpdatedAt = chat.summary_updated_at ?? null;
      if (summaryUpdatedAt)
        window.dispatchEvent(
          new CustomEvent('hlas:summary-updated', { detail: { id: chat.conversation_id } }),
        );
    }
    window.dispatchEvent(
      new CustomEvent('hlas:chat-view', {
        detail: { id: chat.conversation_id, phase: chat.phase, count: chat.history?.length || 0 },
      }),
    );
    controls();
    if (ownReply && chat.pending_local_action) void performLocalAction(chat.pending_local_action);
    if (knowledgeChanged)
      window.dispatchEvent(new CustomEvent('hlas:knowledge-changed', { detail: chat.reaction }));
    else if (localFinished)
      window.dispatchEvent(
        new CustomEvent('hlas:local-event-completed', { detail: chat.reaction }),
      );
    else if (localFailed)
      window.HlasReactions?.run(chat.local_error_kind === 'rejection' ? 'rejection' : 'error');
  }
  async function pollUpdates() {
    if (disposed || updateController) return;
    const controller = new AbortController();
    updateController = controller;
    let retry = 0;
    try {
      const response = await fetch(
        '/api/chat/updates?revision=' + encodeURIComponent(updateRevision),
        { signal: controller.signal },
      );
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'The request failed.');
      if (controller.signal.aborted) return;
      updateRevision = result.revision;
      if (result.chat) {
        updateController = null;
        await refresh(result);
        return;
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      retry = 5000;
      message('Server unavailable. Run start.cmd or reload the page.', true);
    } finally {
      if (updateController === controller) {
        updateController = null;
        clearTimeout(pollTimer);
        if (!disposed) pollTimer = setTimeout(pollUpdates, retry);
      }
    }
  }
  async function refresh(update) {
    if (refreshing || changingAccount) return;
    updateController?.abort();
    updateController = null;
    clearTimeout(pollTimer);
    refreshing = true;
    let retry = 0;
    try {
      const app = update?.chat ? update : await api('/api/app');
      await window.HlasSettings?.ready;
      csrf = app.csrf;
      window.HlasMemory?.setCommands?.(app.memory_commands);
      if (el('last30daysBluesky') && !researchLoaded) {
        researchLoaded = true;
        api(researchPath)
          .then(applyResearchConnection)
          .catch((error) => {
            researchLoaded = false;
            el('last30daysStatus').textContent = error.message;
            el('last30daysHandle').disabled = false;
            el('last30daysPassword').disabled = false;
            el('last30daysSave').disabled = false;
            el('last30daysRemove').disabled = false;
            el('last30daysRemove').hidden = false;
          });
      }
      if (el('ollamaWebSettings') && !ollamaWebLoaded) {
        ollamaWebLoaded = true;
        api(ollamaWebPath)
          .then((status) => {
            applyOllamaWebSettings(status);
            ollamaWebBusy(false);
          })
          .catch((error) => {
            ollamaWebLoaded = false;
            applyOllamaWebSettings({ provider: 'none', region: 'auto', has_key: false });
            ollamaWebStatus(error.message);
            ollamaWebBusy(false);
          });
      }
      connection = app.auth;
      renderConnection();
      if (canLoadModels() && loadedFor !== modelKey()) await models();
      if (provider() === 'chatgpt' && (!connection.connected || !connection.plan_enabled)) {
        loadedFor = null;
        el('chatModel').replaceChildren(new Option('Connect ChatGPT first', ''));
      }
      chat = update?.chat || (await api('/api/chat/status'));
      renderChat();
    } catch (error) {
      retry = 5000;
      message('Server unavailable. Run start.cmd or reload the page.', true);
    } finally {
      refreshing = false;
      clearTimeout(pollTimer);
      scheduleVoiceQueue();
      if (!disposed) pollTimer = setTimeout(pollUpdates, retry);
    }
  }
  el('chatLogin').onclick = async () => {
    if (!onlineAllowed()) {
      window.HlasHelp?.openPrivacy();
      return;
    }
    clearVoiceQueue();
    // Open immediately from the click so popup blockers do not hide the login.
    const popup = window.open('about:blank', 'hlas-chatgpt-signin');
    changingAccount = true;
    controls();
    message('Preparing sign-in…');
    try {
      const data = await api('/api/auth/start', { account: el('accountPicker').value });
      if (popup) popup.location.href = data.launch_path;
      else window.location.assign(data.launch_path);
    } catch (error) {
      popup?.close();
      message(error.message, true);
    } finally {
      changingAccount = false;
      controls();
      refresh();
    }
  };
  el('cancelLogin').onclick = async () => {
    try {
      await api('/api/auth/cancel', {});
      await refresh();
    } catch (error) {
      message(error.message, true);
    }
  };
  el('chatLogout').onclick = async () => {
    clearVoiceQueue();
    changingAccount = true;
    controls();
    message('Signing out…');
    try {
      const result = await api('/api/auth/logout', {});
      loadedFor = null;
      message(result.message);
    } catch (error) {
      message(error.message, true);
    } finally {
      changingAccount = false;
      await refresh();
    }
  };
  el('reloadModels').onclick = models;
  el('llmEnabled')?.addEventListener('change', async () => {
    clearVoiceQueue();
    controls();
    if (!llmEnabled()) {
      message(localOnlyMessage);
      return;
    }
    try {
      await window.HlasSettings?.beforeSend?.();
      if (!llmEnabled()) return;
      message(
        modelReady() ? 'Ready. Type or speak a question.' : 'Select an AI provider and model.',
      );
      await refresh();
    } catch (error) {
      message(error.message, true);
    }
  });
  el('llmProvider')?.addEventListener(
    'change',
    (event) => {
      if (provider() === 'chatgpt' && !confirmCloud()) {
        event.target.value = 'ollama';
        event.stopImmediatePropagation();
      }
    },
    true,
  );
  el('ollamaModel')?.addEventListener(
    'change',
    (event) => {
      if (!ollamaModel()?.cloud || confirmCloud()) return;
      event.target.value = window.HlasSettings?.get?.('ollamaModel') || '';
      event.stopImmediatePropagation();
    },
    true,
  );
  el('llmProvider')?.addEventListener('change', () => {
    loadedFor = null;
    clearVoiceQueue();
    const status = el('llmModelStatus');
    if (status) status.hidden = true;
    controls();
    if (canLoadModels()) models();
  });
  for (const id of ['chatModel', 'ollamaModel']) {
    el(id)?.addEventListener('change', () => {
      if (id === 'ollamaModel') updateOllamaModelInfo();
      clearVoiceQueue();
      if (modelReady()) message('Ready. Type or speak a question.');
      controls();
    });
  }
  async function startNewConversation() {
    if (el('newChat').disabled) return false;
    resettingChat = true;
    controls();
    clearVoiceQueue();
    window.dispatchEvent(new CustomEvent('hlas:speech-stop'));
    try {
      await api('/api/chat/reset', {});
      failedReplies.clear();
      lastQuestion = '';
      chat = await api('/api/chat/status');
      renderChat();
      message('New conversation ready.');
      if (window.HlasReactions?.definition?.('conversation-new')?.enabled)
        window.HlasReactions.run('conversation-new');
      return true;
    } catch (error) {
      message(error.message, true);
      return false;
    } finally {
      resettingChat = false;
      controls();
    }
  }
  window.HlasChat = {
    visualContext() {
      const spoken = window.HlasSpeech?.currentAnswerText;
      const differentTurn =
        spoken &&
        window.HlasSpeech.currentAnswerTurn != null &&
        window.HlasSpeech.currentAnswerTurn !== chat.turn;
      const answer = differentTurn
        ? spoken
        : chat.text ||
          chat.saved_messages?.filter((item) => item.role === 'assistant').at(-1)?.content ||
          '';
      return {
        segment: (spoken || answer).slice(-4000),
        context: answer.slice(-4000),
        sources: differentTurn ? [] : chat.sources || [],
        answering: chat.phase === 'answering',
      };
    },
    get conversationId() {
      return chat.conversation_id;
    },
    startNewConversation,
    followUpOnMessage({ id, content }) {
      if (!chat.conversation_id || sending || resettingChat || changingAccount) return false;
      const text = content.trim().replace(/\s+/gu, ' ');
      messageReference = {
        id,
        preview: text.length > 120 ? text.slice(0, 120) + '…' : text,
        conversation: chat.conversation_id,
      };
      controls();
      return true;
    },
  };
  el('clearChatMessageReference').onclick = () => {
    messageReference = null;
    controls();
    el('question').focus();
  };
  el('newChat').onclick = startNewConversation;
  el('question').oninput = controls;
  window.addEventListener('hlas:daily-briefing-commands', controls);
  el('responseFormat').addEventListener('change', renderChat);
  el('question').onkeydown = (event) => {
    if (event.ctrlKey && event.key === 'Enter' && !el('sendQuestion').disabled)
      el('sendQuestion').click();
  };
  async function submitQuestion(source = 'manual', automatic = false) {
    window.dispatchEvent(new CustomEvent('hlas:new-question'));
    if (el('sendQuestion').disabled) return;
    message('', false);
    renderKey = '';
    const question = el('question').value.trim();
    const reference = messageReference;
    const searchMemory = el('searchSavedMemory');
    const searchingMemory = llmEnabled() && searchMemory.checked;
    if (automatic && searchingMemory) {
      message('Review and send the memory search manually.');
      return;
    }
    if (reference && automatic) {
      message('Review and send the follow-up manually.');
      return;
    }
    const local = !searchingMemory && !reference && localCommand(question);
    if (local) {
      el('question').value = '';
      message(local.status || 'Local command executed.');
      controls();
      return;
    }
    const briefing = !searchingMemory && !reference && isBriefing(question);
    const localOnly = briefing || !llmEnabled();
    window.dispatchEvent(new CustomEvent('hlas:question-submitting'));
    const version = submissionVersion;
    sending = true;
    controls();
    try {
      if (window.HlasSettings?.beforeSend) await window.HlasSettings.beforeSend();
      else await window.HlasSettings?.flush();
      if (version !== submissionVersion) return;
      if (!localOnly && !llmEnabled()) return;
      const location = briefing
        ? await window.HlasDailyBriefing.location({ passive: true })
        : !localOnly && window.HlasLocation
          ? await window.HlasLocation.resolve()
          : null;
      if (version !== submissionVersion) return;
      const attachments =
        !localOnly && window.HlasAttachments ? await window.HlasAttachments.prepare() : [];
      if (version !== submissionVersion || (!localOnly && !llmEnabled())) return;
      const request = buildChatRequest({
        question,
        conversationId: chat.conversation_id,
        model: localOnly ? null : requestModel(),
        webSearch: el('webSearch').checked,
        searchingMemory,
        location,
        reference,
        attachments,
        clock: window.HlasTime?.capture(),
        visualContext: window.HlasWorkspace?.context(),
        localEventIds: window.HlasReactions?.availableIds?.() || [],
      });
      const accepted = await api('/api/chat/send', request);
      if (version !== submissionVersion) return;
      awaitingReply = true;
      awaitingTurn = accepted.turn;
      lastQuestion = question;
      lastQuestionSource = source;
      lastMessageReference = reference;
      if (messageReference === reference) messageReference = null;
      if (searchingMemory) searchMemory.checked = false;
      el('question').value = '';
      window.HlasAttachments?.clear();
      chat = await api('/api/chat/status');
      renderChat();
    } catch (error) {
      message(error.message, true);
    } finally {
      sending = false;
      controls();
      refresh();
    }
  }
  el('sendQuestion').onclick = () => submitQuestion();
  el('searchSavedMemory').onchange = controls;
  window.addEventListener('hlas:attachments-change', controls);
  window.addEventListener('hlas:local-commands-changed', controls);
  function interruptCurrent() {
    submissionVersion++;
    clearVoiceQueue();
    window.dispatchEvent(new CustomEvent('hlas:speech-stop'));
    awaitingReply = false;
    if (interruptPromise) return interruptPromise;
    interruptionActive = true;
    controls();
    interruptPromise = (async () => {
      // Let an in-flight POST finish so cancellation cannot overtake submission.
      for (let i = 0; sending && i < 150; i++)
        await new Promise((resolve) => setTimeout(resolve, 100));
      if (sending)
        throw new Error(
          'The previous question is still being sent. Send the new question manually in a moment.',
        );
      if (!csrf) return;
      await api('/api/chat/interrupt', {});
      for (let i = 0; i < 100; i++) {
        chat = await api('/api/chat/status');
        renderChat();
        if (!['answering', 'cancelling'].includes(chat.phase)) return;
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      throw new Error(
        'Waiting for the previous response to stop. The new question remains in the field; send it manually when finished.',
      );
    })().finally(() => {
      interruptionActive = false;
      interruptPromise = null;
      controls();
    });
    return interruptPromise;
  }
  window.addEventListener('hlas:interrupt', () => {
    interruptCurrent().catch((error) => message(error.message, true));
  });
  window.addEventListener('hlas:transcript', async (event) => {
    const detail = typeof event.detail === 'string' ? { text: event.detail } : event.detail;
    const transcriptText = detail?.text || '';
    latestTranscript = transcriptText;
    const fresh = !!detail?.id && !seenTranscripts.has(detail.id);
    if (detail?.id) seenTranscripts.add(detail.id);
    if (detail?.interrupt && fresh) {
      try {
        await interruptCurrent();
      } catch (error) {
        if (!el('question').value.trim()) el('question').value = transcriptText;
        controls();
        message(error.message, true);
        return;
      }
    }
    const draftEmpty = !el('question').value.trim();
    if (
      detail?.source === 'listener' &&
      fresh &&
      transcriptText &&
      (el('autoSendSTT').checked || detail.forceSend) &&
      !detail.interrupt &&
      draftEmpty &&
      !messageReference &&
      (speechBusy ||
        sending ||
        resettingChat ||
        interruptionActive ||
        ['answering', 'cancelling'].includes(chat.phase) ||
        voiceQueue.length)
    ) {
      if (voiceQueue.length >= 10) {
        message(
          'The queue already contains 10 questions. The next transcript is available via Use latest transcript.',
          true,
        );
        return;
      }
      voiceQueue.push({
        text: transcriptText,
        conversation: chat.conversation_id,
        account: connection.active,
        forceSend: detail.forceSend && isBriefing(transcriptText),
      });
      queueView();
      scheduleVoiceQueue();
      return;
    }
    if (draftEmpty && chat.phase !== 'answering') el('question').value = transcriptText;
    controls();
    if ((el('autoSendSTT').checked || detail?.forceSend) && transcriptText && fresh) {
      if (!draftEmpty)
        message(
          'The new transcript was not submitted because there is a draft question. You can insert the transcript manually.',
          true,
        );
      else if (messageReference) message('Review and send the follow-up manually.');
      else if (el('sendQuestion').disabled)
        message(
          'The transcript is ready, but automatic sending is unavailable. Check the connection and model.',
          true,
        );
      else submitQuestion(detail?.source === 'listener' ? 'listener' : 'manual', true);
    }
  });
  el('clearVoiceQueue').onclick = clearVoiceQueue;
  window.addEventListener('hlas:voice-queue-clear', clearVoiceQueue);
  window.addEventListener('hlas:conversation-changing', () => {
    el('searchSavedMemory').checked = false;
    clearVoiceQueue();
  });
  window.addEventListener('hlas:listener-stop', clearVoiceQueue);
  window.addEventListener('hlas:speech-state', (event) => {
    speechBusy = event.detail.busy;
    scheduleVoiceQueue();
  });
  el('autoSendSTT').addEventListener('change', () => {
    if (!el('autoSendSTT').checked) clearVoiceQueue();
    else scheduleVoiceQueue();
  });
  el('useTranscript').onclick = () => {
    el('question').value = latestTranscript;
    el('question').focus();
    controls();
  };
  el('welcomeOk').onclick = async () => {
    const button = el('welcomeOk');
    if (button.disabled) return;
    button.disabled = true;
    try {
      await api('/api/auth/acknowledge', {});
      connection.needs_welcome = false;
      el('planWelcome').close();
    } catch (error) {
      message(error.message, true);
    } finally {
      button.disabled = false;
    }
  };
  el('planWelcome').addEventListener('cancel', (event) => {
    event.preventDefault();
    el('welcomeOk').click();
  });
  for (const id of ['profileDisplayName', 'assistantName'])
    for (const event of ['input', 'change'])
      el(id)?.addEventListener(event, () => refreshMessageHeaders());
  window.addEventListener('hlas:ui-language', () => {
    refreshMessageHeaders(true);
    updateOllamaModelInfo();
  });
  window.addEventListener('focus', refresh);
  el('openOnlinePrivacy')?.addEventListener('click', () => window.HlasHelp?.openPrivacy());
  window.addEventListener('hlas:online-policy', () => {
    loadedFor = null;
    controls();
    refresh();
  });
  window.addEventListener('pagehide', () => {
    disposed = true;
    clearTimeout(pollTimer);
    updateController?.abort();
  });
  window.addEventListener('pageshow', () => {
    if (disposed) {
      disposed = false;
      scrollToLatest();
      refresh();
    }
  });
  // Remove callback-result markers, never keep OAuth parameters in the app URL.
  if (new URLSearchParams(window.location.search).has('auth'))
    history.replaceState(null, '', window.location.pathname);
  if (!llmEnabled()) message(localOnlyMessage);
  refresh();
})();
