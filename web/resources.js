(() => {
  'use strict';
  const el = (id) => document.getElementById(id);
  let state = {
    active: window.HlasSettings.get('resourceMode') === 'paused',
  };
  let timer,
    revision = 0,
    disposed = false;
  function render() {
    const t = (text) => window.HlasI18n?.t(text) || text;
    const message = state.active
      ? state.released
        ? 'Resource saving is active. Voice and graphics are paused; reminders remain available.'
        : 'Resource saving is active. Releasing voice and graphics resources…'
      : 'Normal operation. Resource saving is inactive.';
    const error = state.notificationError || state.error || '';
    const status = el('resourceStatus');
    if (status) {
      const paint = () => {
        status.textContent = t(message) + (error ? ' ' + t(error) : '');
        status.classList.toggle('error', !!error);
      };
      if (window.HlasSettings.renderOutput)
        window.HlasSettings.renderOutput('resourceStatus', paint);
      else paint();
    }
    const banner = el('resourceBanner');
    if (banner) {
      banner.hidden = !state.active && !error;
      banner.textContent = (state.active ? t(message) : '') + (error ? ' ' + t(error) : '');
      banner.classList.toggle('error', !!error);
    }
  }
  function apply(next) {
    const changed = state.active !== next.active;
    state = next;
    render();
    if (changed) window.dispatchEvent(new CustomEvent('hlas:resource-state', { detail: state }));
  }
  function scheduleFallback(delay = 3000) {
    clearTimeout(timer);
    if (!disposed) timer = setTimeout(poll, delay);
  }
  async function poll() {
    const current = ++revision;
    clearTimeout(timer);
    try {
      const response = await fetch('/api/resources');
      if (!response.ok) throw new Error('Resource monitoring is unavailable.');
      const next = await response.json();
      if (current === revision && !disposed) apply(next);
    } catch {
      // Keep a known paused state when the server is temporarily unavailable.
      if (current === revision && !disposed) {
        state.error = 'Resource monitoring is unavailable.';
        render();
      }
    } finally {
      if (current === revision) scheduleFallback();
    }
  }
  window.HlasResources = {
    // The existing event request waits up to 25 seconds. Fall back to direct
    // checks when delivery stalls or a reminder is still playing.
    watchEvents() {
      const current = revision;
      scheduleFallback(30000);
      return (next) => {
        if (disposed || current !== revision) return;
        scheduleFallback();
        if (next) apply(next);
      };
    },
    get active() {
      return state.active;
    },
    ready: poll(),
  };
  el('resourceMode')?.addEventListener('change', async () => {
    await window.HlasSettings.beforeSend();
    await poll();
  });
  el('testNativeNotification')?.addEventListener('click', async () => {
    try {
      await window.HlasSettings.beforeSend();
      const response = await fetch('/api/resources/notification-test', {
        method: 'POST',
        headers: { 'X-Local-Token': window.HlasSettings.csrf },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      window.HlasSettings.notify('Windows accepted the test notification.');
    } catch (error) {
      window.HlasSettings.notify(error.message, true);
    }
  });
  window.addEventListener('hlas:ui-language', render);
  window.addEventListener('hlas:ready', () => {
    render();
    window.dispatchEvent(new CustomEvent('hlas:resource-state', { detail: state }));
  });
  window.addEventListener('pagehide', () => {
    disposed = true;
    revision++;
    clearTimeout(timer);
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      disposed = false;
      poll();
    }
  });
})();
