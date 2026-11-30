import { sortLibraryItems } from './library-order.mjs';
import { confirmDeletion } from './confirm-deletion.mjs';

(() => {
  'use strict';
  const el = (id) => document.getElementById(id),
    host = el('vocalLibraryGroups'),
    status = el('vocalLibraryStatus');
  if (!host || !status) return;
  const t = (text) => window.HlasI18n?.t(text) || text;
  let catalog = { groups: [] },
    revision = 0,
    controller = null,
    busy = false,
    newGroupId = null,
    openNewGroup = false;
  let saving = Promise.resolve();
  const drafts = new Map(),
    timers = new Map();
  const label = (group) =>
    group.labels[el('uiLanguage')?.value || 'en'] || group.labels.en || group.labels.cs || group.id;
  const say = (message) => {
    status.textContent = message;
  };
  function button(text, action) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'secondary';
    node.textContent = t(text);
    node.addEventListener('click', () => void action());
    return node;
  }
  function icon(text, action, path, item) {
    const node = button(text, action);
    node.className = 'vrma-icon';
    node.title = t(text);
    node.setAttribute('aria-label', t(text) + ' · ' + item);
    node.innerHTML =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
      path +
      '"/></svg>';
    return node;
  }
  function controls() {
    const playing = !!window.HlasSpeech?.busy,
      speechDisabled = window.HlasSpeech?.enabled === false;
    for (const node of host.querySelectorAll('button,input,select'))
      node.disabled =
        node.hasAttribute('data-readonly') || (busy && !node.hasAttribute('data-autosave'));
    for (const node of host.querySelectorAll('[data-preview]'))
      node.disabled = speechDisabled || busy || playing || node.dataset.unavailable === 'true';
    el('vocalLibraryAdd').disabled = busy;
    el('vocalLibraryPrepare').disabled = speechDisabled || busy || !el('speechVoice').value;
  }
  async function request(action, body, query) {
    await window.HlasSettings?.beforeSend?.();
    const headers = { 'X-Local-Token': window.HlasSettings?.csrf || catalog.csrf || '' };
    if (!query) headers['Content-Type'] = 'application/json';
    const response = await fetch('/api/vocal-library/' + action + (query ? '?' + query : ''), {
      method: 'POST',
      headers,
      body: query ? body : JSON.stringify(body),
      keepalive: action === 'rename',
    });
    const result = await response.json();
    if (!response.ok)
      throw new Error(result.error || t('Could not save the vocal reaction library.'));
    return result;
  }
  function mutate(action, refresh = true) {
    saving = saving.then(async () => {
      busy = true;
      controls();
      say(t('Saving vocal reactions…'));
      try {
        await action();
        window.dispatchEvent(new Event('hlas:vocal-library-changed'));
        if (refresh) await reload();
        say(t('Vocal reaction library saved.'));
      } catch (error) {
        say(t(error.message));
      } finally {
        busy = false;
        controls();
      }
    });
    return saving;
  }
  function saveName(id) {
    clearTimeout(timers.get(id));
    timers.delete(id);
    if (!drafts.has(id)) return;
    const value = drafts.get(id);
    return mutate(async () => {
      await request('rename', { id, name: value });
      const group = catalog.groups.find((group) => group.id === id);
      if (group) {
        group.labels = { en: value.trim(), cs: value.trim() };
      }
      if (drafts.get(id) === value) drafts.delete(id);
      const row = [...host.children].find((row) => row.dataset.group === id);
      if (row && group)
        row.querySelector('summary').textContent =
          (drafts.get(id) ?? label(group)) + ' (' + group.files.length + ')';
      window.dispatchEvent(new Event('hlas:vocal-library'));
    }, false);
  }
  function preview(file, original) {
    if (
      !window.HlasSpeech?.previewVocalReaction({
        id: file.id,
        voice: el('speechVoice').value,
        libraryPreview: true,
        originalPreview: original,
      })
    )
      say(t('Wait for the current audio to finish.'));
  }
  function render() {
    const active = document.activeElement;
    const focusedGroup = active?.hasAttribute('data-autosave')
      ? active.closest('[data-group]')?.dataset.group
      : null;
    const selection = focusedGroup ? [active.selectionStart, active.selectionEnd] : null;
    const opened = new Set(
      [...host.querySelectorAll('.vocal-library-rules[open]')].map((node) => node.dataset.groupId),
    );
    host.replaceChildren();
    const groups = sortLibraryItems(catalog.groups, el('uiLanguage')?.value || 'en', label);
    for (const group of groups) {
      const section = document.createElement('div');
      section.className = 'vrma-item vocal-library-group';
      section.dataset.group = group.id;
      const detail = document.createElement('details');
      detail.className = 'vrma-rules vocal-library-rules';
      detail.name = 'vocal-reaction-settings';
      detail.dataset.groupId = group.id;
      detail.open = opened.has(group.id) || (openNewGroup && group.id === newGroupId);
      const summary = document.createElement('summary');
      summary.textContent = label(group) + ' (' + group.files.length + ')';
      summary.dataset.i18nIgnore = '';
      summary.addEventListener('click', () => {
        if (!detail.open)
          for (const other of host.querySelectorAll('details[open]'))
            if (other !== detail) other.open = false;
      });
      detail.append(summary);
      const heading = document.createElement('div');
      heading.className = 'button-row';
      const name = document.createElement('input');
      name.value = drafts.get(group.id) ?? label(group);
      name.maxLength = 80;
      name.setAttribute('aria-label', t('Vocal reaction name'));
      name.dataset.autosave = '';
      name.addEventListener('input', () => {
        drafts.set(group.id, name.value);
        clearTimeout(timers.get(group.id));
        timers.set(
          group.id,
          setTimeout(() => void saveName(group.id), 450),
        );
      });
      name.addEventListener('change', () => {
        drafts.set(group.id, name.value);
        void saveName(group.id);
      });
      heading.append(name);
      detail.append(heading);
      const remove = button('Delete reaction', async () => {
        if (
          !(await confirmDeletion(
            document,
            'Delete reaction?',
            drafts.get(group.id) ?? label(group),
          ))
        )
          return;
        clearTimeout(timers.get(group.id));
        timers.delete(group.id);
        drafts.delete(group.id);
        await mutate(async () => {
          window.HlasSpeech?.stopRemark?.();
          await request('delete', { id: group.id });
        });
      });
      remove.className = 'vrma-icon';
      remove.title = t('Delete reaction');
      remove.setAttribute('aria-label', t('Delete reaction') + ' · ' + label(group));
      remove.innerHTML =
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6m4-6v6"/></svg>';
      const actions = document.createElement('div');
      actions.className = 'vrma-item-heading';
      actions.append(remove);
      const list = document.createElement('div');
      list.className = 'vocal-library-files';
      list.setAttribute('role', 'list');
      list.setAttribute('aria-label', t('WAV recordings'));
      for (const file of sortLibraryItems(group.files, el('uiLanguage')?.value || 'en')) {
        const row = document.createElement('div');
        row.className = 'vrma-item vocal-library-file';
        row.dataset.file = file.id;
        row.setAttribute('role', 'listitem');
        const info = document.createElement('span');
        info.className = 'vocal-library-file-name';
        info.textContent =
          file.name +
          ' · ' +
          t(file.gender === 'masculine' ? 'Male source' : 'Female source') +
          ' · ' +
          t(file.converted ? 'Converted sound ready' : 'Original used until conversion is ready') +
          (file.eligible ? '' : ' · ' + t("Not selected by Mika's gender"));
        const original = icon(
          'Play original',
          () => preview(file, true),
          'M8 5v14l11-7z',
          file.name,
        );
        original.dataset.preview = 'original';
        const converted = icon(
          'Play converted',
          () => preview(file, false),
          'M8 5v14l11-7zM3 9v6M21 9v6',
          file.name,
        );
        converted.dataset.preview = 'converted';
        converted.dataset.unavailable = String(!file.converted || !el('speechVoice').value);
        const fileActions = document.createElement('div');
        fileActions.className = 'vrma-item-heading';
        fileActions.append(original, converted);
        if (!group.builtin)
          fileActions.append(
            icon(
              'Delete recording',
              async () => {
                if (!(await confirmDeletion(document, 'Delete recording?', file.name))) return;
                await mutate(async () => {
                  window.HlasSpeech?.stopRemark?.();
                  await request('delete', { id: group.id, file: file.id });
                });
              },
              'M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6m4-6v6',
              file.name,
            ),
          );
        row.append(info, fileActions);
        list.append(row);
      }
      if (!group.files.length) {
        const empty = document.createElement('p');
        empty.className = 'hint';
        empty.textContent = t('No recordings yet.');
        list.append(empty);
      }
      detail.append(list);
      const upload = document.createElement('div');
      upload.className = 'button-row';
      const gender = document.createElement('select');
      gender.setAttribute('aria-label', t('Source gender'));
      gender.add(new Option(t('Female source'), 'feminine'));
      gender.add(new Option(t('Male source'), 'masculine'));
      gender.value = catalog.gender || 'feminine';
      const files = document.createElement('input');
      files.type = 'file';
      files.accept = '.wav,audio/wav';
      files.multiple = true;
      files.setAttribute('aria-label', t('WAV recordings'));
      files.addEventListener('change', () => {
        const selected = Array.from(files.files || []);
        if (!selected.length) return;
        const sourceGender = gender.value;
        void mutate(async () => {
          let uploaded = 0;
          try {
            for (const file of selected) {
              const query = new URLSearchParams({
                group: group.id,
                gender: sourceGender,
                name: file.name,
              });
              await request('upload', file, query);
              uploaded++;
            }
          } finally {
            files.value = '';
            if (uploaded) {
              window.dispatchEvent(new Event('hlas:vocal-library-changed'));
              await reload();
            }
          }
        }, false);
      });
      upload.append(gender, files);
      const help = document.createElement('p');
      help.className = 'hint';
      help.textContent = t('WAV: 16-bit PCM, mono or stereo, 16–48 kHz, up to 30 seconds.');
      if (group.builtin) {
        name.dataset.readonly = '';
        name.disabled = true;
      } else {
        detail.append(upload, help);
      }
      section.append(detail);
      if (!group.builtin) section.append(actions);
      host.append(section);
    }
    if (!catalog.groups.length) {
      const empty = document.createElement('p');
      empty.textContent = t('Add a vocal reaction to start uploading sounds.');
      host.append(empty);
    }
    openNewGroup = false;
    controls();
    if (focusedGroup) {
      const row = [...host.children].find((row) => row.dataset.group === focusedGroup);
      const input = row?.querySelector('[data-autosave]');
      input?.focus({ preventScroll: true });
      if (input) input.setSelectionRange(...selection);
    }
  }
  async function reload() {
    const run = ++revision;
    controller?.abort();
    controller = new AbortController();
    try {
      await window.HlasSettings?.beforeSend?.();
      if (run !== revision) return;
      const voice = el('speechVoice').value;
      const response = await fetch('/api/vocal-library?' + new URLSearchParams({ voice }), {
        signal: controller.signal,
      });
      const result = await response.json();
      if (run !== revision) return;
      if (!response.ok)
        throw new Error(result.error || 'Could not load the vocal reaction library.');
      catalog = result;
      render();
      window.dispatchEvent(new Event('hlas:vocal-library'));
    } catch (error) {
      if (run === revision && error.name !== 'AbortError') say(t(error.message));
    }
  }
  el('vocalLibraryAdd').addEventListener(
    'click',
    () =>
      void mutate(async () => {
        const result = await request('create', { name: el('vocalLibraryName').value });
        newGroupId = result.id;
        openNewGroup = true;
        el('vocalLibraryName').value = '';
      }),
  );
  el('vocalLibraryPrepare').addEventListener('click', () => window.HlasVocalReactions?.prepare?.());
  for (const id of ['speechVoice', 'speechSpeed', 'assistantGender'])
    el(id)?.addEventListener('change', () => void reload());
  window.addEventListener('hlas:vocal-reactions', () => void reload());
  window.addEventListener('hlas:speech-state', controls);
  window.addEventListener('hlas:ui-language', render);
  window.addEventListener('pagehide', () => {
    for (const id of timers.keys()) void saveName(id);
  });
  window.HlasVocalLibrary = { groups: () => catalog.groups.slice() };
  void reload().then(() => window.dispatchEvent(new Event('hlas:vocal-library-changed')));
})();
