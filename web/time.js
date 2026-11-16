(() => {
  'use strict';
  window.HlasTime = {
    capture() {
      const now = new Date();
      let timezone = '';
      try {
        timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      } catch {}
      return { utc: now.toISOString(), offset_minutes: -now.getTimezoneOffset(), timezone };
    },
  };
})();
