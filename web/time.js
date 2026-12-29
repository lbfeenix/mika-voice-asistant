(() => {
  'use strict';
  const clock = {
    capture() {
      const now = new Date();
      let timezone = '';
      try {
        timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      } catch {}
      return { utc: now.toISOString(), offset_minutes: -now.getTimezoneOffset(), timezone };
    },
  };
  if (typeof window === 'undefined') module.exports = clock;
  else window.HlasTime = clock;
})();
