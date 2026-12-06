import { sortLibraryItems } from './library-order.mjs';
import { confirmDeletion } from './confirm-deletion.mjs';

(() => {
  'use strict';
  const cloneTemplate = (id) =>
    document.getElementById(id).content.firstElementChild.cloneNode(true);

  const el = (id) => document.getElementById(id),
    host = el('vocalLibraryGroups'),
    status = el('vocalLibraryStatus'),
    availability = el('vocalLibraryAvailability'),
    keyLink = el('vocalLibraryKeyLink');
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
    prompts = new Map(),
    previews = new Map(),
    timers = new Map();
  const speechSelection = () => ({
    voice: el('speechVoice').value || window.HlasSettings?.speechSelection?.()?.voice || '',
    model:
      el('elevenLabsTtsModel')?.value || window.HlasSettings?.get?.('elevenLabsTtsModel') || '',
  });
  const label = (group) =>
    group.labels[el('uiLanguage')?.value || 'en'] || group.labels.en || group.labels.cs || group.id;
  const say = (message, error = false) => {
    status.textContent = message;
    status.classList.toggle('vocal-library-warning', error);
  };
  function bindAction(node, text, item, action) {
    node.title = t(text);
    node.setAttribute('aria-label', t(text) + ' · ' + item);
    node.addEventListener('click', () => void action());
  }
  function controls() {
    const playing = !!window.HlasSpeech?.busy;
    for (const node of host.querySelectorAll('button,input,textarea'))
      node.disabled =
        node.hasAttribute('data-readonly') || (busy && !node.hasAttribute('data-autosave'));
    for (const node of host.querySelectorAll('[data-preview]'))
      node.disabled = busy || playing || node.dataset.unavailable === 'true';
    el('vocalLibraryAdd').disabled = busy;
    for (const node of host.querySelectorAll('[data-generate]'))
      node.disabled = busy || !!catalog.generationError || !node.dataset.prompt;
    if (availability) {
      const { model: selectedModel } = speechSelection();
      const notice =
        catalog.generationError ||
        (catalog.generationModel && catalog.generationModel !== selectedModel
          ? 'Vocal reactions use Eleven v4 with the selected voice.'
          : '');
      availability.hidden = !notice;
      availability.textContent = t(notice);
    }
    if (keyLink)
      keyLink.hidden =
        catalog.generationError !== 'Set an ElevenLabs API key in voice settings first.';
  }
  async function request(action, body) {
    await window.HlasSettings?.beforeSend?.();
    const response = await fetch('/api/vocal-library/' + action, {
      method: 'POST',
      headers: {
        'X-Local-Token': window.HlasSettings?.csrf || catalog.csrf || '',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      keepalive: action === 'rename',
    });
    const result = await response.json();
    if (!response.ok)
      throw new Error(result.error || t('Could not save the vocal reaction library.'));
    return result;
  }
  function mutate(action, refresh = true, generating = false) {
    saving = saving.then(async () => {
      busy = true;
      controls();
      say(t(generating ? 'Generating vocal reaction…' : 'Saving vocal reactions…'));
      try {
        await action();
        window.dispatchEvent(new Event('hlas:vocal-library-changed'));
        if (refresh) await reload();
        say(t(generating ? 'Vocal reaction generated.' : 'Vocal reaction library saved.'));
      } catch (error) {
        say(t(error.message), true);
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
  function preview(file) {
    if (window.HlasSpeech?.enabled === false) {
      say(t('Voice playback is disabled.'), true);
      return;
    }
    if (window.HlasResources?.active) {
      say(t('Voice processing is paused to save resources.'), true);
      return;
    }
    if (el('reactionVolume')?.value === '0') {
      say(t('Voice reaction volume is muted.'), true);
      return;
    }
    if (
      !window.HlasSpeech?.previewVocalReaction({
        id: file.id,
        voice: el('speechVoice').value,
        libraryPreview: true,
        onPlay: () => say(t('Playing saved vocal reaction.')),
        onEnd: (result) =>
          say(result instanceof Error ? t(result.message) : '', result instanceof Error),
      })
    )
      say(t('Wait for the current audio to finish.'), true);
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
      const section = cloneTemplate('vocalReactionEditorTemplate');
      section.dataset.group = group.id;
      const part = (key) => section.querySelector('[data-vocal-part="' + key + '"]');
      const detail = part('rules');
      detail.dataset.groupId = group.id;
      detail.open = opened.has(group.id) || (openNewGroup && group.id === newGroupId);
      const summary = part('summary');
      summary.textContent = label(group) + ' (' + group.files.length + ')';
      summary.addEventListener('click', () => {
        if (!detail.open)
          for (const other of host.querySelectorAll('details[open]'))
            if (other !== detail) other.open = false;
      });
      const name = part('name');
      name.value = drafts.get(group.id) ?? label(group);
      name.setAttribute('aria-label', t('Vocal reaction name'));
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
      const remove = part('remove');
      bindAction(remove, 'Delete reaction', label(group), async () => {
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
        prompts.delete(group.id);
        previews.delete(group.id);
        await mutate(async () => {
          window.HlasSpeech?.stopRemark?.();
          await request('delete', { id: group.id });
        });
      });
      const actions = part('actions');
      const play = part('play');
      const variants = part('variants');
      const files = group.files.filter((file) => file.eligible);
      if (files.length) {
        const selected = () => files.find((file) => file.id === previews.get(group.id)) || files[0];
        bindAction(play, 'Play vocal reaction', label(group), () => preview(selected()));
        if (files.length > 1) {
          variants.setAttribute('aria-label', t('Variant to preview'));
          files.forEach((file, index) => {
            variants.add(new Option(t('Variant {0}').replace('{0}', index + 1), file.id));
          });
          variants.value = selected().id;
          variants.addEventListener('change', () => previews.set(group.id, variants.value));
        }
      } else play.remove();
      if (files.length < 2) variants.remove();
      if (group.builtin) {
        remove.remove();
        part('generation').remove();
        name.dataset.readonly = '';
        name.disabled = true;
      } else {
        const promptLabel = part('prompt-label');
        const prompt = part('prompt');
        prompt.id = `vocal-prompt-${group.id}`;
        promptLabel.htmlFor = prompt.id;

        prompt.value =
          prompts.get(group.id) ??
          group.files
            .flatMap((file) =>
              file.generated ? [file.generated.prompt.replace(/\r?\n/g, ' | ')] : [],
            )
            .join('\n');
        const generate = part('generate');
        generate.addEventListener('click', () => {
          const text = prompt.value.trim();
          const { voice, model } = speechSelection();
          return mutate(
            async () => {
              await request('generate', { id: group.id, prompt: text, voice, model });
              if (prompts.get(group.id)?.trim() === text) prompts.delete(group.id);
            },
            true,
            true,
          );
        });
        generate.dataset.prompt = prompt.value.trim();
        prompt.addEventListener('input', () => {
          prompts.set(group.id, prompt.value);
          generate.dataset.prompt = prompt.value.trim();
          controls();
        });
        if (!group.files.some((file) => file.outdated)) part('warning').remove();
      }
      if (!actions.querySelector('button')) actions.remove();
      host.append(section);
    }
    el('noVocalReactions').hidden = catalog.groups.length > 0;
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
      const { voice, model } = speechSelection();
      const response = await fetch('/api/vocal-library?' + new URLSearchParams({ voice, model }), {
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
      if (run === revision && error.name !== 'AbortError') say(t(error.message), true);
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
  for (const id of ['speechVoice', 'speechEngine', 'elevenLabsTtsModel', 'assistantGender'])
    el(id)?.addEventListener('change', () => void reload());
  window.addEventListener('hlas:elevenlabs-key', () => void reload());
  window.addEventListener('hlas:voice-list', () => void reload());
  window.addEventListener('hlas:communication-language', () => void reload());
  window.addEventListener('hlas:speech-state', controls);
  window.addEventListener('hlas:ui-language', render);
  window.addEventListener('pagehide', () => {
    for (const id of timers.keys()) void saveName(id);
  });
  window.HlasVocalLibrary = { groups: () => catalog.groups.slice() };
  void reload();
})();
