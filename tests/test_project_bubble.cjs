const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const readPageHtml = require('./page-fixture.cjs');

async function test() {
  const dom = new JSDOM(readPageHtml(), { url: 'http://localhost/', runScripts: 'outside-only' });
  const w = dom.window;
  const el = (id) => w.document.getElementById(id);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
  const editor = el('projectBubbleEditor');
  const resume = el('resumeProjectEditor');
  const status = el('projectEditorStatus');
  const requests = [];
  let active = null;
  readPageHtml.loadDialogs(w);
  try {
    const bubble = {
      topic_id: 'animations',
      title: 'Animations',
      revision: '1',
      records: [
        { id: 'status', kind: 'status', content: 'Import is ready.' },
        { id: 'decision', kind: 'decision', content: 'Keep both formats.' },
        { id: 'source', kind: 'source', message_id: 1, content: 'Source excerpt', available: true },
      ],
    };
    const camera = {
      topic_id: 'camera',
      title: 'Camera',
      revision: '2',
      records: [
        { id: 'camera-status', kind: 'status', content: 'Camera framing.' },
        { id: 'camera-decision', kind: 'decision', content: 'Keep the wide view.' },
      ],
    };
    w.HlasSettings = {
      csrf: 'fixture',
      beforeSend: async () => {},
      notify: (message) => assert.fail(message),
    };
    w.fetch = async (path, options) => {
      let data;
      if (path === '/api/chat/project-bubble' || path.startsWith('/api/chat/project-bubble?')) {
        assert.equal(options.body, undefined, 'Activating a project does not save the draft');
        const topic = new URL(path, w.location.href).searchParams.get('topic');
        const projects = [bubble, camera].map((item) => ({
          ...item,
          active: active === item.topic_id,
          kinds: item.records.map((record) => record.kind),
        }));
        data = { bubble: projects.find((item) => item.topic_id === topic), bubbles: projects };
      } else if (path === '/api/chat/topics/change') {
        const request = JSON.parse(options.body);
        active = request.action === 'resume' ? request.topic : null;
        requests.push(request);
        data = { ok: true };
      } else {
        assert.equal(path, '/api/chat/project-bubble/source?id=source');
        data = { available: true, content: 'Full project source' };
      }
      return { ok: true, json: async () => data };
    };
    for (const script of ['project-orbit', 'project-bubble'])
      w.eval(fs.readFileSync(`web/${script}.js`, 'utf8'));
    await settle();
    const orb = (label) =>
      [...el('projectOrbitControls').querySelectorAll('button')].find(
        (item) => item.title === label,
      );
    assert.equal(orb('Animations').getAttribute('aria-controls'), editor.id);
    assert.equal(el('projectOrbPanel'), null);
    assert.equal(w.document.querySelectorAll('#resumeProjectEditor').length, 1);
    orb('Animations').click();
    await settle();
    assert.equal(editor.open, true);
    assert.equal(w.document.activeElement, status);
    assert.equal(orb('Animations').getAttribute('aria-expanded'), 'true');
    orb('Animations').click();
    assert.equal(editor.open, false);
    assert.equal(orb('Animations').getAttribute('aria-expanded'), 'false');
    orb('Animations').click();
    await settle();
    assert.equal(resume.closest('dialog'), editor);
    resume.click();
    await settle();
    assert.equal(editor.open, false);
    assert.equal(el('projectChatTitle').textContent, 'Animations');
    assert.deepEqual(requests[0], { action: 'resume', topic: 'animations' });

    el('clearProjectContext').click();
    await settle();
    orb('Decisions · Camera').click();
    await settle();
    assert.equal(status.value, 'Camera framing.');
    assert.equal(w.document.activeElement.value, 'Keep the wide view.');
    resume.click();
    await settle();
    assert.equal(el('projectChatTitle').textContent, 'Camera');
    orb('Decisions · Animations').click();
    await settle();
    assert.equal(w.document.activeElement, el('projectEditorDecisions').querySelector('textarea'));
    assert.equal(resume.disabled, false, 'Another active project does not disable this editor');
    el('closeProjectEditor').click();
    orb('Sources · Animations').click();
    await settle();
    assert.equal(w.document.activeElement, el('projectEditorSourcesTitle'));
    const source = el('projectEditorSources').querySelector('details');
    source.open = true;
    await settle();
    assert.equal(source.querySelector('p').textContent, 'Full project source');
    status.value = 'Draft changes';
    resume.click();
    await settle();
    assert.equal(active, 'animations');
    assert.equal(editor.open, true);
    assert.equal(status.value, 'Draft changes');
  } finally {
    w.close();
  }
}

test().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
