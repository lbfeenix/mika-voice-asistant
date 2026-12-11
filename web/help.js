(() => {
  'use strict';
  const button = document.getElementById('openHelp');
  const dialog = document.getElementById('helpDialog');
  const header = dialog.querySelector('.popup-heading'),
    content = dialog.querySelector('#helpContent'),
    status = dialog.querySelector('#helpStatus'),
    sections = dialog.querySelector('.help-sections');
  function tabChanged() {
    dialog.scrollTop = 0;
    dialog.dispatchEvent(new Event('help-tab-changed'));
  }
  const selectTab = window.HlasDialogs.tabs(dialog.querySelector('[role="tablist"]'), tabChanged);
  if (window.ResizeObserver) {
    new ResizeObserver(() => {
      dialog.style.scrollPaddingBlockStart = header.offsetHeight + 'px';
    }).observe(header);
  }
  let revision = 0;
  const t = (text) => window.HlasI18n?.t(text) || text;
  const documentPath = /^\/(?:README|docs\/[a-z\d_-]+)(?:\.cs)?\.md$/i;
  function focusHeading(heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start' });
  }
  async function load(destination) {
    const current = ++revision,
      language = window.HlasI18n?.language === 'en' ? 'en' : 'cs',
      url =
        destination ?? new URL(language === 'en' ? '/README.md' : '/README.cs.md', location.href);
    content.replaceChildren();
    sections.replaceChildren();
    dialog.scrollTop = 0;
    status.hidden = false;
    status.textContent = t('Loading help…');
    try {
      const response = await fetch(url.pathname, {
        cache: 'no-cache',
      });
      if (!response.ok) throw new Error('Help request failed.');
      const text = await response.text();
      if (current !== revision || !dialog.open) return;
      window.HlasMarkdown.render(content, text, 'documentation', url.href);
      content.lang = url.pathname.endsWith('.cs.md') ? 'cs' : 'en';
      const headings = [...content.querySelectorAll('h1,h2,h3,h4,h5,h6')];
      for (const heading of headings) {
        heading.id = heading.textContent
          .toLowerCase()
          .trim()
          .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
          .replace(/ /g, '-');
        if (heading.tagName !== 'H2') continue;
        const jump = document
          .getElementById('helpJumpTemplate')
          .content.firstElementChild.cloneNode(true);
        jump.textContent = heading.textContent;
        jump.onclick = () => focusHeading(heading);
        sections.append(jump);
      }
      for (const link of content.querySelectorAll('a[href]')) {
        const target = new URL(link.href);
        if (target.origin !== url.origin) continue;
        if (!documentPath.test(target.pathname)) {
          link.replaceWith(...link.childNodes);
          continue;
        }
        link.removeAttribute('target');
        link.onclick = (event) => {
          if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          event.preventDefault();
          load(target);
        };
      }
      status.hidden = true;
      if (destination) {
        const heading =
          headings.find((item) => new URL(`#${item.id}`, url).hash === url.hash) ?? headings[0];
        if (heading) focusHeading(heading);
        else content.querySelector('a')?.focus();
      }
    } catch {
      if (current === revision && dialog.open)
        status.textContent = t('Help could not be loaded. Close this window and try again.');
    }
  }
  button.onclick = () => {
    if (window.HlasDialogs.closeFrom(dialog, button)) return;
    window.HlasDialogs.show(dialog, button);
    selectTab(document.getElementById('helpReadmeTab'));
    tabChanged();
    load();
  };
  dialog.querySelector('#closeHelp').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    if (!dialog.open) revision++;
  });
  window.addEventListener('hlas:ui-language', () => {
    if (dialog.open) load();
  });
})();

(() => {
  'use strict';
  const cloneTemplate = (id) =>
    document.getElementById(id).content.firstElementChild.cloneNode(true);
  const el = (id) => document.getElementById(id),
    t = (text) => window.HlasI18n?.t(text) || text;
  const dialog = el('helpDialog');
  const panel = el('helpCommandsPanel');
  const reminderActions = new Map([
    ['reminder-created', 'Create a reminder and let Mika interpret its time and text'],
    ['reminder-cancelled', 'Cancel a reminder by describing it'],
    ['reminder-fired', 'Runs automatically when the reminder is due'],
  ]);
  let sortColumn = null;
  let sortDirection = 0;
  let originalRows = [];

  const headers = [...panel.querySelectorAll('th')];

  function updateSortHeaders() {
    headers.forEach((header) => {
      const direction = header.dataset.commandColumn === sortColumn ? sortDirection : 0;
      header.setAttribute(
        'aria-sort',
        direction === 1 ? 'ascending' : direction === -1 ? 'descending' : 'none',
      );
      header.tabIndex = 0;
      header.title = header.textContent.trim();
    });
  }

  function compareNames() {
    const language = window.HlasI18n?.language;
    const options = { sensitivity: 'base' };
    return (
      window.HlasNameOrder?.(language, options) ?? new Intl.Collator(language, options).compare
    );
  }

  function sortRows() {
    const body = el('commandsRows');
    if (sortDirection === 0 || sortColumn === null) {
      body.append(...originalRows);
      return;
    }
    const rows = [...originalRows];
    const compare = compareNames();
    rows.sort((a, b) => {
      const aValue = a
        .querySelector('[data-column="' + sortColumn + '"]')
        .textContent.split('\n')[0]
        .trim();
      const bValue = b
        .querySelector('[data-column="' + sortColumn + '"]')
        .textContent.split('\n')[0]
        .trim();
      return compare(aValue, bValue) * sortDirection;
    });
    body.append(...rows);
  }

  function toggleSort(index) {
    if (sortColumn !== index) {
      sortColumn = index;
      sortDirection = 1;
    } else if (sortDirection === 1) {
      sortDirection = -1;
    } else {
      sortColumn = null;
      sortDirection = 0;
    }
    updateSortHeaders();
    sortRows();
  }

  headers.forEach((header) => {
    header.tabIndex = 0;
    header.style.cursor = 'pointer';
    header.addEventListener('click', () => toggleSort(header.dataset.commandColumn));
    header.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      toggleSort(header.dataset.commandColumn);
    });
  });
  updateSortHeaders();

  function render() {
    if (!dialog.open || panel.hidden) return;
    const rows = el('commandsRows');
    rows.replaceChildren();
    originalRows = [];
    function row(commands, action, animations, reaction) {
      const tr = cloneTemplate('commandHelpRowTemplate');
      tr.classList.toggle('custom-command', reaction.event === 'custom');
      tr.querySelector('[data-column="phrase"]').textContent = commands.join('\n') || '-';
      tr.querySelector('[data-column="animations"]').textContent = animations || t('None assigned');
      const actionButton = tr.querySelector('[data-open-reaction]');
      actionButton.textContent = action;
      actionButton.title = t('Open event reaction settings');
      window.HlasDialogs.markOpener(actionButton, 'conversationSettings');
      actionButton.onclick = () => window.HlasReactions.openEditor(reaction, actionButton);
      originalRows.push(tr);
    }
    const reactions = window.HlasReactions;
    if (reactions) {
      const language = el('communicationLanguage').value;
      const animationNames = new Map(
        (window.HlasAvatarReactions?.items() || []).map(({ id, name }) => [id, name]),
      );
      for (const item of reactions.settingsItems) {
        const reminderAction = reminderActions.get(item.event);
        const phrases = item.event === 'reminder-fired' ? [] : item.phrases[language];
        if (item.event === 'custom' && (!item.enabled || !phrases.length)) continue;
        if (!item.enabled && phrases.length && !reminderAction) continue;

        const commands = phrases.map((text) => {
          const phrase = window.HlasMessageFormat?.format(text) ?? text;
          return reminderAction ? `${phrase} …` : phrase;
        });
        const action = [
          reactions.label(item),
          reminderAction && t(reminderAction),
          !item.enabled && t('Disabled'),
        ]
          .filter(Boolean)
          .join(' · ');
        row(
          commands,
          action,
          item.animations.map((id) => animationNames.get(id) || id).join('\n'),
          item,
        );
      }
      for (const [kind, label] of [
        ['memory-save', 'Save memory'],
        ['memory-forget', 'Delete memory'],
      ]) {
        const phrases = window.HlasMemory?.phrases(kind, language) || [];
        if (phrases.length)
          row(
            phrases.map((phrase) => `${phrase} …`),
            t(label),
            '',
            { event: 'knowledge-changed' },
          );
      }
      const compare = compareNames();
      originalRows.sort(
        (a, b) =>
          Number(a.classList.contains('custom-command')) -
            Number(b.classList.contains('custom-command')) ||
          compare(
            a.querySelector('[data-open-reaction]').textContent,
            b.querySelector('[data-open-reaction]').textContent,
          ),
      );
      el('commandsStatus').textContent = '';
      sortRows();
      return;
    }
    el('commandsStatus').textContent = t(
      'Animation commands will appear when the avatar library is loaded.',
    );
  }
  dialog.addEventListener('help-tab-changed', render);
  for (const event of [
    'hlas:local-commands-changed',
    'hlas:animation-rules',
    'hlas:communication-language',
    'hlas:ui-language',
  ])
    window.addEventListener(event, render);
  for (const id of [
    'assistantAddress',
    'wakePhrase',
    'stopPhrase',
    'musicStartPhrase',
    'musicStopPhrase',
    'musicDanceStartPhrase',
    'musicDanceStopPhrase',
    'avatarRandomIdle',
  ]) {
    el(id)?.addEventListener('input', render);
    el(id)?.addEventListener('change', render);
  }
})();
