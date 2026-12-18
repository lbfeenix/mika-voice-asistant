import { createNameComparator } from './library-order.mjs';

const endpoint = '/api/music/windows-media';

export function mountWindowsMedia(document, window, dialog, { update, selection, selectSession }) {
  const panel = document.getElementById('windowsMediaPanel');
  const select = document.getElementById('windowsMediaSession');
  const status = document.getElementById('windowsMediaStatus');
  const services = document.getElementById('windowsMusicServices');
  const t = (text) => window.HlasI18n?.t(text) ?? text;
  const active = () => !panel.hidden;
  const watch = () => active() && (dialog.open || !!selected) && !document.hidden;
  let sessions = [];
  let selected = selection;
  let pending;
  let timer;
  let sending = false;
  let listError = '';
  let commandError = '';

  function showStatus() {
    const message =
      commandError ||
      listError ||
      (!sessions.length ? 'Start playback in an app to see its Windows media session.' : '');
    const text = t(message);
    if (status.textContent !== text) status.textContent = text;
    status.hidden = !message;
    status.classList.toggle('error', !!(commandError || listError));
  }

  function renderOptions() {
    const compare = createNameComparator(window.HlasI18n?.language);
    const options = sessions
      .map(({ id, app, title, artist }) => ({
        id,
        label: [app, title, artist].filter(Boolean).join(' · ') || t('Windows player'),
      }))
      .sort((a, b) => compare(a.label, b.label) || compare(a.id, b.id));
    const counts = new Map();
    for (const { label } of options) counts.set(label, (counts.get(label) || 0) + 1);
    const occurrence = new Map();
    for (const option of options) {
      const { label } = option;
      if (counts.get(label) > 1) {
        const index = (occurrence.get(label) || 0) + 1;
        occurrence.set(label, index);
        option.label = `${label} (${index})`;
      }
    }
    options.unshift({ id: '', label: t('Select a Windows player') });
    const existing = [...select.options];
    if (
      options.length !== existing.length ||
      options.some(
        ({ id, label }, index) => id !== existing[index].value || label !== existing[index].text,
      )
    ) {
      select.replaceChildren(...options.map(({ id, label }) => new window.Option(label, id)));
    }
    select.value = selected;
    select.disabled = !sessions.length || sending;
    showStatus();
    update();
  }

  async function request(body) {
    const headers = { 'X-Local-Token': window.HlasSettings.csrf };
    const response = await window.fetch(
      endpoint,
      body
        ? {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
        : { headers },
    );
    const result = await response.json();
    if (!response.ok) throw Error(result.error || 'Windows media sessions are unavailable.');
    return result;
  }

  function refresh() {
    if (pending) return pending;
    pending = (async () => {
      try {
        ({ sessions } = await request());
        listError = '';
        if (selected && !sessions.some(({ id }) => id === selected)) {
          selected = '';
          selectSession(selected);
          commandError = 'The selected Windows media session has ended. Select a player again.';
        }
      } catch (error) {
        sessions = [];
        listError = error.message;
      } finally {
        pending = null;
        renderOptions();
      }
    })();
    return pending;
  }

  async function poll() {
    window.clearTimeout(timer);
    if (!dialog.open || !active() || document.hidden) services.hidePopover?.();
    if (!watch()) return;
    if (!sending) await refresh();
    window.clearTimeout(timer);
    if (watch()) timer = window.setTimeout(poll, 2200);
  }

  const view = {
    get active() {
      return active();
    },
    get session() {
      return sessions.find(({ id }) => id === selected);
    },
    get busy() {
      return sending;
    },
    async control(action, valid) {
      if (!valid() || sending) return false;
      try {
        if (!selected) throw Error('Select a Windows player in the music player.');
        sending = true;
        commandError = '';
        renderOptions();
        await request({ action, id: selected });
        return true;
      } catch (error) {
        commandError = error.message;
        throw error;
      } finally {
        sending = false;
        renderOptions();
        if (watch()) void poll();
      }
    },
    poll,
  };
  select.addEventListener('change', () => {
    selected = select.value;
    selectSession(selected);
    commandError = '';
    renderOptions();
  });
  services.addEventListener('click', ({ target }) => {
    if (target.closest('a')) services.hidePopover?.();
  });
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && services.matches(':popover-open')) event.stopPropagation();
  });
  dialog.addEventListener('close', poll);
  document.addEventListener('visibilitychange', poll);
  window.addEventListener('hlas:ui-language', renderOptions);
  return view;
}
