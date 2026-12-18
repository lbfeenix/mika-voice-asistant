// Small first-paint cache only. Server settings remain the source of truth.
(() => {
  'use strict';
  const modes = ['dark', 'light'],
    colors = ['amber', 'blue', 'gray', 'green', 'rose', 'turquoise', 'violet'],
    key = 'hlas.theme.v1';
  function apply(mode, color) {
    mode = modes.includes(mode) ? mode : 'dark';
    color = colors.includes(color) ? color : 'green';
    document.documentElement.dataset.theme = mode;
    document.documentElement.dataset.color = color;
    try {
      localStorage.setItem(key, JSON.stringify({ mode, color }));
    } catch {}
  }
  let cached = {};
  try {
    cached = JSON.parse(localStorage.getItem(key) || '{}') || {};
  } catch {}
  apply(cached.mode, cached.color);
  window.HlasTheme = { apply };
})();
