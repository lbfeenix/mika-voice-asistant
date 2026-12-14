const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const dom = new JSDOM(readPageHtml(), {
  url: 'http://127.0.0.1:8765',
  runScripts: 'outside-only',
});
const w = dom.window,
  el = (id) => w.document.getElementById(id);
const fixture =
  '# Nadpis\n\n**Tučně** a *kurzíva*. ~~Přeškrtnuto~~\n\n- [ ] První\n- [x] Druhá\n\n> Citace\n\n| Město | Počet |\n| --- | --- |\n| Brno | 3 |\n\n```js\nconst html = "<img src=x onerror=alert(1)>";\n```\n\n[Zdroj](https://example.com/path) a www.example.org.';
let state = {
  phase: 'done',
  turn: 1,
  history: [
    { role: 'user', content: '**Ponech doslova**' },
    { role: 'assistant', content: fixture },
  ],
  question: '',
  text: '',
};
w.setTimeout = () => 1;
w.clearTimeout = () => {};
w.fetch = async (path) => ({
  ok: true,
  json: async () => {
    if (path === '/api/app')
      return {
        csrf: 'test',
        auth: { connected: true, plan_enabled: true, active: 'test', revision: 1, accounts: [] },
      };
    if (path === '/api/chat/models') return { models: [{ id: 'test', name: 'Test' }] };
    if (path === '/api/chat/status') return state;
    throw Error(path);
  },
});
const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
};
const content = () => el('chatMessages').querySelector('.assistant .chat-content');
function mode(value) {
  el('responseFormat').value = value;
  el('responseFormat').dispatchEvent(new w.Event('change'));
}
(async () => {
  w.eval(fs.readFileSync('web/vendor/markdown.bundle.js', 'utf8'));
  w.eval(fs.readFileSync('web/chat.js', 'utf8'));
  await settle();
  assert.ok(content().querySelector('h1'));
  assert.equal(content().querySelector('strong').textContent, 'Tučně');
  assert.ok(content().querySelector('em'));
  assert.equal(content().querySelectorAll('li').length, 2);
  assert.ok(content().querySelector('blockquote'));
  assert.ok(content().querySelector('table'));
  assert.ok(content().querySelector('s'));
  const checkboxes = [...content().querySelectorAll('input[type="checkbox"]')];
  assert.deepEqual(
    checkboxes.map(({ checked }) => checked),
    [false, true],
  );
  assert.ok(checkboxes.every(({ disabled }) => disabled));
  assert.equal(
    content().querySelector('a[href="http://www.example.org"]').textContent,
    'www.example.org',
  );
  assert.ok(content().querySelector('pre code').textContent.includes('<img'));
  assert.equal(content().querySelector('img'), null);
  assert.equal(
    el('chatMessages').querySelector('.user strong'),
    null,
    'User messages stay literal',
  );
  mode('markdown');
  assert.equal(content().querySelector('table'), null);
  assert.equal(content().querySelector('s'), null);
  assert.equal(content().querySelector('input'), null);
  assert.equal(content().querySelectorAll('a').length, 1);
  assert.ok(content().querySelector('strong'));
  mode('plain');
  assert.equal(content().textContent, fixture);
  assert.equal(content().children.length, 0);
  mode('markdown-extended');
  const target = w.document.createElement('div');
  w.HlasMarkdown.render(
    target,
    '1. [X] **Parent**\n   - [ ] Child\n   - [x]No space\n\n' +
      '2. [x] <em>Literal HTML</em>\n\n' +
      '`- [x] code` and `www.example.com`\n\n' +
      '(https://example.com/path), www.example.org. example.net and test@example.net',
    'markdown-extended',
  );
  assert.equal(target.querySelectorAll('input').length, 3);
  assert.ok(target.querySelector('ol > li > p input:checked + strong'));
  assert.ok(target.querySelector('ol li ul input:not(:checked)'));
  assert.match(target.textContent, /\[x\]No space/);
  assert.match(target.textContent, /<em>Literal HTML<\/em>/);
  assert.deepEqual(
    [...target.querySelectorAll('a')].map((anchor) => anchor.getAttribute('href')),
    ['https://example.com/path', 'http://www.example.org'],
  );
  w.HlasMarkdown.render(
    target,
    '- [X] Task\n\n[Topic](topic.md)\n\nwww.example.org',
    'documentation',
    'http://localhost/docs/readme.md',
  );
  assert.ok(target.querySelector('input:checked:disabled'));
  assert.ok(target.querySelector('a[href="http://localhost/docs/topic.md"]'));
  assert.ok(target.querySelector('a[href="http://www.example.org/"]'));
  w.HlasMarkdown.render(
    target,
    '<script>alert(1)</script>\n<img src=x onerror=alert(1)>\n\n' +
      '[js](javascript:alert(1)) [data](data:text/html,x) [local](file:///C:/test) ' +
      '[credentials](https://user:pass@example.com) [relative](/api/chat/delete) ' +
      '[good](https://example.com) ![remote image](https://example.com/tracker.png)\n\n' +
      'https://user:pass@example.com and ftp://example.com',
    'markdown-extended',
  );
  assert.equal(target.querySelectorAll('script,img,iframe,style,form,input').length, 0);
  assert.equal(target.querySelectorAll('a').length, 1);
  const link = target.querySelector('a');
  assert.equal(link.protocol, 'https:');
  assert.equal(link.rel, 'noopener noreferrer');
  assert.equal(link.target, '_blank');
  let stream;
  w.addEventListener('hlas:answer-stream', (event) => (stream = event.detail.text));
  state = { ...state, phase: 'answering', question: 'Otázka', history: [], text: '**Nedokončená' };
  w.dispatchEvent(new w.Event('focus'));
  await settle();
  assert.equal(stream, '**Nedokončená');
  state = { ...state, text: '**Dokončená** věta.' };
  w.dispatchEvent(new w.Event('focus'));
  await settle();
  assert.equal(content().querySelector('strong').textContent, 'Dokončená');
  assert.equal(stream, state.text);
  dom.window.close();
  console.log(
    'OK: Markdown modes, live/history rendering, task lists, automatic links, raw TTS input, blocked HTML/images and unsafe URLs.',
  );
})().catch((error) => {
  dom.window.close();
  console.error(error);
  process.exitCode = 1;
});
