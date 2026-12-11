const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM, VirtualConsole } = require('jsdom');
(async () => {
  const { mountReactions } = await import('../web/reactions.mjs');
  const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings;
  for (const conversation of [false, true]) {
    const errors = [],
      virtualConsole = new VirtualConsole();
    virtualConsole.on('jsdomError', (error) => errors.push(error));
    const dom = new JSDOM(readPageHtml(), {
      url: 'http://localhost:8765',
      runScripts: 'outside-only',
      virtualConsole,
    });
    const w = dom.window,
      d = w.document,
      el = (id) => d.getElementById(id);
    if (conversation) d.body.classList.add('conversation-page');
    readPageHtml.loadDialogs(w);
    w.eval(fs.readFileSync('web/conversation.js', 'utf8'));
    w.HTMLDialogElement.prototype.close = function () {
      this.open = false;
      this.dispatchEvent(new w.Event('close'));
    };
    const catalogs = Object.fromEntries(
      ['cs', 'en'].map((code) => [
        code,
        JSON.parse(fs.readFileSync('web/locales/' + code + '.json', 'utf8')),
      ]),
    );
    w.HlasI18n = { language: 'cs', t: (text) => catalogs[w.HlasI18n.language][text] || text };
    w.HlasSettings = {
      get: (key) => structuredClone(defaults[key]),
      notify: () => {},
      saveEventReactions: async (items) => structuredClone(items),
    };
    const { commands } = JSON.parse(fs.readFileSync('data/conversation_memory.json', 'utf8'));
    w.HlasMemory = { phrases: (kind, language) => commands[kind][language] };
    w.fetch = async () => ({ ok: false });
    w.eval(fs.readFileSync('web/help.js', 'utf8'));
    const button = el('openHelp'),
      dialog = el('helpDialog');
    assert.equal(el('openCommands'), null);
    assert.equal(el('commandsDialog'), null);
    button.click();
    el('helpCommandsTab').click();
    assert.equal(el('helpReadmePanel').hidden, true);
    assert.equal(el('helpCommandsPanel').hidden, false);
    assert.equal(dialog.open, true);
    assert.match(el('commandsStatus').textContent, /načtení knihovny/);
    const events = mountReactions(d, w);
    const custom = events.library.find((item) => item.event === 'custom');
    custom.name = '<b>Custom action</b>';
    custom.phrases = { cs: ['custom greeting'], en: ['greet me'] };
    custom.animations = ['one', 'two'];
    w.HlasAvatarReactions = {
      items: () => [
        { id: 'one', name: 'First clip' },
        { id: 'two', name: 'Second clip' },
      ],
    };
    w.dispatchEvent(new w.Event('hlas:local-commands-changed'));
    const commandCells = () =>
      [...el('commandsRows').querySelectorAll('tr')].map((row) => row.cells[0].textContent);
    assert.ok(commandCells().some((text) => text.split('\n').includes('Ahoj')));
    assert.ok(commandCells().some((text) => text.includes('zapamatuj si …')));
    const briefing = events.definition('daily-briefing');
    assert.ok(commandCells().some((text) => text.split('\n').includes('přečti mi přehled dne')));
    assert.match(el('commandsRows').textContent, /Denní přehled/);
    const briefingRow = d.querySelector(`[data-event-id="${briefing.id}"]`);
    assert.equal(briefingRow.querySelector('[data-reaction-part="phrases-cs"]').hidden, false);
    assert.equal(briefingRow.querySelector('[data-reaction-part="preview"]').hidden, true);
    const editBriefing = async (field, property, value) => {
      const input = d.querySelector(`[data-event-id="${briefing.id}"] [data-field="${field}"]`);
      input[property] = value;
      const saved = new Promise((resolve) =>
        w.addEventListener('hlas:reactions-saved', resolve, { once: true }),
      );
      input.dispatchEvent(new w.Event('change', { bubbles: true }));
      await saved;
    };
    await editBriefing('phrases-cs', 'value', 'naplánuj mi den');
    assert.ok(commandCells().includes('naplánuj mi den'));
    assert.doesNotMatch(el('commandsRows').textContent, /přečti mi přehled dne/);
    await editBriefing('enabled', 'checked', false);
    assert.doesNotMatch(el('commandsRows').textContent, /naplánuj mi den/);
    assert.doesNotMatch(commandCells().join('\n'), /Miko/);
    assert.match(el('commandsRows').textContent, /custom greeting/);
    assert.match(el('commandsRows').textContent, /First clip/);
    assert.match(el('commandsRows').textContent, /Second clip/);
    assert.equal(el('commandsRows').querySelector('b'), null, 'Custom names stay plain text');
    events.definition('custom').enabled = false;
    w.dispatchEvent(new w.Event('hlas:local-commands-changed'));
    assert.doesNotMatch(el('commandsRows').textContent, /custom greeting/);
    events.definition('custom').enabled = true;
    el('communicationLanguage').value = 'en';
    el('assistantAddress').value = 'Amy';
    w.HlasI18n.language = 'en';
    w.dispatchEvent(new w.Event('hlas:communication-language'));
    assert.ok(commandCells().includes('greet me'));
    assert.ok(commandCells().some((text) => text.includes('remember that …')));
    assert.doesNotMatch(commandCells().join('\n'), /Amy/);
    events.definition('knowledge-changed').enabled = false;
    w.dispatchEvent(new w.Event('hlas:local-commands-changed'));
    assert.match(el('commandsRows').textContent, /remember that/);
    el('closeHelp').click();
    assert.equal(dialog.open, false);
    assert.equal(d.activeElement, button);
    assert.deepEqual(errors, []);
    dom.window.close();
  }
  console.log(
    'OK: event-owned command overview, loading, both pages/languages, safe labels, shared clips, disabled/empty phrases and focus.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
