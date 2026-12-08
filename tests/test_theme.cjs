const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const dom = new JSDOM(readPageHtml(), {
  url: 'http://127.0.0.1:8765',
  runScripts: 'outside-only',
});
const w = dom.window,
  root = w.document.documentElement,
  theme = fs.readFileSync('web/theme.js', 'utf8');
const style = w.document.createElement('style');
style.textContent =
  fs.readFileSync('web/styles/style.css', 'utf8') +
  '\n' +
  fs.readFileSync('web/styles/theme.css', 'utf8');
w.document.head.append(style);
w.localStorage.setItem('hlas.theme.v1', JSON.stringify({ mode: 'light', color: 'violet' }));
w.eval(theme);
assert.equal(root.dataset.theme, 'light');
assert.equal(root.dataset.color, 'violet', 'Use cached palette before server settings load');
function rgb(token) {
  const css = w.getComputedStyle(root);
  const resolve = (value) =>
    value.replace(/var\((--[\w-]+)\)/g, (_match, name) =>
      resolve(css.getPropertyValue(name).trim()),
    );
  const value = resolve(css.getPropertyValue('--' + token).trim()).replace(
    /calc\(([\d.]+)%\s*\*\s*([\d.]+)\)/g,
    (_match, percent, factor) => `${Number(percent) * Number(factor)}%`,
  );
  if (value.startsWith('#')) {
    let hex = value.slice(1);
    if (hex.length === 3) hex = [...hex].map((c) => c + c).join('');
    return [0, 2, 4].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  }
  const match = value.match(/^hsl\(\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%/);
  assert.ok(match, value);
  const h = Number(match[1]) / 60,
    s = Number(match[2]) / 100,
    l = Number(match[3]) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s,
    x = c * (1 - Math.abs((h % 2) - 1)),
    m = l - c / 2;
  return [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x],
  ][Math.floor(h) % 6].map((channel) => channel + m);
}
function luminance(channels) {
  return channels
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
}
function contrast(a, b) {
  const x = luminance(rgb(a)),
    y = luminance(rgb(b));
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
for (const mode of ['dark', 'light'])
  for (const color of ['amber', 'blue', 'gray', 'green', 'rose', 'turquoise', 'violet']) {
    w.HlasTheme.apply(mode, color);
    assert.equal(root.dataset.color, color);
    assert.equal(w.getComputedStyle(root).getPropertyValue('color-scheme'), mode);
    if (mode === 'light') {
      for (const stop of ['orb-glint', 'orb-glass', 'orb-shadow', 'orb-rim']) {
        assert.ok(contrast('text', stop) >= 4.5, `${mode}/${color} text/${stop}`);
      }
    }
    for (const [ink, paper] of [
      ['text', 'card'],
      ['text', 'surface'],
      ['text', 'user-bg'],
      ['muted', 'bg'],
      ['accent', 'card'],
      ['accent-ink', 'accent'],
      ['error', 'error-bg'],
    ]) {
      assert.ok(
        contrast(ink, paper) >= 4.5,
        `${mode}/${color} ${ink}/${paper}: ${contrast(ink, paper)}`,
      );
    }
    assert.deepEqual(JSON.parse(w.localStorage.getItem('hlas.theme.v1')), { mode, color });
  }
w.HlasTheme.apply('invalid', '<script>');
assert.equal(root.dataset.theme, 'dark');
assert.equal(root.dataset.color, 'green');
w.localStorage.setItem('hlas.theme.v1', '{bad json');
w.eval(theme);
assert.equal(root.dataset.theme, 'dark');
Object.defineProperty(w, 'localStorage', {
  get() {
    throw Error('disabled');
  },
});
w.eval(theme);
w.HlasTheme.apply('light', 'rose');
assert.equal(root.dataset.theme, 'light');
dom.window.close();
console.log(
  'OK: palettes in both modes, first-paint cache, safe fallback with corrupt/blocked storage and text/button/error contrast >= 4.5:1.',
);
