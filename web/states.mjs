import { CompanionStates } from './state-runtime.mjs';
import { confirmDeletion } from './confirm-deletion.mjs';
import { sortLibraryItems } from './library-order.mjs';

export function mountStates(document, window) {
  const cloneTemplate = (id) =>
    document.getElementById(id).content.firstElementChild.cloneNode(true);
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
          const label = cloneTemplate('stateEventChoiceTemplate');
          const input = label.querySelector('input');
          input.value = choice.id;
          input.checked = item[field].includes(choice.id);
          input.dataset.field = field;
          const name = label.querySelector('[data-name]');
          name.textContent = choice.name;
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
      const wrapper = cloneTemplate('statesEventRulesTemplate');
      const part = (key) => wrapper.querySelector('[data-state-part="' + key + '"]');
      const field = (key) => wrapper.querySelector('[data-field="' + key + '"]');
      const row = part('rules');
      row.dataset.stateId = item.id;
      row.open = openId ? item.id === openId : open.has(item.id);
      const summary = part('name');
      summary.textContent = item.name;
      summary.addEventListener('click', () => {
        if (!row.open)
          for (const other of el('stateItems').querySelectorAll('details[open]'))
            if (other !== row) other.open = false;
      });
      const editor = {};
      const name = field('name');
      name.value = item.name;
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
      for (const key of ['entryAnimation', 'animation', 'exitAnimation']) {
        editor[key] = field(key);
        editor[key].onchange = () => {
          item[key] = editor[key].value;
          refreshChoices();
          void save();
        };
      }
      for (const key of ['entryDuration', 'exitDuration']) {
        const input = field(key);
        editor[key] = input;
        input.value = item[key] ?? 1;
        input.onchange = () => {
          if (!input.checkValidity()) {
            input.reportValidity();
            return;
          }
          item[key] = Number(input.value);
          void save();
        };
      }
      for (const key of ['startEvents', 'endEvents']) {
        const heading = part(key + '-heading');
        heading.id = 'state-' + item.id + '-' + key;
        part(key + '-group').setAttribute('aria-labelledby', heading.id);
        editor[key] = part(key);
      }
      for (const key of ['disableRemarks', 'disableIdle']) {
        const input = field(key);
        input.checked = item[key];
        input.onchange = () => {
          item[key] = input.checked;
          void save();
        };
      }
      const remove = part('remove');
      remove.title = t('Remove state');
      remove.setAttribute('aria-label', t('Remove state'));
      remove.dataset.removeState = item.id;
      remove.onclick = async () => {
        if (!(await confirmDeletion(document, 'Remove this state?', item.name))) return;
        drafts = drafts.filter((draft) => draft.id !== item.id);
        render();
        await save();
      };
      editors.set(item.id, editor);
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
