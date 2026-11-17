import { sortLibraryItems } from './library-order.mjs';
import { confirmDeletion } from './confirm-deletion.mjs';
(() => {
  'use strict';
  const el = (id) => document.getElementById(id),
    t = (text) => window.HlasI18n?.t(text) || text;
  const rows = el('emojiMappingRows');
  if (!rows) return;
  let draft = JSON.parse(JSON.stringify(window.HlasSettings.get('emojiMappings') || []));
  let timer,
    revision = 0;
  function schedule() {
    revision++;
    clearTimeout(timer);
    timer = setTimeout(save, 400);
  }
  async function save() {
    clearTimeout(timer);
    timer = null;
    if (draft.some((rule) => !rule.tokens.length)) {
      el('emojiMappingStatus').textContent = t('Enter emoji for every mapping before saving.');
      return;
    }
    const version = revision;
    try {
      await window.HlasSettings.saveEmojiMappings(draft);
      if (version === revision) el('emojiMappingStatus').textContent = t('Emoji mappings saved.');
    } catch (error) {
      if (version === revision) el('emojiMappingStatus').textContent = error.message;
    }
  }
  function render() {
    rows.replaceChildren();
    for (const rule of draft) {
      const row = document.createElement('div');
      row.className = 'emoji-mapping-row';
      const enabled = document.createElement('input');
      enabled.type = 'checkbox';
      enabled.checked = rule.enabled;
      enabled.setAttribute('aria-label', t('Enabled'));
      enabled.onchange = () => {
        rule.enabled = enabled.checked;
        schedule();
      };
      const tokens = document.createElement('input');
      tokens.value = rule.tokens.join(' ');
      tokens.setAttribute('aria-label', t('Emoji or emoticons'));
      tokens.oninput = () => {
        rule.tokens = tokens.value.trim().split(/\s+/).filter(Boolean);
        schedule();
      };
      const select = (label, options, value, change) => {
        const node = document.createElement('select');
        node.setAttribute('aria-label', t(label));
        for (const [id, name] of options) {
          const option = document.createElement('option');
          option.value = id;
          option.textContent = t(name);
          node.append(option);
        }
        node.value = value || '';
        node.onchange = () => {
          change(node.value || null);
          schedule();
        };
        return node;
      };
      const face = select(
        'Facial expression',
        [
          ['', 'None'],
          ...['happy', 'sad', 'angry', 'surprised', 'relaxed', 'wink'].map((name) => [name, name]),
        ],
        rule.emotion,
        (value) => (rule.emotion = value),
      );
      const items = sortLibraryItems(
        window.HlasAvatarReactions?.items() || [],
        document.documentElement.lang || 'en',
      );
      const animations = [['', 'None'], ...items.map((item) => [item.id, item.name])];
      if (rule.animation && !items.some((item) => item.id === rule.animation))
        animations.push([rule.animation, rule.animation]);
      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'emoji-mapping-play';
      play.title = t('Play animation');
      play.setAttribute('aria-label', t('Play animation'));
      play.innerHTML =
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
      const updatePlay = () => {
        play.disabled = !rule.animation || !items.some((item) => item.id === rule.animation);
      };
      const animation = select('Animation', animations, rule.animation, (value) => {
        rule.animation = value;
        updatePlay();
      });
      updatePlay();
      play.onclick = async () => {
        play.disabled = true;
        try {
          await window.HlasAvatarReactions?.play(rule.animation);
        } catch (error) {
          el('emojiMappingStatus').textContent = error.message;
        } finally {
          updatePlay();
        }
      };
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'emoji-mapping-delete';
      remove.title = t('Delete mapping');
      remove.setAttribute('aria-label', t('Delete mapping'));
      remove.innerHTML =
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>';
      remove.onclick = async () => {
        if (!(await confirmDeletion(document, 'Delete emoji mapping?', rule.tokens.join(' '))))
          return;
        draft = draft.filter((item) => item !== rule);
        render();
        revision++;
        await save();
      };
      row.append(enabled, tokens, face, animation, play, remove);
      rows.append(row);
    }
  }
  el('emojiMappingAdd').onclick = () => {
    draft.unshift({ tokens: [], emotion: null, animation: null, enabled: true });
    render();
    rows.querySelector('input:not([type=checkbox])')?.focus();
  };
  window.addEventListener('pagehide', () => {
    if (timer) save();
  });
  el('emojiMappingEditor').addEventListener('toggle', () => {
    if (el('emojiMappingEditor').open) render();
  });
  window.addEventListener('hlas:local-commands-changed', () => {
    if (!rows.contains(document.activeElement)) render();
  });
  window.addEventListener('hlas:ui-language', render);
  render();
})();
