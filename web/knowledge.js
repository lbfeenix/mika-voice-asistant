(() => {
  'use strict';
  const cloneTemplate = (id) =>
    document.getElementById(id).content.firstElementChild.cloneNode(true);

  const el = (id) => document.getElementById(id);
  const t = (text) => window.HlasI18n?.t(text) ?? text;
  const dialog = el('knowledgeDialog');
  const tablist = el('knowledgeNavigation');
  const tabs = [...tablist.querySelectorAll('[role="tab"]')];
  const selectTab = window.HlasDialogs.tabs(tablist, (tab) =>
    browse(tab.dataset.kind, '', 0, false).catch(report),
  );
  const status = el('knowledgeStatus');
  const kinds = {
    conversation: 'Conversations',
    memory: 'Memory',
    project: 'Projects',
    topic: 'Topics',
  };
  const areaEntries = () =>
    Object.entries(kinds).sort((a, b) => t(a[1]).localeCompare(t(b[1]), window.HlasI18n?.language));
  let view = { kind: 'memory' };
  let ticket = 0;
  let content = el('knowledgeMemoryPanel');
  let pins = [];
  let pinTicket = 0;
  let lastMap = {};
  let lastConversation;

  function node(element, label, literal = false) {
    if (literal) element.setAttribute('data-i18n-ignore', '');
    if (label !== undefined) element.textContent = literal ? label : t(label);
    return element;
  }

  function button(label, run, literal = false) {
    const control = node(cloneTemplate('knowledgeControlTemplate'), label, literal);
    control.onclick = async () => {
      control.disabled = true;
      try {
        await run();
      } catch (error) {
        feedback(error.message);
      } finally {
        control.disabled = false;
      }
    };
    return control;
  }

  function feedback(message = '') {
    status.textContent = t(message);
  }

  function title(item) {
    return item.system ? t('Memories') : item.title;
  }

  async function api(parameters = {}, body) {
    const headers = { 'X-Local-Token': window.HlasSettings.csrf };
    if (body) headers['Content-Type'] = 'application/json';
    const query = new URLSearchParams(parameters);
    const response = await fetch('/api/chat/knowledge' + (query.size ? '?' + query : ''), {
      method: body ? 'POST' : 'GET',
      headers,
      body: body && JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Knowledge could not be loaded.');
    return result;
  }

  function renderPins() {
    window.HlasProjectOrbit?.setItems(
      pins.map((item) => ({ topic: item.id, kind: item.kind, label: title(item) })),
      (id, kind, control) => open(kind, id, control),
      'knowledge',
    );
    window.dispatchEvent(new Event('hlas:knowledge-pins'));
  }

  async function refreshPins() {
    const request = ++pinTicket;
    const result = await api();
    if (request !== pinTicket) return;
    pins = result.pins;
    renderPins();
  }

  function sortTabs() {
    const label = (tab) => t(kinds[tab.dataset.kind] ?? 'Pinned bubbles');
    const ordered = [...tabs].sort((a, b) =>
      label(a).localeCompare(label(b), window.HlasI18n?.language),
    );
    if (ordered.some((tab, index) => tab !== tablist.children[index])) {
      const focused = document.activeElement;
      tablist.append(...ordered);
      if (tabs.includes(focused)) focused.focus();
    }
  }

  function selectArea(kind) {
    const tab = tabs.find((item) => item.dataset.kind === kind);
    selectTab(tab);
    content.replaceChildren();
    content = el(tab.getAttribute('aria-controls'));
    dialog.scrollTop = 0;
  }

  function itemButton(kind, item) {
    const control = button(title(item), () => open(kind, item.id), true);
    control.classList.add('knowledge-item');
    return control;
  }

  function searchForm(query, submit) {
    const form = cloneTemplate('knowledgeSearchFormTemplate');
    const input = form.querySelector('input');
    input.value = query;
    form.onsubmit = async (event) => {
      event.preventDefault();
      try {
        await submit(input.value.trim());
      } catch (error) {
        feedback(error.message);
      }
    };
    return form;
  }

  async function browse(kind, query = '', offset = 0, focusHeading = true) {
    const request = ++ticket;
    view = { kind, query, offset };
    selectArea(kind);
    feedback('Loading…');
    const data = kind === 'pins' ? await api() : await api({ kind, query, offset });
    if (request !== ticket || !dialog.open) return;
    feedback();
    const page = cloneTemplate('knowledgeBrowseTemplate');
    const heading = node(page.querySelector('h3'), kinds[kind] ?? 'Pinned bubbles');
    content.append(page);
    const body = page.querySelector('[data-items]');
    const items = data.items ?? data.pins;
    if (kind === 'memory') {
      body.append(
        summarySection(data.summary),
        editor(
          'Edit memory summary',
          [['summary', 'Summary', data.summary, 6000, true]],
          (values) =>
            mutate({ action: 'save-overview', kind, ...values }, () => browse(kind, query, offset)),
        ),
      );
    }
    if (kind !== 'pins') body.append(searchForm(query, (value) => browse(kind, value)));
    if (kind === 'memory' || kind === 'project') {
      body.append(
        editor(kind === 'memory' ? 'New memory list' : 'New project', entityFields(), (values) =>
          mutate({ action: 'save', kind, ...values }, (result) => open(kind, result.id)),
        ),
      );
    }
    const list = cloneTemplate('knowledgeListTemplate');
    list.append(...items.map((item) => itemButton(item.kind ?? kind, item)));
    if (!items.length) list.append(node(document.createElement('p'), 'No items found.'));
    body.append(list);
    pages(body, offset, data.next, (next) => browse(kind, query, next));
    if (focusHeading) heading.focus();
  }

  function pages(parent, offset, next, load) {
    const row = cloneTemplate('knowledgePagerTemplate');
    const previous = row.querySelector('[data-previous]');
    const following = row.querySelector('[data-next]');
    if (offset > 0) previous.onclick = () => load(Math.max(0, offset - 30));
    else previous.remove();
    if (next != null) following.onclick = () => load(next);
    else following.remove();
    if (offset > 0 || next != null) parent.append(row);
  }

  function entityFields(item = {}) {
    const fields = [
      ['author', 'Author', item.author, 120],
      ['summary', 'Summary', item.summary, 6000, true],
    ];
    if (!item.system) fields.unshift(['title', 'Name', item.title, 120, false, true]);
    return fields;
  }

  function editor(label, fields, save) {
    const disclosure = cloneTemplate('knowledgeEditorTemplate');
    disclosure.querySelector('summary').textContent = t(label);
    const form = disclosure.querySelector('form');
    const controls = new Map();
    for (const [key, caption, value, limit, multiline, required] of fields) {
      const field = cloneTemplate(
        multiline ? 'knowledgeMultilineFieldTemplate' : 'knowledgeSingleLineFieldTemplate',
      );
      field.querySelector('span').textContent = t(caption);
      const input = field.querySelector('[data-value]');
      input.maxLength = limit;
      input.required = Boolean(required);
      input.value = value ?? '';
      form.querySelector('[data-fields]').append(field);
      controls.set(key, input);
    }
    const submit = form.querySelector('button[type="submit"]');
    form.onsubmit = async (event) => {
      event.preventDefault();
      submit.disabled = true;
      try {
        await save(Object.fromEntries([...controls].map(([key, input]) => [key, input.value])));
      } catch (error) {
        feedback(error.message);
      } finally {
        submit.disabled = false;
      }
    };
    return disclosure;
  }

  async function mutate(body, after) {
    feedback();
    const request = ticket;
    const result = await api({}, body);
    refreshPins().catch(report);
    refreshMap(false);
    if (request === ticket) await after(result);
  }

  function metadata(item) {
    const row = cloneTemplate('knowledgeMetaTemplate');
    const format = (value) => new Date(value).toLocaleString(window.HlasI18n?.language);
    for (const [key, value] of Object.entries({
      author: item.author,
      created: item.created_at && format(item.created_at),
      updated: item.updated_at && format(item.updated_at),
    })) {
      const field = row.querySelector('[data-meta="' + key + '"]');
      const term = row.querySelector('[data-term="' + key + '"]');
      if (value) field.textContent = value;
      else {
        field.remove();
        term.remove();
      }
    }
    return row;
  }

  function summarySection(text) {
    const section = cloneTemplate('knowledgeSummaryTemplate');
    if (text) {
      const content = section.querySelector('[data-summary]');
      content.textContent = text;
      content.setAttribute('data-i18n-ignore', '');
    }
    return section;
  }

  function entryEditor(item, entry, reload) {
    const fields = [['content', 'Content', entry?.content, item.system ? 1000 : 6000, true, true]];
    if (!item.system) {
      fields.unshift(['author', 'Author', entry?.author, 120]);
      fields.push(['source', 'Source message number', entry?.message_id, 19]);
    }
    return editor(entry ? 'Edit' : 'Add entry', fields, (values) =>
      mutate(
        { action: 'save-entry', kind: item.kind, id: item.id, entry: entry?.id, ...values },
        reload,
      ),
    );
  }

  function memoryEntry(item, entry, reload) {
    const row = cloneTemplate('knowledgeMemoryEntryTemplate');
    row.querySelector('[data-meta]').append(metadata(entry));
    row.querySelector('[data-content]').textContent = entry.content;
    row.querySelector('[data-editor]').append(entryEditor(item, entry, reload));
    if (entry.message_id)
      row.querySelector('[data-source]').append(sourceMessage(entry.message_id));
    row.querySelector('[data-delete]').onclick = () => {
      if (!window.confirm(t('Delete this memory entry?'))) return;
      return mutate(
        { action: 'delete-entry', kind: item.kind, id: item.id, entry: entry.id },
        reload,
      );
    };
    return row;
  }

  function messageEntry(entry) {
    const row = cloneTemplate('knowledgeMessageTemplate');
    row.querySelector('[data-role]').textContent = t(entry.role === 'user' ? 'User' : 'Assistant');
    row.querySelector('[data-number]').textContent = '#' + entry.id;
    row.querySelector('[data-meta]').append(metadata(entry));
    row.querySelector('[data-content]').textContent = entry.content;
    const attachments = row.querySelector('[data-attachments]');
    for (const attachment of entry.attachments ?? []) {
      const link = node(cloneTemplate('recordAttachmentLinkTemplate'), attachment.name, true);
      link.href = '/api/chat/attachment?id=' + encodeURIComponent(attachment.id);
      attachments.append(link);
    }
    return row;
  }

  function sourceMessage(id) {
    const disclosure = cloneTemplate('knowledgeSourceTemplate');
    disclosure.querySelector('[data-reference]').textContent = '#' + id;
    const body = disclosure.querySelector('[data-content]');
    disclosure.addEventListener('toggle', async () => {
      if (!disclosure.open) return;
      body.replaceChildren(node(document.createElement('p'), 'Loading…'));
      try {
        const { source } = await api({ message: id });
        if (disclosure.open) {
          body.replaceChildren(
            source ? messageEntry(source) : node(document.createElement('p'), 'Source unavailable'),
          );
        }
      } catch (error) {
        body.replaceChildren(node(document.createElement('p'), error.message));
      }
    });
    return disclosure;
  }

  function projectLinks(item, reload) {
    const disclosure = cloneTemplate('knowledgeLinkPickerTemplate');
    const result = disclosure.querySelector('[data-results]');
    const type = disclosure.querySelector('select');
    for (const [kind, label] of areaEntries().filter(([kind]) => kind !== 'project')) {
      const option = new Option(t(label));
      option.value = kind;
      type.append(option);
    }
    let revision = 0;
    async function candidates(query = '', offset = 0) {
      const current = ++revision;
      const kind = type.value;
      const data = await api({ kind, query, offset });
      if (current !== revision) return;
      const linked = new Set(
        item.items.filter((entry) => entry.kind === kind).map((entry) => entry.id),
      );
      const rows = data.items.map((entry) => {
        const control = button(
          title(entry),
          () => mutate({ action: 'link', id: item.id, kind, target: entry.id }, reload),
          true,
        );
        control.disabled = linked.has(entry.id);
        return control;
      });
      result.replaceChildren(...rows);
      if (!rows.length) result.append(node(document.createElement('p'), 'No items found.'));
      pages(result, offset, data.next, (next) => candidates(query, next));
    }
    disclosure.querySelector('[data-search]').append(searchForm('', candidates));
    disclosure.addEventListener('toggle', () => {
      if (disclosure.open && !result.children.length) candidates().catch(report);
    });
    type.onchange = () => candidates().catch(report);
    return disclosure;
  }

  function links(parent, heading, entries, project, reload) {
    if (!entries.length) return;
    const section = cloneTemplate('knowledgeLinksTemplate');
    section.querySelector('h4').textContent = t(heading);
    const list = section.querySelector('[data-items]');
    for (const entry of entries) {
      const row = cloneTemplate('knowledgeRowTemplate');
      row.append(itemButton(entry.kind, entry));
      if (project) {
        const unlink = button('Unlink', () =>
          mutate({ action: 'unlink', id: project.id, kind: entry.kind, target: entry.id }, reload),
        );
        unlink.setAttribute('aria-label', t('Unlink') + ' ' + title(entry));
        row.append(unlink);
      }
      if (entry.message_count)
        row.append(node(document.createElement('span'), String(entry.message_count), true));
      list.append(row);
    }
    parent.append(section);
  }

  async function show(kind, id, offset = 0) {
    const request = ++ticket;
    view = { kind, id, offset };
    selectArea(kind);
    feedback('Loading…');
    const item = await api({ kind, id, offset });
    if (request !== ticket || !dialog.open) return;
    feedback();
    const reload = () => show(kind, id, offset);
    const editable = kind === 'memory' || kind === 'project';
    const page = cloneTemplate('knowledgeDetailTemplate');
    const heading = node(page.querySelector('h3'), title(item), true);
    page.querySelector('[data-item-meta]').append(metadata(item));
    const actions = page.querySelector('[data-actions]');
    const body = page.querySelector('[data-item-content]');
    actions.append(
      button(item.pinned ? 'Unpin bubble' : 'Pin as bubble', () =>
        mutate({ action: item.pinned ? 'unpin' : 'pin', kind, id }, reload),
      ),
    );
    if (kind === 'topic' && window.HlasProjectBubble?.contains(id)) {
      const control = button('Legacy project records', () =>
        window.HlasProjectBubble.edit(item, 'project', control),
      );
      window.HlasDialogs.markOpener(control, 'projectBubbleEditor');
      actions.append(control);
    }
    if (editable && !item.system) {
      actions.append(
        button('Delete', () => {
          if (!window.confirm(t('Delete this knowledge item?'))) return;
          return mutate({ action: 'delete', kind, id }, () => browse(kind));
        }),
      );
    }
    content.append(page);
    body.append(summarySection(item.summary));
    if (editable) {
      body.append(
        editor('Edit details', entityFields(item), (values) =>
          mutate({ action: 'save', kind, id, ...values }, reload),
        ),
      );
    }
    if (kind === 'project') {
      body.append(projectLinks(item, () => show(kind, id)));
      for (const [targetKind, label] of areaEntries()) {
        links(
          body,
          label,
          item.items.filter((entry) => entry.kind === targetKind),
          item,
          reload,
        );
      }
      if (!item.items.length) body.append(node(document.createElement('p'), 'No linked items.'));
    } else {
      links(body, 'Projects', item.projects ?? []);
      if (kind === 'conversation') links(body, 'Topics', item.related ?? []);
      if (kind === 'topic') links(body, 'Conversations', item.related ?? []);
      const entries = page.querySelector('[data-item-entries]');
      entries.hidden = false;
      entries.querySelector('h4').textContent = t(kind === 'memory' ? 'Entries' : 'Messages');
      const items = entries.querySelector('[data-items]');
      if (kind === 'memory') items.append(entryEditor(item, null, () => show(kind, id)));
      for (const entry of item.items) {
        items.append(kind === 'memory' ? memoryEntry(item, entry, reload) : messageEntry(entry));
      }
      if (!item.items.length) items.append(node(document.createElement('p'), 'No items found.'));
    }
    pages(body, offset, item.next, (next) => show(kind, id, next));
    heading.focus();
  }

  function report(error) {
    if (dialog.open) feedback(error.message);
    else window.HlasSettings.notify(error.message, true);
  }

  async function open(kind = 'memory', id, control) {
    if (control && window.HlasDialogs.closeFrom(dialog, control)) return;
    if (control || !dialog.open) window.HlasDialogs.show(dialog, control);
    try {
      if (id) await show(kind, id);
      else await browse(kind);
    } catch (error) {
      report(error);
    }
  }

  function drawMap(counts) {
    const map = el('knowledgeMap');
    const basics = cloneTemplate('knowledgeMapBranchesTemplate');
    function area(kind, label, description) {
      const group = cloneTemplate('knowledgeMapAreaTemplate');
      const control = group.querySelector('button');
      control.textContent = t(label);
      control.onclick = () => open(kind, undefined, control);
      const count = group.querySelector('[data-count]');
      count.textContent = String(counts[kind] ?? '');
      count.dataset.kind = kind;
      group.querySelector('p').textContent = t(description);
      return group;
    }
    const descriptions = {
      conversation: 'Where messages were exchanged.',
      memory: 'Saved memories and named lists.',
      topic: 'Messages grouped by subject.',
    };
    for (const [kind, label] of areaEntries().filter(([kind]) => kind !== 'project')) {
      basics.append(area(kind, label, descriptions[kind]));
    }
    const project = area(
      'project',
      'Projects',
      'Projects link conversations, memory lists, and topics.',
    );
    project.className = 'knowledge-map-project';
    map.replaceChildren(
      project,
      basics,
      node(document.createElement('p'), 'Any item can be pinned as a bubble.'),
    );
  }

  async function refreshMap(redraw = true) {
    const panel = el('helpKnowledgePanel');
    if (panel.hidden || !el('helpDialog').open) return;
    if (redraw) drawMap(lastMap);
    try {
      lastMap = (await api({ overview: 1 })).counts;
      for (const count of el('knowledgeMap').querySelectorAll('[data-kind]')) {
        count.textContent = String(lastMap[count.dataset.kind] ?? '');
      }
    } catch (error) {
      const errorText = node(document.createElement('p'), error.message);
      errorText.setAttribute('role', 'status');
      el('knowledgeMap').append(errorText);
    }
  }

  el('openKnowledge').onclick = ({ currentTarget }) => open('memory', undefined, currentTarget);
  el('closeKnowledge').onclick = () => dialog.close();
  el('viewConversationKnowledge').onclick = ({ currentTarget }) =>
    open('conversation', el('conversationPicker').value || undefined, currentTarget);
  dialog.addEventListener('close', () => {
    if (!dialog.open) ++ticket;
  });
  el('helpDialog').addEventListener('help-tab-changed', refreshMap);
  for (const event of ['hlas:topics-changed', 'focus']) {
    window.addEventListener(event, () => refreshPins().catch(report));
  }
  window.addEventListener('hlas:chat-view', ({ detail }) => {
    if (detail.id === lastConversation) return;
    lastConversation = detail.id;
    refreshPins().catch(report);
  });
  window.addEventListener('hlas:ui-language', () => {
    sortTabs();
    renderPins();
    refreshMap();
    if (!dialog.open) return;
    if (view.id) show(view.kind, view.id, view.offset).catch(report);
    else browse(view.kind, view.query, view.offset).catch(report);
  });
  window.HlasKnowledge = { open };
  sortTabs();
  refreshPins().catch(report);
})();
