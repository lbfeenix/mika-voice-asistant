(() => {
  'use strict';
  const cloneTemplate = (id) =>
    document.getElementById(id).content.firstElementChild.cloneNode(true);

  const el = (id) => document.getElementById(id),
    t = (text) => window.HlasI18n?.t(text) || text;
  const dialog = el('knowledgeDialog');
  const panel = el('knowledgeHistoryPanel');
  const scope = el('historyScope');
  const currentScope = scope.querySelector('[value="conversation"]');
  const linkedScope = scope.querySelector('[value="linked"]');
  const targets = el('historyTopicTargets');
  const confirmation = el('messageDeleteConfirmation');
  const cleanup = el('messageCleanupConfirmation');
  const messageMenus = [el('messageSelectionOptions'), el('messageEditOptions')];
  let working = false,
    busy = false,
    rows = [],
    nextTopicOffset = null,
    topicOffset = 0,
    topicQuery = '',
    linkedFilter = null,
    activeConversation = window.HlasChat?.conversationId,
    historyQuery = '',
    next = null,
    cursors = [null],
    cursorIndex = 0,
    lastChecked = null,
    undo = null,
    preview = null,
    purgePreview = null,
    deletedCount = 0,
    request = 0,
    topicRequest = 0;
  let selected = new Set();
  const checkedTopics = new Set();
  const note = (text, error = false) => {
    el('topicStatus').textContent = t(text);
    el('topicStatus').classList.toggle('error', error);
  };
  async function api(path, body) {
    const headers = { 'X-Local-Token': window.HlasSettings.csrf };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(
      path,
      body === undefined ? { headers } : { method: 'POST', headers, body: JSON.stringify(body) },
    );
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'The request failed.');
    return data;
  }
  function controls() {
    const blocked = busy || working;
    for (const node of panel.querySelectorAll('button,input,select')) node.disabled = blocked;
    for (const id of ['recomputeAll', 'recomputeUnassigned'])
      el(id).disabled = blocked || el('llmEnabled')?.checked === false;
    for (const id of [
      'addTopicMessages',
      'allowTopicMessages',
      'releaseTopicMessages',
      'removeTopicMessages',
    ])
      el(id).disabled = blocked || !selected.size || !checkedTopics.size;
    for (const id of [
      'messageEditButton',
      'createTopic',
      'allowExcludedMessages',
      'excludeTopicMessages',
      'deleteSelectedMessages',
    ])
      el(id).disabled = blocked || !selected.size;
    el('undoTopicAssignment').disabled = blocked || !undo;
    el('undoTopicAssignment').hidden = !undo;
    el('messageSelectionButton').disabled = blocked || (!rows.length && !selected.size);
    el('selectMessagePage').disabled = blocked || !rows.length;
    el('invertMessageSelection').disabled = blocked || !rows.length;
    el('clearMessageSelection').disabled = blocked || !selected.size;
    el('selectedMessages').hidden = !selected.size;
    targets.hidden = !selected.size;
    if (targets.hidden) targets.open = false;
    el('purgeDeletedMessages').disabled = blocked || deletedCount === 0;
    el('purgeDeletedMessages').textContent = t('Permanently clean deleted messages ({0})').replace(
      '{0}',
      String(deletedCount),
    );
    el('historyNewer').disabled = blocked || cursorIndex === 0;
    el('historyOlder').disabled = blocked || !next;
    el('topicPrevious').disabled = blocked || topicOffset === 0;
    el('topicNext').disabled = blocked || nextTopicOffset === null;
    el('selectedMessages').textContent = t('Selected messages') + ': ' + selected.size;
    for (const node of confirmation.querySelectorAll('button,input')) node.disabled = blocked;
    for (const node of cleanup.querySelectorAll('button')) node.disabled = blocked;
    if (blocked) closeMessageMenus();
  }
  function isVisible() {
    return dialog.open && !panel.hidden;
  }
  function closeMessageMenus() {
    for (const menu of messageMenus) menu.hidePopover?.();
  }
  for (const menu of messageMenus) {
    menu.addEventListener(
      'click',
      (event) => {
        if (event.target.closest('button:enabled')) menu.hidePopover?.();
      },
      true,
    );
  }
  new MutationObserver(() => {
    if (!isVisible()) closeMessageMenus();
  }).observe(panel, { attributeFilter: ['hidden'] });
  dialog.addEventListener('close', closeMessageMenus);
  async function mutate(path, body, success = 'Changes saved.', feedback = note) {
    if (working || busy) {
      if (feedback !== note) feedback('Please wait for the current operation to finish.', true);
      return null;
    }
    working = true;
    controls();
    try {
      await window.HlasSettings.beforeSend();
      const data = await api(path, body);
      if (data.undo) undo = data.undo;
      window.dispatchEvent(new Event('hlas:topics-changed'));
      try {
        if (isVisible()) await refresh();
        feedback(success);
      } catch (error) {
        feedback(error.message, true);
      }
      window.dispatchEvent(new Event('focus'));
      return data;
    } catch (error) {
      feedback(error.message, true);
      return null;
    } finally {
      working = false;
      controls();
    }
  }
  async function loadTopics() {
    const sequence = ++topicRequest;
    const params = new URLSearchParams({
      kind: 'topic',
      query: topicQuery,
      offset: topicOffset,
    });
    const { items, next } = await api('/api/chat/knowledge?' + params);
    if (sequence !== topicRequest) return;
    nextTopicOffset = next ?? null;
    const list = el('topicList');
    list.replaceChildren();
    el('noTopics').hidden = items.length > 0;
    for (const topic of items) {
      const row = cloneTemplate('topicListEntryTemplate');
      const check = row.querySelector('[data-topic-select]');
      check.checked = checkedTopics.has(topic.id);
      check.setAttribute('aria-label', t('Select topic') + ': ' + topic.title);
      check.onchange = () => {
        if (check.checked) checkedTopics.add(topic.id);
        else checkedTopics.delete(topic.id);
        controls();
      };
      row.querySelector('[data-topic-title]').textContent = topic.title;
      list.append(row);
    }
    controls();
  }
  function resetPages() {
    cursors = [null];
    cursorIndex = 0;
    next = null;
    lastChecked = null;
  }
  async function loadMessages() {
    const sequence = ++request,
      params = new URLSearchParams();
    if (cursors[cursorIndex]) params.set('before', cursors[cursorIndex]);
    if (scope.value === 'linked' && linkedFilter) params.set(linkedFilter.kind, linkedFilter.id);
    if (scope.value === 'conversation' && activeConversation)
      params.set('conversation', activeConversation);
    params.set('q', historyQuery);
    const data = await api('/api/chat/messages?' + params);
    if (sequence !== request) return;
    rows = data.messages;
    next = data.next;
    lastChecked = null;
    renderMessages();
    controls();
  }
  function renderMessageConversations() {
    for (const row of el('topicMessages').children) {
      const label = row.querySelector('[data-message-conversation]');
      const title = window.HlasConversationLibrary?.title(row.dataset.conversationId);
      label.textContent = title || '';
      label.hidden = !title;
    }
  }
  function renderMessages() {
    const list = el('topicMessages');
    list.replaceChildren();
    el('noTopicMessages').hidden = rows.length > 0;
    rows.forEach((message, index) => {
      const article = cloneTemplate('topicMessageTemplate');
      article.dataset.messageId = message.id;
      article.dataset.conversationId = message.conversation_id;
      const check = article.querySelector('[data-message-select]');
      check.checked = selected.has(message.id);
      check.disabled = busy || working;
      check.setAttribute('aria-label', t('Select message') + ' #' + message.id);
      check.onclick = (event) => {
        if (event.shiftKey && lastChecked !== null) {
          for (let i = Math.min(lastChecked, index); i <= Math.max(lastChecked, index); i++) {
            if (check.checked) selected.add(rows[i].id);
            else selected.delete(rows[i].id);
          }
        } else if (check.checked) selected.add(message.id);
        else selected.delete(message.id);
        if (selected.size > 500) {
          selected.clear();
          note('Select at most 500 messages at once.', true);
        }
        lastChecked = index;
        for (const input of list.querySelectorAll('input[type=checkbox]'))
          input.checked = selected.has(Number(input.closest('article').dataset.messageId));
        controls();
      };
      const heading = article.querySelector('[data-message-heading]');
      heading.textContent =
        '#' +
        message.id +
        ' · ' +
        t(message.role === 'user' ? 'You' : 'Assistant') +
        ' · ' +
        new Date(message.created_at).toLocaleString(window.HlasI18n?.locale);

      const content = article.querySelector('[data-message-content]');
      content.textContent = message.content;
      const followUp = article.querySelector('[data-message-follow-up]');
      followUp.hidden = message.status !== 'complete' || !message.content.trim();
      followUp.onclick = () => {
        if (window.HlasChat?.followUpOnMessage(message)) window.HlasKnowledge.returnToQuestion();
      };
      let badgesCount = 0;
      const badges = article.querySelector('[data-topic-badges]');
      const excluded = article.querySelector('[data-topic-excluded]');
      excluded.hidden = !message.topic_excluded;
      for (const topic of message.topics) {
        const badge = cloneTemplate('topicAssignmentBadgeTemplate');
        badge.className = 'topic-badge' + (topic.origin === 'manual' ? ' manual' : '');
        badge.textContent =
          topic.title + (topic.origin === 'manual' ? ' · ' + t('Manual assignment') : '');
        badges.insertBefore(badge, excluded);
        badgesCount++;
      }
      for (const topic of message.blocked_topics) {
        const badge = cloneTemplate('topicAssignmentBadgeTemplate');
        badge.textContent = t('Assignment blocked') + ': ' + topic.title;
        badges.append(badge);
        badgesCount++;
      }
      badges.hidden = badgesCount === 0;
      const attachments = article.querySelector('[data-message-attachments]');
      for (const file of message.attachments) {
        const a = cloneTemplate('topicMessageAttachmentTemplate');
        a.href = '/api/chat/attachment?id=' + encodeURIComponent(file.id);
        a.textContent = '📎 ' + file.name;
        a.download = file.name;
        attachments.append(a);
      }
      list.append(article);
    });
    renderMessageConversations();
  }
  async function loadStatus() {
    const status = await api('/api/chat/topics/status');
    deletedCount = status.deleted_count || 0;
    controls();
    el('topicJobStatus').textContent =
      t(status.message) +
      ' · ' +
      t('Organization requests today') +
      ': ' +
      status.calls_today +
      ' / ' +
      window.HlasSettings.get('topicDailyCalls') +
      (status.job ? ' · ' + t('Processed messages') + ': ' + status.job.processed : '');
  }
  function refresh() {
    return Promise.all([loadMessages(), loadStatus(), targets.open && loadTopics()]);
  }
  function setCurrentConversation(id) {
    activeConversation = id;
    currentScope.disabled = !id;
    if (!id && scope.value === 'conversation') scope.value = 'all';
  }
  function applyFilters() {
    historyQuery = el('historySearch').value;
    resetPages();
    rows = [];
    el('topicMessages').replaceChildren();
    el('noTopicMessages').hidden = true;
    controls();
    return loadMessages();
  }
  async function show(filter, focusSearch) {
    setCurrentConversation(activeConversation);
    if (filter !== undefined) {
      linkedFilter = filter;
      linkedScope.hidden = !linkedFilter;
      linkedScope.disabled = !linkedFilter;
      linkedScope.textContent = linkedFilter?.title || '';
      scope.value = linkedFilter ? 'linked' : 'all';
      el('historySearch').value = '';
    }
    note('');
    if (focusSearch) (scope.disabled ? el('knowledgeHistoryTab') : el('historySearch')).focus();
    try {
      await Promise.all([applyFilters(), loadStatus(), targets.open && loadTopics()]);
    } catch (error) {
      note(error.message, true);
    }
  }
  async function change(body, success, feedback) {
    const data = await mutate('/api/chat/topics/change', body, success, feedback);
    if (!data) return data;
    if (body.action === 'merge' || body.action === 'delete') {
      checkedTopics.delete(body.topic);
      if (body.action === 'delete') undo = null;
      if (linkedFilter?.kind === 'topic' && linkedFilter.id === body.topic) {
        linkedFilter = null;
        linkedScope.hidden = true;
        linkedScope.disabled = true;
        if (scope.value === 'linked') {
          scope.value = 'all';
          if (isVisible()) applyFilters().catch((error) => note(error.message, true));
        }
      }
      controls();
    }
    if (
      body.action === 'rename' &&
      linkedFilter?.kind === 'topic' &&
      linkedFilter.id === body.topic
    )
      linkedScope.textContent = body.title.trim();
    return data;
  }
  async function assign(action, topics = [...checkedTopics]) {
    if (
      action === 'exclude' &&
      !confirm(
        t(
          'Exclude selected messages from automatic topics? Existing manual assignments are retained.',
        ),
      )
    )
      return;
    await mutate('/api/chat/topics/assign', {
      ids: [...selected],
      topics,
      action,
    });
  }
  window.HlasTopics = { change, show };
  targets.addEventListener('toggle', () => {
    if (targets.open) loadTopics().catch((error) => note(error.message, true));
  });
  el('topicSearchForm').onsubmit = (event) => {
    event.preventDefault();
    topicQuery = el('topicSearch').value.trim();
    topicOffset = 0;
    loadTopics().catch((error) => note(error.message, true));
  };
  el('historySearchForm').onsubmit = (event) => {
    event.preventDefault();
    applyFilters().catch((error) => note(error.message, true));
  };
  scope.onchange = () => applyFilters().catch((error) => note(error.message, true));
  el('topicPrevious').onclick = () => {
    topicOffset = Math.max(0, topicOffset - 30);
    loadTopics().catch((error) => note(error.message, true));
  };
  el('topicNext').onclick = () => {
    topicOffset = nextTopicOffset;
    loadTopics().catch((error) => note(error.message, true));
  };
  el('historyOlder').onclick = () => {
    if (next) {
      cursors[++cursorIndex] = next;
      loadMessages().catch((error) => note(error.message, true));
    }
  };
  el('historyNewer').onclick = () => {
    if (cursorIndex) {
      cursorIndex--;
      loadMessages().catch((error) => note(error.message, true));
    }
  };
  function setSelection(nextSelection) {
    if (nextSelection.size > 500) {
      note('Select at most 500 messages at once.', true);
      return;
    }
    selected = nextSelection;
    lastChecked = null;
    renderMessages();
    controls();
  }
  el('selectMessagePage').onclick = () => {
    setSelection(new Set([...selected, ...rows.map(({ id }) => id)]));
  };
  el('clearMessageSelection').onclick = () => setSelection(new Set());
  el('invertMessageSelection').onclick = () => {
    const nextSelection = new Set(selected);
    for (const { id } of rows) {
      if (nextSelection.has(id)) nextSelection.delete(id);
      else nextSelection.add(id);
    }
    setSelection(nextSelection);
  };
  for (const [id, action] of [
    ['addTopicMessages', 'add'],
    ['removeTopicMessages', 'remove'],
    ['releaseTopicMessages', 'release'],
    ['allowTopicMessages', 'allow'],
    ['excludeTopicMessages', 'exclude'],
  ])
    el(id).onclick = () => assign(action);
  el('allowExcludedMessages').onclick = () => assign('allow', []);
  el('undoTopicAssignment').onclick = async () => {
    if (await mutate('/api/chat/topics/undo', { undo })) {
      undo = null;
      controls();
    }
  };
  el('clearTopicResume').onclick = () =>
    mutate('/api/chat/topics/change', { action: 'clear-resume' }, 'Topic continuation cleared.');
  el('createTopic').onclick = async () => {
    const title = prompt(t('Topic name'));
    if (!title?.trim()) return;
    const data = await change({ action: 'create', title });
    if (data) {
      checkedTopics.clear();
      checkedTopics.add(data.id);
      await assign('add');
    }
  };
  for (const [id, mode] of [
    ['recomputeUnassigned', 'unassigned'],
    ['recomputeAll', 'all'],
  ])
    el(id).onclick = () => {
      const warning =
        mode === 'all'
          ? 'Recompute automatic assignments across the entire saved history? This can use many model requests over multiple days. Manual assignments and exclusions are preserved. Continue?'
          : 'Organize unassigned saved messages, including old history? This uses additional AI requests. Explicit exclusions are preserved. Continue?';
      if (confirm(t(warning))) mutate('/api/chat/topics/recompute', { mode, confirmed: true });
    };
  el('stopTopics').onclick = () => mutate('/api/chat/topics/stop', {});
  el('deleteSelectedMessages').onclick = async () => {
    if (working || busy) return;
    working = true;
    controls();
    try {
      preview = await api('/api/chat/messages/preview-delete', { ids: [...selected] });
      el('deleteMessageCount').textContent = t('Selected messages') + ': ' + preview.count;
      const files = el('deleteAttachmentList');
      files.replaceChildren();
      for (const file of preview.attachments) {
        const li = document.createElement('li');
        li.textContent = file.name + ' (' + file.size + ' B)';
        files.append(li);
      }
      if (!preview.attachments.length) {
        const li = document.createElement('li');
        li.textContent = t('No attachments.');
        files.append(li);
      }
      const memories = el('deleteMemoryList');
      memories.replaceChildren();
      for (const memory of preview.memories) {
        const p = document.createElement('p');
        p.textContent = memory.content;
        memories.append(p);
      }
      el('deleteMessageMemories').checked = false;
      el('deleteMessageMemories').closest('label').hidden = !preview.memories.length;
      confirmation.showModal();
    } catch (error) {
      note(error.message, true);
    } finally {
      working = false;
      controls();
    }
  };
  el('cancelMessageDelete').onclick = () => {
    preview = null;
    confirmation.close();
  };
  confirmation.addEventListener('cancel', () => {
    preview = null;
  });
  el('confirmMessageDelete').onclick = async () => {
    if (!preview) return;
    window.dispatchEvent(new CustomEvent('hlas:speech-stop'));
    const result = await mutate(
      '/api/chat/messages/delete',
      {
        ids: preview.ids,
        token: preview.token,
        delete_memories: el('deleteMessageMemories').checked,
      },
      'Selected messages were marked as deleted. Attachments are retained until cleanup.',
    );
    if (result) {
      selected.clear();
      undo = null;
      preview = null;
      confirmation.close();
      renderMessages();
      controls();
      if (result.warning) note(result.warning, true);
    } else {
      confirmation.close();
      preview = null;
    }
  };
  el('purgeDeletedMessages').onclick = async () => {
    if (working || busy) return;
    working = true;
    controls();
    try {
      purgePreview = await api('/api/chat/messages/preview-purge', {});
      deletedCount = purgePreview.count;
      if (!deletedCount) {
        note('There are no deleted messages to clean.');
        return;
      }
      el('cleanupMessageCount').textContent = t('Deleted messages') + ': ' + purgePreview.count;
      el('cleanupAttachmentCount').textContent =
        t('Attachments to delete') + ': ' + purgePreview.attachments;
      el('cleanupMemoryCount').textContent =
        t('Marked memories to delete') + ': ' + purgePreview.memories;
      cleanup.showModal();
    } catch (error) {
      note(error.message, true);
    } finally {
      working = false;
      controls();
    }
  };
  el('cancelMessageCleanup').onclick = () => {
    purgePreview = null;
    cleanup.close();
  };
  cleanup.addEventListener('cancel', () => {
    purgePreview = null;
  });
  el('confirmMessageCleanup').onclick = async () => {
    if (!purgePreview) return;
    window.dispatchEvent(new CustomEvent('hlas:speech-stop'));
    const result = await mutate(
      '/api/chat/messages/purge',
      { token: purgePreview.token, confirmed: true },
      'Deleted messages and their attachments were permanently cleaned.',
    );
    purgePreview = null;
    cleanup.close();
    if (result) {
      undo = null;
      controls();
      if (result.warning) note(result.warning, true);
    }
  };
  window.addEventListener('hlas:chat-state', (event) => {
    busy = event.detail.busy;
    controls();
  });
  window.addEventListener('hlas:chat-view', (event) => {
    if (activeConversation === event.detail.id) return;
    const followsConversation = scope.value === 'conversation';
    setCurrentConversation(event.detail.id);
    if (isVisible() && followsConversation)
      applyFilters().catch((error) => note(error.message, true));
  });
  window.addEventListener('hlas:conversation-library', renderMessageConversations);
  window.addEventListener('hlas:ui-language', () => {
    if (isVisible()) {
      renderMessages();
      if (targets.open) loadTopics().catch((error) => note(error.message, true));
      controls();
      loadStatus().catch((error) => note(error.message, true));
    }
  });
  const timer = setInterval(() => {
    if (isVisible() && !working) loadStatus().catch((error) => note(error.message, true));
  }, 10000);
  window.addEventListener('pagehide', () => clearInterval(timer), { once: true });
  controls();
})();
