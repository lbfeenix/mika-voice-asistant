(() => {
  'use strict';
  let language = 'cs',
    catalogs = { cs: {}, en: {} },
    patterns = [];
  const sourceKeys = new Map();
  // Only error placeholders contain translatable messages; names and other
  // user-supplied placeholder values must remain verbatim.
  const errorArguments = new Map([
    ['Not saved: {0}', [0]],
    ['Not saved: {0} Try changing the setting again.', [0]],
    ['Could not save avatar view: {0}', [0]],
    ['Could not select avatar: {0}', [0]],
    ['Playback failed: {0}', [0]],
    ['Export failed: {0}', [0]],
    ['Import failed: {0}', [0]],
    ['Deletion failed: {0}', [0]],
    ['Reset failed: {0}', [0]],
    ['VRMA library: {0}', [0]],
    ['Transcription failed: {0}', [0]],
    ['Avatars added: {0}. {1}', [1]],
    ['The avatar works, but lip movement is unavailable: {0}', [0]],
    ['The app did not start: {0} Check the server and reload the page.', [0]],
    [
      'Could not load the avatar library or model: {0} Check the server and reload the page. Voice remains available.',
      [0],
    ],
    ['Could not start 3D: {0} Check browser hardware acceleration. Voice remains available.', [0]],
  ]);
  const records = new WeakMap(),
    attributes = new WeakMap();
  const ignored =
    'script,style,input,textarea,code,pre,.chat-content,.chat-sender,.chat-message-time,.transcript,#sampleText,.brand-name,.source-links a,.message-attachments a,.attachment-compose a,#avatarModel option:not([value=""]),#avatarModelInfo,#conversationPicker option:not([value=""]),#accountPicker option:not([value=""]),#chatModel option:not([value=""]),#ollamaModel option:not([value=""]),#vrmaItems summary,[data-i18n-ignore]';
  const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const catalogKey = (text) => (Object.hasOwn(catalogs.en, text) ? text : sourceKeys.get(text));
  // English keys are shared by every locale. The Czech value index also
  // resolves existing DOM/server messages without making them catalog keys.
  function translate(text, target) {
    if (typeof text !== 'string') return text;
    // HTML wraps labels and hints across lines that render as ordinary spaces.
    const catalog = catalogs[target],
      key = catalogKey(text) ?? catalogKey(text.replace(/[ \t\r\n\f]+/g, ' '));
    if (key !== undefined) return catalog[key] ?? catalogs.en[key] ?? text;
    if (text.endsWith(':')) {
      const base = text.slice(0, -1),
        baseKey = catalogKey(base);
      if (baseKey !== undefined) return (catalog[baseKey] ?? catalogs.en[baseKey]) + ':';
    }
    for (const [expression, key] of patterns) {
      const match = text.match(expression);
      if (match)
        return (catalog[key] ?? catalogs.en[key]).replace(/\{(\d+)\}/g, (_, index) => {
          const value = match[Number(index) + 1] || '';
          return errorArguments.get(key)?.includes(Number(index))
            ? translate(value, target)
            : value;
        });
    }
    if (text.includes(' · '))
      return text
        .split(' · ')
        .map((part) => translate(part, target))
        .join(' · ');
    if (text.includes('. '))
      return text
        .split(/(?<=\.) /)
        .map((part) => translate(part, target))
        .join(' ');
    return text;
  }
  const t = (text) => translate(text, language);
  function excluded(node) {
    return !!node.parentElement?.closest(ignored);
  }
  function textNode(node) {
    if (excluded(node) || !node.data.trim()) return;
    let record = records.get(node);
    if (!record || node.data !== record.last) record = { source: node.data, last: node.data };
    const core = record.source.trim(),
      translated = t(core),
      next = record.source.replace(core, () => translated);
    record.last = next;
    records.set(node, record);
    if (node.data !== next) node.data = next;
  }
  function sortOptions(select) {
    const compare = window.HlasNameOrder?.(language) ?? new Intl.Collator(language).compare;
    const ordered = [...select.options].sort((a, b) => compare(a.label, b.label));
    if (ordered.every((option, index) => option === select.options[index])) return;

    const selected = select.selectedOptions[0];
    select.append(...ordered);
    select.selectedIndex = ordered.indexOf(selected);
  }
  function element(node) {
    if (node.closest?.(ignored) && !node.matches?.('input,textarea')) return;
    let record = attributes.get(node);
    if (!record) {
      record = {};
      attributes.set(node, record);
    }
    for (const key of ['placeholder', 'title', 'aria-label'])
      if (node.hasAttribute?.(key)) {
        const value = node.getAttribute(key),
          old = record[key];
        const source = old && value === old.last ? old.source : value,
          next = t(source);
        record[key] = { source, last: next };
        if (value !== next) node.setAttribute(key, next);
      }
    if (node.matches?.('input,textarea')) return;
    for (const child of node.childNodes || []) walk(child);
    if (node.matches?.('select[data-i18n-sort]')) sortOptions(node);
  }
  function walk(node) {
    if (node.nodeType === 3) textNode(node);
    else if (node.nodeType === 1) element(node);
  }
  function sourceText(node) {
    if (node.nodeType === 3) {
      const record = records.get(node);
      return record && node.data === record.last ? record.source : node.data;
    }
    return [...node.childNodes].map(sourceText).join('');
  }
  function setLanguage(value) {
    const next = value === 'en' ? 'en' : 'cs',
      changed = next !== language;
    language = next;
    document.documentElement.lang = next;
    try {
      localStorage.setItem('hlas.ui-language', next);
    } catch {}
    if (document.documentElement) walk(document.documentElement);
    if (changed)
      window.dispatchEvent(new CustomEvent('hlas:ui-language', { detail: { language } }));
  }
  const api = {
    t,
    english: (text) => translate(text, 'en'),
    czech: (text) => translate(text, 'cs'),
    forLanguage: (text, value) => translate(text, value === 'en' ? 'en' : 'cs'),
    sourceText,
    setLanguage,
    get language() {
      return language;
    },
    get locale() {
      return language === 'en' ? 'en-US' : 'cs-CZ';
    },
  };
  window.HlasI18n = api;
  api.ready = (async () => {
    const locales = await Promise.all(
      ['cs', 'en'].map(async (code) => {
        const response = await fetch('/locales/' + code + '.json');
        if (!response.ok) throw Error('Translation catalog could not be loaded: ' + code);
        return [code, await response.json()];
      }),
    );
    catalogs = Object.fromEntries(locales);
    for (const [key, source] of Object.entries(catalogs.cs)) sourceKeys.set(source, key);
    const expression = (source) =>
      new RegExp(
        '^' +
          source
            .split(/\{\d+\}/)
            .map(escape)
            .join('([\\s\\S]*?)') +
          '$',
      );
    for (const key of Object.keys(catalogs.en))
      if (/\{\d+\}/.test(key)) {
        patterns.push([expression(catalogs.cs[key] ?? key), key]);
        if (catalogs.cs[key] !== key) patterns.push([expression(key), key]);
      }
    new MutationObserver((changes) => {
      for (const change of changes) {
        if (change.type === 'characterData') textNode(change.target);
        else if (change.type === 'attributes') element(change.target);
        else for (const node of change.addedNodes) walk(node);
      }
    }).observe(document.documentElement, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['placeholder', 'title', 'aria-label'],
    });
    let cached = 'cs';
    try {
      cached = localStorage.getItem('hlas.ui-language') || 'cs';
    } catch {}
    setLanguage(cached);
  })();
})();
