(() => {
  'use strict';
  const el = (id) => document.getElementById(id),
    t = (text) => window.HlasI18n?.t(text) || text;
  const dialog = document.createElement('dialog');
  dialog.id = 'topicManager';
  dialog.className = 'topic-manager';
  dialog.innerHTML = `<header class="topic-heading" data-dialog-handle title="Drag the header to move this window"><h2>Topics and message history</h2><button id="closeTopics" type="button" class="secondary">Close</button></header>
    <p class="hint">Select messages with checkboxes. Shift-click selects a range on the current page. Manual assignments are marked and protected from automatic removal.</p>
    <div class="topic-layout"><section class="topic-sidebar"><h3>Topics</h3>
      <form id="topicSearchForm"><label for="topicSearch">Search topics</label><input id="topicSearch" maxlength="300"><button type="submit" class="secondary">Search</button></form>
      <div id="topicList"></div><div class="button-row"><button id="topicPrevious" class="secondary">Previous topics</button><button id="topicNext" class="secondary">More topics</button></div>
      <button id="createTopic" class="secondary">Create topic from selected messages</button>
      <p class="hint">Checked topics are the targets of bulk actions. Open a topic to browse its messages.</p>
      <div class="button-row"><button id="recomputeUnassigned" class="secondary">Recompute unassigned</button><button id="recomputeAll" class="secondary">Recompute all</button><button id="stopTopics" class="secondary">Stop organization</button></div>
      <button id="purgeDeletedMessages" class="danger" type="button" disabled>Permanently clean deleted messages (0)</button>
      <p class="hint">Messages and attachments remain stored after deletion. Permanent cleanup removes them from the current database and disk. Existing exports and backups are retained.</p>
      <p class="hint">Recomputation uses additional AI requests and respects manual assignments, exclusions and request limits. Full recomputation includes old history. Completed batches remain saved if stopped.</p>
      <p id="topicJobStatus" class="hint" role="status" data-i18n-ignore></p>
    </section><section class="topic-history"><h3 id="historyHeading">Message history</h3>
      <form id="historySearchForm"><label for="historySearch">Search messages</label><input id="historySearch" maxlength="300"><label for="historyScope">History scope</label><select id="historyScope"><option value="all">All messages</option><option value="conversation">Current conversation</option></select><button type="submit" class="secondary">Search</button></form>
      <div class="button-row"><button id="showAllMessages" class="secondary">Show message history</button><button id="clearTopicResume" class="secondary">Clear topic continuation</button></div>
      <p id="topicDetail" class="memory-content" data-i18n-ignore></p><div id="topicDetailActions" class="button-row"></div>
      <div class="topic-bulk"><span id="selectedMessages" data-i18n-ignore></span><button id="selectMessagePage" class="secondary">Select this page</button><button id="clearMessageSelection" class="secondary">Clear selection</button>
        <button id="addTopicMessages">Add to checked topics</button><button id="removeTopicMessages" class="secondary">Remove from checked topics</button>
        <button id="releaseTopicMessages" class="secondary">Release manual assignments</button><button id="allowTopicMessages" class="secondary">Allow automatic assignment again</button>
        <button id="excludeTopicMessages" class="secondary">Keep without automatic topics</button><button id="undoTopicAssignment" class="secondary" disabled>Undo assignment change</button><button id="deleteSelectedMessages" class="danger">Delete selected messages</button></div>
      <div id="topicMessages"></div><div class="button-row"><button id="historyNewer" class="secondary">Newer messages</button><button id="historyOlder" class="secondary">Older messages</button></div>
    </section></div><p id="topicStatus" role="status" aria-live="polite"></p>`;
  document.body.append(dialog);
  const confirmation = document.createElement('dialog');
  confirmation.id = 'messageDeleteConfirmation';
  confirmation.className = 'message-delete-confirmation';
  confirmation.innerHTML = `<h2>Mark selected messages as deleted?</h2><p id="deleteMessageCount" data-i18n-ignore></p><p>Messages will be hidden from history, search, topics and AI context. Their original rows and attachments remain stored until permanent cleanup. Affected summaries will be invalidated.</p><h3>Attachments retained until cleanup</h3><ul id="deleteAttachmentList" data-i18n-ignore></ul><label class="checkbox"><input id="deleteMessageMemories" type="checkbox"> Also mark saved memories sourced from these messages as deleted</label><div id="deleteMemoryList" data-i18n-ignore></div><div class="button-row"><button id="confirmMessageDelete" class="danger">Yes, mark messages as deleted</button><button id="cancelMessageDelete" class="secondary">No, keep messages</button></div>`;
  document.body.append(confirmation);
  const cleanup = document.createElement('dialog');
  cleanup.id = 'messageCleanupConfirmation';
  cleanup.className = 'message-delete-confirmation';
  cleanup.innerHTML = `<h2>Permanently clean deleted messages?</h2><p>This permanently removes all messages marked as deleted, their attachments and memories marked with them. It cannot be undone in the app or by restoring the deleted rows in the current database. Existing exports and backups are retained.</p><p id="cleanupMessageCount" data-i18n-ignore></p><p id="cleanupAttachmentCount" data-i18n-ignore></p><p id="cleanupMemoryCount" data-i18n-ignore></p><div class="button-row"><button id="confirmMessageCleanup" class="danger">Yes, permanently clean deleted messages</button><button id="cancelMessageCleanup" class="secondary">No, keep stored data</button></div>`;
  document.body.append(cleanup);
  const openButton = document.createElement('button');
  openButton.type = 'button';
  openButton.className = 'secondary chat-topics-button';
  openButton.textContent = 'Topics and message history';
  el('supplementMenu').before(openButton);
  let working = false,
    busy = false,
    rows = [],
    topics = [],
    topicOffset = 0,
    topicFilter = null,
    activeConversation = null,
    next = null,
    cursors = [null],
    cursorIndex = 0,
    lastChecked = null,
    undo = null,
    preview = null,
    purgePreview = null,
    deletedCount = 0,
    request = 0;
  const selected = new Set(),
    checkedTopics = new Set();
  const note = (text, error = false) => {
    el('topicStatus').textContent = t(text);
    el('topicStatus').classList.toggle('error', error);
  };
  async function api(path, body) {
    const response = await fetch(
      path,
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Local-Token': window.HlasSettings.csrf,
            },
            body: JSON.stringify(body),
          },
    );
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'The request failed.');
    return data;
  }
  function controls() {
    const blocked = busy || working;
    for (const node of dialog.querySelectorAll('button,input,select')) node.disabled = blocked;
    el('closeTopics').disabled = false;
    for (const id of ['recomputeAll', 'recomputeUnassigned'])
      el(id).disabled = blocked || el('llmEnabled')?.checked === false;
    for (const id of ['addTopicMessages', 'removeTopicMessages', 'releaseTopicMessages'])
      el(id).disabled = blocked || !selected.size || !checkedTopics.size;
    for (const id of [
      'createTopic',
      'excludeTopicMessages',
      'allowTopicMessages',
      'deleteSelectedMessages',
    ])
      el(id).disabled = blocked || !selected.size;
    el('undoTopicAssignment').disabled = blocked || !undo;
    el('purgeDeletedMessages').disabled = blocked || deletedCount === 0;
    el('purgeDeletedMessages').textContent = t('Permanently clean deleted messages ({0})').replace(
      '{0}',
      String(deletedCount),
    );
    el('historyNewer').disabled = blocked || cursorIndex === 0;
    el('historyOlder').disabled = blocked || !next;
    el('topicPrevious').disabled = blocked || topicOffset === 0;
    el('topicNext').disabled = blocked || topics.length < 50;
    el('selectedMessages').textContent = t('Selected messages') + ': ' + selected.size;
    for (const node of confirmation.querySelectorAll('button,input')) node.disabled = blocked;
    for (const node of cleanup.querySelectorAll('button')) node.disabled = blocked;
  }
  function actionButton(text, action) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'secondary';
    node.textContent = text;
    node.onclick = action;
    return node;
  }
  async function mutate(path, body, success = 'Changes saved.') {
    if (working || busy) return null;
    working = true;
    controls();
    try {
      await window.HlasSettings.beforeSend();
      const data = await api(path, body);
      if (data.undo) undo = data.undo;
      await Promise.all([loadTopics(), loadMessages(), loadStatus()]);
      note(success);
      window.dispatchEvent(new Event('focus'));
      return data;
    } catch (error) {
      note(error.message, true);
      return null;
    } finally {
      working = false;
      controls();
    }
  }
  async function loadTopics() {
    const data = await api(
      '/api/chat/topics?q=' +
        encodeURIComponent(el('topicSearch').value) +
        '&offset=' +
        topicOffset,
    );
    topics = data.topics;
    const list = el('topicList');
    list.replaceChildren();
    if (!topics.length) {
      const p = document.createElement('p');
      p.textContent = 'No topics yet.';
      list.append(p);
    }
    for (const topic of topics) {
      const row = document.createElement('div');
      row.className = 'topic-list-entry';
      const label = document.createElement('label');
      label.className = 'checkbox';
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = checkedTopics.has(topic.id);
      check.setAttribute('aria-label', t('Select topic') + ': ' + topic.title);
      check.onchange = () => {
        if (check.checked) checkedTopics.add(topic.id);
        else checkedTopics.delete(topic.id);
        controls();
      };
      const title = document.createElement('span');
      title.textContent = topic.title;
      title.setAttribute('data-i18n-ignore', '');
      label.append(check, title);
      const count = document.createElement('small');
      count.textContent =
        topic.message_count + ' · ' + t(topic.state === 'closed' ? 'Closed topic' : 'Open topic');
      row.append(
        label,
        count,
        actionButton('Open topic', () => openTopic(topic)),
      );
      list.append(row);
    }
    if (topicFilter) {
      const latest = topics.find((topic) => topic.id === topicFilter.id);
      if (latest) topicFilter = latest;
      renderTopicDetail();
    }
    controls();
  }
  function renderTopicDetail() {
    const detail = el('topicDetail'),
      actions = el('topicDetailActions');
    actions.replaceChildren();
    el('historyHeading').textContent = topicFilter ? topicFilter.title : t('Message history');
    el('historyHeading').setAttribute('data-i18n-ignore', '');
    detail.textContent = topicFilter?.summary || '';
    if (!topicFilter) return;
    const topic = topicFilter;
    actions.append(
      actionButton('Resume this topic', () =>
        mutate(
          '/api/chat/topics/change',
          { action: 'resume', topic: topic.id },
          'Topic continuation selected. Future messages can still diverge.',
        ),
      ),
      actionButton('Rename topic', () => {
        const title = prompt(t('Topic name'), topic.title);
        if (title?.trim())
          mutate('/api/chat/topics/change', { action: 'rename', topic: topic.id, title });
      }),
      actionButton(topic.state === 'closed' ? 'Reopen topic' : 'Close topic', () =>
        mutate('/api/chat/topics/change', {
          action: topic.state === 'closed' ? 'reopen' : 'close',
          topic: topic.id,
        }),
      ),
      actionButton('Merge into checked topic', () => {
        const targets = [...checkedTopics].filter((id) => id !== topic.id);
        if (targets.length !== 1) {
          note('Check exactly one different target topic.', true);
          return;
        }
        if (confirm(t('Merge this topic into the checked topic? Messages are retained.')))
          mutate('/api/chat/topics/change', {
            action: 'merge',
            topic: topic.id,
            target: targets[0],
          }).then((data) => {
            if (data) {
              topicFilter = null;
              resetPages();
              loadMessages().catch((error) => note(error.message, true));
            }
          });
      }),
    );
  }
  async function openTopic(topic) {
    topicFilter = topic;
    el('historyScope').value = 'all';
    resetPages();
    renderTopicDetail();
    try {
      await loadMessages();
    } catch (error) {
      note(error.message, true);
    }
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
    if (topicFilter) params.set('topic', topicFilter.id);
    if (el('historyScope').value === 'conversation' && activeConversation)
      params.set('conversation', activeConversation);
    params.set('q', el('historySearch').value);
    const data = await api('/api/chat/messages?' + params);
    if (sequence !== request) return;
    rows = data.messages;
    next = data.next;
    lastChecked = null;
    renderMessages();
    controls();
  }
  function renderMessages() {
    const list = el('topicMessages');
    list.replaceChildren();
    if (!rows.length) {
      const p = document.createElement('p');
      p.textContent = 'No messages on this page.';
      list.append(p);
    }
    rows.forEach((message, index) => {
      const article = document.createElement('article');
      article.className = 'topic-message';
      article.dataset.messageId = message.id;
      const label = document.createElement('label');
      label.className = 'checkbox';
      const check = document.createElement('input');
      check.type = 'checkbox';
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
      const heading = document.createElement('span');
      heading.textContent =
        '#' +
        message.id +
        ' · ' +
        t(message.role === 'user' ? 'You' : 'Assistant') +
        ' · ' +
        new Date(message.created_at).toLocaleString(window.HlasI18n?.locale);
      heading.setAttribute('data-i18n-ignore', '');
      label.append(check, heading);
      const content = document.createElement('p');
      content.className = 'memory-content';
      content.textContent = message.content;
      content.setAttribute('data-i18n-ignore', '');
      const badges = document.createElement('div');
      badges.className = 'topic-badges';
      for (const topic of message.topics) {
        const badge = document.createElement('span');
        badge.className = 'topic-badge' + (topic.origin === 'manual' ? ' manual' : '');
        badge.setAttribute('data-i18n-ignore', '');
        badge.textContent =
          topic.title + (topic.origin === 'manual' ? ' · ' + t('Manual assignment') : '');
        badges.append(badge);
      }
      if (message.topic_excluded) {
        const badge = document.createElement('span');
        badge.textContent = 'Automatic assignment excluded';
        badges.append(badge);
      }
      for (const topic of message.blocked_topics) {
        const badge = document.createElement('span');
        badge.setAttribute('data-i18n-ignore', '');
        badge.textContent = t('Assignment blocked') + ': ' + topic.title;
        badges.append(badge);
      }
      article.append(label, content, badges);
      for (const file of message.attachments) {
        const a = document.createElement('a');
        a.href = '/api/chat/attachment?id=' + encodeURIComponent(file.id);
        a.textContent = '📎 ' + file.name;
        a.download = file.name;
        a.setAttribute('data-i18n-ignore', '');
        article.append(a);
      }
      list.append(article);
    });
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
  async function show() {
    if (!dialog.open) dialog.showModal();
    activeConversation = el('conversationPicker').value || activeConversation;
    try {
      await Promise.all([loadTopics(), loadMessages(), loadStatus()]);
      note('Ready.');
    } catch (error) {
      note(error.message, true);
    }
    controls();
  }
  async function assign(action) {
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
      topics: [...checkedTopics],
      action,
    });
  }
  openButton.onclick = show;
  el('manageTopics').onclick = show;
  el('closeTopics').onclick = () => dialog.close();
  el('topicSearchForm').onsubmit = (event) => {
    event.preventDefault();
    topicOffset = 0;
    loadTopics().catch((error) => note(error.message, true));
  };
  el('historySearchForm').onsubmit = (event) => {
    event.preventDefault();
    resetPages();
    loadMessages().catch((error) => note(error.message, true));
  };
  el('showAllMessages').onclick = () => {
    topicFilter = null;
    resetPages();
    renderTopicDetail();
    loadMessages().catch((error) => note(error.message, true));
  };
  el('topicPrevious').onclick = () => {
    topicOffset = Math.max(0, topicOffset - 50);
    loadTopics().catch((error) => note(error.message, true));
  };
  el('topicNext').onclick = () => {
    topicOffset += 50;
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
  el('selectMessagePage').onclick = () => {
    for (const row of rows) selected.add(row.id);
    if (selected.size > 500) {
      selected.clear();
      note('Select at most 500 messages at once.', true);
    }
    renderMessages();
    controls();
  };
  el('clearMessageSelection').onclick = () => {
    selected.clear();
    renderMessages();
    controls();
  };
  for (const [id, action] of [
    ['addTopicMessages', 'add'],
    ['removeTopicMessages', 'remove'],
    ['releaseTopicMessages', 'release'],
    ['allowTopicMessages', 'allow'],
    ['excludeTopicMessages', 'exclude'],
  ])
    el(id).onclick = () => assign(action);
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
    const data = await mutate('/api/chat/topics/change', { action: 'create', title });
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
    activeConversation = event.detail.id;
  });
  window.addEventListener('hlas:ui-language', () => {
    if (dialog.open) {
      renderMessages();
      renderTopicDetail();
      controls();
      loadStatus().catch((error) => note(error.message, true));
    }
  });
  const timer = setInterval(() => {
    if (dialog.open && !working) loadStatus().catch((error) => note(error.message, true));
  }, 10000);
  window.addEventListener('pagehide', () => clearInterval(timer), { once: true });
  controls();
})();
