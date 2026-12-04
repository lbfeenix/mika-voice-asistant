(() => {
  'use strict';
  const button = document.getElementById('openHelp');
  const dialog = document.getElementById('helpDialog');
  const content = dialog.querySelector('#helpContent'),
    status = dialog.querySelector('#helpStatus'),
    sections = dialog.querySelector('.help-sections');
  const tabs = [...dialog.querySelectorAll('[role="tab"]')];
  function selectTab(tab) {
    for (const item of tabs) {
      const selected = item === tab;
      item.setAttribute('aria-selected', String(selected));
      item.tabIndex = selected ? 0 : -1;
      document.getElementById(item.getAttribute('aria-controls')).hidden = !selected;
    }
    dialog.scrollTop = 0;
    dialog.dispatchEvent(new Event('help-tab-changed'));
  }
  for (const tab of tabs) {
    tab.onclick = () => selectTab(tab);
    tab.onkeydown = (event) => {
      let index = tabs.indexOf(tab);
      if (event.key === 'ArrowRight') index = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') index = (index + tabs.length - 1) % tabs.length;
      else if (event.key === 'Home') index = 0;
      else if (event.key === 'End') index = tabs.length - 1;
      else return;
      event.preventDefault();
      selectTab(tabs[index]);
      tabs[index].focus();
    };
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
        const jump = document.createElement('button');
        jump.type = 'button';
        jump.className = 'secondary';
        jump.textContent = heading.textContent;
        jump.setAttribute('data-i18n-ignore', '');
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
    if (!dialog.open) {
      dialog.setAttribute('open', '');
      selectTab(tabs[0]);
      load();
    }
  };
  dialog.querySelector('#closeHelp').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    revision++;
    button.focus();
  });
  window.addEventListener('hlas:ui-language', () => {
    if (dialog.open) load();
  });
})();

(() => {
  'use strict';
  const el = (id) => document.getElementById(id),
    t = (text) => window.HlasI18n?.t(text) || text;
  const dialog = el('helpDialog');
  const panel = el('helpCommandsPanel');
  let sortColumn = -1;
  let sortDirection = 0;
  let originalRows = [];

  const sortLabels = ['Voice command', 'Action', 'Assigned animations'];
  const headers = [...panel.querySelectorAll('th')];

  function updateSortHeaders() {
    headers.forEach((header, index) => {
      const direction = index === sortColumn ? sortDirection : 0;
      header.setAttribute(
        'aria-sort',
        direction === 1 ? 'ascending' : direction === -1 ? 'descending' : 'none',
      );
      header.tabIndex = 0;
      header.title = t(sortLabels[index]);
    });
  }

  function sortRows() {
    const rows = [...el('commandsRows').rows];
    if (sortDirection === 0 || sortColumn < 0) {
      rows.forEach((row, index) => el('commandsRows').append(originalRows[index] || row));
      return;
    }
    rows.sort((a, b) => {
      const aValue = a.cells[sortColumn].textContent.split('\n')[0].trim();
      const bValue = b.cells[sortColumn].textContent.split('\n')[0].trim();
      return (
        aValue.localeCompare(bValue, window.HlasI18n?.language || undefined, {
          sensitivity: 'base',
        }) * sortDirection
      );
    });
    rows.forEach((row) => el('commandsRows').append(row));
  }

  function toggleSort(index) {
    if (sortColumn !== index) {
      sortColumn = index;
      sortDirection = 1;
    } else if (sortDirection === 1) {
      sortDirection = -1;
    } else {
      sortColumn = -1;
      sortDirection = 0;
    }
    updateSortHeaders();
    sortRows();
  }

  headers.forEach((header, index) => {
    header.tabIndex = 0;
    header.style.cursor = 'pointer';
    header.addEventListener('click', () => toggleSort(index));
    header.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      toggleSort(index);
    });
  });
  updateSortHeaders();

  function render() {
    if (!dialog.open || panel.hidden) return;
    const rows = el('commandsRows');
    rows.replaceChildren();
    originalRows = [];
    function row(commands, action, animations) {
      if (!commands.length) return;
      const tr = document.createElement('tr');
      for (const value of [commands.join('\n'), t(action), animations || t('None assigned')]) {
        const td = document.createElement('td');
        td.textContent = value;
        tr.append(td);
      }
      rows.append(tr);
      originalRows.push(tr);
    }
    if (window.HlasReactions) {
      for (const item of window.HlasReactions.library.filter(
        (item) =>
          item.enabled &&
          !['reminder-created', 'reminder-cancelled', 'reminder-fired'].includes(item.event),
      )) {
        const phrases = item.phrases[el('communicationLanguage').value].map(
          (text) => window.HlasMessageFormat?.format(text) ?? text,
        );
        row(
          phrases.map(
            (phrase) =>
              `${phrase}${['memory-save', 'memory-forget'].includes(item.event) ? ' …' : ''}`,
          ),
          window.HlasReactions.label(item),
          item.animations
            .map(
              (id) =>
                window.HlasAvatarReactions?.items().find((animation) => animation.id === id)
                  ?.name || id,
            )
            .join('\n'),
        );
      }
      const language = el('communicationLanguage').value;
      for (const [event, action] of [
        ['reminder-created', 'Create a reminder and let Mika interpret its time and text'],
        ['reminder-cancelled', 'Cancel a reminder by describing it'],
        ['reminder-fired', 'Runs automatically when the reminder is due'],
      ]) {
        const definition = window.HlasReactions.definition(event);
        if (!definition) continue;
        const phrases =
          event === 'reminder-fired'
            ? []
            : (definition.phrases[language] || []).map(
                (text) => window.HlasMessageFormat?.format(text) ?? text,
              );
        const commands = phrases.length ? phrases.map((phrase) => `${phrase} …`) : ['-'];
        const animations = (definition.animations || [])
          .map(
            (id) =>
              window.HlasAvatarReactions?.items().find((animation) => animation.id === id)?.name ||
              id,
          )
          .join('\n');
        row(
          commands,
          `${window.HlasReactions.label(definition)} · ${t(action)}${definition.enabled ? '' : ' · ' + t('Disabled')}`,
          animations,
        );
      }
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
