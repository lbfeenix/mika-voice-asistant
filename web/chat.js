(() => {
  'use strict';
  const el = (id) => document.getElementById(id);
  let csrf = '',
    connection = {},
    sending = false,
    changingAccount = false,
    loadingModels = false;
  let latestTranscript = '',
    loadedFor = null,
    renderKey = '',
    authFingerprint = '';
  let chat = { phase: 'idle', history: [], question: '', text: '' };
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
      await window.HlasReactions.execute(action.event_id, valid);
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
      interruptionActive ||
      changingAccount ||
      refreshing ||
      ['answering', 'cancelling'].includes(chat.phase)
    )
      return;
    if (
      !el('autoSendSTT').checked ||
      el('question').value.trim() ||
      window.HlasAttachments?.hasFiles()
    )
      return;
    if (
      !connection.connected ||
      !connection.plan_enabled ||
      loadingModels ||
      !el('chatModel').value
    )
      return;
    const item = voiceQueue.shift();
    queueView();
    el('question').value = item.text;
    controls();
    submitQuestion('listener');
  }

  function message(text, error = false) {
    el('chatStatus').textContent = text;
    el('chatStatus').className = error ? 'error' : '';
  }
  function localCommand(text, probe = false) {
    if (!text) return null;
    const event = new CustomEvent('hlas:text-command', {
      cancelable: true,
      detail: { text, probe },
    });
    window.dispatchEvent(event);
    return event.defaultPrevented ? event.detail : null;
  }
  function controls() {
    const pending =
      sending || interruptionActive || ['answering', 'cancelling'].includes(chat.phase);
    const enabled = connection.connected && connection.plan_enabled && !connection.pending;
    el('chatLogin').disabled = pending || changingAccount || !csrf;
    el('accountPicker').disabled = pending || changingAccount;
    el('chatLogout').hidden = !connection.connected;
    el('chatLogout').disabled = pending || changingAccount;
    el('cancelLogin').hidden = !connection.pending;
    el('cancelLogin').disabled = changingAccount;
    el('reloadModels').disabled = !enabled || pending || loadingModels || changingAccount;
    el('chatModel').disabled = !enabled || pending || loadingModels || changingAccount;
    el('newChat').disabled =
      pending ||
      changingAccount ||
      !(chat.history?.length || chat.saved_messages?.length || chat.question);
    const local = !!localCommand(el('question').value.trim(), true);
    const remember =
      window.HlasMemory?.isCommand(el('question').value) && !window.HlasAttachments?.hasFiles();
    el('sendQuestion').disabled = local
      ? sending || changingAccount
      : remember
        ? pending || changingAccount
        : !enabled ||
          pending ||
          changingAccount ||
          loadingModels ||
          !el('chatModel').value ||
          (!el('question').value.trim() && !window.HlasAttachments?.hasFiles());
    el('useTranscript').disabled = !latestTranscript || pending;
    el('question').disabled = sending || changingAccount;
    el('webSearch').disabled = pending;
    el('browserLocation').disabled = pending;
    el('staticLocation').disabled = pending;
    window.HlasAttachments?.setBusy(pending);
    window.dispatchEvent(
      new CustomEvent('hlas:chat-state', {
        detail: {
          busy: pending,
          photoCommandPending:
            pending && !interruptionActive && !!window.HlasSettings?.get?.('localCommandsLLM'),
          localCommand: chat.response_kind === 'local-event',
          ready: enabled && !loadingModels && !changingAccount && !!el('chatModel').value,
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
      [...(connection.accounts || [])]
        .sort((a, b) =>
          a.label.localeCompare(b.label, document.documentElement?.lang || 'en', {
            numeric: true,
            sensitivity: 'base',
          }),
        )
        .forEach((account) => picker.add(new Option(account.label, account.id)));
      picker.value = connection.active || selected || '';
      authFingerprint = fingerprint;
    }
    if (connection.needs_welcome && !el('planWelcome').open) el('planWelcome').showModal();
    controls();
  }
  async function models() {
    if (loadingModels) return;
    loadingModels = true;
    controls();
    const selected = el('chatModel').value;
    try {
      const data = await api('/api/chat/models');
      el('chatModel').replaceChildren();
      [...data.models]
        .sort((a, b) =>
          a.name.localeCompare(b.name, document.documentElement?.lang || 'en', {
            numeric: true,
            sensitivity: 'base',
          }),
        )
        .forEach((model) => el('chatModel').add(new Option(model.name, model.id)));
      el('chatModel').value = data.models.some((model) => model.id === selected)
        ? selected
        : data.models[0]?.id || '';
      window.HlasSettings?.restoreSelect('chatModel');
      loadedFor = connection.active + ':' + connection.revision;
      message('Ready. Type or speak a question.');
    } catch (error) {
      el('chatModel').replaceChildren(new Option('Unable to load models', ''));
      message(error.message, true);
      // Avoid automatic retries that could obscure an entitlement error.
      loadedFor = connection.active + ':' + connection.revision;
    } finally {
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
      const identity = document.createElement('span');
      const sender = document.createElement('span');
      sender.className = 'chat-sender';
      sender.textContent =
        role === 'user' ? userName || translate('YOU') : assistantName || 'ChatGPT';
      identity.append(sender);
      node.replaceChildren(identity);
      const date = metadata.created_at ? new Date(metadata.created_at) : null;
      if (date && Number.isFinite(date.getTime())) {
        const time = document.createElement('time');
        time.className = 'chat-message-time';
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
        identity.append(' — ', time);
      }
      if (partial) identity.append(' · ' + translate('RESPONDING'));
      if (metadata.status && metadata.status !== 'complete')
        identity.append(' ' + translate('· INCOMPLETE'));
      if (
        role === 'assistant' &&
        String(metadata.turn_id || metadata.messageKey) === String(chat.db_turn || chat.turn)
      ) {
        const timing = [];
        if (chat.first_token_seconds != null)
          timing.push(translate(`First text: ${chat.first_token_seconds} s`));
        if (chat.total_seconds != null)
          timing.push(translate(`Complete response: ${chat.total_seconds} s`));
        if (timing.length) {
          const details = document.createElement('span');
          details.className = 'chat-message-timing';
          details.textContent = timing.join(' · ');
          node.append(details);
        }
      }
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
    const article = document.createElement('article');
    article.className = `chat-message ${role}`;
    if (article.dataset)
      article.dataset.messageKey = String(metadata.turn_id || metadata.messageKey || '');
    article._answerText = text;
    const label = document.createElement('div');
    label.className = 'eyebrow chat-message-meta';
    messageHeaders.push({ node: label, role, partial, metadata });
    const content = document.createElement('div');
    content.className = 'chat-content';
    if (role === 'assistant' && window.HlasMarkdown) {
      window.HlasMarkdown.render(content, text, el('responseFormat').value);
    } else {
      // Plain user text and fallback if the optional renderer is unavailable.
      let offset = 0;
      for (const match of text.matchAll(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g)) {
        const url = safeUrl(match[2]);
        if (!url) continue;
        const span = document.createElement('span');
        span.textContent = text.slice(offset, match.index);
        content.append(span);
        const link = document.createElement('a');
        link.textContent = match[1];
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        content.append(link);
        offset = match.index + match[0].length;
      }
      if (offset) {
        const tail = document.createElement('span');
        tail.textContent = text.slice(offset);
        content.append(tail);
      } else content.textContent = text;
    }
    article.append(label, content);
    if (metadata.attachments?.length) {
      const list = document.createElement('div');
      list.className = 'message-attachments';
      for (const file of metadata.attachments) {
        const link = document.createElement('a');
        link.href = '/api/chat/attachment?id=' + encodeURIComponent(file.id);
        link.textContent = (file.direction === 'output' ? '⬇ ' : '📎 ') + file.name;
        link.download = file.name;
        list.append(link);
      }
      article.append(list);
    }
    if (sources.length) {
      const list = document.createElement('div');
      list.className = 'source-links';
      const heading = document.createElement('span');
      heading.textContent = 'Sources:';
      list.append(heading);
      for (const source of sources) {
        const url = safeUrl(source.url);
        if (!url) continue;
        const link = document.createElement('a');
        link.href = url;
        link.textContent = source.title || new URL(url).hostname;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        list.append(link);
      }
      article.append(list);
    }
    const actions = document.createElement('div');
    actions.className = 'chat-message-actions';
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'text-button message-copy';
    copy.title = 'Copy message';
    copy.setAttribute('aria-label', 'Copy message');
    copy.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/></svg>';
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(copyText);
        copy.title = 'Message copied';
        copy.setAttribute('aria-label', 'Message copied');
        copy.innerHTML =
          '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m5 12 4 4L19 6"/></svg>';
      } catch {
        copy.title = 'Could not copy message. Try again.';
        copy.setAttribute('aria-label', 'Could not copy message. Try again.');
      }
    };
    actions.append(copy);
    article.append(actions);
    return article;
  }
  function renderChat() {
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
      if (!nodes.length) {
        const p = document.createElement('p');
        p.className = 'empty';
        p.textContent = 'After signing in, send your first question by typing or speaking.';
        nodes.push(p);
      }
      if (window.HlasConversationAudio) window.HlasConversationAudio.renderMessages(holder, nodes);
      else holder.replaceChildren(...nodes);
      renderKey = key;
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
      message(
        chat.message +
          (chat.text ? ' The displayed text is incomplete and is not part of the history.' : ''),
        true,
      );
      if (
        lastQuestionSource === 'manual' &&
        !interruptionActive &&
        !el('question').value &&
        lastQuestion
      )
        el('question').value = lastQuestion;
    } else if (chat.phase === 'done' && changed) message(chat.message);
    else if (chat.phase === 'cancelled' && changed) {
      clearVoiceQueue();
      message(chat.message);
    } else if (chat.phase === 'cancelling') message('Interrupting previous response…');
    const ownReply = awaitingReply && chat.turn === awaitingTurn;
    const memoryReply = ['memory-save', 'memory-forget', 'local-event'].includes(
      chat.response_kind,
    );
    const memoryFinished = ownReply && memoryReply && chat.phase === 'done' && !!chat.reaction;
    const memoryFailed = ownReply && memoryReply && chat.phase === 'error';
    if (changed || (ownReply && chat.phase === 'done')) {
      const last = (chat.history || []).at(-1);
      window.dispatchEvent(
        new CustomEvent('hlas:answer-stream', {
          detail: {
            turn: chat.turn,
            messageKey: String(chat.db_turn || chat.turn),
            phase: chat.phase,
            own: ownReply && !memoryReply,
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
            auto: ownReply && !memoryReply && chat.phase === 'done',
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
    window.dispatchEvent(
      new CustomEvent('hlas:chat-view', {
        detail: { id: chat.conversation_id, phase: chat.phase, count: chat.history?.length || 0 },
      }),
    );
    controls();
    if (ownReply && chat.pending_local_action) void performLocalAction(chat.pending_local_action);
    if (memoryFinished)
      window.dispatchEvent(
        new CustomEvent(
          chat.reaction.event === 'memory-save'
            ? 'hlas:memory-saved'
            : 'hlas:local-event-completed',
          { detail: chat.reaction },
        ),
      );
    else if (memoryFailed)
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
      csrf = app.csrf;
      connection = app.auth;
      renderConnection();
      if (
        connection.connected &&
        connection.plan_enabled &&
        !connection.pending &&
        loadedFor !== connection.active + ':' + connection.revision
      )
        await models();
      if (!connection.connected || !connection.plan_enabled) {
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
  el('newChat').onclick = async () => {
    clearVoiceQueue();
    window.dispatchEvent(new CustomEvent('hlas:speech-stop'));
    try {
      await api('/api/chat/reset', {});
      lastQuestion = '';
      chat = await api('/api/chat/status');
      renderChat();
      message('New conversation ready.');
    } catch (error) {
      message(error.message, true);
    }
  };
  el('question').oninput = controls;
  el('responseFormat').addEventListener('change', renderChat);
  el('question').onkeydown = (event) => {
    if (event.ctrlKey && event.key === 'Enter' && !el('sendQuestion').disabled)
      el('sendQuestion').click();
  };
  async function submitQuestion(source = 'manual') {
    window.dispatchEvent(new CustomEvent('hlas:new-question'));
    if (el('sendQuestion').disabled) return;
    const question = el('question').value.trim();
    const local = localCommand(question);
    if (local) {
      el('question').value = '';
      message(local.status || 'Local command executed.');
      controls();
      return;
    }
    window.dispatchEvent(new CustomEvent('hlas:question-submitting'));
    const version = submissionVersion;
    sending = true;
    controls();
    try {
      if (window.HlasSettings?.beforeSend) await window.HlasSettings.beforeSend();
      else await window.HlasSettings?.flush();
      if (version !== submissionVersion) return;
      const location = window.HlasLocation ? await window.HlasLocation.resolve() : null;
      if (version !== submissionVersion) return;
      const attachments = window.HlasAttachments ? await window.HlasAttachments.prepare() : [];
      if (version !== submissionVersion) return;
      const client_clock = window.HlasTime?.capture();
      const accepted = await api('/api/chat/send', {
        question,
        model: el('chatModel').value,
        web_search: el('webSearch').checked,
        location,
        conversation_id: chat.conversation_id,
        attachments,
        client_clock,
        local_event_ids: window.HlasReactions?.availableIds?.() || [],
      });
      if (version !== submissionVersion) return;
      awaitingReply = true;
      awaitingTurn = accepted.turn;
      lastQuestion = question;
      lastQuestionSource = source;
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
      (speechBusy ||
        sending ||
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
      else if (el('sendQuestion').disabled)
        message(
          'The transcript is ready, but automatic sending is unavailable. Check the connection and model.',
          true,
        );
      else submitQuestion(detail?.source === 'listener' ? 'listener' : 'manual');
    }
  });
  el('clearVoiceQueue').onclick = clearVoiceQueue;
  window.addEventListener('hlas:voice-queue-clear', clearVoiceQueue);
  window.addEventListener('hlas:conversation-changing', clearVoiceQueue);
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
    try {
      await api('/api/auth/acknowledge', {});
      connection.needs_welcome = false;
      el('planWelcome').close();
    } catch (error) {
      message(error.message, true);
    }
  };
  el('planWelcome').addEventListener('cancel', (event) => {
    event.preventDefault();
    el('welcomeOk').click();
  });
  for (const id of ['profileDisplayName', 'assistantName'])
    for (const event of ['input', 'change'])
      el(id)?.addEventListener(event, () => refreshMessageHeaders());
  window.addEventListener('hlas:ui-language', () => refreshMessageHeaders(true));
  window.addEventListener('focus', refresh);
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
  refresh();
})();
