const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const readPageHtml = require('./page-fixture.cjs');

async function main() {
  const dom = new JSDOM(readPageHtml(), {
    url: 'http://localhost:8765',
    runScripts: 'outside-only',
  });
  const { window } = dom;
  const { document } = window;
  const el = (id) => document.getElementById(id);
  const memory = {
    id: 'recipe',
    kind: 'memory',
    title: 'Recipes',
    name: 'Recipes',
    content: 'Tomato soup\n\n- [x] Chop tomatoes\n- [ ] Heat the stock',
    usage_mode: 'on-demand',
    author: 'assistant',
    items: [{ kind: 'memory', id: 'archived', title: 'Archived' }],
    projects: [],
  };
  const project = {
    id: 'mika',
    kind: 'project',
    title: 'Mika',
    author: 'user',
    items: [{ id: memory.id, kind: 'memory', title: memory.title }],
  };
  const conversation = { id: 'camera-chat', kind: 'conversation', title: 'Camera' };
  const archived = {
    id: 'archived',
    kind: 'memory',
    title: 'Archived',
    content: 'Apple cake',
    items: [],
  };
  const savedPins = [
    conversation,
    project,
    archived,
    { id: 'animations', kind: 'topic', title: 'Animations' },
  ];
  let pinned = false;
  let deferDetail = false;
  let overviewRequests = 0;
  const mutations = [];
  const searches = [];
  const detailRequests = [];
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  readPageHtml.loadDialogs(window);
  window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
    setImmediate(() => this.dispatchEvent(new window.Event('close')));
  };
  const czech = {
    Memory: 'Paměť',
    Memories: 'Paměti',
    Messages: 'Zprávy',
  };
  window.HlasI18n = {
    t: (value) => (window.HlasI18n.language === 'cs' ? (czech[value] ?? value) : value),
    language: 'en',
  };
  window.HlasSettings = { csrf: 'test', notify: assert.fail };
  const historyCalls = [];
  window.HlasTopics = { show: async (...args) => historyCalls.push(args) };
  const orbs = () => [...el('projectOrbitControls').querySelectorAll('button')];
  window.fetch = async (path, request) => {
    assert.equal(request.headers['X-Local-Token'], 'test');
    const query = new URL(path, window.location.href).searchParams;
    if (query.has('id')) detailRequests.push(query.get('id'));
    let response;
    assert.ok(path.startsWith('/api/chat/knowledge'), path);
    if (request.method === 'POST') {
      const body = JSON.parse(request.body);
      mutations.push(body);
      pinned = body.action === 'pin';
      response = { id: body.id ?? (body.kind === 'memory' ? memory.id : undefined) };
    } else if (query.has('overview')) {
      overviewRequests++;
      response = { counts: { conversation: 2, memory: 2, message: 0, project: 1, topic: 4 } };
    } else if (query.get('id') === memory.id) {
      if (deferDetail) await settle();
      response = {
        ...memory,
        pinned,
        items:
          query.get('offset') === '30'
            ? [{ kind: 'memory', id: 'cake', title: 'Cake' }]
            : memory.items,
        next: query.get('offset') === '30' ? null : 30,
      };
    } else if (query.get('id') === archived.id) {
      response = archived;
    } else if (query.get('id') === project.id) {
      response = project;
    } else if (query.get('id') === conversation.id) {
      response = conversation;
    } else if (query.get('kind') === 'memory') {
      response = {
        items: query.get('query') === 'Recipes' ? [archived, memory] : [archived],
        summary: 'My saved texts',
        next: query.get('query') === 'Recipes' && query.get('offset') === '0' ? 30 : null,
      };
    } else if (query.has('kind')) {
      response = { items: query.get('kind') === 'project' ? [project] : [] };
    } else {
      response = { pins: pinned ? [...savedPins, memory] : savedPins };
    }
    if (query.has('query')) searches.push([query.get('kind'), query.get('query')]);
    return { ok: true, json: async () => response };
  };
  for (const script of ['vendor/markdown.bundle', 'project-orbit', 'knowledge'])
    window.eval(fs.readFileSync(`web/${script}.js`, 'utf8'));
  const opener = el('openKnowledge'),
    dialog = el('knowledgeDialog'),
    bubbleDialog = el('knowledgeBubbleDialog'),
    bubbleHeading = el('knowledgeBubbleHeading'),
    mapTab = el('knowledgeMapTab'),
    mapPanel = el('knowledgeMapPanel'),
    memoryTab = el('knowledgeMemoryTab'),
    pinsTab = el('knowledgePinsTab');
  const tabOrder = () =>
    [...el('knowledgeNavigation').querySelectorAll('[role="tab"]')].map((tab) => tab.dataset.kind);
  const expectedOrder = ['history', 'conversation', 'topic', 'memory', 'project', 'pins', 'map'];
  assert.deepEqual(tabOrder(), expectedOrder);
  assert.equal(el('knowledgeHistoryTab').textContent.trim(), 'Messages');
  opener.click();
  await settle();
  assert.equal(el('knowledgeHistoryTab').getAttribute('aria-selected'), 'true');
  window.HlasI18n.language = 'cs';
  window.dispatchEvent(new window.Event('hlas:ui-language'));
  await settle();
  assert.deepEqual(tabOrder(), expectedOrder);
  assert.equal(overviewRequests, 0);
  assert.equal(mapPanel.hidden, true);
  memoryTab.focus();
  memoryTab.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'End' }));
  await settle();
  assert.equal(document.activeElement, mapTab);
  assert.equal(mapTab.getAttribute('aria-selected'), 'true');
  assert.equal(mapPanel.hidden, false);
  assert.equal(overviewRequests, 1);
  const counts = Object.fromEntries(
    [...mapPanel.querySelectorAll('[data-count]')].map((count) => [
      count.previousElementSibling.textContent,
      count.textContent,
    ]),
  );
  assert.deepEqual(counts, {
    Conversations: '2',
    Paměť: '2',
    Projects: '1',
    Topics: '4',
    Zprávy: '0',
  });
  const click = (parent, name) => {
    const target = [...parent.querySelectorAll('button')].find((item) => item.textContent === name);
    assert.ok(target, name);
    target.click();
  };
  const disclosure = (parent, name) => {
    const summary = [...parent.querySelectorAll('.list-disclosure > summary')].find(
      (item) => item.textContent === name,
    );
    assert.ok(summary, name);
    return summary.parentElement;
  };
  const toggle = async (parent, name) => {
    const details = disclosure(parent, name);
    details.firstElementChild.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await settle();
    return details;
  };
  click(mapPanel, 'Zprávy');
  await settle();
  assert.equal(el('knowledgeHistoryTab').getAttribute('aria-selected'), 'true');
  assert.deepEqual(historyCalls.at(-1), [null, true]);
  mapTab.click();
  await settle();
  click(mapPanel, 'Paměť');
  await settle();
  const content = el('knowledgeContent');
  assert.equal(dialog.open, true);
  assert.equal(opener.getAttribute('aria-expanded'), 'true');
  assert.equal(mapPanel.hidden, true);
  assert.match(content.textContent, /My saved texts/);
  assert.equal(memoryTab.getAttribute('aria-selected'), 'true');
  assert.equal(el('knowledgeMemoryPanel').hidden, false);
  const assertSearch = (form) => {
    const [input, submit] = [...form.children].slice(-2);
    assert.equal(input.type, 'search');
    assert.equal(submit.type, 'submit');
    assert.equal(submit.textContent, 'Search');
    return input;
  };
  const assertCreate = (label) => {
    const summary = [...content.querySelectorAll('details > summary')].find(
      (control) => control.textContent === label,
    );
    const disclosure = summary.parentElement;
    assert.equal(disclosure.open, false);
    summary.click();
    assert.equal(disclosure.open, true);
    assert.ok(disclosure.querySelector('input'));
    assert.ok(disclosure.querySelector('textarea'));
    assert.ok(!disclosure.textContent.includes('Author'));
    summary.click();
    assert.equal(disclosure.open, false);
  };
  assertCreate('New memory');
  for (const kind of ['conversation', 'topic', 'project', 'memory']) {
    content.ownerDocument.querySelector(`#knowledgeNavigation [data-kind="${kind}"]`).click();
    await settle();
    const panel = content.querySelector('[role="tabpanel"]:not([hidden])');
    assert.equal(panel.querySelector('h3'), null);
    const search = panel.querySelector('.knowledge-search');
    assertSearch(search);
  }
  el('knowledgeProjectTab').click();
  await settle();
  assertCreate('New project');
  assert.ok(content.querySelector('ul.knowledge-list > li > details > summary'));
  assert.deepEqual(detailRequests, []);
  const projectDetails = await toggle(content, 'Mika');
  assert.equal(projectDetails.open, true);
  assert.equal(projectDetails.querySelector('[data-meta="author"]').textContent, 'YOU');
  assert.ok(!projectDetails.querySelector('.knowledge-editor form').textContent.includes('Author'));
  const projectLinks = projectDetails.querySelector('details.knowledge-links');
  assert.equal(projectLinks.open, false);
  assert.equal(projectLinks.querySelector('summary').textContent, 'Paměť');
  assert.equal(projectLinks.querySelector('ul button').textContent, memory.title);
  const linkSearch = projectDetails.querySelector('.knowledge-search');
  const linkInput = assertSearch(linkSearch);
  const linkKind = linkSearch.querySelector('select');
  linkSearch.closest('details').open = true;
  linkKind.value = 'memory';
  linkInput.value = 'Recipes';
  linkSearch.requestSubmit();
  await settle();
  assert.ok(searches.some(([kind, query]) => kind === 'memory' && query === 'Recipes'));
  assert.ok(content.querySelector('[data-results] > li > .knowledge-item:disabled'));
  memoryTab.click();
  await settle();
  memoryTab.focus();
  memoryTab.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight' }));
  await settle();
  const projectTab = el('knowledgeProjectTab');
  assert.equal(document.activeElement, projectTab);
  projectTab.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight' }));
  await settle();
  assert.equal(document.activeElement, pinsTab, 'Focus remains on the selected tab after loading');
  assert.equal(memoryTab.tabIndex, -1);
  assert.equal(pinsTab.getAttribute('aria-selected'), 'true');
  assert.equal(el('knowledgeMemoryPanel').hidden, true);
  assert.equal(el('knowledgePinsPanel').hidden, false);
  memoryTab.click();
  await settle();
  const memoryPanel = el('knowledgeMemoryPanel');
  const memorySearch = memoryPanel.querySelector('.knowledge-search');
  memorySearch.querySelector('input').value = 'Recipes';
  memorySearch.requestSubmit();
  await settle();
  click(memoryPanel, 'Next page');
  await settle();
  const restoredSearch = memoryPanel.querySelector('input[type="search"]');
  const recipes = await toggle(memoryPanel, 'Recipes');
  assert.equal(recipes.open, true);
  assert.equal(memoryPanel.querySelector('input[type="search"]'), restoredSearch);
  assert.equal(restoredSearch.value, 'Recipes');
  assert.ok(memoryPanel.querySelector('[data-previous]'));
  click(recipes, 'Next page');
  await settle();
  assert.ok(recipes.open);
  assert.match(recipes.textContent, /Cake/);
  assert.ok(memoryPanel.querySelector(':scope > .button-row > [data-previous]'));
  click(recipes, 'Previous page');
  await settle();
  await toggle(memoryPanel, 'Recipes');
  assert.equal(recipes.open, false);
  const memories = await toggle(memoryPanel, 'Archived');
  assert.equal(memories.open, true);
  assert.equal(recipes.getAttribute('name'), memories.getAttribute('name'));
  await toggle(memoryPanel, 'Archived');
  await toggle(memoryPanel, 'Recipes');
  assert.equal(recipes.open, true);
  assert.match(content.textContent, /Tomato soup/);
  assert.match(
    recipes.querySelector('[data-item-content] > .knowledge-entry').textContent,
    /Tomato soup/,
  );
  assert.ok(recipes.querySelector('[data-content] input:checked:disabled'));
  assert.ok(recipes.querySelector('[data-content] input:not(:checked):disabled'));
  const memoryFields = recipes.querySelector('form .memory-detail-fields');
  assert.equal(memoryFields.querySelector('textarea').value, memory.content);
  const usage = memoryFields.querySelector('[data-field="usage_mode"]');
  assert.equal(usage.querySelector('select').value, memory.usage_mode);
  assert.equal(usage.nextElementSibling.dataset.field, 'source');
  assert.ok(usage.nextElementSibling.querySelector('input'));
  click(recipes, 'Pin as bubble');
  await settle();
  const recipesOrb = orbs().find((item) => item.title === 'Paměť - Recipes');
  assert.equal(recipesOrb.textContent.trim(), 'Recipes');
  const memoriesOrb = orbs().find((item) => item.title === 'Paměť - Archived');
  assert.equal(memoriesOrb.textContent.trim(), 'Archived');
  pinsTab.click();
  await settle();
  const bubblePanel = el('knowledgePinsPanel');
  const bubbleList = () => [...bubblePanel.querySelectorAll('.list-disclosure > summary')];
  assert.equal(orbs().length, 5);
  assert.deepEqual(
    bubbleList()
      .map((item) => item.title)
      .sort(),
    orbs()
      .map((item) => item.title)
      .sort(),
  );
  assert.ok(bubbleList().some((item) => item.textContent === 'Archived'));
  assert.equal(el('knowledgePinsPanel').querySelector('h3'), null);
  const filterBubbles = (type) => {
    const filter = el('knowledgeBubbleType');
    filter.value = type;
    filter.dispatchEvent(new window.Event('change'));
    return bubbleList().map((item) => item.textContent);
  };
  assert.deepEqual(filterBubbles('conversation'), ['Camera']);
  assert.deepEqual(filterBubbles('project'), ['Mika']);
  const pinnedProject = await toggle(bubblePanel, 'Mika');
  assert.equal(pinnedProject.open, true);
  assert.ok(pinnedProject.querySelector('[data-item-content]'));
  assert.equal(pinsTab.getAttribute('aria-selected'), 'true');
  assert.equal(el('knowledgeBubbleType').value, 'project');
  assert.deepEqual(filterBubbles('topic'), ['Animations']);
  assert.deepEqual(filterBubbles('memory'), ['Archived', 'Recipes']);
  const pinnedRecipes = await toggle(bubblePanel, 'Recipes');
  assert.match(pinnedRecipes.textContent, /Tomato soup/);
  await toggle(bubblePanel, 'Recipes');
  assert.equal(pinnedRecipes.open, false);
  assert.equal(pinsTab.getAttribute('aria-selected'), 'true');
  assert.equal(el('knowledgeBubbleType').value, 'memory');
  assert.equal(filterBubbles('').length, 5);
  assert.equal(orbs().length, 5, 'Filtering the list does not change pins in the scene');
  deferDetail = true;
  dialog.close();
  await settle();
  const searchCount = searches.length;
  const detailCount = detailRequests.length;
  const projectOrb = orbs().find((item) => item.getAttribute('aria-label') === project.title);
  recipesOrb.click();
  projectOrb.click();
  await settle();
  await settle();
  assert.equal(
    bubbleHeading.textContent,
    project.title,
    'A stale response cannot replace the item',
  );
  assert.equal(recipesOrb.getAttribute('aria-expanded'), 'false');
  assert.equal(projectOrb.getAttribute('aria-expanded'), 'true');
  assert.ok(bubbleDialog.textContent.includes('Delete this project'));
  assert.equal(dialog.open, false);
  click(bubbleDialog, memory.title);
  await settle();
  await settle();
  assert.equal(bubbleHeading.textContent, memory.title);
  assert.equal(projectOrb.getAttribute('aria-expanded'), 'true');
  projectOrb.click();
  await settle();
  assert.equal(bubbleDialog.open, false);
  assert.equal(projectOrb.getAttribute('aria-expanded'), 'false');

  deferDetail = false;
  recipesOrb.click();
  await settle();
  assert.deepEqual(detailRequests.slice(detailCount), [
    memory.id,
    project.id,
    memory.id,
    memory.id,
  ]);
  assert.equal(searches.length, searchCount);
  assert.equal(bubbleDialog.open, true);
  assert.equal(dialog.open, false);
  assert.equal(recipesOrb.getAttribute('aria-controls'), bubbleDialog.id);
  assert.equal(recipesOrb.getAttribute('aria-expanded'), 'true');
  assert.equal(document.activeElement, el('closeKnowledgeBubble'));
  assert.equal(bubbleDialog.querySelector('[role="tablist"]'), null);
  assert.match(bubbleDialog.textContent, /Tomato soup/);
  assert.ok(bubbleDialog.textContent.includes('Delete this memory'));
  assert.ok(bubbleDialog.textContent.includes('Unpin bubble'));
  assert.equal(bubbleDialog.querySelector('[data-meta="author"]').textContent, 'Mika');
  assert.ok(!bubbleDialog.querySelector('.knowledge-editor form').textContent.includes('Author'));
  bubbleDialog.querySelector('[data-next]').click();
  await settle();
  assert.match(bubbleDialog.textContent, /Cake/);
  click(bubbleDialog, 'Unpin bubble');
  await settle();
  assert.match(bubbleDialog.textContent, /Cake/);
  assert.equal(
    orbs().some((item) => item.title === 'Paměť - Recipes'),
    false,
  );
  assert.deepEqual(mutations, [
    { action: 'pin', kind: 'memory', id: 'recipe' },
    { action: 'unpin', kind: 'memory', id: 'recipe' },
  ]);
  el('closeKnowledgeBubble').click();
  await settle();
  assert.equal(bubbleDialog.open, false);
  assert.equal(recipesOrb.getAttribute('aria-expanded'), 'false');
  orbs()
    .find((item) => item.getAttribute('aria-label') === conversation.title)
    .click();
  await settle();
  click(bubbleDialog, 'Show message history');
  await settle();
  assert.equal(bubbleDialog.open, false);
  assert.equal(dialog.open, true);
  const [historyFilter, focusSearch] = historyCalls.at(-1);
  assert.deepEqual({ ...historyFilter }, conversation);
  assert.equal(focusSearch, true);
  opener.click();
  await settle();
  assert.equal(dialog.open, false);
  assert.equal(opener.getAttribute('aria-expanded'), 'false');

  await window.HlasKnowledge.open('project', project.id);
  await new Promise((resolve) => setTimeout(resolve, 0));
  await settle();
  const projectPanel = el('knowledgeProjectPanel');
  window.confirm = (message) => {
    assert.equal(message, 'Unlink “Recipes”?');
    return false;
  };
  click(projectPanel, 'Unlink');
  await settle();
  assert.equal(mutations.length, 2);
  window.confirm = (message) => {
    assert.equal(message, 'Unlink “Recipes”?');
    return true;
  };
  click(projectPanel, 'Unlink');
  await settle();
  assert.deepEqual(mutations.at(-1), {
    action: 'unlink',
    id: project.id,
    kind: 'memory',
    target: memory.id,
  });
  await window.HlasKnowledge.open('memory');
  const form = [...memoryPanel.querySelectorAll('.knowledge-editor')]
    .find((editor) => editor.querySelector('summary').textContent === 'New memory')
    .querySelector('form');
  form.querySelector('[data-field="title"] input').value = memory.name;
  form.querySelector('textarea').value = memory.content;
  form.requestSubmit();
  await settle();
  assert.deepEqual(mutations.at(-1), {
    action: 'save',
    kind: 'memory',
    title: memory.name,
    content: memory.content,
    usage_mode: 'on-demand',
    source: '',
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  await settle();
  const editMemory = memoryPanel.querySelector('.memory-detail-fields').closest('form');
  editMemory.querySelector('textarea').value = 'Updated content';
  editMemory.requestSubmit();
  await settle();
  assert.deepEqual(mutations.at(-1), {
    action: 'save',
    kind: 'memory',
    id: memory.id,
    title: memory.name,
    content: 'Updated content',
    usage_mode: 'on-demand',
    source: '',
  });
  for (const [item, panel, deleteLabel] of [
    [project, projectPanel, 'Delete this project'],
    [memory, memoryPanel, 'Delete this memory'],
  ]) {
    await window.HlasKnowledge.open(item.kind, item.id);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await settle();
    const count = mutations.length;
    for (const approved of [false, true]) {
      window.confirm = (message) => {
        assert.equal(message, `Delete “${item.title}”?`);
        return approved;
      };
      click(panel, deleteLabel);
      await settle();
      assert.equal(mutations.length, count + Number(approved));
    }
    assert.deepEqual(mutations.at(-1), { action: 'delete', kind: item.kind, id: item.id });
  }
  dom.window.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
