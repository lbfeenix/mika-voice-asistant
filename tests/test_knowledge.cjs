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
    id: 'list',
    kind: 'memory',
    title: 'Recipes',
    summary: 'A few favorite recipes.',
    author: 'Mika',
    items: [{ id: 'recipe', content: 'Tomato soup' }],
    projects: [],
  };
  let pinned = false;
  let orbs = [];
  let activate;
  let deferDetail = false;
  const mutations = [];
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  readPageHtml.loadDialogs(window);
  window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
    setImmediate(() => this.dispatchEvent(new window.Event('close')));
  };
  window.HlasI18n = { t: (value) => value, language: 'en' };
  window.HlasSettings = { csrf: 'test', notify: assert.fail };
  window.HlasProjectOrbit = {
    setItems(entries, open, layer) {
      assert.equal(layer, 'knowledge');
      orbs = entries;
      activate = open;
    },
  };
  window.fetch = async (path, request) => {
    assert.equal(request.headers['X-Local-Token'], 'test');
    const query = new URL(path, window.location.href).searchParams;
    let response;
    if (request.method === 'POST') {
      const body = JSON.parse(request.body);
      mutations.push(body);
      pinned = body.action === 'pin';
      response = { id: body.id };
    } else if (query.has('overview')) {
      response = { counts: { conversation: 2, memory: 2, project: 1, topic: 4 } };
    } else if (query.get('id') === memory.id) {
      if (deferDetail) await settle();
      response = { ...memory, pinned };
    } else if (query.get('kind') === 'memory') {
      response = { items: [{ id: 'memories', system: true }, memory], summary: 'My lists' };
    } else {
      response = { pins: pinned ? [memory] : [] };
    }
    return { ok: true, json: async () => response };
  };
  window.eval(fs.readFileSync('web/knowledge.js', 'utf8'));
  await settle();
  el('helpDialog').open = true;
  el('helpKnowledgePanel').hidden = false;
  el('helpDialog').dispatchEvent(new window.Event('help-tab-changed'));
  await settle();
  assert.equal(el('knowledgeMap').querySelector('[data-kind="topic"]').textContent, '4');
  assert.equal(el('knowledgeMap').querySelector('[data-kind="project"]').textContent, '1');
  const click = (parent, name) => {
    const target = [...parent.querySelectorAll('button')].find((item) => item.textContent === name);
    assert.ok(target, name);
    target.click();
  };
  click(el('knowledgeMap'), 'Memory');
  await settle();
  const content = el('knowledgeContent');
  assert.match(content.textContent, /My lists/);
  const memoryTab = el('knowledgeMemoryTab'),
    pinsTab = el('knowledgePinsTab');
  assert.equal(memoryTab.getAttribute('aria-selected'), 'true');
  assert.equal(el('knowledgeMemoryPanel').hidden, false);
  memoryTab.focus();
  memoryTab.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight' }));
  await settle();
  assert.equal(document.activeElement, pinsTab, 'Focus remains on the selected tab after loading');
  assert.equal(memoryTab.tabIndex, -1);
  assert.equal(pinsTab.getAttribute('aria-selected'), 'true');
  assert.equal(el('knowledgeMemoryPanel').hidden, true);
  assert.equal(el('knowledgePinsPanel').hidden, false);
  memoryTab.click();
  await settle();
  click(content, 'Recipes');
  await settle();
  assert.match(content.textContent, /A few favorite recipes/);
  assert.match(content.textContent, /Tomato soup/);
  click(content, 'Pin as bubble');
  await settle();
  assert.equal(orbs[0].label, 'Recipes');
  deferDetail = true;
  el('knowledgeDialog').close();
  const reopening = activate(memory.id, 'memory', el('openKnowledge'));
  await settle();
  await reopening;
  deferDetail = false;
  click(content, 'Unpin bubble');
  await settle();
  assert.deepEqual(orbs, []);
  assert.match(content.textContent, /Tomato soup/);
  assert.deepEqual(mutations, [
    { action: 'pin', kind: 'memory', id: 'list' },
    { action: 'unpin', kind: 'memory', id: 'list' },
  ]);
  assert.equal(el('openKnowledge').getAttribute('aria-expanded'), 'true');
  el('openKnowledge').click();
  await settle();
  assert.equal(el('knowledgeDialog').open, false);
  assert.equal(el('openKnowledge').getAttribute('aria-expanded'), 'false');
  dom.window.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
