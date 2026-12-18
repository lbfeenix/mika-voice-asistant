const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM, VirtualConsole } = require('jsdom');
(async () => {
  const { mountReactions } = await import('../web/reactions.mjs');
  const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8')).settings;
  defaults.eventReactions = defaults.eventReactions.filter(
    (item) => item.event !== 'person-absent',
  );
  defaults.eventReactions.push({
    ...defaults.eventReactions.find((item) => item.event === 'custom'),
    id: 'another-custom',
    name: 'Another custom event',
    phrases: { cs: ['another greeting'], en: ['another greeting'] },
  });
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
    const settings = el('conversationSettings');
    const reactionSection = el('reactionSettings');
    const reactionTab = d.querySelector('[role="tab"][aria-controls="reactionSettings"]');
    const helpRows = () => [...el('commandsRows').rows];
    const actionFor = (phrase, action) =>
      helpRows()
        .find(
          (row) =>
            row.cells[0].textContent.split('\n').includes(phrase) &&
            (!action || row.cells[1].textContent.trim().startsWith(action)),
        )
        .querySelector('[data-column="action"] button');
    let scrolled;
    w.HTMLElement.prototype.scrollIntoView = function (options) {
      scrolled = { element: this, block: options.block };
    };
    const openFromHelp = (phrase, reactionId, actionName) => {
      const action = actionFor(phrase, actionName);
      const editor = d.querySelector(`[data-event-id="${reactionId}"] details`);
      const summary = editor.querySelector('summary');
      scrolled = null;
      action.focus();
      action.click();
      assert.equal(dialog.open, true);
      assert.equal(settings.open, true);
      assert.equal(reactionTab.getAttribute('aria-selected'), 'true');
      assert.equal(reactionSection.hidden, false);
      assert.equal(editor.open, true);
      assert.equal(d.activeElement, summary);
      assert.deepEqual(scrolled, { element: summary, block: 'start' });
      assert.equal(action.getAttribute('aria-expanded'), 'true');
      return action;
    };
    assert.ok([...el('commandsRows').rows].every((row) => row.cells[1].querySelector('button')));
    const briefingAction = openFromHelp('přečti mi přehled dne', briefing.id);
    assert.equal(briefingAction.title, 'Otevřít nastavení reakce na událost');
    el('closeSettings').click();
    assert.equal(d.activeElement, briefingAction);
    assert.equal(briefingAction.getAttribute('aria-expanded'), 'false');
    openFromHelp('another greeting', 'another-custom');
    el('settingsTab0').click();
    const actionHeader = d.querySelector('[data-command-column="action"]');
    actionHeader.click();
    assert.equal(actionHeader.getAttribute('aria-sort'), 'ascending');
    openFromHelp('custom greeting', custom.id);
    openFromHelp('zapamatuj si …', events.definition('knowledge-changed').id);
    const thinking = events.definition('thinking');
    const thinkingAction = openFromHelp('-', thinking.id, events.label(thinking));
    assert.equal(thinkingAction.textContent, 'Odpověď - čekat');
    const absentAction = openFromHelp('-', 'person-absent', 'Kamera - osoba nepřítomna');
    assert.match(absentAction.textContent, /Vypnuto/);
    const due = events.definition('reminder-fired');
    openFromHelp('-', due.id, events.label(due));
    const knowledge = events.definition('knowledge-changed');
    openFromHelp('-', knowledge.id, events.label(knowledge));
    el('closeSettings').click();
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
    assert.equal(actionFor('-', 'Response - wait').textContent, 'Response - wait');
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
    'OK: command overview, sorting, reaction settings links, languages, safe labels, shared clips, disabled/empty phrases and focus.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
