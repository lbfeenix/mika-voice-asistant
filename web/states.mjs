import { CompanionStates } from './state-runtime.mjs';
import { confirmDeletion } from './confirm-deletion.mjs';
import { sortLibraryItems } from './library-order.mjs';

export function mountStates(document, window) {
  const el = (id) => document.getElementById(id);
  if (!el('stateItems')) return;
  const t = (text) => window.HlasI18n?.t(text) || text;
  let library = structuredClone(window.HlasSettings.get('companionStates'));
  let drafts = structuredClone(library),
    queue = Promise.resolve(),
    timer;
  const editors = new Map();
  const status = (text, error = false) => {
    el('stateStatus').textContent = text;
    el('stateStatus').classList.toggle('error', error);
  };
  const showActive = () => {
    el('activeState').textContent = runtime.active
      ? t('Active state') + ': ' + runtime.active.name
      : t('No active state');
  };
  const runtime = new CompanionStates({
    items: () => library,
    changed: (active) => {
      showActive();
      window.dispatchEvent(new window.CustomEvent('hlas:companion-state', { detail: { active } }));
    },
  });
  window.HlasStates = runtime;

  function save() {
    window.clearTimeout(timer);
    timer = null;
    const next = structuredClone(drafts);
    status(t('Saving states…'));
    queue = queue
      .catch(() => {})
      .then(async () => {
        try {
          library = await window.HlasSettings.saveCompanionStates(next);
          runtime.refresh();
          status(t('States saved.'));
        } catch (error) {
          status(t('Not saved: ') + t(error.message), true);
        }
      });
    return queue;
  }

  function refreshChoices() {
    const language = el('uiLanguage')?.value || 'en';
    const events = window.HlasReactions?.library || [];
    const animations = window.HlasAvatarReactions?.items() || [];
    for (const [id, editor] of editors) {
      const item = drafts.find((item) => item.id === id);
      editor.animation.replaceChildren(new window.Option(t('No animation'), ''));
      const choices = [...animations];
      if (item.animation && !choices.some((choice) => choice.id === item.animation))
        choices.push({
          id: item.animation,
          name: t('Unavailable animation') + ' · ' + item.animation,
        });
      for (const choice of sortLibraryItems(choices, language))
        editor.animation.add(new window.Option(choice.name, choice.id));
      editor.animation.value = item.animation;
      for (const field of ['startEvents', 'endEvents']) {
        const container = editor[field];
        container.replaceChildren();
        const choices = events.map((event) => ({
          id: event.id,
          name: window.HlasReactions.label(event),
        }));
        for (const id of item[field])
          if (!choices.some((choice) => choice.id === id))
            choices.push({ id, name: t('Unavailable event') + ' · ' + id });
        for (const choice of sortLibraryItems(choices, language)) {
          const label = document.createElement('label'),
            input = document.createElement('input');
          label.className = 'checkbox';
          input.type = 'checkbox';
          input.value = choice.id;
          input.checked = item[field].includes(choice.id);
          input.dataset.field = field;
          const name = document.createElement('span');
          name.dataset.i18nIgnore = '';
          name.textContent = choice.name;
          label.append(input, name);
          container.append(label);
          input.onchange = () => {
            item[field] = [...container.querySelectorAll('input:checked')].map(
              (input) => input.value,
            );
            void save();
          };
        }
        if (!choices.length) container.textContent = t('Add events in Event reactions first.');
      }
    }
  }

  function render(openId = null) {
    const open = new Set(
      [...el('stateItems').querySelectorAll('details[open]')].map((node) => node.dataset.stateId),
    );
    el('stateItems').replaceChildren();
    editors.clear();
    for (const item of sortLibraryItems(drafts, el('uiLanguage')?.value || 'en')) {
      const row = document.createElement('details');
      row.className = 'event-rules';
      row.dataset.stateId = item.id;
      row.open = item.id === openId || open.has(item.id);
      const summary = document.createElement('summary');
      summary.dataset.i18nIgnore = '';
      summary.textContent = item.name;
      row.append(summary);
      const editor = {};
      const field = (title, node) => {
        const label = document.createElement('label');
        const text = document.createElement('span');
        text.textContent = t(title);
        label.append(text, node);
        row.append(label);
        return node;
      };
      const name = field('State name', document.createElement('input'));
      name.value = item.name;
      name.required = true;
      name.maxLength = 160;
      name.dataset.field = 'name';
      name.oninput = () => {
        item.name = name.value;
        summary.textContent = item.name;
        window.clearTimeout(timer);
        timer = window.setTimeout(save, 400);
      };
      name.onchange = () => {
        item.name = name.value;
        summary.textContent = item.name;
        void save();
      };
      editor.animation = field('State animation', document.createElement('select'));
      editor.animation.dataset.field = 'animation';
      editor.animation.onchange = () => {
        item.animation = editor.animation.value;
        void save();
      };
      for (const [key, title] of [
        ['startEvents', 'Starting events'],
        ['endEvents', 'Ending events'],
      ]) {
        const group = document.createElement('details'),
          heading = document.createElement('summary');
        heading.textContent = t(title);
        editor[key] = document.createElement('div');
        editor[key].className = 'event-animations';
        group.append(heading, editor[key]);
        row.append(group);
      }
      for (const [key, title] of [
        ['disableRemarks', 'Disable spontaneous remarks'],
        ['disableIdle', 'Disable idle movements'],
      ]) {
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = item[key];
        input.dataset.field = key;
        field(title, input).parentElement.className = 'checkbox';
        input.onchange = () => {
          item[key] = input.checked;
          void save();
        };
      }
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'secondary';
      remove.textContent = t('Remove state');
      remove.onclick = async () => {
        if (!(await confirmDeletion(document, 'Remove this state?', item.name))) return;
        drafts = drafts.filter((draft) => draft.id !== item.id);
        render();
        await save();
      };
      row.append(remove);
      editors.set(item.id, editor);
      const wrapper = document.createElement('div');
      wrapper.className = 'vrma-item event-item';
      wrapper.append(row);
      el('stateItems').append(wrapper);
    }
    el('newState').disabled = drafts.length >= 200;
    refreshChoices();
    showActive();
  }
  el('newState').onclick = () => {
    const item = {
      id: window.crypto.randomUUID(),
      name: t('New state'),
      animation: '',
      startEvents: [],
      endEvents: [],
      disableRemarks: false,
      disableIdle: false,
    };
    drafts.push(item);
    render(item.id);
    void save();
  };
  for (const name of ['hlas:ready', 'hlas:event-phrases', 'hlas:local-commands-changed'])
    window.addEventListener(name, refreshChoices);
  window.addEventListener('hlas:ui-language', () => render());
  window.addEventListener('pagehide', () => {
    if (timer) void save();
  });
  render();
  return runtime;
}

if (typeof window !== 'undefined') mountStates(document, window);
