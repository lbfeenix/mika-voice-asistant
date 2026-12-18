export function mountMusicFolders(
  window,
  list,
  template,
  { filter, results, searchStatus, get, search, select, change, translate, compare },
) {
  const rows = new Map();
  let controller;
  let searchController, searchTimer;
  let selected = '';
  let expanded = new Set(['']);

  function createRow({ id, name }) {
    const row = template.content.firstElementChild.cloneNode(true);
    row.dataset.folder = id;
    row.querySelector('[data-folder-name]').textContent = name;
    if (selected === id)
      row.querySelector('[data-select-folder]').setAttribute('aria-current', 'true');
    return row;
  }

  function showBranch(row, open) {
    const controls = row.firstElementChild;
    const button = controls.querySelector('[data-expand-folder]');
    button.setAttribute('aria-expanded', String(open));
    if (!button.disabled) {
      const label = translate(open ? 'Collapse subfolders' : 'Expand subfolders');
      button.setAttribute('aria-label', label);
      button.title = label;
    }
    button.firstElementChild.className = 'ph-light ph-caret-' + (open ? 'down' : 'right');
    row.querySelector('[data-subfolders]').hidden = !open;
  }

  function expandChildren(row) {
    if (!expanded.has(row.dataset.folder)) return;
    for (const child of row.querySelector('[data-folder-children]').children) {
      if (expanded.has(child.dataset.folder)) void expand(child);
    }
  }

  async function expand(row) {
    showBranch(row, expanded.has(row.dataset.folder));
    if (row.dataset.loaded) {
      expandChildren(row);
      return;
    }
    if (row.dataset.loading) return;
    row.dataset.loading = 'true';
    const { signal } = controller;
    const status = row.querySelector('[data-folder-status]');
    const children = row.querySelector('[data-folder-children]');
    status.hidden = false;
    status.textContent = translate('Loading music folders…');
    try {
      const { name, folders } = await get(row.dataset.folder, signal);
      if (signal.aborted) return;
      if (!row.dataset.folder) row.querySelector('[data-folder-name]').textContent = name;
      const compareNames = compare();
      const nodes = folders
        .sort((a, b) => compareNames(a.name, b.name))
        .map((folder) => {
          const child = createRow(folder);
          rows.set(folder.id, child);
          return child;
        });
      children.replaceChildren(...nodes);
      row.dataset.loaded = 'true';
      status.textContent = translate('No subfolders.');
      status.hidden = !!nodes.length;
      expandChildren(row);
    } catch (error) {
      if (!signal.aborted) status.textContent = translate(error.message);
    } finally {
      delete row.dataset.loading;
    }
  }

  function renderSearchResults(name, folders) {
    if (!folders.length) return;

    const root = { id: '', name, children: new Map() };
    for (const { id } of folders) {
      if (!id) continue;
      let parent = root;
      let path = '';
      for (const part of id.split('/')) {
        path += (path ? '/' : '') + part;
        if (!parent.children.has(part))
          parent.children.set(part, { id: path, name: part, children: new Map() });
        parent = parent.children.get(part);
      }
    }

    const compareNames = compare();
    function render(folder) {
      const row = createRow(folder);
      const toggle = row.querySelector('[data-expand-folder]');
      toggle.disabled = true;
      toggle.removeAttribute('title');
      toggle.removeAttribute('aria-label');
      toggle.setAttribute('aria-hidden', 'true');
      const children = [...folder.children.values()].sort((a, b) => compareNames(a.name, b.name));
      if (children.length) {
        row.querySelector('[data-folder-children]').replaceChildren(...children.map(render));
        showBranch(row, true);
      }
      return row;
    }

    results.append(render(root));
  }

  function updateSearch() {
    window.clearTimeout(searchTimer);
    searchController?.abort();
    const term = filter.value.trim();
    const wasSearching = list.hidden;
    list.hidden = !!term;
    results.hidden = !term;
    results.replaceChildren();
    searchStatus.textContent = '';
    if (!term) {
      if (wasSearching && controller) void expand(rows.get(''));
      return;
    }

    const { signal } = (searchController = new window.AbortController());
    searchStatus.textContent = translate('Searching music folders…');
    searchTimer = window.setTimeout(async () => {
      try {
        const { name, folders, index } = await search(term, signal);
        if (signal.aborted) return;
        renderSearchResults(name, folders);
        searchStatus.textContent = index?.error
          ? translate(index.error)
          : index && !index.ready
            ? translate('The music index is being prepared. Results may be incomplete.')
            : '';
      } catch (error) {
        if (!signal.aborted) searchStatus.textContent = translate(error.message);
      }
    }, 250);
  }

  function selectFolder(id, button) {
    if (id === selected) return;
    list.querySelector('[aria-current]')?.removeAttribute('aria-current');
    results.querySelector('[aria-current]')?.removeAttribute('aria-current');
    selected = id;
    rows.get(id)?.querySelector('[data-select-folder]').setAttribute('aria-current', 'true');
    button.setAttribute('aria-current', 'true');
    select();
  }

  filter.addEventListener('input', updateSearch);
  results.addEventListener('click', ({ target }) => {
    const button = target.closest('[data-select-folder]');
    if (!button) return;
    const { folder } = button.closest('[data-folder]').dataset;
    if (folder === selected) return;
    expanded.add('');
    const ancestors = folder.split('/');
    ancestors.pop();
    while (ancestors.length) {
      expanded.add(ancestors.join('/'));
      ancestors.pop();
    }
    selectFolder(folder, button);
  });

  list.addEventListener('click', ({ target }) => {
    const button = target.closest('button');
    const row = button?.closest('[data-folder]');
    if (!row) return;
    if (button.hasAttribute('data-expand-folder')) {
      const id = row.dataset.folder;
      if (expanded.delete(id)) showBranch(row, false);
      else {
        expanded.add(id);
        void expand(row);
      }
      change();
    } else {
      selectFolder(row.dataset.folder, button);
    }
  });

  return {
    refreshSearch() {
      if (filter.value.trim()) updateSearch();
    },
    get selected() {
      return selected;
    },
    get started() {
      return !!controller;
    },
    get expanded() {
      return [...expanded];
    },
    reset(folder = '', branches = ['']) {
      controller?.abort();
      controller = undefined;
      selected = folder;
      expanded = new Set(branches);
      rows.clear();
      list.replaceChildren();
      filter.value = '';
      updateSearch();
    },
    async refresh() {
      controller?.abort();
      controller = new window.AbortController();
      rows.clear();
      const root = createRow({ id: '', name: translate('Base music directory') });
      rows.set('', root);
      list.replaceChildren(root);
      if (filter.value.trim()) updateSearch();
      await expand(root);
    },
  };
}
