const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
};
(async () => {
  for (const conversation of [false, true]) {
    const dom = new JSDOM(readPageHtml(), {
      url: 'http://localhost:8765',
      runScripts: 'outside-only',
    });
    const w = dom.window,
      d = w.document;
    w.HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    w.HTMLDialogElement.prototype.close = function () {
      this.open = false;
      this.dispatchEvent(new w.Event('close'));
    };
    w.HTMLElement.prototype.scrollIntoView = function () {};
    const resizeCallbacks = new Map();
    w.ResizeObserver = class {
      constructor(callback) {
        this.callback = callback;
      }
      observe(element) {
        resizeCallbacks.set(element, this.callback);
      }
    };
    w.HlasI18n = { language: 'cs', sourceText: (node) => node.textContent, t: (value) => value };
    const requests = [];
    w.fetch = (path) => new Promise((resolve) => requests.push({ path, resolve }));
    w.eval(fs.readFileSync('web/vendor/markdown.bundle.js', 'utf8'));
    readPageHtml.loadDialogs(w);
    w.eval(fs.readFileSync('web/conversation.js', 'utf8'));
    w.eval(fs.readFileSync('web/help.js', 'utf8'));
    const button = d.getElementById('openHelp'),
      dialog = d.getElementById('helpDialog'),
      content = d.getElementById('helpContent');
    assert.ok(button, 'Help must be present in the page header');
    assert.equal(button.previousElementSibling.id, 'openSettings');
    button.click();
    assert.equal(dialog.open, true);
    const header = dialog.querySelector('.popup-heading');
    let headerHeight = 75;
    Object.defineProperty(header, 'offsetHeight', { get: () => headerHeight });
    resizeCallbacks.get(header)();
    assert.equal(dialog.style.scrollPaddingBlockStart, '75px');
    headerHeight = 120;
    resizeCallbacks.get(header)();
    assert.equal(dialog.style.scrollPaddingBlockStart, '120px');
    assert.equal(requests[0].path, '/README.cs.md');
    const readmeTab = d.getElementById('helpReadmeTab'),
      commandsTab = d.getElementById('helpCommandsTab'),
      readmePanel = d.getElementById('helpReadmePanel'),
      commandsPanel = d.getElementById('helpCommandsPanel');
    assert.equal(readmePanel.hidden, false);
    assert.equal(commandsPanel.hidden, true);
    commandsTab.click();
    assert.equal(readmePanel.hidden, true);
    assert.equal(commandsPanel.hidden, false);
    assert.equal(commandsTab.getAttribute('aria-selected'), 'true');
    assert.equal(dialog.querySelectorAll('[role="tab"]').length, 2);
    commandsTab.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight' }));
    assert.equal(d.activeElement, readmeTab);
    assert.equal(readmeTab.tabIndex, 0);
    assert.equal(commandsTab.tabIndex, -1);
    assert.equal(readmePanel.hidden, false);
    assert.equal(commandsPanel.hidden, true);
    assert.equal(requests.length, 1);
    w.HlasI18n.language = 'en';
    w.dispatchEvent(new w.Event('hlas:ui-language'));
    assert.equal(requests[1].path, '/README.md');
    requests[1].resolve({
      ok: true,
      text: async () =>
        '## Starting the app\n\n**Help** <script>alert(1)</script>\n\n[unsafe](javascript:alert(1))',
    });
    await settle();
    assert.equal(content.lang, 'en');
    assert.equal(content.querySelector('strong').textContent, 'Help');
    assert.equal(content.querySelector('script,a'), null);
    assert.equal(d.querySelector('.help-sections button').textContent, 'Starting the app');
    requests[0].resolve({ ok: true, text: async () => '## Stale content' });
    await settle();
    assert.equal(content.querySelector('h2').textContent, 'Starting the app');
    commandsTab.click();
    readmeTab.click();
    assert.equal(content.querySelector('h2').textContent, 'Starting the app');

    function showDocument(path) {
      const request = requests.at(-1);
      assert.equal(request.path, path);
      request.resolve({ ok: true, text: async () => fs.readFileSync(path.slice(1), 'utf8') });
    }
    w.HlasI18n.language = 'cs';
    w.dispatchEvent(new w.Event('hlas:ui-language'));
    showDocument('/README.cs.md');
    await settle();
    const experiments = content.querySelector('a[href$="/docs/experiments.cs.md"]');
    assert.ok(experiments);
    experiments.click();
    showDocument('/docs/experiments.cs.md');
    await settle();
    assert.equal(d.activeElement, content.querySelector('h1'));
    assert.equal(content.lang, 'cs');
    content.querySelector('a[href*="model-providers.cs.md#"]').click();
    showDocument('/docs/model-providers.cs.md');
    await settle();
    assert.equal(d.activeElement.textContent, 'Výběr poskytovatele a modelu');
    assert.equal(content.querySelector('a[href*="FUTURE_WORK.cs.md"]'), null);
    content.querySelector('a[href$="/README.cs.md"]').click();
    showDocument('/README.cs.md');
    await settle();
    assert.equal(d.activeElement, content.querySelector('h1'));

    commandsTab.click();
    d.getElementById('closeHelp').click();
    assert.equal(dialog.open, false);
    assert.equal(d.activeElement, button);
    button.click();
    assert.equal(readmePanel.hidden, false);
    assert.equal(commandsPanel.hidden, true);
    requests.at(-1).resolve({ ok: false });
    await settle();
    assert.match(d.getElementById('helpStatus').textContent, /could not be loaded/);
    dom.window.close();
  }
  console.log(
    'OK: Help language selection, stale requests, safe Markdown, section menu, documentation links and anchors, close focus and loading errors.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
