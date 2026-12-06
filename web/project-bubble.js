(() => {
  'use strict';
  const cloneTemplate = (id) =>
    document.getElementById(id).content.firstElementChild.cloneNode(true);

  const el = (id) => document.getElementById(id);
  const t = (text) => window.HlasI18n?.t(text) || text;
  const base = '/api/chat/project-bubble';
  const orbit = window.HlasProjectOrbit;
  const editor = el('projectBubbleEditor');
  const jarvis = el('jarvisAvatar');
  const avatar = el('avatarCanvas');
  const form = el('projectEditorForm');
  const feedback = el('projectEditorFeedback');
  const fields = {
    decision: ['projectEditorDecisions', 'Decision'],
    step: ['projectEditorSteps', 'Open step'],
  };
  let bubbles = [];
  let orbitSignature;
  let opening = false;
  let editState = null;
  let sourceDraft = [];
  let pickerRequest = 0;
  let refreshRequest = 0;
  let working = false;
  let busy = false;

  function node(element, text, userContent = false) {
    if (userContent) element.setAttribute('data-i18n-ignore', '');
    element.textContent = text;
    return element;
  }

  async function api(path, body) {
    const headers = { 'X-Local-Token': window.HlasSettings.csrf };
    const options = { headers };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      options.method = 'POST';
      options.body = JSON.stringify(body);
    }
    const response = await fetch(path, options);
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'The request failed.');
    return data;
  }

  function notify(error) {
    window.HlasSettings.notify(error.message, true);
  }

  function renderVisibility() {
    const visible =
      (orbit.hasItems?.() ?? bubbles.length > 0) &&
      el('projectBubblesVisible').checked &&
      el('avatarEnabled').checked &&
      !window.HlasResources?.active &&
      (jarvis?.hidden === false || avatar?.hidden === false);
    orbit.enable(visible);
  }

  function sourceLabel(source) {
    return source.available ? source.content || t('Message') : t('Source unavailable');
  }

  function renderSource(source) {
    const label = sourceLabel(source);
    if (!source.available) return node(document.createElement('span'), label, true);
    if (source.attachment_id) {
      const link = node(cloneTemplate('recordAttachmentLinkTemplate'), label, true);
      link.href = '/api/chat/attachment?id=' + encodeURIComponent(source.attachment_id);
      return link;
    }
    if (!source.id) return node(document.createElement('span'), label, true);
    const details = cloneTemplate('projectRecordSourceTemplate');
    const content = details.querySelector('[data-content]');
    content.setAttribute('role', 'status');
    details.querySelector('summary').textContent = label;
    details.addEventListener('toggle', async () => {
      if (!details.open) return;
      try {
        const record = await api(base + '/source?id=' + encodeURIComponent(source.id));
        content.textContent = record.available ? record.content : t('Source unavailable');
      } catch (error) {
        content.textContent = t(error.message);
      }
    });
    return details;
  }

  function renderOrbit() {
    const entries = bubbles.flatMap(({ topic_id: topic, title, kinds }) => [
      { topic, kind: 'project', label: title },
      ...[
        ['decision', 'Decisions'],
        ['step', 'Open steps'],
        ['source', 'Sources'],
      ]
        .filter(([kind]) => kinds.includes(kind))
        .map(([kind, label]) => ({ topic, kind, label: t(label), project: title })),
    ]);
    orbit.setItems(entries, (topic, kind, opener) => {
      const bubble = bubbles.find((item) => item.topic_id === topic);
      if (bubble) edit({ id: topic, title: bubble.title }, kind, opener);
    });
  }

  function renderControls() {
    const edited = bubbles.find((item) => item.topic_id === editState?.topic_id);
    el('resumeProjectEditor').disabled = busy || working || !edited || !!edited.active;
    el('clearProjectContext').disabled = busy || working;
  }

  function render(next) {
    const signature = JSON.stringify(
      next.map(({ topic_id, title, kinds }) => [topic_id, title, kinds]),
    );
    bubbles = next;
    if (signature !== orbitSignature) {
      orbitSignature = signature;
      renderOrbit();
    }
    renderVisibility();
    const active = bubbles.find((item) => item.active);
    el('projectChatContext').hidden = !active;
    el('projectChatTitle').textContent = active?.title || '';
    renderControls();
  }

  async function refresh(topic) {
    const request = ++refreshRequest;
    const data = await api(topic ? base + '?topic=' + encodeURIComponent(topic) : base);
    if (request === refreshRequest) render(data.bubbles);
    return data.bubble;
  }

  async function changeContext(clear = false) {
    const bubble = bubbles.find((item) =>
      clear ? item.active : item.topic_id === editState?.topic_id,
    );
    if (!bubble || busy || working) return;
    working = true;
    renderControls();
    try {
      if (editor.open) feedback.textContent = '';
      await window.HlasSettings.beforeSend();
      await api('/api/chat/topics/change', {
        action: clear ? 'clear-resume' : 'resume',
        topic: bubble.topic_id,
      });
      await refresh();
      if (!clear && editor.open) {
        if (editState.initialDraft === JSON.stringify(draft())) editor.close();
        else
          feedback.textContent = t(
            'Project is active in the conversation. Save to apply your edits.',
          );
      }
    } catch (error) {
      if (editor.open) feedback.textContent = t(error.message);
      else notify(error);
    } finally {
      working = false;
      renderControls();
    }
  }

  function addTextRecord(kind, record = {}, focus = false) {
    const [container, label] = fields[kind];
    const row = cloneTemplate('projectTextRecordTemplate');
    const input = row.querySelector('textarea');
    input.setAttribute('aria-label', t(label));
    input.value = record.content || '';
    if (record.id) input.dataset.id = record.id;
    row.querySelector('[data-remove]').onclick = () => row.remove();
    el(container).append(row);
    if (focus) input.focus();
  }

  function renderDraftSources() {
    const list = el('projectEditorSources');
    list.replaceChildren();
    for (const source of sourceDraft) {
      const entry = cloneTemplate('projectSourceEditorRowTemplate');
      entry.querySelector('[data-source]').append(renderSource(source));
      entry.querySelector('[data-remove]').onclick = () => {
        sourceDraft = sourceDraft.filter((item) => item !== source);
        renderDraftSources();
      };
      list.append(entry);
    }
  }

  function addSource(message, attachment = null) {
    const attachment_id = attachment?.id || null;
    if (
      sourceDraft.some(
        (source) => source.message_id === message.id && source.attachment_id === attachment_id,
      )
    ) {
      feedback.textContent = t('This source is already linked.');
      return;
    }
    sourceDraft.push({
      kind: 'source',
      message_id: message.id,
      attachment_id,
      available: true,
      content: attachment?.name || message.content.slice(0, 240),
    });
    feedback.textContent = t('Source linked. Save the project bubble to keep it.');
    renderDraftSources();
  }

  async function findSources(before = null) {
    const request = ++pickerRequest;
    const list = el('projectSourceResults');
    const more = el('moreProjectSources');
    const query = el('projectSourceQuery').value.trim();
    const params = new URLSearchParams({ q: query });
    if (!before) list.replaceChildren();
    if (before) params.set('before', before);
    more.hidden = true;
    const { messages, next } = await api('/api/chat/messages?' + params);
    if (request !== pickerRequest || !editor.open) return;
    for (const message of messages) {
      if (['pending', 'streaming'].includes(message.status)) continue;
      const article = cloneTemplate('projectSourceResultTemplate');
      article.querySelector('[data-content]').textContent = message.content.slice(0, 240);
      article.querySelector('[data-link]').onclick = () => addSource(message);
      const attachments = article.querySelector('[data-attachments]');
      for (const attachment of message.attachments) {
        const row = cloneTemplate('projectAttachmentResultTemplate');
        row.querySelector('[data-name]').textContent = attachment.name;
        const action = row.querySelector('[data-link]');
        action.onclick = () => addSource(message, attachment);
        action.setAttribute('aria-label', t('Link attachment') + ' · ' + attachment.name);
        attachments.append(row);
      }
      list.append(article);
    }
    if (!list.childElementCount)
      list.append(node(document.createElement('p'), t('No messages on this page.')));
    more.onclick = () => findSources(next).catch(notify);
    more.hidden = !next;
  }

  async function edit(topic, kind = 'project', opener = null) {
    if (opener && window.HlasDialogs.closeFrom(editor, opener)) return;
    if (opening || working) return;
    const previousDraft = editor.open ? JSON.stringify(draft()) : null;
    if (
      previousDraft &&
      previousDraft !== editState.initialDraft &&
      !confirm(t('Discard unsaved project edits?'))
    )
      return;
    opening = true;
    try {
      const current = await refresh(topic.id);
      if (previousDraft && (!editor.open || previousDraft !== JSON.stringify(draft()))) return;
      ++pickerRequest;
      const status = current?.records.find((record) => record.kind === 'status');
      editState = { topic_id: topic.id, revision: current?.revision, statusId: status?.id };
      el('projectEditorTopic').textContent = current?.title || topic.title;
      el('projectEditorStatus').value = status?.content || '';
      el('shareProjectBubble').checked = !!current?.shared;
      el('removeProjectBubble').hidden = !current;
      el('resumeProjectEditor').hidden = !current;
      for (const [kind, [container]] of Object.entries(fields)) {
        el(container).replaceChildren();
        for (const record of current?.records || []) {
          if (record.kind === kind) addTextRecord(kind, record);
        }
      }
      sourceDraft = current?.records.filter((record) => record.kind === 'source') || [];
      renderDraftSources();
      el('projectSourcePicker').open = false;
      el('projectSourceQuery').value = '';
      el('projectSourceResults').replaceChildren();
      el('moreProjectSources').hidden = true;
      feedback.textContent = '';
      editState.initialDraft = JSON.stringify(draft());
      window.HlasDialogs.show(editor, opener);
      renderControls();
      const field = fields[kind] && el(fields[kind][0]).querySelector('textarea');
      (kind === 'source'
        ? el('projectEditorSourcesTitle')
        : field || el('projectEditorStatus')
      ).focus();
    } catch (error) {
      notify(error);
    } finally {
      opening = false;
    }
  }

  function draft() {
    const records = [
      { kind: 'status', id: editState.statusId, content: el('projectEditorStatus').value },
    ];
    for (const [kind, [container]] of Object.entries(fields)) {
      for (const input of el(container).querySelectorAll('textarea')) {
        if (input.value.trim()) records.push({ kind, id: input.dataset.id, content: input.value });
      }
    }
    records.push(
      ...sourceDraft.map(({ kind, id, message_id, attachment_id }) => ({
        kind,
        id,
        message_id,
        attachment_id,
      })),
    );
    return { shared: el('shareProjectBubble').checked, records };
  }

  async function save(remove = false) {
    if (!editState || working) return;
    if (remove && !confirm(t('Remove this project bubble and its entries?'))) return;
    working = true;
    renderControls();
    const controls = [...form.elements].filter((control) => !control.disabled);
    try {
      for (const control of controls) control.disabled = true;
      feedback.textContent = '';
      const data = await api(base, {
        topic_id: editState.topic_id,
        revision: editState.revision,
        action: remove ? 'remove' : 'save',
        ...draft(),
      });
      ++refreshRequest;
      render(data.bubbles);
      editor.close();
    } catch (error) {
      feedback.textContent = t(error.message);
    } finally {
      working = false;
      for (const control of controls) control.disabled = false;
      renderControls();
    }
  }

  el('resumeProjectEditor').onclick = () => changeContext();
  el('clearProjectContext').onclick = () => changeContext(true);
  el('closeProjectEditor').onclick = () => editor.close();
  editor.addEventListener('close', () => {
    if (!editor.open) ++pickerRequest;
  });
  el('addProjectDecision').onclick = () => addTextRecord('decision', {}, true);
  el('addProjectStep').onclick = () => addTextRecord('step', {}, true);
  el('searchProjectSources').onclick = () => findSources().catch(notify);
  el('projectSourcePicker').addEventListener('toggle', () => {
    if (el('projectSourcePicker').open && !el('projectSourceResults').childElementCount)
      findSources().catch(notify);
  });
  el('projectSourceQuery').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    findSources().catch(notify);
  });
  el('removeProjectBubble').onclick = () => save(true);
  form.onsubmit = (event) => {
    event.preventDefault();
    save();
  };
  el('projectBubblesVisible').addEventListener('change', renderVisibility);
  el('avatarEnabled').addEventListener('change', renderVisibility);
  const visibilityObserver = new MutationObserver(renderVisibility);
  for (const canvas of [avatar, jarvis].filter(Boolean))
    visibilityObserver.observe(canvas, { attributeFilter: ['hidden'] });
  window.addEventListener('hlas:desktop-mode', renderVisibility);
  window.addEventListener('hlas:display-settings', renderVisibility);
  window.addEventListener('hlas:resource-state', renderVisibility);
  window.addEventListener('hlas:knowledge-pins', renderVisibility);
  window.addEventListener('hlas:chat-state', (event) => {
    busy = event.detail.busy;
    renderControls();
  });
  window.addEventListener('hlas:ui-language', renderOrbit);
  for (const name of ['hlas:topics-changed', 'hlas:chat-view']) {
    window.addEventListener(name, () => refresh().catch(notify));
  }
  window.addEventListener('focus', (event) => {
    if (event.isTrusted) refresh().catch(notify);
  });
  window.HlasProjectBubble = {
    edit,
    contains: (id) => bubbles.some(({ topic_id }) => topic_id === id),
  };
  refresh().catch(notify);
})();
