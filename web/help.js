(() => {
  'use strict';
  const button = document.getElementById('openHelp');
  const dialog = document.getElementById('helpDialog');
  const header = dialog.querySelector('.popup-heading');
  const scrollTopButton = document.getElementById('helpScrollTop');
  const tablist = dialog.querySelector('[role="tablist"]');
  const readmeTab = document.getElementById('helpReadmeTab');
  const plansTab = document.getElementById('helpPlansTab');
  const privacyTab = document.getElementById('helpPrivacyTab');
  const privacyChoice = document.getElementById('onlineAccessChoice');
  const backgroundChoice = document.getElementById('chatgptBackgroundChoice');
  const privacySave = document.getElementById('saveOnlineAccess');
  const privacyStatus = document.getElementById('onlineAccessStatus');
  let privacyLoaded = false;
  const chapterTemplate = document.getElementById('helpChapterTemplate');
  const documents = new Map();

  function tabChanged() {
    dialog.scrollTop = 0;
    dialog.dispatchEvent(new Event('help-tab-changed'));
  }

  const selectTab = window.HlasDialogs.tabs(tablist, (tab) => {
    if (tab === privacyTab) restorePrivacy();
    tabChanged();
    loadTab(tab);
  });
  if (window.ResizeObserver) {
    new ResizeObserver(() => {
      dialog.style.scrollPaddingBlockStart = header.offsetHeight + 'px';
    }).observe(header);
  }
  const t = (text) => window.HlasI18n?.t(text) || text;
  const documentPath = /^\/(?:README|FUTURE_WORK|docs\/[a-zA-Z\d_-]+)(?:\.cs)?\.md$/;
  const plansPath = /^\/FUTURE_WORK(?:\.cs)?\.md$/;
  const privacyPath = /^\/docs\/privacy(?:\.cs)?\.md$/;

  function updatePrivacyChoices() {
    backgroundChoice.disabled = privacyChoice.value !== 'adult';
    if (backgroundChoice.disabled) backgroundChoice.checked = false;
    privacySave.disabled =
      !privacyLoaded || !privacyChoice.value || !window.HlasSettings?.saveOnlinePolicy;
  }

  function restorePrivacy() {
    const access = window.HlasSettings?.get?.('onlineAccess');
    privacyChoice.value = ['adult', 'local'].includes(access) ? access : '';
    backgroundChoice.checked = window.HlasSettings?.get?.('chatgptBackgroundConsent') === true;
    privacyStatus.textContent = '';
    updatePrivacyChoices();
  }

  privacyChoice.addEventListener('change', updatePrivacyChoices);
  privacySave.addEventListener('click', async () => {
    privacySave.disabled = true;
    privacyChoice.disabled = true;
    backgroundChoice.disabled = true;
    try {
      await window.HlasSettings.saveOnlinePolicy(privacyChoice.value, backgroundChoice.checked);
      restorePrivacy();
      privacyStatus.textContent = t('Privacy preferences saved.');
    } catch (error) {
      privacyStatus.textContent = t(error.message);
      updatePrivacyChoices();
    } finally {
      privacyChoice.disabled = false;
    }
  });

  function loadTab(tab, destination) {
    const panel = document.getElementById(tab.getAttribute('aria-controls'));
    if (!panel.dataset.helpDocument || (!destination && documents.has(panel))) return;
    load(panel, destination);
  }

  function focusHeading(heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start' });
  }
  async function load(panel, destination) {
    const suffix = window.HlasI18n?.language === 'en' ? '.md' : '.cs.md';
    const url = destination ?? new URL('/' + panel.dataset.helpDocument + suffix, location.href);
    const content = panel.querySelector('article');
    const status = panel.querySelector('[role="status"]');
    const navigation = panel.querySelector(':scope > nav');
    const chapterLists = new Map(
      [...navigation.querySelectorAll('[data-help-sections]')].map((list) => [
        list.dataset.helpSections,
        list,
      ]),
    );
    const isPlans = plansPath.test(url.pathname);
    documents.set(panel, url);
    if (panel.id === 'helpPrivacyPanel') {
      privacyLoaded = false;
      updatePrivacyChoices();
    }
    content.replaceChildren();
    for (const list of chapterLists.values()) list.replaceChildren();
    navigation.hidden = true;
    dialog.scrollTop = 0;
    status.hidden = false;
    status.textContent = t('Loading help…');
    try {
      const response = await fetch(url.pathname, {
        cache: 'no-cache',
      });
      if (!response.ok) throw new Error('Help request failed.');
      const text = await response.text();
      if (documents.get(panel) !== url || !dialog.open) return;
      window.HlasMarkdown.render(content, text, 'documentation', url.href);
      if (panel.id === 'helpPrivacyPanel') {
        privacyLoaded = true;
        updatePrivacyChoices();
      }
      content.lang = url.pathname.endsWith('.cs.md') ? 'cs' : 'en';
      for (const list of chapterLists.values()) list.lang = content.lang;
      const headings = [...content.querySelectorAll('h1,h2,h3,h4,h5,h6')];
      for (const heading of headings) {
        heading.id = heading.textContent
          .toLowerCase()
          .trim()
          .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
          .replace(/ /g, '-');
        if (heading.tagName !== 'H2') continue;
        const title = heading.textContent.trim();
        const marker = isPlans ? title.split(/\s/, 1)[0] : '';
        const list = chapterLists.get(marker);
        if (!list) continue;

        const item = chapterTemplate.content.firstElementChild.cloneNode(true);
        const jump = item.querySelector('a');
        jump.href = new URL('#' + heading.id, url).href;
        jump.textContent = title.slice(marker.length).trimStart();
        jump.onclick = (event) => {
          if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          event.preventDefault();
          focusHeading(heading);
        };
        list.append(item);
        navigation.hidden = false;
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
          const tab = plansPath.test(target.pathname)
            ? plansTab
            : privacyPath.test(target.pathname)
              ? privacyTab
              : readmeTab;
          if (tab.getAttribute('aria-selected') !== 'true') {
            selectTab(tab);
            if (tab === privacyTab) restorePrivacy();
            tabChanged();
          }
          loadTab(tab, target);
        };
      }
      status.hidden = true;
      if (destination && !panel.hidden) {
        const heading =
          headings.find((item) => new URL(`#${item.id}`, url).hash === url.hash) ?? headings[0];
        if (heading) focusHeading(heading);
        else content.querySelector('a')?.focus();
      }
    } catch {
      if (documents.get(panel) === url && dialog.open)
        status.textContent = t('Help could not be loaded. Close this window and try again.');
    }
  }
  button.onclick = () => {
    if (window.HlasDialogs.closeFrom(dialog, button)) return;
    documents.clear();
    window.HlasDialogs.show(dialog, button);
    selectTab(readmeTab);
    tabChanged();
    loadTab(readmeTab);
  };
  function openPrivacy() {
    documents.clear();
    window.HlasDialogs.show(dialog, button);
    selectTab(privacyTab);
    restorePrivacy();
    tabChanged();
    loadTab(privacyTab);
  }
  window.HlasHelp = { openPrivacy };
  window.addEventListener('hlas:ready', () => {
    if (window.HlasSettings?.get?.('onlineAccess') === 'unreviewed') openPrivacy();
  });
  dialog.querySelector('#closeHelp').onclick = () => dialog.close();
  function updateScrollTopButton() {
    const scrollTop = dialog.scrollTop;
    scrollTopButton.hidden = scrollTop < window.innerWidth * 0.005;
    scrollTopButton.style.translate = `0 ${scrollTop}px`;
  }
  dialog.addEventListener('scroll', updateScrollTopButton);
  window.addEventListener('resize', updateScrollTopButton);
  scrollTopButton.onclick = () => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    tablist.querySelector('[aria-selected="true"]').focus({ preventScroll: true });
    dialog.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' });
  };
  dialog.addEventListener('close', () => {
    if (!dialog.open) documents.clear();
  });
  window.addEventListener('hlas:ui-language', () => {
    documents.clear();
    if (dialog.open) loadTab(tablist.querySelector('[aria-selected="true"]'));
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
