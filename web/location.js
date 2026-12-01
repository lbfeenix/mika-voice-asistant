(() => {
  'use strict';
  const el = (id) => document.getElementById(id);
  let denied = false,
    pending = null,
    revision = 0;
  const status = (text) => {
    el('locationStatus').textContent = text;
    el('locationStatus').hidden = !text;
  };
  const timezone = () => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      return '';
    }
  };
  function fallback(reason = '', passive = false) {
    const text = el('staticLocation').value.trim();
    if (!passive) status(reason.trim());
    return text ? { mode: 'static', text, timezone: timezone() } : null;
  }
  async function resolve({ passive = false } = {}) {
    const useDefault = (reason) => fallback(reason, passive);
    if (!el('browserLocation').checked) return useDefault();
    if (denied && !passive) return useDefault('Location access was denied.');
    if (!navigator.geolocation || window.isSecureContext === false)
      return useDefault('Browser location is unavailable at this address.');
    const current = revision;
    if (passive && !pending) {
      try {
        const permission = await navigator.permissions.query({ name: 'geolocation' });
        if (permission.state !== 'granted' || current !== revision) return useDefault();
      } catch {
        return useDefault();
      }
    }
    if (!passive) status('Getting current browser location…');
    if (!pending) {
      pending = new Promise((resolve) => {
        try {
          navigator.geolocation.getCurrentPosition(
            (position) => resolve({ position }),
            (error) => resolve({ error }),
            {
              enableHighAccuracy: window.HlasSettings?.get?.('locationHighAccuracy') ?? true,
              timeout: window.HlasSettings?.get?.('locationTimeoutMs') ?? 8000,
              maximumAge: window.HlasSettings?.get?.('locationMaxAgeMs') ?? 30000,
            },
          );
        } catch (error) {
          resolve({ error: { code: 0 } });
        }
      }).finally(() => {
        pending = null;
      });
    }
    const result = await pending;
    // A late permission/GPS result must not override a switch back to static mode.
    if (current !== revision || !el('browserLocation').checked) return useDefault();
    if (result.error) {
      denied = result.error.code === 1;
      return useDefault(
        denied ? 'Location access was denied.' : 'Unable to determine your current location.',
      );
    }
    const { latitude, longitude, accuracy } = result.position.coords;
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    )
      return useDefault('The browser returned an invalid location.');
    denied = false;
    if (!passive)
      status(
        `Using current browser location${Number.isFinite(accuracy) ? ` (accuracy approximately ${Math.round(accuracy)} m)` : ''}.`,
      );
    const value = { mode: 'browser', latitude, longitude, timezone: timezone() };
    if (Number.isFinite(accuracy) && accuracy >= 0) value.accuracy = accuracy;
    return value;
  }
  el('browserLocation').addEventListener('change', () => {
    revision++;
    denied = false;
    if (el('browserLocation').checked) resolve();
    else fallback();
  });
  el('staticLocation').addEventListener('input', () => {
    if (!el('browserLocation').checked) fallback();
  });
  if (el('browserLocation').checked)
    status('Browser location will be obtained with the next question.');
  else fallback();
  window.HlasLocation = { resolve };
})();
