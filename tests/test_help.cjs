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
    let updateHeaderOffset;
    w.ResizeObserver = class {
      constructor(callback) {
        updateHeaderOffset = callback;
      }
      observe() {}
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
    Object.defineProperty(header, 'offsetHeight', { value: 75 });
    updateHeaderOffset();
    assert.equal(dialog.style.scrollPaddingBlockStart, '75px');
    assert.equal(requests[0].path, '/README.cs.md');
    const readmeTab = d.getElementById('helpReadmeTab'),
      plansTab = d.getElementById('helpPlansTab'),
      commandsTab = d.getElementById('helpCommandsTab'),
      privacyTab = d.getElementById('helpPrivacyTab'),
      readmePanel = d.getElementById('helpReadmePanel'),
      plansPanel = d.getElementById('helpPlansPanel'),
      plansContent = plansPanel.querySelector('article'),
      commandsPanel = d.getElementById('helpCommandsPanel');
    assert.equal(readmePanel.hidden, false);
    assert.equal(plansPanel.hidden, true);
    assert.equal(commandsPanel.hidden, true);
    const scrollTopButton = d.getElementById('helpScrollTop');
    assert.equal(scrollTopButton.parentElement, dialog);
    assert.equal(scrollTopButton.hidden, true);
    w.innerWidth = 1000;
    function scrollHelp(top) {
      dialog.scrollTop = top;
      dialog.dispatchEvent(new w.Event('scroll'));
    }
    scrollHelp(4);
    assert.equal(scrollTopButton.hidden, true);
    scrollHelp(5);
    assert.equal(scrollTopButton.hidden, false);
    assert.equal(scrollTopButton.style.translate, '0 5px');
    w.innerWidth = 1200;
    w.dispatchEvent(new w.Event('resize'));
    assert.equal(scrollTopButton.hidden, true);
    scrollHelp(6);
    assert.equal(scrollTopButton.hidden, false);
    let reducedMotion = false;
    w.matchMedia = (query) => ({
      matches: query === '(prefers-reduced-motion: reduce)' && reducedMotion,
    });
    const scrollCalls = [];
    w.HTMLElement.prototype.scrollTo = function (options) {
      scrollCalls.push([this, { ...options }]);
      scrollHelp(options.top);
    };
    scrollTopButton.click();
    assert.deepEqual(scrollCalls.pop(), [dialog, { top: 0, behavior: 'smooth' }]);
    assert.equal(d.activeElement, readmeTab);
    assert.equal(scrollTopButton.hidden, true);
    commandsTab.click();
    scrollHelp(10);
    reducedMotion = true;
    scrollTopButton.click();
    assert.deepEqual(scrollCalls.pop(), [dialog, { top: 0, behavior: 'instant' }]);
    assert.equal(d.activeElement, commandsTab);
    assert.equal(readmePanel.hidden, true);
    assert.equal(commandsPanel.hidden, false);
    assert.equal(commandsTab.getAttribute('aria-selected'), 'true');
    assert.deepEqual(
      [...dialog.querySelectorAll('[role="tab"]')],
      [readmeTab, plansTab, commandsTab, privacyTab],
    );
    commandsTab.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Home' }));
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
        '## Starting the app\n\n**Help** <script>alert(1)</script>\n\n' +
        '[unsafe](javascript:alert(1))\n\n## Settings',
    });
    await settle();
    assert.equal(content.lang, 'en');
    assert.equal(content.querySelector('strong').textContent, 'Help');
    assert.equal(content.querySelector('script,a'), null);
    const chapterList = readmePanel.querySelector('nav > ul');
    const chapterLinks = [...chapterList.querySelectorAll('li > a')];
    assert.equal(chapterList.parentElement.hidden, false);
    assert.deepEqual(
      chapterLinks.map((link) => link.textContent),
      ['Starting the app', 'Settings'],
    );
    assert.equal(chapterLinks[1].hash, '#settings');
    chapterLinks[1].click();
    assert.equal(d.activeElement, content.querySelector('#settings'));
    assert.equal(requests.length, 2);
    requests[0].resolve({ ok: true, text: async () => '## Stale content' });
    await settle();
    assert.equal(content.querySelector('h2').textContent, 'Starting the app');
    commandsTab.click();
    readmeTab.click();
    assert.equal(content.querySelector('h2').textContent, 'Starting the app');

    function showDocument(path, extraMarkdown = '') {
      const request = requests.at(-1);
      assert.equal(request.path, path);
      request.resolve({
        ok: true,
        text: async () => fs.readFileSync(path.slice(1), 'utf8') + extraMarkdown,
      });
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
    content.querySelector('a[href*="FUTURE_WORK.cs.md#"]').click();
    assert.equal(readmePanel.hidden, true);
    assert.equal(plansPanel.hidden, false);
    assert.equal(commandsPanel.hidden, true);
    showDocument('/FUTURE_WORK.cs.md');
    await settle();
    assert.equal(plansContent.lang, 'cs');
    assert.match(plansContent.querySelector('h1').textContent, /Budoucí práce/);
    assert.match(d.activeElement.textContent, /SearXNG jako další poskytovatel/);
    const planNavigation = plansPanel.querySelector('nav');
    const [openPlans, deferredPlans] = planNavigation.querySelectorAll('ul');
    assert.equal(planNavigation.hidden, false);
    assert.equal(openPlans.dataset.helpSections, '💡');
    assert.equal(deferredPlans.dataset.helpSections, '❌');
    const openLinks = [...openPlans.querySelectorAll('li > a')];
    const deferredLinks = [...deferredPlans.querySelectorAll('li > a')];
    for (const [marker, links] of [
      ['💡', openLinks],
      ['❌', deferredLinks],
    ]) {
      const headings = [...plansContent.querySelectorAll('h2')].filter((heading) =>
        heading.textContent.startsWith(marker),
      );
      assert.deepEqual(
        links.map((link) => link.textContent),
        headings.map((heading) => heading.textContent.slice(marker.length).trim()),
      );
      links[0].click();
      assert.equal(d.activeElement, headings[0]);
    }
    plansContent.querySelector('a[href$="/README.cs.md"]').click();
    assert.equal(readmePanel.hidden, false);
    assert.equal(plansPanel.hidden, true);
    showDocument('/README.cs.md');
    await settle();
    assert.equal(d.activeElement, content.querySelector('h1'));

    const requestCount = requests.length;
    readmeTab.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight' }));
    assert.equal(d.activeElement, plansTab);
    assert.equal(plansPanel.hidden, false);
    assert.equal(requests.length, requestCount);
    w.HlasI18n.language = 'en';
    w.dispatchEvent(new w.Event('hlas:ui-language'));
    showDocument('/FUTURE_WORK.md', '\n\n## ✔️ Completed example\n');
    await settle();
    assert.equal(plansContent.lang, 'en');
    assert.match(plansContent.querySelector('h1').textContent, /Future work/i);
    assert.ok(plansContent.querySelector('h2[id*="completed-example"]'));
    assert.equal(planNavigation.querySelector('a[href*="completed-example"]'), null);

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
    dialog.close();
    let access = 'unreviewed',
      background = false;
    w.HlasSettings = {
      get: (name) => (name === 'onlineAccess' ? access : background),
      saveOnlinePolicy: async (mode, consent) => {
        access = mode;
        background = consent;
      },
    };
    w.dispatchEvent(new w.Event('hlas:ready'));
    assert.equal(dialog.open, true);
    assert.equal(privacyTab.getAttribute('aria-selected'), 'true');
    assert.equal(requests.at(-1).path, '/docs/privacy.md');
    const choice = d.getElementById('onlineAccessChoice'),
      save = d.getElementById('saveOnlineAccess');
    choice.value = 'local';
    choice.dispatchEvent(new w.Event('change'));
    assert.equal(save.disabled, true, 'Notice must load before a choice can be saved');
    requests.at(-1).resolve({ ok: true, text: async () => '# Privacy\n\n## Online services' });
    await settle();
    assert.equal(save.disabled, false);
    save.click();
    await settle();
    assert.equal(access, 'local');
    assert.equal(background, false);
    dialog.close();
    w.dispatchEvent(new w.Event('hlas:ready'));
    assert.equal(dialog.open, false, 'A saved choice must not reopen the notice on startup');
    w.HlasHelp.openPrivacy();
    requests.at(-1).resolve({ ok: true, text: async () => '# Privacy' });
    await settle();
    choice.value = 'adult';
    choice.dispatchEvent(new w.Event('change'));
    d.getElementById('chatgptBackgroundChoice').checked = true;
    save.click();
    await settle();
    assert.equal(access, 'adult');
    assert.equal(background, true);
    dom.window.close();
  }
  console.log(
    'OK: Help language selection, stale requests, safe Markdown, section menu, documentation links and anchors, close focus and loading errors.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
