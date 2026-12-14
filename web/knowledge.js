(() => {
  'use strict';
  const cloneTemplate = (id) =>
    document.getElementById(id).content.firstElementChild.cloneNode(true);

  const el = (id) => document.getElementById(id);
  const t = (text) => window.HlasI18n?.t(text) ?? text;
  const dialog = el('knowledgeDialog');
  const bubbleDialog = el('knowledgeBubbleDialog');
  const bubbleHeading = el('knowledgeBubbleHeading');
  const bubbleContent = el('knowledgeBubbleContent');
  const bubbleStatus = el('knowledgeBubbleStatus');
  const bubbleClose = el('closeKnowledgeBubble');
  const tablist = el('knowledgeNavigation');
  const tabs = [...tablist.querySelectorAll('[role="tab"]')];
  const orbit = window.HlasProjectOrbit;
  const avatar = el('avatarCanvas');
  const jarvis = el('jarvisAvatar');
  const avatarEnabled = el('avatarEnabled');
  const bubblesVisible = el('projectBubblesVisible');
  const selectTab = window.HlasDialogs.tabs(tablist, (tab) =>
    (tab.dataset.kind === 'history' ? history() : browse(tab.dataset.kind, '', 0, false)).catch(
      report,
    ),
  );
  const status = el('knowledgeStatus');
  const kinds = {
    conversation: 'Conversations',
    memory: 'Memory',
    project: 'Projects',
    topic: 'Topics',
  };
  function nameOrder() {
    const language = window.HlasI18n?.language;
    const options = { sensitivity: 'base' };
    return (
      window.HlasNameOrder?.(language, options) ?? new Intl.Collator(language, options).compare
    );
  }
  function areaEntries() {
    const compare = nameOrder();
    return Object.entries(kinds).sort((a, b) => compare(t(a[1]), t(b[1])));
  }
  let view = { kind: 'history' };
  let ticket = 0;
  let content;
  let pins = [];
  let bubbleType = '';
  let pinTicket = 0;
  let lastChatView;
  let bubbleDetail;

  function node(element, label, literal = false) {
    if (literal) element.setAttribute('data-i18n-ignore', '');
    if (label !== undefined) element.textContent = literal ? label : t(label);
    return element;
  }

  function button(label, run, literal = false, onError = report) {
    const control = node(cloneTemplate('knowledgeControlTemplate'), label, literal);
    control.onclick = async () => {
      control.disabled = true;
      try {
        await run();
      } catch (error) {
        onError(error);
      } finally {
        control.disabled = false;
      }
    };
    return control;
  }

  function feedback(message = '') {
    status.textContent = t(message);
  }

  function bubbleFeedback(message = '') {
    bubbleStatus.textContent = t(message);
    bubbleStatus.hidden = !message;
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
    orbit?.setItems(
      pins.map((item) => ({
        topic: item.id,
        kind: item.kind,
        label: title(item),
        system: item.system,
        updatedAt: item.activity_at,
      })),
      openBubble,
    );
    renderOrbitVisibility();
    if (dialog.open && view.kind === 'pins')
      renderBubbleList(content?.querySelector('[data-bubble-list]'));
  }

  function renderOrbitVisibility() {
    orbit?.enable(
      orbit.hasItems() &&
        bubblesVisible.checked &&
        avatarEnabled.checked &&
        !window.HlasResources?.active &&
        (jarvis?.hidden === false || avatar?.hidden === false),
    );
  }

  async function refreshPins() {
    const request = ++pinTicket;
    const result = await api();
    if (request !== pinTicket) return;
    pins = result.pins;
    renderPins();
  }

  function selectArea(kind) {
    const tab = tabs.find((item) => item.dataset.kind === kind);
    selectTab(tab);
    content?.replaceChildren();
    content = kind === 'history' ? null : el(tab.getAttribute('aria-controls'));
    dialog.scrollTop = 0;
  }

  async function history(filter, focusSearch = false) {
    ++ticket;
    view = { kind: 'history' };
    selectArea('history');
    feedback();
    await window.HlasTopics.show(filter, focusSearch);
  }

  async function returnToQuestion() {
    try {
      await window.HlasConversationView.focusQuestion();
      if (dialog.open) dialog.close();
    } catch (error) {
      report(error);
    }
  }

  function itemRow(label, run, onError) {
    const row = cloneTemplate('knowledgeRowTemplate');
    const control = button(label, run, true, onError);
    control.className = 'knowledge-item';
    row.append(control);
    return row;
  }

  function renderBubbleList(list) {
    if (!list) return;
    const compare = nameOrder();
    const entries = (orbit?.getEntries() ?? [])
      .filter(({ kind }) => !bubbleType || bubbleType === kind)
      .sort((a, b) => Number(!!b.system) - Number(!!a.system) || compare(a.label, b.label));
    const signature = JSON.stringify(
      entries.map(({ key, label, tooltip }) => [key, label, tooltip]),
    );
    if (signature === view.bubbleListSignature) return;
    view.bubbleListSignature = signature;
    const focused = document.activeElement;
    const previous = new Map([...list.children].map((row) => [row.dataset.bubbleKey, row]));
    const rows = entries.map(({ key, topic, kind, label, tooltip }) => {
      const row = previous.get(key) ?? disclosureRow({ id: topic, kind, title: label }, kind);
      row.dataset.bubbleKey = key;
      const summary = row.querySelector('summary');
      summary.textContent = label;
      summary.title = tooltip;
      return row;
    });
    const hadFocus = list.contains(focused);
    list.replaceChildren(...rows);
    if (!rows.length) list.append(node(document.createElement('li'), 'No items found.'));
    if (hadFocus)
      (list.contains(focused) ? focused : el('knowledgeBubbleType')).focus({ preventScroll: true });
  }

  function searchForm(query, submit, onError = report) {
    const form = cloneTemplate('knowledgeSearchFormTemplate');
    const input = form.querySelector('input');
    input.value = query;
    form.onsubmit = async (event) => {
      event.preventDefault();
      try {
        await submit(input.value.trim());
      } catch (error) {
        onError(error);
      }
    };
    return form;
  }

  async function browse(kind, query = '', offset = 0, focusSearch = true, target) {
    const request = ++ticket;
    view = { kind, query, offset };
    selectArea(kind);
    feedback('Loading…');
    const parameters = kind === 'map' ? { overview: 1 } : { kind, query, offset };
    const data = kind === 'pins' ? await refreshPins() : await api(parameters);
    if (request !== ticket || !dialog.open) return;
    feedback();
    if (kind === 'map') {
      drawMap(data.counts);
      return;
    }
    if (kind === 'pins') {
      const list = cloneTemplate('knowledgeListTemplate');
      list.dataset.bubbleList = '';
      const filter = cloneTemplate('knowledgeBubbleTypeTemplate');
      for (const [type, label] of areaEntries()) {
        filter.append(new Option(t(label), type));
      }
      filter.value = bubbleType;
      filter.onchange = () => {
        bubbleType = filter.value;
        renderBubbleList(list);
      };
      content.append(filter, list);
      renderBubbleList(list);
      if (!expandListedItem(list, target) && focusSearch) filter.focus();
      return;
    }
    const items = [...data.items];
    let extra;
    let targetError;
    if (target && !items.some((item) => item.id === target.id)) {
      try {
        extra = await api({ kind, id: target.id, offset: target.offset ?? 0 });
      } catch (error) {
        targetError = error;
      }
      if (request !== ticket || !dialog.open) return;
    }
    if (extra) {
      const compare = nameOrder();
      items.push(extra);
      items.sort((a, b) => Number(!!b.system) - Number(!!a.system) || compare(title(a), title(b)));
    }
    if (kind === 'memory') {
      content.append(
        summarySection(data.summary),
        editor(
          'Edit memory summary',
          [['summary', 'Summary', data.summary, 6000, true]],
          (values) =>
            mutate({ action: 'save-overview', kind, ...values }, () => browse(kind, query, offset)),
        ),
      );
    }
    const search = searchForm(query, (value) => browse(kind, value));
    content.append(search);
    if (kind === 'memory' || kind === 'project') {
      content.append(
        editor(
          kind === 'memory' ? 'New memory' : 'New project',
          kind === 'memory' ? memoryFields() : entityFields(),
          (values) =>
            mutate({ action: 'save', kind, ...values }, (result) => open(kind, result.id)),
        ),
      );
    }
    const list = cloneTemplate('knowledgeListTemplate');
    list.append(...items.map((item) => disclosureRow(item, kind, item === extra ? extra : null)));
    if (!items.length) list.append(node(document.createElement('li'), 'No items found.'));
    content.append(list);
    pages(content, offset, data.next, (next) => browse(kind, query, next));
    if (!expandListedItem(list, target) && focusSearch) search.querySelector('input').focus();
    if (targetError) feedback(targetError.message);
  }

  function expandListedItem(list, target) {
    if (!target) return false;
    const row = [...list.children].find(
      (item) =>
        item.dataset.id === target.id && (!target.kind || item.dataset.kind === target.kind),
    );
    if (!row) return false;
    const disclosure = row.firstElementChild;
    disclosure.dataset.offset = target.offset ?? 0;
    disclosure.open = true;
    if (target.focus !== false) disclosure.firstElementChild.focus();
    return true;
  }

  function pages(parent, offset, next, load, onError = report) {
    const row = cloneTemplate('knowledgePagerTemplate');
    const previous = row.querySelector('[data-previous]');
    const following = row.querySelector('[data-next]');
    if (offset > 0) previous.onclick = () => load(Math.max(0, offset - 30)).catch(onError);
    else previous.remove();
    if (next != null) following.onclick = () => load(next).catch(onError);
    else following.remove();
    if (offset > 0 || next != null) parent.append(row);
  }

  function entityFields(item = {}) {
    return [
      ['title', 'Name', item.title, 120, false, true],
      ['summary', 'Summary', item.summary, 6000, true],
    ];
  }

  function editor(label, fields, save, onError = report) {
    const disclosure = cloneTemplate('knowledgeEditorTemplate');
    disclosure.querySelector('summary').textContent = t(label);
    const form = disclosure.querySelector('form');
    const fieldList = form.querySelector('[data-fields]');
    const controls = new Map();
    for (const [key, caption, value, limit, multiline, required] of fields) {
      const field = cloneTemplate(
        key === 'usage_mode'
          ? 'memoryUsageTemplate'
          : multiline
            ? 'knowledgeMultilineFieldTemplate'
            : 'knowledgeSingleLineFieldTemplate',
      );
      const input = field.querySelector('[data-value]');
      if (key !== 'usage_mode') {
        field.querySelector('span').textContent = t(caption);
        input.maxLength = limit;
        input.required = Boolean(required);
      }
      input.value = value ?? '';
      field.dataset.field = key;
      fieldList.append(field);
      controls.set(key, input);
    }
    const submit = form.querySelector('button[type="submit"]');
    form.onsubmit = async (event) => {
      event.preventDefault();
      submit.disabled = true;
      try {
        await save(Object.fromEntries([...controls].map(([key, input]) => [key, input.value])));
      } catch (error) {
        onError(error);
      } finally {
        submit.disabled = false;
      }
    };
    return disclosure;
  }

  async function mutate(body, after, scope) {
    const setStatus = scope?.status ?? feedback;
    setStatus();
    const request = ticket;
    const result = await api({}, body);
    if (result.changed !== false)
      window.dispatchEvent(
        new CustomEvent('hlas:knowledge-changed', {
          detail: { event: 'knowledge-changed', fromEditor: true },
        }),
      );
    refreshPins().catch(scope?.onError ?? report);
    if (scope ? scope.isCurrent() : request === ticket) await after(result);
  }

  function metadata(item) {
    const row = cloneTemplate('knowledgeMetaTemplate');
    const format = (value) => new Date(value).toLocaleString(window.HlasI18n?.language);
    let author = item.author;
    if (author === 'user') author = el('profileDisplayName')?.value.trim() || t('YOU');
    else if (author === 'assistant') author = el('assistantName')?.value.trim() || 'Mika';
    for (const [key, value] of Object.entries({
      author,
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

  function memoryFields(item = {}) {
    return [
      ['title', 'Name', item.name, 120],
      ['content', 'Content', item.content, 6000, true],
      ['usage_mode', '', item.usage_mode ?? 'on-demand'],
      ['source', 'Source message number', item.message_id, 19],
    ];
  }

  function memoryContent(item) {
    const row = cloneTemplate('knowledgeMemoryContentTemplate');
    const content = row.querySelector('[data-content]');
    row.querySelector('[data-usage]').textContent = t(
      item.usage_mode === 'automatic' ? 'Automatic when relevant' : 'On demand only',
    );
    if (window.HlasMarkdown) window.HlasMarkdown.render(content, item.content, 'markdown-extended');
    else content.textContent = item.content;
    if (item.message_id) row.querySelector('[data-source]').append(sourceMessage(item.message_id));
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

  function linkPicker(item, scope) {
    const disclosure = cloneTemplate('knowledgeLinkPickerTemplate');
    const result = disclosure.querySelector('[data-results]');
    const pager = disclosure.querySelector('[data-pages]');
    const type = disclosure.querySelector('select');
    for (const [kind, label] of areaEntries()) {
      if (item.kind === 'project' && kind === 'project') continue;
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
        const row = itemRow(
          title(entry),
          () =>
            scope.update({
              action: item.kind === 'memory' ? 'link-memory' : 'link',
              id: item.id,
              kind,
              target: entry.id,
            }),
          scope.onError,
        );
        row.firstElementChild.disabled =
          linked.has(entry.id) || (kind === item.kind && entry.id === item.id);
        return row;
      });
      result.replaceChildren(...rows);
      if (!rows.length) result.append(node(document.createElement('li'), 'No items found.'));
      pager.replaceChildren();
      pages(pager, offset, data.next, (next) => candidates(query, next), scope.onError);
    }
    const search = searchForm('', candidates, scope.onError);
    search.prepend(type);
    disclosure.querySelector('[data-search]').replaceWith(search);
    disclosure.addEventListener('toggle', () => {
      if (disclosure.open && !result.children.length) candidates().catch(scope.onError);
    });
    type.onchange = () =>
      candidates(search.querySelector('input').value.trim()).catch(scope.onError);
    return disclosure;
  }

  function links(parent, heading, entries, scope, owner) {
    if (!entries.length) return;
    const group = cloneTemplate('knowledgeLinksTemplate');
    group.querySelector('summary').textContent = t(heading);
    const list = group.querySelector('[data-items]');
    for (const entry of entries) {
      const row = itemRow(title(entry), () => scope.navigate(entry), scope.onError);
      if (owner?.kind === 'project' || owner?.kind === 'memory' || (owner && entry.direct)) {
        const body =
          owner.kind === 'project' || owner.kind === 'memory'
            ? {
                action: owner.kind === 'memory' ? 'unlink-memory' : 'unlink',
                id: owner.id,
                kind: entry.kind,
                target: entry.id,
              }
            : {
                action: 'unlink-conversation-topic',
                id: owner.kind === 'conversation' ? owner.id : entry.id,
                target: owner.kind === 'topic' ? owner.id : entry.id,
              };
        const unlink = scope.control('Unlink', () => {
          if (
            (owner.kind === 'project' || owner.kind === 'memory') &&
            !window.confirm(t('Unlink “{0}”?').replace('{0}', () => title(entry)))
          )
            return;
          return scope.update(body);
        });
        unlink.setAttribute('aria-label', t('Unlink') + ' ' + title(entry));
        row.append(unlink);
      }
      if (entry.message_count)
        row.append(node(document.createElement('span'), String(entry.message_count), true));
      list.append(row);
    }
    parent.append(group);
  }

  async function changeTopic(body, success, after, scope) {
    let message;
    const result = await window.HlasTopics.change(body, success, (text) => {
      message = text;
    });
    if (!scope.isCurrent()) return;
    if (result && after) await after();
    if (message) scope.status(message);
  }

  function mergeTopics(item, scope) {
    const picker = cloneTemplate('knowledgeLinkPickerTemplate');
    picker.querySelector('summary').textContent = t('Merge into another topic');
    picker.querySelector('select').remove();
    const result = picker.querySelector('[data-results]');
    const pager = picker.querySelector('[data-pages]');
    let revision = 0;
    async function candidates(query = '', offset = 0) {
      const request = ++revision;
      const data = await api({ kind: 'topic', query, offset });
      if (request !== revision) return;
      const rows = data.items
        .filter((entry) => entry.id !== item.id)
        .map((entry) =>
          itemRow(
            title(entry),
            () => {
              if (
                !confirm(
                  t('Merge this topic into “{0}”? Messages are retained.').replace('{0}', () =>
                    title(entry),
                  ),
                )
              )
                return;
              return scope.change(
                { action: 'merge', topic: item.id, target: entry.id },
                undefined,
                () => scope.navigate({ ...entry, kind: 'topic' }),
              );
            },
            scope.onError,
          ),
        );
      result.replaceChildren(...rows);
      if (!rows.length) result.append(node(document.createElement('li'), 'No items found.'));
      pager.replaceChildren();
      pages(pager, offset, data.next, (next) => candidates(query, next), scope.onError);
    }
    picker.querySelector('[data-search]').replaceWith(searchForm('', candidates, scope.onError));
    picker.addEventListener('toggle', () => {
      if (picker.open && !result.children.length) candidates().catch(scope.onError);
    });
    return picker;
  }

  function disclosureRow(entry, kind, initialItem) {
    const row = cloneTemplate('knowledgeDisclosureRowTemplate');
    const id = entry.id;
    row.dataset.id = id;
    row.dataset.kind = kind;
    const disclosure = row.firstElementChild;
    const summary = disclosure.firstElementChild;
    const detail = disclosure.querySelector('[data-detail]');
    summary.textContent = title(entry);
    let revision = 0;
    let loading = false;
    let loaded = false;

    async function load(offset = 0) {
      if (!row.isConnected || !dialog.open) return;
      const request = ticket;
      const current = ++revision;
      const hadFocus = detail.contains(document.activeElement);
      if (hadFocus) summary.focus({ preventScroll: true });
      loading = true;
      loaded = false;
      detail.replaceChildren(node(document.createElement('p'), 'Loading…'));
      detail.setAttribute('aria-busy', 'true');
      try {
        const item = initialItem ?? (await api({ kind, id, offset }));
        initialItem = null;
        if (current !== revision || request !== ticket || !row.isConnected || !dialog.open) return;
        disclosure.dataset.offset = offset;
        summary.textContent = title(item);
        detail.replaceChildren(
          renderDetail(item, offset, {
            load,
            remove: () => {
              if (view.kind !== 'pins') return browse(view.kind, view.query, view.offset);
            },
            isCurrent: () => current === revision && request === ticket && dialog.open,
          }),
        );
        loaded = true;
      } catch (error) {
        if (current === revision && request === ticket && row.isConnected && dialog.open)
          detail.replaceChildren(node(document.createElement('p'), error.message));
      } finally {
        if (current === revision) {
          loading = false;
          detail.removeAttribute('aria-busy');
        }
      }
    }

    disclosure.addEventListener('toggle', () => {
      if (disclosure.open && !loading && !loaded) load(Number(disclosure.dataset.offset ?? 0));
    });
    return row;
  }

  function renderDetail(
    item,
    offset,
    {
      load,
      remove,
      isCurrent,
      status = feedback,
      navigate = (entry) => open(entry.kind, entry.id),
      showHistory = history,
    },
  ) {
    const { kind, id } = item;
    const reload = () => load(offset);
    const onError = (error) => {
      if (isCurrent()) status(error.message);
    };
    const scope = {
      isCurrent,
      status,
      navigate,
      onError,
      control: (label, run) => button(label, run, false, onError),
      update: (body, after = reload) => mutate(body, after, scope),
      change: (body, success, after) => changeTopic(body, success, after, scope),
    };
    const editable = kind === 'memory' || kind === 'project';
    const page = cloneTemplate('knowledgeDetailTemplate');
    const meta = metadata(item);
    if (meta.childElementCount) page.querySelector('[data-item-meta]').replaceWith(meta);
    else page.querySelector('[data-item-meta]').remove();
    const actions = page.querySelector('[data-actions]');
    const body = page.querySelector('[data-item-content]');
    actions.append(
      scope.control(item.pinned ? 'Unpin bubble' : 'Pin as bubble', () =>
        scope.update({ action: item.pinned ? 'unpin' : 'pin', kind, id }),
      ),
    );
    if (kind === 'conversation' || kind === 'topic') {
      actions.append(
        scope.control('Show message history', () =>
          showHistory({ kind, id, title: title(item) }, true),
        ),
      );
    }
    if (kind === 'topic') {
      actions.append(
        scope.control('Resume this topic', () =>
          scope.change(
            { action: 'resume', topic: id },
            'Topic continuation selected. Future messages can still diverge.',
          ),
        ),
        scope.control('Rename topic', () => {
          const name = prompt(t('Topic name'), item.title);
          if (name?.trim())
            return scope.change({ action: 'rename', topic: id, title: name }, undefined, reload);
        }),
        scope.control(item.state === 'closed' ? 'Reopen topic' : 'Close topic', () =>
          scope.change(
            { action: item.state === 'closed' ? 'reopen' : 'close', topic: id },
            undefined,
            reload,
          ),
        ),
        scope.control('Delete this topic', () => {
          if (
            !window.confirm(
              t('Delete topic “{0}” and its links? Messages will be kept.').replace('{0}', () =>
                title(item),
              ),
            )
          )
            return;
          return scope.change({ action: 'delete', topic: id }, undefined, remove);
        }),
      );
    }
    if (editable) {
      actions.append(
        scope.control(kind === 'memory' ? 'Delete this memory' : 'Delete this project', () => {
          if (!window.confirm(t('Delete “{0}”?').replace('{0}', () => title(item)))) return;
          return scope.update({ action: 'delete', kind, id }, remove);
        }),
      );
    }
    body.append(kind === 'memory' ? memoryContent(item) : summarySection(item.summary));
    if (kind === 'topic') body.append(mergeTopics(item, scope));
    if (editable) {
      const detailsEditor = editor(
        'Edit details',
        kind === 'memory' ? memoryFields(item) : entityFields(item),
        (values) => scope.update({ action: 'save', kind, id, ...values }),
        onError,
      );
      if (kind === 'memory')
        detailsEditor.querySelector('[data-fields]').classList.add('memory-detail-fields');
      body.append(detailsEditor);
    }
    if (editable) {
      body.append(linkPicker(item, scope));
      for (const [targetKind, label] of areaEntries()) {
        links(
          body,
          label,
          item.items.filter((entry) => entry.kind === targetKind),
          scope,
          item,
        );
      }
      if (kind === 'project' && !item.items.length)
        body.append(node(document.createElement('p'), 'No linked items.'));
    }
    if (kind !== 'project')
      links(
        body,
        kind === 'memory' ? 'Referenced by projects' : 'Projects',
        item.projects ?? [],
        scope,
      );
    if (kind === 'conversation') links(body, 'Topics', item.related ?? [], scope, item);
    if (kind === 'topic') links(body, 'Conversations', item.related ?? [], scope, item);
    if (editable) pages(body, offset, item.next, load, onError);
    return page;
  }

  async function loadBubbleDetail(kind, id, offset = 0) {
    const request = { kind, id, offset };
    bubbleDetail = request;
    const isCurrent = () => bubbleDialog.open && bubbleDetail === request;
    if (bubbleContent.contains(document.activeElement)) bubbleClose.focus({ preventScroll: true });
    bubbleContent.replaceChildren();
    bubbleContent.setAttribute('aria-busy', 'true');
    bubbleFeedback('Loading…');
    try {
      const item = await api({ kind, id, offset });
      if (!isCurrent()) return;
      bubbleHeading.textContent = title(item);
      bubbleContent.replaceChildren(
        renderDetail(item, offset, {
          load: (next) => loadBubbleDetail(kind, id, next),
          remove: () => bubbleDialog.close(),
          isCurrent,
          status: bubbleFeedback,
          navigate: (entry) => {
            bubbleHeading.textContent = title(entry);
            bubbleDialog.scrollTop = 0;
            return loadBubbleDetail(entry.kind, entry.id);
          },
          showHistory: async (filter, focusSearch) => {
            bubbleDialog.close();
            window.HlasDialogs.show(dialog);
            await history(filter, focusSearch).catch(report);
          },
        }),
      );
      bubbleFeedback();
    } catch (error) {
      if (isCurrent()) bubbleFeedback(error.message);
    } finally {
      if (isCurrent()) bubbleContent.removeAttribute('aria-busy');
    }
  }

  function openBubble(id, kind, control) {
    if (window.HlasDialogs.closeFrom(bubbleDialog, control)) return;
    bubbleHeading.textContent = control.getAttribute('aria-label');
    window.HlasDialogs.show(bubbleDialog, control);
    bubbleClose.focus();
    bubbleDialog.scrollTop = 0;
    return loadBubbleDetail(kind, id);
  }

  function report(error) {
    if (dialog.open) feedback(error.message);
    else window.HlasSettings.notify(error.message, true);
  }

  async function open(kind = 'history', id, control) {
    const switchingFromSettings = control?.id === 'manageTopics' && view.kind !== 'history';
    if (control && !switchingFromSettings && window.HlasDialogs.closeFrom(dialog, control)) return;
    const sameArea = dialog.open && view.kind === kind;
    if (control || !dialog.open) window.HlasDialogs.show(dialog, control);
    try {
      if (kind === 'history') await history(null, true);
      else if (id)
        await browse(kind, sameArea ? view.query : '', sameArea ? view.offset : 0, true, { id });
      else await browse(kind);
    } catch (error) {
      report(error);
    }
  }

  function drawMap(counts) {
    const basics = cloneTemplate('knowledgeMapBranchesTemplate');
    function area(kind, label, description) {
      const group = cloneTemplate('knowledgeMapAreaTemplate');
      const control = group.querySelector('button');
      control.textContent = t(label);
      control.onclick = () => open(kind === 'message' ? 'history' : kind);
      const count = group.querySelector('[data-count]');
      count.textContent = String(counts[kind] ?? '');
      const caption = group.querySelector('p');
      if (description) caption.textContent = t(description);
      else caption.remove();
      return group;
    }
    const descriptions = {
      conversation: 'Each message belongs to one conversation.',
      memory: 'Saved texts can link to other knowledge and source messages.',
      topic: 'A message can be part of several topics.',
    };
    for (const [kind, label] of areaEntries().filter(([kind]) => kind !== 'project')) {
      basics.append(area(kind, label, descriptions[kind]));
    }
    const project = area(
      'project',
      'Projects',
      'Projects link conversations, memories, and topics.',
    );
    project.className = 'knowledge-map-project';
    const messages = area('message', 'Messages');
    messages.className = 'knowledge-map-messages';
    content.append(
      project,
      basics,
      messages,
      node(
        document.createElement('p'),
        'Conversations, memories, projects, and topics can be pinned as bubbles.',
      ),
    );
  }

  for (const id of ['manageTopics', 'openKnowledge'])
    el(id).onclick = ({ currentTarget }) => open('history', undefined, currentTarget);
  el('closeKnowledge').onclick = () => dialog.close();
  bubbleClose.onclick = () => bubbleDialog.close();
  bubbleDialog.addEventListener('close', () => {
    if (bubbleDialog.open) return;
    bubbleDetail = null;
    bubbleContent.replaceChildren();
    bubbleContent.removeAttribute('aria-busy');
    bubbleFeedback();
  });
  el('viewConversationKnowledge').onclick = ({ currentTarget }) =>
    open('conversation', el('conversationPicker').value || undefined, currentTarget);
  dialog.addEventListener('close', () => {
    if (!dialog.open) ++ticket;
  });
  bubblesVisible.addEventListener('change', renderOrbitVisibility);
  avatarEnabled.addEventListener('change', renderOrbitVisibility);
  const visibilityObserver = new MutationObserver(renderOrbitVisibility);
  for (const canvas of [avatar, jarvis].filter(Boolean))
    visibilityObserver.observe(canvas, { attributeFilter: ['hidden'] });
  for (const event of ['hlas:desktop-mode', 'hlas:display-settings', 'hlas:resource-state'])
    window.addEventListener(event, renderOrbitVisibility);
  for (const event of ['focus', 'hlas:topics-changed']) {
    window.addEventListener(event, () => refreshPins().catch(report));
  }
  window.addEventListener('hlas:knowledge-changed', ({ detail }) => {
    if (!detail.fromEditor) refreshPins().catch(report);
  });
  window.addEventListener('hlas:chat-view', ({ detail }) => {
    const signature = JSON.stringify([detail.id, detail.count, detail.phase]);
    if (signature === lastChatView) return;
    lastChatView = signature;
    refreshPins().catch(report);
  });
  window.addEventListener('hlas:ui-language', () => {
    renderPins();
    if (bubbleDialog.open && bubbleDetail) {
      const { kind, id, offset } = bubbleDetail;
      loadBubbleDetail(kind, id, offset);
    }
    if (!dialog.open || view.kind === 'history') return;
    const expanded = content.querySelector('.list-disclosure[open]');
    const target = expanded && {
      id: expanded.parentElement.dataset.id,
      kind: expanded.parentElement.dataset.kind,
      offset: Number(expanded.dataset.offset ?? 0),
      focus: expanded.contains(document.activeElement),
    };
    browse(view.kind, view.query, view.offset, false, target).catch(report);
  });
  window.HlasKnowledge = { open, returnToQuestion };
  refreshPins().catch(report);
})();
