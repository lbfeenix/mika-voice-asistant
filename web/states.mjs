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
      for (const key of ['animation', 'entryAnimation', 'exitAnimation']) {
        editor[key].replaceChildren(new window.Option(t('No animation'), ''));
        const choices = [...animations];
        if (item[key] && !choices.some((choice) => choice.id === item[key]))
          choices.push({
            id: item[key],
            name: t('Unavailable animation') + ' · ' + item[key],
          });
        for (const choice of sortLibraryItems(choices, language))
          editor[key].add(new window.Option(choice.name, choice.id));
        editor[key].value = item[key] || '';
      }
      editor.entryDuration.disabled = !!item.entryAnimation;
      editor.exitDuration.disabled = !!item.exitAnimation;
      for (const field of ['startEvents', 'endEvents']) {
        const container = editor[field];
        container.replaceChildren();
        const choices = events.map((event) => ({
          id: event.id,
          name: window.HlasReactions.label(event),
          system: event.event !== 'custom',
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
      row.className = 'event-rules state-rules';
      row.setAttribute('name', 'companion-state-settings');
      row.dataset.stateId = item.id;
      row.open = openId ? item.id === openId : open.has(item.id);
      const summary = document.createElement('summary');
      summary.dataset.i18nIgnore = '';
      summary.textContent = item.name;
      summary.addEventListener('click', () => {
        if (!row.open)
          for (const other of el('stateItems').querySelectorAll('details[open]'))
            if (other !== row) other.open = false;
      });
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
      for (const [key, title] of [
        ['entryAnimation', 'Entry animation'],
        ['animation', 'State animation'],
        ['exitAnimation', 'Exit animation'],
      ]) {
        editor[key] = field(title, document.createElement('select'));
        editor[key].dataset.field = key;
        editor[key].onchange = () => {
          item[key] = editor[key].value;
          refreshChoices();
          void save();
        };
      }
      for (const [key, title] of [
        ['entryDuration', 'Entry transition (seconds)'],
        ['exitDuration', 'Exit transition (seconds)'],
      ]) {
        const input = field(title, document.createElement('input'));
        editor[key] = input;
        input.type = 'number';
        input.min = 0;
        input.max = 60;
        input.step = 'any';
        input.required = true;
        input.value = item[key] ?? 1;
        input.dataset.field = key;
        input.onchange = () => {
          if (!input.checkValidity()) {
            input.reportValidity();
            return;
          }
          item[key] = Number(input.value);
          void save();
        };
      }
      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.textContent = t(
        'Entry and exit clips play once. Without a clip, the transition time applies. The state animation loops; a single-frame pose is held.',
      );
      row.append(hint);
      const eventColumns = document.createElement('div');
      eventColumns.className = 'state-event-columns';
      row.append(eventColumns);
      for (const [key, title] of [
        ['startEvents', 'Starting events'],
        ['endEvents', 'Ending events'],
      ]) {
        const group = document.createElement('div'),
          heading = document.createElement('h4');
        heading.textContent = t(title);
        heading.id = 'state-' + item.id + '-' + key;
        group.setAttribute('role', 'group');
        group.setAttribute('aria-labelledby', heading.id);
        editor[key] = document.createElement('div');
        editor[key].className = 'state-event-options';
        group.append(heading, editor[key]);
        eventColumns.append(group);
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
      remove.className = 'vrma-icon';
      remove.title = t('Remove state');
      remove.setAttribute('aria-label', t('Remove state'));
      remove.dataset.removeState = item.id;
      remove.innerHTML =
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>';
      remove.onclick = async () => {
        if (!(await confirmDeletion(document, 'Remove this state?', item.name))) return;
        drafts = drafts.filter((draft) => draft.id !== item.id);
        render();
        await save();
      };
      editors.set(item.id, editor);
      const wrapper = document.createElement('div');
      wrapper.className = 'vrma-item event-item';
      const actions = document.createElement('div');
      actions.className = 'vrma-item-heading';
      actions.append(remove);
      wrapper.append(row, actions);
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
      entryAnimation: '',
      exitAnimation: '',
      entryDuration: 1,
      exitDuration: 1,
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
